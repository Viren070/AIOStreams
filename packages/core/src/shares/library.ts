import { createHash } from 'node:crypto';
import { appConfig } from '../utils/index.js';
import { subscribeToConfig } from '../config/index.js';
import { mimeForFilename } from './mime.js';
import { invalidateShareDirs, invalidateShareEntry } from './invalidation.js';
import { registerShareProvider, shareParentPath, SHARE_EPOCH } from './tree.js';
import type {
  ByteRangeRequest,
  OpenedByteStream,
  ShareCollection,
  ShareContext,
  ShareFile,
  ShareLink,
  ShareNode,
  ShareProvider,
  ShareRemoveOutcome,
} from './types.js';

/**
 * A library of downloaded releases as a share subtree, whatever downloaded
 * them:
 *
 *   /<root>/by-id/<id>/<index>/<name>      stable per-file address (link targets)
 *   /<root>/content/<category>/<job>/...   browsable view, folders nested
 *   /<root>/completed/<category>/<job>/... what a download client imports from:
 *                                          links / `.strm` files (or the bytes,
 *                                          per `arr.importMode`); DELETE hides
 *                                          the job once the arr is done
 *
 * Uncategorised jobs sit directly under `content/` and `completed/`.
 */

/** A release as the tree lists it. */
export interface ShareJob {
  /** Its `by-id` folder name. */
  id: string;
  name: string;
  category?: string;
  /** Handed over through a download client's API, so `completed/` lists it. */
  client: boolean;
  /** Gone from `content/` and `completed/`; `by-id/` keeps it for imported links. */
  hidden: boolean;
  added: Date;
  files: ShareJobFile[];
}

export interface ShareJobFile {
  index: number;
  /** Where it sits in the release, `/`-separated; its folders become folders. */
  path?: string;
  /** One path segment. */
  name: string;
  size: number;
}

export interface ShareFileAccess {
  etag: string;
  open(
    range: ByteRangeRequest | undefined,
    signal: AbortSignal
  ): Promise<OpenedByteStream>;
}

export interface LibraryShareSource<J extends ShareJob = ShareJob> {
  /** The top-level folder. */
  root: string;
  /** Jobs the tree lists, playable files only. */
  jobs(): Promise<J[]>;
  /** One job by id, for `by-id` addresses past what {@link jobs} lists. */
  job(id: string): Promise<J | undefined>;
  /** Categories `completed/` has a folder for, even when empty. */
  categories(): Promise<string[]>;
  read(job: J, file: J['files'][number], ctx: ShareContext): ShareFileAccess;
  strmUrl(job: J, file: J['files'][number], owner: string): string;
  /** The arr is done with the job. */
  retire(id: string): Promise<'removed' | 'missing'>;
  onChange(listener: () => void): void;
}

/** A library's tree, and where a job's `completed/` folder is. */
export interface LibraryShare {
  provider: ShareProvider;
  completedJobPath(
    job: Pick<ShareJob, 'id' | 'category'>
  ): Promise<{ category: string; job: string } | undefined>;
}

const PROJECTION_TTL_MS = 15_000;
/** Minted `.strm` URLs, so a leaf's bytes stay identical across requests. */
const STRM_CACHE_MAX = 10_000;
/**
 * Leaves the arr has taken. Importing a symlink is "create it at the
 * destination, unlink the source", so a DELETE of one leaf must not retire
 * the whole job: the rest of a season pack still has to be there. The
 * tombstone makes one leaf look gone; the job retires once every leaf is
 * taken or the arr deletes the job folder itself. Tombstones expire because
 * they are the only record: a restart brings the leaf back either way.
 */
const TAKEN_LEAF_TTL_MS = 10 * 60_000;
const TAKEN_LEAVES_MAX = 5_000;

/** A filesystem-safe folder name. */
export function sanitizeShareName(name: string): string {
  return name
    .replace(/[^\w.\- ]+/g, '_')
    .replace(/^[. ]+|[. ]+$/g, '')
    .slice(0, 180);
}

interface JobDir<F> {
  dirs: Map<string, JobDir<F>>;
  files: Map<string, F>;
}

interface Projection<J> {
  byId: Map<string, J>;
  /** category ('' for none) -> job folder name -> job */
  byCategory: Map<string, Map<string, J>>;
  /** The `completed/` subset, plus an empty map for every advertised category. */
  completed: Map<string, Map<string, J>>;
}

