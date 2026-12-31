import React from 'react';
import { t } from '@lingui/core/macro';
import { Trans } from '@lingui/react/macro';
import { toast } from '@/lib/toast';
import { ColorInput } from '@aiostreams/ui/color-input';
import { Textarea } from '@aiostreams/ui/textarea';
import {
  DEFAULT_ACCENT,
  DEFAULT_BACKGROUND,
  THEME_PRESETS,
} from '@aiostreams/ui/utils/palette';
import { Button } from '@aiostreams/ui/button';
import { Switch } from '@/components/switch';
import { Select } from '@aiostreams/ui/select';
import { Combobox } from '@aiostreams/ui/combobox';
import { cn } from '@aiostreams/ui/core/styling';
import { tvLayout } from '@/lib/device';
import {
  settings,
  useSetting,
  CUSTOM_CSS_OFF,
  MAX_CUSTOM_CSS,
  type ArtPage,
  type GlassSurface,
} from '@/lib/settings';
import { currentHost } from '@/lib/hosts';
import { canRefract } from '@/components/shell/glass-surface';
import { useServerInfo } from '@/lib/jellyfin/server-info';
import { focusOn, keyboardFocus } from '@/lib/input';
import { SettingsCard } from './_components/settings-card';
import { CssItems } from './_components/css-items';
import { Anchor } from '@/components/anchor';
import { DOCS_URL } from './_components/common';

const KEEP_CSS_MS = 15_000;

const CSS_DOCS_URL = `${DOCS_URL}/reference/web-app-css`;

/** The presets' names, which the shared palette keeps in English. */
const presetName = (name: string) =>
  ({
    Default: t`Default`,
    Midnight: t`Midnight`,
    'Deep purple': t`Deep purple`,
    Desert: t`Desert`,
    Pink: t`Pink`,
    Sun: t`Sun`,
    Crimson: t`Crimson`,
    Rainforest: t`Rainforest`,
    Ocean: t`Ocean`,
  })[name] ?? name;

function cssHelp(): React.ReactNode {
  if (currentHost().app?.system === 'tvos')
    return CUSTOM_CSS_OFF
      ? t`Off for now. Fix or clear it here, then hold Play/Pause on the remote to reload with it.`
      : t`Applied on top of the theme. If it ever hides the page, hold Play/Pause on the remote to reload without it.`;
  if (CUSTOM_CSS_OFF)
    return (
      <Trans>
        Off for this visit, since the address ends in <code>?safe</code>. Fix or
        clear it here, then open the app without it.
      </Trans>
    );
  return (
    <Trans>
      Applied on top of the theme. Parts of the app carry a <code>data-ui</code>{' '}
      attribute to style them by, such as{' '}
      <code>[data-ui=&quot;progress-bar&quot;]</code>. If it ever hides the
      page, add <code>?safe</code> to the address to turn it off. See the{' '}
      <Anchor
        href={CSS_DOCS_URL}
        target="_blank"
        rel="noreferrer"
        className="text-[--brand] hover:underline"
      >
        guide
      </Anchor>{' '}
      for every selector and examples.
    </Trans>
  );
}

