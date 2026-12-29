import { useState, useMemo } from 'react';
import { toast } from 'sonner';
import { Template, StatusResponse } from '@aiostreams/core';
import { fetchTemplates } from '@/lib/api';
import {
  browseCommunity,
  communityOf,
  isCommunityUrl,
  itemPage,
  syncUrl,
  withTag,
  type CommunityListing,
} from '@/lib/community';
import { TemplateValidation, TEMPLATE_CACHE } from '@/lib/templates/types';
import {
  getLocalStorageTemplates,
  saveLocalStorageTemplates,
  compareVersions,
} from '@/lib/templates/storage';
import { validateTemplate } from '@/lib/templates/validator';
import { useUserData } from '@/context/userData';

export interface AppliedTemplateUpdate {
  template: Template;
  appliedVersion: string;
  newChangelog: Array<{ date: string; version: string; content: string }>;
}

export interface UseTemplateLoader {
  templates: Template[];
  setTemplates: React.Dispatch<React.SetStateAction<Template[]>>;
  loadingTemplates: boolean;
  templateValidations: Record<string, TemplateValidation>;
  setTemplateValidations: React.Dispatch<
    React.SetStateAction<Record<string, TemplateValidation>>
  >;
  loadTemplates(): Promise<void>;
  appliedTemplateUpdates: AppliedTemplateUpdate[];
  /** Community metadata (likes, origin) keyed by template id. */
  communityItems: Record<string, CommunityListing>;
  setCommunityItems: React.Dispatch<
    React.SetStateAction<Record<string, CommunityListing>>
  >;
}