/** Job folder names within one parent; colliders get an id suffix. */
function jobNames<J extends ShareJob>(jobs: J[]): Map<string, J> {
  const wanted = new Map<string, J[]>();
  for (const job of jobs) {
    const name = sanitizeShareName(job.name) || job.id;
    let list = wanted.get(name);
    if (!list) wanted.set(name, (list = []));
    list.push(job);
  }
  const out = new Map<string, J>();
  for (const [name, list] of wanted) {
    if (list.length === 1) {
      out.set(name, list[0]);
      continue;
    }
    for (const job of list) out.set(`${name}-${job.id.slice(0, 8)}`, job);
  }
  return out;
}

function withIndex(name: string, index: number): string {
  const dot = name.lastIndexOf('.');
  return dot > 0
    ? `${name.slice(0, dot)}.${index}${name.slice(dot)}`
    : `${name}.${index}`;
}

function collection(
  path: string,
  name: string,
  modified: Date,
  children: () => Promise<ShareNode[]>
): ShareCollection {
  return { kind: 'collection', path, name, modified, children };
}

function inlineNode(
  path: string,
  name: string,
  modified: Date,
  text: string
): ShareFile {
  const digest = createHash('sha1').update(text).digest('hex').slice(0, 20);
  return {
    kind: 'file',
    path,
    name,
    size: Buffer.byteLength(text),
    modified,
    etag: `"i-${digest}"`,
    contentType: 'text/plain',
    body: { type: 'inline', text },
  };
}

