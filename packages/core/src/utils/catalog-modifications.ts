type CatalogRef = { id: string; type: string };

const key = (c: CatalogRef) => JSON.stringify([c.id, c.type]);

/** An addon's instance id is its preset's id plus a 4-character hash. */
function split(id: string) {
  const dot = id.indexOf('.');
  if (dot <= 4) return undefined;
  return {
    addon: id.slice(0, dot),
    preset: id.slice(0, dot - 4),
    catalog: id.slice(dot),
  };
}

/**
 * Moves settings saved under an addon's old instance id onto the one catalog
 * that replaced it, unless an addon of its preset with saved settings is still
 * in `addons`, or an addon of its preset in `addons` lists no catalogs.
 */
export function migrateCatalogModifications<
  T extends CatalogRef & { overrideType?: string },
>(modifications: T[], catalogs: CatalogRef[], addons: string[]): T[] {
  const current = new Set(catalogs.map(key));
  const present = new Set(addons);
  const listed = new Set(catalogs.map((c) => split(c.id)?.addon));
  const savedAddons = new Map<string, Set<string>>();
  for (const mod of modifications) {
    const ref = split(mod.id);
    if (ref)
      savedAddons.set(
        ref.preset,
        (savedAddons.get(ref.preset) ?? new Set()).add(ref.addon)
      );
  }
  const targets = modifications.map((mod) => {
    if (mod.id.startsWith('aiostreams.merged.') || current.has(key(mod)))
      return undefined;
    const old = split(mod.id);
    if (
      !old ||
      [...(savedAddons.get(old.preset) ?? [])].some((a) => present.has(a)) ||
      addons.some((a) => a.slice(0, -4) === old.preset && !listed.has(a))
    )
      return undefined;
    const candidates = catalogs.filter((c) => {
      const next = split(c.id);
      return (
        c.type === mod.type &&
        next?.preset === old.preset &&
        next.catalog === old.catalog
      );
    });
    if (candidates.length !== 1) return undefined;
    const target = candidates[0];
    const collides = catalogs.some(
      (c) => c !== target && c.id === target.id && c.type === mod.overrideType
    );
    if (collides) return undefined;
    const published = { id: target.id, type: mod.overrideType ?? target.type };
    return { target, keys: [...new Set([key(target), key(published)])] };
  });
  const claims = new Map<string, number>();
  for (const move of targets) {
    for (const k of move?.keys ?? []) claims.set(k, (claims.get(k) ?? 0) + 1);
  }
  if (!claims.size) return modifications;
  return modifications.map((mod, i) => {
    const move = targets[i];
    return move?.keys.every((k) => claims.get(k) === 1)
      ? { ...mod, id: move.target.id }
      : mod;
  });
}