export function useTemplateLoader(
  status: StatusResponse | null
): UseTemplateLoader {
  const [templates, setTemplates] = useState<Template[]>([]);
  const [communityItems, setCommunityItems] = useState<
    Record<string, CommunityListing>
  >({});
  const [loadingTemplates, setLoadingTemplates] = useState(false);
  const [templateValidations, setTemplateValidations] = useState<
    Record<string, TemplateValidation>
  >({});
  const { userData } = useUserData();

  const appliedTemplateUpdates = useMemo((): AppliedTemplateUpdate[] => {
    const applied = userData?.appliedTemplates;
    if (!applied || applied.length === 0 || templates.length === 0) return [];
    const updates: AppliedTemplateUpdate[] = [];
    for (const appliedEntry of applied) {
      const template = templates.find((t) => t.metadata.id === appliedEntry.id);
      if (!template) continue;
      if (compareVersions(template.metadata.version, appliedEntry.version) <= 0)
        continue;
      // Skip if user permanently silenced notifications for this template
      if (appliedEntry.ignored) continue;
      // Skip if user already dismissed this specific version's notification
      if (
        appliedEntry.dismissedVersion &&
        compareVersions(
          appliedEntry.dismissedVersion,
          template.metadata.version
        ) >= 0
      )
        continue;
      const changelog = template.metadata.changelog ?? [];
      const newEntries = changelog.filter(
        (entry) => compareVersions(entry.version, appliedEntry.version) > 0
      );
      updates.push({
        template,
        appliedVersion: appliedEntry.version,
        newChangelog: newEntries,
      });
    }
    return updates;
  }, [templates, userData?.appliedTemplates]);

  const community = communityOf(status);

  const checkAndUpdateTemplates = async (
    templateList: Template[]
  ): Promise<Template[]> => {
    const updatedTemplates: Template[] = [];
    const templatesToUpdate: Array<{ old: Template; new: Template }> = [];
    const takenDown: string[] = [];

    for (const template of templateList) {
      if (!template.metadata.sourceUrl) {
        updatedTemplates.push(template);
        continue;
      }

      try {
        let fetched: Template[] = [];
        const cached = TEMPLATE_CACHE.get(template.metadata.sourceUrl);
        if (cached) {
          fetched = cached;
        } else {
          const response = await fetch(
            withTag(template.metadata.sourceUrl, community)
          );
          if (
            response.status === 410 &&
            isCommunityUrl(template.metadata.sourceUrl, community)
          ) {
            takenDown.push(template.metadata.name);
            continue;
          }
          if (!response.ok) {
            console.warn(
              `Failed to fetch update for template "${template.metadata.name}": ${response.status}`
            );
            updatedTemplates.push(template);
            continue;
          }
          const data = await response.json();
          fetched = Array.isArray(data) ? data : [data];
          TEMPLATE_CACHE.set(template.metadata.sourceUrl, fetched);
        }

        const remoteTemplate = fetched.find((item: any) => {
          const id = item.metadata?.id || item.id;
          return id === template.metadata.id;
        });

        if (!remoteTemplate) {
          console.warn(
            `Template "${template.metadata.name}" not found at source URL`
          );
          updatedTemplates.push(template);
          continue;
        }

        const validatedTemplate: Template = {
          metadata: {
            ...remoteTemplate.metadata,
            id: template.metadata.id,
            source: 'external' as const,
            sourceUrl: template.metadata.sourceUrl,
            setToSaveInstallMenu:
              remoteTemplate.metadata?.setToSaveInstallMenu ?? true,
            version: remoteTemplate.metadata?.version || '1.0.0',
            name: remoteTemplate.metadata?.name || template.metadata.name,
            description:
              remoteTemplate.metadata?.description ||
              template.metadata.description,
            author: remoteTemplate.metadata?.author || template.metadata.author,
            category:
              remoteTemplate.metadata?.category || template.metadata.category,
            services: remoteTemplate.metadata?.services,
            serviceRequired: remoteTemplate.metadata?.serviceRequired,
          },
          config: remoteTemplate.config || remoteTemplate,
        };

        const remoteVersion = validatedTemplate.metadata.version || '1.0.0';
        const localVersion = template.metadata.version || '1.0.0';

        if (compareVersions(remoteVersion, localVersion) > 0) {
          templatesToUpdate.push({ old: template, new: validatedTemplate });
          updatedTemplates.push(validatedTemplate);
          console.log(
            `Updated template "${template.metadata.name}" from v${localVersion} to v${remoteVersion}`
          );
        } else {
          updatedTemplates.push(template);
        }
      } catch (error) {
        console.error(
          `Error checking update for template "${template.metadata.name}":`,
          error
        );
        updatedTemplates.push(template);
      }
    }

    if (templatesToUpdate.length > 0) {
      const names = templatesToUpdate
        .map((t) => t.new.metadata.name)
        .join(', ');
      toast.success(
        `Updated ${templatesToUpdate.length} template${templatesToUpdate.length !== 1 ? 's' : ''}: ${names}`
      );
    }
    if (takenDown.length > 0) {
      toast.warning(
        `Removed from your templates because the community site took them down: ${takenDown.join(', ')}`
      );
    }

    return updatedTemplates;
  };

  const loadTemplates = async () => {
    setLoadingTemplates(true);
    let fetchedTemplates: Template[] = [];
    try {
      const cachedTemplates = TEMPLATE_CACHE.get('api_templates');
      if (!cachedTemplates) {
        fetchedTemplates = await fetchTemplates();
        TEMPLATE_CACHE.set('api_templates', fetchedTemplates);
      } else {
        fetchedTemplates = cachedTemplates;
      }

      let localTemplates = getLocalStorageTemplates();
      const updatedLocalTemplates =
        await checkAndUpdateTemplates(localTemplates);

      if (
        JSON.stringify(updatedLocalTemplates) !== JSON.stringify(localTemplates)
      ) {
        saveLocalStorageTemplates(updatedLocalTemplates);
        localTemplates = updatedLocalTemplates;
      }

      // Filter out local templates superseded by a newer API version
      localTemplates = localTemplates.filter((template) => {
        const existing = fetchedTemplates.find(
          (t) => t.metadata.id === template.metadata.id
        );
        if (existing) {
          return (
            compareVersions(
              template.metadata.version,
              existing.metadata.version
            ) === 1
          );
        }
        return true;
      });

      // Community templates are fetched fresh: they change as people share.
      let communityTemplates: Template[] = [];
      if (community) {
        try {
          const { items } = await browseCommunity(community, {
            kind: 'template',
            sort: 'popular',
          });
          const listed = await Promise.all(
            items.map(async (card) => {
              const url = syncUrl(community, card.id);
              const response = await fetch(withTag(url, community));
              if (!response.ok) return [];
              const data = await response.json();
              // A bundle lists several; each keeps its own id for updates.
              return (Array.isArray(data) ? data : [data]).map(
                (template: Template) => ({
                  card,
                  template: {
                    ...template,
                    metadata: {
                      ...template.metadata,
                      source: 'community' as const,
                      sourceUrl: url,
                    },
                  },
                })
              );
            })
          );
          const flat = listed.flat();
          setCommunityItems(
            Object.fromEntries(
              flat.map(({ card, template }) => [
                template.metadata.id,
                { ...card, page: itemPage(community, card) },
              ])
            )
          );
          communityTemplates = flat.map(({ template }) => template);
        } catch (error) {
          console.warn('Failed to load community templates:', error);
        }
      }

      // Merge, keeping external first (they take priority on duplicate IDs)
      const allTemplates = [
        ...localTemplates,
        ...fetchedTemplates,
        ...communityTemplates,
      ];
      const uniqueTemplates = allTemplates.reduce(
        (acc: Template[], template) => {
          if (!acc.some((t) => t.metadata.id === template.metadata.id)) {
            acc.push(template);
          }
          return acc;
        },
        []
      );

      setTemplates(uniqueTemplates);

      if (status) {
        const validations: Record<string, TemplateValidation> = {};
        uniqueTemplates.forEach((template: Template) => {
          validations[template.metadata.id] = validateTemplate(
            template,
            status
          );
        });
        setTemplateValidations(validations);
      }
    } catch (error) {
      console.error('Error fetching templates:', error);
      toast.error('Failed to load templates');
    } finally {
      setLoadingTemplates(false);
    }
  };

  return {
    templates,
    setTemplates,
    loadingTemplates,
    templateValidations,
    setTemplateValidations,
    loadTemplates,
    appliedTemplateUpdates,
    communityItems,
    setCommunityItems,
  };
}
