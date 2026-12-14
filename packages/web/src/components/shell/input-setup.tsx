import React from 'react';
import { t } from '@lingui/core/macro';
import { Trans } from '@lingui/react/macro';
import type { AnyRouter } from '@tanstack/react-router';
import { Button } from '@aiostreams/ui/button';
import { Modal } from '@aiostreams/ui/modal';
import { currentHost } from '@/lib/hosts';
import { closeApp } from '@/lib/hosts/shell/desktop';
import {
  actionText,
  activate,
  focusDialog,
  groupActions,
  groupLabel,
  isTextField,
  keysOf,
  move,
  moveTo,
  navigationBack,
  onAction,
  openMenu,
  returnFocus,
  scrollStep,
  startGamepads,
  startInput,
  startSubmitButtons,
  useDialogStart,
  useRestoreFocus,
  usingGamepad,
  type ActionGroup,
  type Direction,
} from '@/lib/input';
import { navigate, to } from '@/lib/paths';
import { settings, useSetting } from '@/lib/settings';
import { KeyCaps } from '@/components/key-caps';

/** Back where no page takes it: out of full screen on Esc, into navigation, out of a field, a page back, or quit prompt on desktop Home. */
function back(
  router: AnyRouter,
  input: string,
  confirmQuit: () => void
): boolean {
  const host = currentHost();
  // On desktop, Escape leaves full screen before jumping to navigation.
  if (host.name === 'desktop' && input === 'Escape' && host.back?.(input))
    return true;
  if (toNavigation()) return true;
  const el = document.activeElement;
  if (isTextField(el)) {
    el.blur();
    return true;
  }
  if (host.back?.(input)) return true;
  const atRoot =
    router.state.location.pathname === '/' || !router.history.canGoBack();
  if (
    host.name === 'desktop' &&
    atRoot &&
    (input.startsWith('Gamepad') || input === 'Back' || usingGamepad())
  ) {
    confirmQuit();
    return true;
  }
  if (router.history.canGoBack()) router.history.back();
  else if (host.exit) host.exit();
  else return false;
  return true;
}

function toNavigation(): boolean {
  const back = navigationBack();
  if (back) moveTo(back.entry, back.dir);
  return !!back;
}

/**
 * A TV's web view moves focus by its own rules on an arrow the page leaves, so
 * a TV keeps them all, scrolling a step where nothing lies that way. Gamepad
 * arrows are synthetic events that never trigger native browser scrolling, so
 * they scroll a step here on desktop too.
 */
function step(dir: Direction): boolean {
  if (move(dir)) return true;
  if (!currentHost().tv && !usingGamepad()) return false;
  if (dir === 'up' || dir === 'down') scrollStep(dir);
  return true;
}

/** Keys, the wheel and gamepads, and what they do on every screen. */
export function InputSetup({ router }: { router: AnyRouter }) {
  const [help, setHelp] = React.useState(false);
  const [quit, setQuit] = React.useState(false);
  React.useEffect(() => {
    const fallback = { fallback: true };
    const stops = [
      startInput(),
      startGamepads(),
      startSubmitButtons(),
      returnFocus(router),
      onAction('nav.up', () => step('up'), fallback),
      onAction('nav.down', () => step('down'), fallback),
      onAction('nav.left', () => step('left'), fallback),
      onAction('nav.right', () => step('right'), fallback),
      onAction('nav.select', () => activate(), fallback),
      onAction('nav.menu', openMenu, fallback),
      onAction(
        'back',
        (input) => back(router, input, () => setQuit(true)),
        fallback
      ),
      onAction('help', () => setHelp(true), fallback),
    ];
    return () => stops.forEach((stop) => stop());
  }, [router]);
  return (
    <>
      <ShortcutsHelp open={help} onOpenChange={setHelp} />
      <QuitConfirm open={quit} onOpenChange={setQuit} />
    </>
  );
}

function QuitConfirm({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange(open: boolean): void;
}) {
  const body = React.useRef<HTMLDivElement>(null);
  const restore = useRestoreFocus(open);
  useDialogStart(body, open);
  return (
    <Modal
      open={open}
      onOpenChange={onOpenChange}
      onOpenAutoFocus={focusDialog}
      onCloseAutoFocus={restore}
      title={t`Quit AIOStreams?`}
      description={t`Are you sure you want to close the app?`}
      contentClass="max-w-sm"
      footer={
        <div ref={body} className="flex w-full justify-end gap-2">
          <Button
            intent="gray-outline"
            rounded
            onClick={() => onOpenChange(false)}
          >
            <Trans>Cancel</Trans>
          </Button>
          <Button
            data-nav-start
            intent="alert"
            rounded
            onClick={() => {
              onOpenChange(false);
              closeApp();
            }}
          >
            <Trans>Quit</Trans>
          </Button>
        </div>
      }
    />
  );
}

const GROUPS: ActionGroup[] = [
  'general',
  'navigation',
  'player',
  'live',
  'sync',
];

function ShortcutsHelp({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange(open: boolean): void;
}) {
  const [overrides] = useSetting(settings.controls.shortcuts);
  return (
    <Modal
      open={open}
      onOpenChange={onOpenChange}
      title={t`Keyboard shortcuts`}
      description={t`A remote's or gamepad's buttons work too.`}
      contentClass="max-w-2xl"
    >
      <div
        data-ui="shortcuts-help"
        className="-mx-1 max-h-[65vh] space-y-6 overflow-y-auto px-1"
      >
        {GROUPS.map((group) => {
          const ids = groupActions(group, currentHost());
          if (!ids.length) return null;
          return (
            <section key={group} data-name={group}>
              <h3 className="mb-1 text-sm font-semibold text-[--muted]">
                {groupLabel(group)}
              </h3>
              {ids.map((id) => {
                const { label, help, summary } = actionText(id);
                const bound = keysOf(id, overrides);
                if (!bound.length) return null;
                const keys = summary ? [summary] : bound;
                return (
                  <div
                    key={id}
                    className="flex items-center justify-between gap-4 border-b border-white/5 py-1.5 last:border-0"
                  >
                    <span className="text-sm">
                      {label}
                      {help && (
                        <span className="block text-xs text-[--muted]">
                          {help}
                        </span>
                      )}
                    </span>
                    <span className="flex flex-wrap justify-end gap-1.5">
                      {keys.map((key) => (
                        <KeyCaps key={key} input={key} />
                      ))}
                    </span>
                  </div>
                );
              })}
            </section>
          );
        })}
      </div>
      <div className="flex justify-end">
        <Button
          intent="gray-outline"
          size="sm"
          rounded
          onClick={() => {
            onOpenChange(false);
            navigate(to.settings('shortcuts'));
          }}
        >
          <Trans>Change shortcuts</Trans>
        </Button>
      </div>
    </Modal>
  );
}