export function ThemeSection() {
  const [colors, setColors] = useSetting(settings.theme.colors);
  const [css, setCss] = useSetting(settings.theme.customCss);
  const [serverCss, setServerCss] = useSetting(settings.theme.serverCss);
  const [artBackground, setArtBackground] = useSetting(
    settings.theme.artBackground
  );
  const [artGlass, setArtGlass] = useSetting(settings.theme.artGlass);
  const [surface, setSurface] = useSetting(settings.theme.glassSurface);
  const server = useServerInfo();
  const [draft, setDraft] = React.useState(css);
  const accent = colors.accent ?? DEFAULT_ACCENT;
  const background = colors.background ?? DEFAULT_BACKGROUND;
  // The default colours are stored as nothing, so a later default change applies.
  const pick = (next: { accent: string; background: string }) =>
    setColors({
      accent: next.accent === DEFAULT_ACCENT ? undefined : next.accent,
      background:
        next.background === DEFAULT_BACKGROUND ? undefined : next.background,
    });
  // Undone unless kept, so CSS that hides the page can't lock anyone out.
  const pending = React.useRef<
    { id: string | number; previous: string } | undefined
  >(undefined);
  const apply = () => {
    const previous = pending.current?.previous ?? css;
    if (pending.current) toast.dismiss(pending.current.id);
    setCss(draft);
    // Arrows can't reach a toast, so applying from keys focuses Keep.
    const byKeys = !!keyboardFocus();
    const id = toast(t`Custom CSS applied`, {
      description: t`It will be undone unless you keep it.`,
      duration: KEEP_CSS_MS,
      // sonner styles its buttons by data-button.
      action: (
        <button
          type="button"
          data-button
          data-action
          ref={(el) => {
            if (el && byKeys) focusOn(el);
          }}
          onClick={() => toast.dismiss(id)}
        >
          {t`Keep`}
        </button>
      ),
      onDismiss: () => {
        if (pending.current?.id === id) pending.current = undefined;
      },
      onAutoClose: () => {
        pending.current = undefined;
        setCss(previous);
        toast(t`Custom CSS undone`);
      },
    });
    pending.current = { id, previous };
  };
  return (
    <>
      <SettingsCard name="colours" title={t`Colours`} holds="profile">
        <div className="space-y-2">
          <p className="text-sm font-semibold">
            <Trans>Presets</Trans>
          </p>
          <div className="flex flex-wrap gap-2">
            {THEME_PRESETS.map((preset) => {
              const selected =
                preset.accent === accent && preset.background === background;
              return (
                <button
                  key={preset.name}
                  type="button"
                  data-ui="theme-preset"
                  aria-pressed={selected}
                  onClick={() => pick(preset)}
                  className={cn(
                    'flex items-center gap-2 rounded-full border py-1 ps-1 pe-3 text-sm transition-colors hover:bg-white/5',
                    selected
                      ? 'border-[--brand] ring-1 ring-[--brand]'
                      : 'border-white/10'
                  )}
                >
                  <span
                    className="flex size-6 items-center justify-center rounded-full ring-1 ring-white/15"
                    style={{ backgroundColor: preset.background }}
                  >
                    <span
                      className="size-3 rounded-full"
                      style={{ backgroundColor: preset.accent }}
                    />
                  </span>
                  {presetName(preset.name)}
                </button>
              );
            })}
          </div>
        </div>
        <ColorInput
          picker={!tvLayout()}
          swatches={THEME_PRESETS.map((p) => ({
            value: p.accent,
            name: presetName(p.name),
          }))}
          label={t`Accent`}
          help={t`Buttons, progress bars and highlights.`}
          value={accent}
          onValueChange={(value) => pick({ accent: value, background })}
        />
        <ColorInput
          picker={!tvLayout()}
          swatches={THEME_PRESETS.map((p) => ({
            value: p.background,
            name: presetName(p.name),
          }))}
          label={t`Background`}
          help={t`Pages and panels take their shades from it. Dark colours read best.`}
          value={background}
          onValueChange={(value) => pick({ accent, background: value })}
        />
        <Combobox
          multiple
          label={t`Background from artwork`}
          help={t`The artwork of the title you're on, blurred and darkened, behind these pages. The version list shows it with title pages.`}
          placeholder={t`Nowhere`}
          emptyMessage={t`Nothing matches.`}
          options={[
            { value: 'item', label: t`Title pages` },
            { value: 'browse', label: t`Home, search and catalogs` },
            { value: 'other', label: t`Other pages, such as settings` },
          ].map((o) => ({ ...o, textValue: o.label }))}
          value={artBackground}
          onValueChange={(value) => setArtBackground(value as ArtPage[])}
        />
      </SettingsCard>
      <SettingsCard name="glass" title={t`Glass`} holds="device">
        <Select
          label={t`Glass surface`}
          help={t`What the navigation, and glass panels over the artwork, sit on: the app's own colour, or glass that shows the page through it. Liquid glass also bends what's behind the navigation's edges, which costs more on a slow device.`}
          options={[
            { value: 'solid', label: t`Solid` },
            { value: 'frosted', label: t`Frosted glass` },
            ...(canRefract
              ? [{ value: 'liquid', label: t`Liquid glass` }]
              : []),
          ]}
          value={surface === 'liquid' && !canRefract ? 'frosted' : surface}
          onValueChange={(value) => setSurface(value as GlassSurface)}
        />
        {artBackground.length > 0 && surface !== 'solid' && (
          <Switch
            side="right"
            label={t`Glass panels`}
            help={t`Menus, lists, fields and cards over the artwork sit on the glass surface instead of its colour. Slower devices can feel the extra drawing.`}
            value={artGlass}
            onValueChange={setArtGlass}
          />
        )}
      </SettingsCard>
      <SettingsCard name="css" title="CSS" holds="profile">
        {server.css && (
          <Switch
            side="right"
            label={t`Use this server's CSS`}
            help={t`This server styles the app for everyone. Your own CSS applies on top of it.`}
            value={serverCss}
            onValueChange={setServerCss}
          />
        )}
        <CssItems />
        <Textarea
          data-ui="custom-css-editor"
          label={t`Custom CSS`}
          help={cssHelp()}
          value={draft}
          onValueChange={setDraft}
          maxLength={MAX_CUSTOM_CSS}
          spellCheck={false}
          placeholder={
            // eslint-disable-next-line lingui/no-unlocalized-strings -- CSS
            '[data-ui="progress-bar-fill"] {\n  background: hotpink;\n}'
          }
          className="min-h-60 font-mono text-xs"
        />
        <div className="flex flex-wrap gap-2">
          <Button
            size="sm"
            intent="white"
            className="rounded-full max-sm:w-full"
            disabled={draft.trim() === css.trim()}
            onClick={apply}
          >
            <Trans>Apply CSS</Trans>
          </Button>
          {(colors.accent || colors.background || css) && (
            <Button
              size="sm"
              intent="gray-outline"
              className="rounded-full max-sm:w-full"
              onClick={() => {
                setColors({});
                setCss('');
                setDraft('');
              }}
            >
              <Trans>Reset theme</Trans>
            </Button>
          )}
        </div>
      </SettingsCard>
    </>
  );
}