/** Builds a library's tree and registers it with the share root. */
export function createLibraryShare<J extends ShareJob>(
  source: LibraryShareSource<J>
): LibraryShare {
  type F = J['files'][number];
  const ROOT = `/${source.root}`;
  const BY_ID = `${ROOT}/by-id`;
  const CONTENT = `${ROOT}/content`;
  const COMPLETED = `${ROOT}/completed`;

  let cached: { at: number; value: Promise<Projection<J>> } | undefined;
  /** Modified date of the synthetic folders, so cached listings expire. */
  let changedAt = new Date();
  const strmUrls = new Map<string, string>();
  const takenLeaves = new Map<string, number>();
  /** Last take per job, so the job folder's modified date moves with it. */
  const takenAt = new Map<string, number>();

  /** Drop the projection and tell mounted clients their listing is stale. */
  function treeChanged(...dirs: string[]): void {
    cached = undefined;
    changedAt = new Date();
    invalidateShareDirs(...dirs);
  }

  // A mounted client's listing is now stale, and the arr reads the mount
  // rather than us. Changes carry no payload, so whole-tree is as precise as
  // it gets.
  source.onChange(() => treeChanged(COMPLETED, CONTENT));

  // An instance's categories decide which folders `completed/` exposes, so a
  // live edit has to reach the tree before the arr next stats one.
  subscribeToConfig(({ changed }) => {
    if (changed.has('arr.instances')) treeChanged(COMPLETED);
  });

  function projection(): Promise<Projection<J>> {
    const now = Date.now();
    if (cached && now - cached.at < PROJECTION_TTL_MS) return cached.value;
    const value = buildProjection();
    cached = { at: now, value };
    value.catch(() => {
      if (cached?.value === value) cached = undefined;
    });
    return value;
  }

  async function buildProjection(): Promise<Projection<J>> {
    const [jobs, advertised] = await Promise.all([
      source.jobs(),
      source.categories(),
    ]);
    // by-id keeps hidden jobs: the arr's imported links still point at them.
    const byId = new Map(jobs.map((j) => [j.id, j]));
    const grouped = new Map<string, J[]>();
    for (const job of jobs) {
      if (job.hidden) continue;
      const category = sanitizeShareName(job.category ?? '');
      let list = grouped.get(category);
      if (!list) grouped.set(category, (list = []));
      list.push(job);
    }
    const byCategory = new Map<string, Map<string, J>>();
    const completed = new Map<string, Map<string, J>>();
    for (const [category, list] of grouped) {
      const named = jobNames(list);
      byCategory.set(category, named);
      const handed = new Map([...named].filter(([, job]) => job.client));
      if (handed.size > 0) completed.set(category, handed);
    }
    for (const name of advertised) {
      if (name === '*') continue;
      const category = sanitizeShareName(name);
      if (category && !completed.has(category)) {
        completed.set(category, new Map());
      }
    }
    return { byId, byCategory, completed };
  }

  async function completedJobPath(
    job: Pick<ShareJob, 'id' | 'category'>
  ): Promise<{ category: string; job: string } | undefined> {
    const { completed } = await projection();
    const category = sanitizeShareName(job.category ?? '');
    for (const [name, candidate] of completed.get(category) ?? []) {
      if (candidate.id === job.id) return { category, job: name };
    }
    return undefined;
  }

  /** Nested folders from the files' paths; leaves carry their names. */
  function jobDir(job: J): JobDir<F> {
    const root: JobDir<F> = { dirs: new Map(), files: new Map() };
    for (const file of job.files) {
      const folders = file.path
        ? file.path.split('/').slice(0, -1).filter(Boolean)
        : [];
      let dir = root;
      for (const segment of folders) {
        let sub = dir.dirs.get(segment);
        if (!sub) {
          dir.dirs.set(segment, (sub = { dirs: new Map(), files: new Map() }));
        }
        dir = sub;
      }
      let leaf = file.name;
      if (dir.files.has(leaf) || dir.dirs.has(leaf)) {
        leaf = withIndex(leaf, file.index);
      }
      dir.files.set(leaf, file);
    }
    return root;
  }

  function fileNode(
    path: string,
    name: string,
    job: J,
    file: F,
    ctx: ShareContext
  ): ShareFile {
    const access = source.read(job, file, ctx);
    return {
      kind: 'file',
      path,
      name,
      size: file.size,
      modified: job.added,
      etag: access.etag,
      contentType: mimeForFilename(name),
      body: { type: 'stream', open: access.open },
    };
  }

  function dirNode(
    path: string,
    name: string,
    job: J,
    dir: JobDir<F>,
    ctx: ShareContext
  ): ShareCollection {
    return collection(path, name, job.added, async () => [
      ...[...dir.dirs].map(([n, d]) => dirNode(`${path}/${n}`, n, job, d, ctx)),
      ...[...dir.files].map(([n, f]) =>
        fileNode(`${path}/${n}`, n, job, f, ctx)
      ),
    ]);
  }

  // --- by-id ----------------------------------------------------------------

  function byIdRoot(ctx: ShareContext): ShareCollection {
    return collection(BY_ID, 'by-id', changedAt, async () =>
      [...(await projection()).byId.values()].map((j) => byIdJob(j, ctx))
    );
  }

  function byIdJob(job: J, ctx: ShareContext): ShareCollection {
    const path = `${BY_ID}/${job.id}`;
    return collection(path, job.id, job.added, async () =>
      job.files.map((f) => byIdFile(job, f, ctx))
    );
  }

  function byIdFile(job: J, file: F, ctx: ShareContext): ShareCollection {
    const path = `${BY_ID}/${job.id}/${file.index}`;
    return collection(path, String(file.index), job.added, async () => [
      fileNode(`${path}/${file.name}`, file.name, job, file, ctx),
    ]);
  }

  async function resolveById(
    rest: string[],
    ctx: ShareContext
  ): Promise<ShareNode | undefined> {
    if (rest.length === 0) return byIdRoot(ctx);
    // Past the projection too: imported links must outlive what it lists.
    const job =
      (await projection()).byId.get(rest[0]) ?? (await source.job(rest[0]));
    if (!job) return undefined;
    if (rest.length === 1) return byIdJob(job, ctx);
    const file = job.files.find((f) => String(f.index) === rest[1]);
    if (!file) return undefined;
    if (rest.length === 2) return byIdFile(job, file, ctx);
    if (rest.length === 3 && rest[2] === file.name) {
      const path = `${BY_ID}/${job.id}/${file.index}/${file.name}`;
      return fileNode(path, file.name, job, file, ctx);
    }
    return undefined;
  }

  // --- content --------------------------------------------------------------

  function jobNode(
    parent: string,
    name: string,
    job: J,
    ctx: ShareContext
  ): ShareCollection {
    return dirNode(`${parent}/${name}`, name, job, jobDir(job), ctx);
  }

  function categoryNode(
    category: string,
    jobs: Map<string, J>,
    ctx: ShareContext
  ): ShareCollection {
    const path = `${CONTENT}/${category}`;
    return collection(path, category, changedAt, async () =>
      [...jobs].map(([name, job]) => jobNode(path, name, job, ctx))
    );
  }

  function contentRoot(ctx: ShareContext): ShareCollection {
    return collection(CONTENT, 'content', changedAt, async () => {
      const { byCategory } = await projection();
      const categories = [...byCategory.keys()].filter((c) => c !== '').sort();
      return [
        ...categories.map((c) => categoryNode(c, byCategory.get(c)!, ctx)),
        ...[...(byCategory.get('') ?? [])].map(([name, job]) =>
          jobNode(CONTENT, name, job, ctx)
        ),
      ];
    });
  }

  function resolveJob(
    path: string,
    name: string,
    job: J,
    rest: string[],
    ctx: ShareContext
  ): ShareNode | undefined {
    let dir = jobDir(job);
    let current = path;
    let currentName = name;
    for (let i = 0; i < rest.length; i++) {
      const segment = rest[i];
      const sub = dir.dirs.get(segment);
      if (sub) {
        dir = sub;
        current = `${current}/${segment}`;
        currentName = segment;
        continue;
      }
      const file = dir.files.get(segment);
      if (file && i === rest.length - 1) {
        return fileNode(`${current}/${segment}`, segment, job, file, ctx);
      }
      return undefined;
    }
    return dirNode(current, currentName, job, dir, ctx);
  }

  async function resolveContent(
    rest: string[],
    ctx: ShareContext
  ): Promise<ShareNode | undefined> {
    if (rest.length === 0) return contentRoot(ctx);
    const { byCategory } = await projection();
    const category = rest[0] === '' ? undefined : byCategory.get(rest[0]);
    if (category) {
      if (rest.length === 1) return categoryNode(rest[0], category, ctx);
      const job = category.get(rest[1]);
      if (!job) return undefined;
      const path = `${CONTENT}/${rest[0]}/${rest[1]}`;
      return resolveJob(path, rest[1], job, rest.slice(2), ctx);
    }
    const job = byCategory.get('')?.get(rest[0]);
    if (!job) return undefined;
    return resolveJob(
      `${CONTENT}/${rest[0]}`,
      rest[0],
      job,
      rest.slice(1),
      ctx
    );
  }

  // --- completed ------------------------------------------------------------

  function strmUrl(job: J, file: F, owner: string): string {
    const key = `${job.id}:${file.index}:${owner}`;
    const hit = strmUrls.get(key);
    if (hit) return hit;
    const url = source.strmUrl(job, file, owner);
    if (strmUrls.size >= STRM_CACHE_MAX) {
      const oldest = strmUrls.keys().next().value;
      if (oldest !== undefined) strmUrls.delete(oldest);
    }
    strmUrls.set(key, url);
    return url;
  }

  /**
   * Absolute symlink target: the file's `by-id` address under the mount as the
   * arr sees it. Absolute because the arr copies the link into its library and
   * then deletes the job folder it came from; a relative target would traverse
   * `..` through that now-missing directory and dangle. Empty when no mount
   * path is configured; the caller then serves the bytes.
   */
  function linkTarget(job: J, file: F): string {
    const mountDir = appConfig.arr.mountDir.trim().replace(/[\\/]+$/, '');
    if (!mountDir) return '';
    return [mountDir, source.root, 'by-id', job.id, file.index, file.name].join(
      '/'
    );
  }

  function jobChangedAt(job: J): Date {
    const taken = takenAt.get(job.id);
    return taken !== undefined && taken > job.added.getTime()
      ? new Date(taken)
      : job.added;
  }

  function isTaken(id: string, leaf: string): boolean {
    const key = `${id}/${leaf}`;
    const until = takenLeaves.get(key);
    if (until === undefined) return false;
    if (until > Date.now()) return true;
    takenLeaves.delete(key);
    return false;
  }

  function takeLeaf(id: string, leaf: string): void {
    if (takenLeaves.size >= TAKEN_LEAVES_MAX) {
      const now = Date.now();
      for (const [key, until] of takenLeaves) {
        if (until <= now) takenLeaves.delete(key);
      }
      // Insertion order, so the leftmost keys are the oldest takes.
      for (const key of takenLeaves.keys()) {
        if (takenLeaves.size < TAKEN_LEAVES_MAX) break;
        takenLeaves.delete(key);
      }
      for (const key of takenAt.keys()) {
        if (takenAt.size < TAKEN_LEAVES_MAX) break;
        takenAt.delete(key);
      }
    }
    const now = Date.now();
    takenLeaves.set(`${id}/${leaf}`, now + TAKEN_LEAF_TTL_MS);
    takenAt.set(id, now);
  }

  /** The arr is done with the job: retire it. */
  function hideForArr(
    job: J,
    jobPath: string
  ): () => Promise<ShareRemoveOutcome> {
    return async () => {
      if ((await source.retire(job.id)) === 'missing') return 'missing';
      invalidateShareEntry(shareParentPath(jobPath), jobPath.split('/').pop()!);
      return 'removed';
    };
  }

  function takeForArr(
    job: J,
    jobPath: string,
    leaf: string,
    siblings: string[]
  ): () => Promise<ShareRemoveOutcome> {
    return async () => {
      takeLeaf(job.id, leaf);
      invalidateShareEntry(jobPath, leaf);
      invalidateShareDirs(jobPath);
      if (siblings.every((name) => isTaken(job.id, name))) {
        await source.retire(job.id);
        invalidateShareEntry(
          shareParentPath(jobPath),
          jobPath.split('/').pop()!
        );
      }
      return 'removed';
    };
  }

  /** Leaves of a completed job: one per file, flat. */
  function completedLeaves(
    jobPath: string,
    job: J,
    ctx: ShareContext
  ): Map<string, ShareFile | ShareLink> {
    const mode = appConfig.arr.importMode;
    const all = new Map<string, ShareFile | ShareLink>();
    for (const file of job.files) {
      let base = file.name;
      if ([...all.keys()].some((k) => k.startsWith(`${base}.`) || k === base)) {
        base = withIndex(base, file.index);
      }
      const target = mode === 'symlink' ? linkTarget(job, file) : '';
      if (target) {
        all.set(base, {
          kind: 'link',
          path: `${jobPath}/${base}`,
          name: base,
          modified: job.added,
          target,
        });
      } else if (mode === 'strm') {
        const name = `${base}.strm`;
        const url = strmUrl(job, file, ctx.owner);
        all.set(name, inlineNode(`${jobPath}/${name}`, name, job.added, url));
      } else {
        all.set(base, fileNode(`${jobPath}/${base}`, base, job, file, ctx));
      }
    }
    const names = [...all.keys()];
    const leaves = new Map<string, ShareFile | ShareLink>();
    for (const [name, node] of all) {
      if (isTaken(job.id, name)) continue;
      leaves.set(name, {
        ...node,
        remove: takeForArr(job, jobPath, name, names),
      });
    }
    return leaves;
  }

  function completedJobNode(
    parent: string,
    name: string,
    job: J,
    ctx: ShareContext
  ): ShareCollection {
    const path = `${parent}/${name}`;
    return {
      ...collection(path, name, jobChangedAt(job), async () => [
        ...completedLeaves(path, job, ctx).values(),
      ]),
      remove: hideForArr(job, path),
    };
  }

  function completedCategoryNode(
    category: string,
    jobs: Map<string, J>,
    ctx: ShareContext
  ): ShareCollection {
    const path = `${COMPLETED}/${category}`;
    return collection(path, category, changedAt, async () =>
      [...jobs].map(([name, job]) => completedJobNode(path, name, job, ctx))
    );
  }

  function completedRoot(ctx: ShareContext): ShareCollection {
    return collection(COMPLETED, 'completed', changedAt, async () => {
      const { completed } = await projection();
      const categories = [...completed.keys()].filter((c) => c !== '').sort();
      return [
        ...categories.map((c) =>
          completedCategoryNode(c, completed.get(c)!, ctx)
        ),
        // A category of the same name wins the lookup, so listing both would
        // show a name that resolves to the other node.
        ...[...(completed.get('') ?? [])]
          .filter(([name]) => !completed.has(name))
          .map(([name, job]) => completedJobNode(COMPLETED, name, job, ctx)),
      ];
    });
  }

  async function resolveCompleted(
    rest: string[],
    ctx: ShareContext
  ): Promise<ShareNode | undefined> {
    if (rest.length === 0) return completedRoot(ctx);
    const { completed } = await projection();
    const category = rest[0] === '' ? undefined : completed.get(rest[0]);
    let parent: string;
    let jobName: string;
    let job: J | undefined;
    let leafSegments: string[];
    if (category) {
      if (rest.length === 1) {
        return completedCategoryNode(rest[0], category, ctx);
      }
      parent = `${COMPLETED}/${rest[0]}`;
      jobName = rest[1];
      job = category.get(jobName);
      leafSegments = rest.slice(2);
    } else {
      parent = COMPLETED;
      jobName = rest[0];
      job = completed.get('')?.get(jobName);
      leafSegments = rest.slice(1);
    }
    if (!job) return undefined;
    if (leafSegments.length === 0) {
      return completedJobNode(parent, jobName, job, ctx);
    }
    if (leafSegments.length !== 1) return undefined;
    return completedLeaves(`${parent}/${jobName}`, job, ctx).get(
      leafSegments[0]
    );
  }

  const provider: ShareProvider = {
    name: source.root,
    scope: 'library',
    async resolve(segments, ctx) {
      if (segments.length === 0) {
        return collection(ROOT, source.root, changedAt, async () => [
          byIdRoot(ctx),
          completedRoot(ctx),
          contentRoot(ctx),
        ]);
      }
      const [head, ...rest] = segments;
      if (head === 'by-id') return resolveById(rest, ctx);
      if (head === 'completed') return resolveCompleted(rest, ctx);
      if (head === 'content') return resolveContent(rest, ctx);
      return undefined;
    },
  };
  registerShareProvider(provider);
  return { provider, completedJobPath };
}
