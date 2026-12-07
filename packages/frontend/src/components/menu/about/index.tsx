import React from 'react';
import type { Template } from '@aiostreams/core';

import { SettingsCard } from '@/components/shared/settings-card';
import { DonationModal } from '@aiostreams/ui/shared/donation-modal';
import { ConfigTemplatesModal } from '@/components/shared/templates';
import { useDisclosure } from '@aiostreams/ui/hooks/disclosure';
import { useStatus } from '@/context/status';
import { useUserData } from '@/context/userData';
import { useMenu } from '@/context/menu';
import { useMode } from '@/context/mode';
import { useConfigAuth } from '@/context/config-auth';
import {
  useTemplateLoader,
  type AppliedTemplateUpdate,
} from '@/hooks/templates/loader';
import { useQuery } from '@tanstack/react-query';
import { ReleaseChannel } from '@/lib/changelog';
import { docsChangelogQuery } from '@/lib/queries';
import { useReleases } from '@/components/shared/releases/use-releases';

import { AboutHero } from './_components/hero';
import { GetStartedCard } from './_components/get-started-card';
import { FeaturedSetups } from './_components/featured-setups';
import { Resources } from './_components/resources';
import { WhatsNew } from './_components/whats-new';
import { InstanceUpdatedModal } from './_components/instance-updated-modal';
import { CustomizeModal } from './_components/customize-modal';
import { UpdatesModal, type UpdateRow } from './_components/updates-modal';
import {
  ChangelogEntryRow,
  TemplateUpdateChangelogSection,
} from '@/components/shared/templates/changelog';
import {
  useFormatterUpdates,
  type AppliedFormatter,
  type FormatterUpdate,
} from '@/hooks/formatter-updates';
import { communityOf, communityPayload } from '@/lib/community';
import type { FormatterDefinition } from '../../../../../core/src/utils/formatter-definitions';
import { toast } from 'sonner';

export function AboutContent() {
  const { status } = useStatus();
  const { setPage } = useMenu();
  const { userData, setUserData, uuid, password } = useUserData();
  const { isFirstTime, setIsFirstTime } = useMode();
  const loader = useTemplateLoader(status);

  const donationModal = useDisclosure(false);
  const customizeModal = useDisclosure(false);
  const templatesModal = useDisclosure(false);
  const updateModal = useDisclosure(false);
  const formatterUpdates = useFormatterUpdates(userData.appliedFormatters);

  const [startAtWelcome, setStartAtWelcome] = React.useState(false);
  const [featuredTemplateToOpen, setFeaturedTemplateToOpen] =
    React.useState<Template | null>(null);
  const [updateTargets, setUpdateTargets] = React.useState<
    AppliedTemplateUpdate[]
  >([]);
  const [formatterTargets, setFormatterTargets] = React.useState<
    FormatterUpdate[]
  >([]);
  const [deepLinkUrl, setDeepLinkUrl] = React.useState<string | undefined>();
  const [deepLinkTemplateId, setDeepLinkTemplateId] = React.useState<
    string | undefined
  >();
  const docs = useQuery(docsChangelogQuery);
  const docsEntries = docs.data ?? [];

  const hasOpenedUpdateModalRef = React.useRef(false);

  const { isSignedIn, openSignIn, toggleSession } = useConfigAuth();
  const addonName =
    userData.addonName || status?.settings?.addonName || 'AIOStreams';
  const addonDescription =
    userData.addonDescription ||
    'AIOStreams brings your Stremio addons, debrid services and Usenet together into one list, filtered, sorted and formatted your way, and plays it in Stremio or in its own apps for every screen.';
  const version = status?.tag || 'Unknown';
  const channel: ReleaseChannel =
    status?.channel ?? (version.startsWith('v') ? 'stable' : 'nightly');
  const githubUrl = 'https://github.com/Viren070/AIOStreams';
  const discordUrl = 'https://discord.viren070.me';
  const customHtml = status?.settings?.customHtml;

  const releases = useReleases(version, channel, true);

  const hasConfig =
    (userData.presets ?? []).length > 0 ||
    (userData.services ?? []).some((service: any) => service.enabled);

  const featuredTemplates = React.useMemo(() => {
    const ids = (status?.settings?.featuredTemplateIds ?? []).slice(0, 2);
    const picked = ids
      .map((id) => loader.templates.find((t) => t.metadata.id === id))
      .filter((t): t is Template => t !== undefined);
    return picked.length > 0 ? picked : loader.templates.slice(0, 2);
  }, [status?.settings?.featuredTemplateIds, loader.templates]);

  React.useEffect(() => {
    loader.loadTemplates();
  }, []);

  // A first-time visitor lands straight in the setup flow rather than being
  // asked to classify themselves before they have seen anything.
  React.useEffect(() => {
    if (isFirstTime && !uuid) {
      setStartAtWelcome(true);
      templatesModal.open();
      setIsFirstTime(false);
    }
  }, []);

  React.useEffect(() => {
    if (typeof window === 'undefined') return;
    const url = new URL(window.location.href);
    const templateUrl = url.searchParams.get('template');
    const templateId = url.searchParams.get('templateId') ?? undefined;
    if (templateUrl) {
      setDeepLinkUrl(templateUrl);
      setDeepLinkTemplateId(templateId);
      templatesModal.open();
      url.searchParams.delete('template');
      url.searchParams.delete('templateId');
      window.history.replaceState(window.history.state, '', url.toString());
    }
  }, []);

  // Reset the session guard whenever the user's identity changes (sign in /
  // out) so the modal re-fires for the new session.
  React.useEffect(() => {
    hasOpenedUpdateModalRef.current = false;
  }, [uuid]);

  React.useEffect(() => {
    if (!uuid) return;
    if (hasOpenedUpdateModalRef.current) return;
    if (formatterUpdates.isFetching) return;
    const formatters = formatterUpdates.data ?? [];
    if (loader.appliedTemplateUpdates.length === 0 && formatters.length === 0)
      return;
    hasOpenedUpdateModalRef.current = true;
    setUpdateTargets(loader.appliedTemplateUpdates);
    setFormatterTargets(formatters);
    updateModal.open();
  }, [
    loader.appliedTemplateUpdates,
    formatterUpdates.data,
    formatterUpdates.isFetching,
    uuid,
    password,
  ]);

  // The modal closes once every update in it is handled.
  React.useEffect(() => {
    if (updateTargets.length === 0 && formatterTargets.length === 0)
      updateModal.close();
  }, [updateTargets, formatterTargets]);

  const dismissUpdate = (templateId: string, toVersion: string) => {
    setUserData((prev) => ({
      ...prev,
      appliedTemplates: (prev.appliedTemplates ?? []).map((t) =>
        t.id === templateId ? { ...t, dismissedVersion: toVersion } : t
      ),
    }));
    setUpdateTargets((prev) =>
      prev.filter((u) => u.template.metadata.id !== templateId)
    );
  };

  // Drop the applied-template entry entirely so future updates are never
  // surfaced. Also handles the orphan case where the user has since
  // reconfigured away from it.
  const forgetAppliedTemplate = (templateId: string) => {
    setUserData((prev) => ({
      ...prev,
      appliedTemplates: (prev.appliedTemplates ?? []).filter(
        (t) => t.id !== templateId
      ),
    }));
    setUpdateTargets((prev) =>
      prev.filter((u) => u.template.metadata.id !== templateId)
    );
  };

  const changeFormatterEntry = (
    saved: string,
    change: (entry: AppliedFormatter) => AppliedFormatter | null
  ) => {
    setUserData((prev) => ({
      ...prev,
      appliedFormatters: (prev.appliedFormatters ?? []).flatMap((entry) =>
        entry.saved === saved ? (change(entry) ?? []) : [entry]
      ),
    }));
    setFormatterTargets((prev) => prev.filter((u) => u.entry.saved !== saved));
  };

  const applyFormatterUpdate = async ({ entry, latest }: FormatterUpdate) => {
    const community = communityOf(status);
    if (!community) return;
    try {
      const definition = await communityPayload<FormatterDefinition>(
        community,
        latest.payload
      );
      setUserData((prev) => ({
        ...prev,
        formatter: {
          ...prev.formatter,
          definitions: {
            ...prev.formatter.definitions,
            saved: {
              ...prev.formatter.definitions?.saved,
              [entry.saved]: {
                name: definition.name,
                description: definition.description,
              },
            },
          },
        },
      }));
      changeFormatterEntry(entry.saved, (e) => ({
        ...e,
        version: latest.version,
        dismissedVersion: undefined,
      }));
      toast.success(`Updated "${entry.saved}" to v${latest.version}`);
    } catch {
      toast.error('Could not fetch the update. Try again in a moment.');
    }
  };

  const updateRows: UpdateRow[] = [
    ...updateTargets.map((u): UpdateRow => ({
      key: `template:${u.template.metadata.id}`,
      kind: 'template',
      name: u.template.metadata.name,
      from: u.appliedVersion,
      to: u.template.metadata.version,
      changelog:
        u.newChangelog.length > 0 ? (
          <div className="space-y-3">
            {u.newChangelog.map((entry) => (
              <ChangelogEntryRow key={entry.version} entry={entry} />
            ))}
          </div>
        ) : (
          <TemplateUpdateChangelogSection update={u} />
        ),
      apply: () => {
        updateModal.close();
        openSetup({ template: u.template });
      },
      skip: () =>
        dismissUpdate(u.template.metadata.id, u.template.metadata.version),
      ignore: () => forgetAppliedTemplate(u.template.metadata.id),
    })),
    ...formatterTargets.map((u): UpdateRow => ({
      key: `formatter:${u.entry.saved}`,
      kind: 'formatter',
      name: u.entry.saved,
      from: u.entry.version,
      to: u.latest.version,
      changelog: u.latest.changelog ? (
        <ChangelogEntryRow
          entry={{
            version: u.latest.version,
            date: '',
            content: u.latest.changelog,
          }}
        />
      ) : (
        <p className="text-xs text-gray-500 italic">
          No changelog provided for this update.
        </p>
      ),
      apply: () => void applyFormatterUpdate(u),
      skip: () =>
        changeFormatterEntry(u.entry.saved, (e) => ({
          ...e,
          dismissedVersion: u.latest.version,
        })),
      ignore: () => changeFormatterEntry(u.entry.saved, () => null),
    })),
  ];

  const dismissAllCurrentUpdates = () => {
    const targets = updateTargets;
    const formatters = formatterTargets;
    setUserData((prev) => ({
      ...prev,
      appliedTemplates: (prev.appliedTemplates ?? []).map((t) => {
        const match = targets.find((u) => u.template.metadata.id === t.id);
        return match
          ? { ...t, dismissedVersion: match.template.metadata.version }
          : t;
      }),
      appliedFormatters: (prev.appliedFormatters ?? []).map((entry) => {
        const match = formatters.find((u) => u.entry.saved === entry.saved);
        return match
          ? { ...entry, dismissedVersion: match.latest.version }
          : entry;
      }),
    }));
    updateModal.close();
  };

  const openSetup = (options?: { welcome?: boolean; template?: Template }) => {
    setStartAtWelcome(options?.welcome ?? false);
    setFeaturedTemplateToOpen(options?.template ?? null);
    templatesModal.open();
  };

  return (
    <>
      <div className="flex flex-col gap-5 w-full">
        <AboutHero
          addonName={addonName}
          addonDescription={addonDescription}
          logo={userData.addonLogo || '/logo.png'}
          version={version}
          channel={channel}
          commit={status?.commit}
          onCustomize={customizeModal.open}
          onDonate={donationModal.open}
          isSignedIn={isSignedIn}
          onToggleSession={toggleSession}
        />

        {customHtml && (
          <SettingsCard>
            <div
              className="[&_a]:text-[--brand] [&_a:hover]:underline"
              dangerouslySetInnerHTML={{ __html: customHtml }}
            />
          </SettingsCard>
        )}

        <GetStartedCard
          isSignedIn={isSignedIn}
          hasConfig={hasConfig}
          onStartSetup={() => openSetup({ welcome: true })}
          onContinue={() => setPage('services')}
          onBrowseSetups={() => openSetup()}
          onInstall={() => setPage('stremio')}
          onSignIn={() => openSignIn()}
        />

        <FeaturedSetups
          templates={featuredTemplates}
          totalCount={loader.templates.length}
          loading={loader.loadingTemplates}
          onOpen={(template) => openSetup({ template })}
          onBrowseAll={() => openSetup()}
        />

        <WhatsNew
          version={version}
          baseVersion={status?.version}
          channel={channel}
          releases={releases}
          docsEntries={docsEntries}
          docsLoading={docs.isLoading}
        />

        <Resources
          discordUrl={discordUrl}
          githubUrl={githubUrl}
          onDonate={donationModal.open}
        />

        <div className="flex flex-col items-center gap-0.5 text-xs text-gray-500 pt-2">
          <span>
            © {new Date().getFullYear()} AIOStreams. Developed by Viren070.
          </span>
          <span>
            This beautiful UI would not be possible without{' '}
            <a
              href="https://seanime.rahim.app/"
              target="_blank"
              rel="noopener noreferrer"
              className="text-[--brand] hover:underline"
            >
              Seanime
            </a>
          </span>
        </div>
      </div>

      <DonationModal
        open={donationModal.isOpen}
        onOpenChange={donationModal.toggle}
      />

      <CustomizeModal
        open={customizeModal.isOpen}
        onOpenChange={customizeModal.toggle}
        currentName={addonName}
        currentLogo={userData.addonLogo}
        currentBackground={userData.addonBackground}
        currentDescription={userData.addonDescription}
      />

      <ConfigTemplatesModal
        open={templatesModal.isOpen}
        onOpenChange={(v) => {
          if (v) templatesModal.open();
          else {
            templatesModal.close();
            setFeaturedTemplateToOpen(null);
            setStartAtWelcome(false);
          }
        }}
        deepLinkUrl={deepLinkUrl}
        deepLinkTemplateId={deepLinkTemplateId}
        initialExpandedTemplateId={featuredTemplateToOpen?.metadata.id}
        startAtWelcome={startAtWelcome}
        onStartFresh={() => setPage('services')}
        onSignIn={() => openSignIn()}
      />

      <UpdatesModal
        open={updateModal.isOpen}
        onOpenChange={updateModal.toggle}
        rows={updateRows}
        onDismissAll={dismissAllCurrentUpdates}
      />

      <InstanceUpdatedModal
        tag={version}
        baseVersion={status?.version}
        channel={channel}
        docsEntries={docsEntries}
      />
    </>
  );
}
