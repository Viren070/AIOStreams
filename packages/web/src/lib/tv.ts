import { tvLayout } from './device';
import { currentHost } from './hosts';
import { isTextField } from './input/focus';

/**
 * The TV layout lays the page out at 1280 x 720 whatever the screen's
 * resolution, a size read from across a room, which also gives it the wide
 * layout.
 */
export function setupTv(): void {
  if (tvLayout()) {
    document.documentElement.dataset.tv = '';
    document
      .querySelector('meta[name="viewport"]')
      ?.setAttribute('content', 'width=1280, viewport-fit=cover');
  }
  const host = currentHost();
  if (host.tv && host.focusOpensKeyboard)
    keyboardOnSelect(host.name === 'webos');
}

/** The webOS browser opens its keyboard on focus. The native renderer handles Select itself. */
export function webosKeyboardOnSelect(): boolean {
  const host = currentHost();
  return host.name === 'webos' && !!host.tv && !!host.focusOpensKeyboard;
}

type Field = HTMLInputElement | HTMLTextAreaElement;

const asField = (target: EventTarget | null): Field | null =>
  (target instanceof HTMLInputElement ||
    target instanceof HTMLTextAreaElement) &&
  isTextField(target)
    ? target
    : null;

const highlighted = (field: Field) =>
  !!document
    .getElementById(field.getAttribute('aria-controls') ?? '')
    ?.querySelector('[aria-selected="true"]');

/**
 * Android TV needs a read-only field to receive Select before opening its keyboard.
 * In the webOS browser only Search and Browse filters wait for Select or a pointer
 * press, so moving focus alone leaves the remote available.
 */
function keyboardOnSelect(webos: boolean): void {
  const waiting = new WeakSet<Field>();
  const managed = (field: Field | null): field is Field =>
    !!field &&
    (!webos || !!field.closest('[data-ui=search-input], [data-webos-filter]'));
  let editing: Field | null = null;
  let opening: Field | null = null;
  let typingKey: string | null = null;
  const stopEditing = () => {
    editing = null;
    typingKey = null;
  };
  const hold = (field: Field) => {
    field.readOnly = true;
    waiting.add(field);
  };
  const release = (field: Field) => {
    if (!waiting.delete(field)) return;
    field.readOnly = false;
  };
  document.addEventListener('focusin', (e) => {
    const field = asField(e.target);
    if (
      !managed(field) ||
      field === opening ||
      field === editing ||
      (!webos && field.readOnly)
    )
      return;
    hold(field);
  });
  document.addEventListener(
    'keydown',
    (e) => {
      const field = asField(e.target);
      if (!managed(field)) return;
      // A USB key can hide the system keyboard before or after this event.
      // Unlock before the browser inserts or deletes text in either order.
      if (
        webos &&
        e.isTrusted &&
        e.code &&
        (e.key.length === 1 || e.key === 'Backspace' || e.key === 'Delete') &&
        !e.metaKey &&
        ((!e.ctrlKey && !e.altKey) || e.getModifierState('AltGraph'))
      ) {
        typingKey = e.code;
        release(field);
        editing = field;
        return;
      }
      // Moving through an open list's options leaves Select to pick one.
      if (
        (e.key === 'ArrowDown' || e.key === 'ArrowUp') &&
        field.getAttribute('aria-expanded') === 'true'
      ) {
        stopEditing();
        if (!field.readOnly) hold(field);
      }
      if (e.key !== 'Enter') return;
      // In an open list's filter, Enter picks the highlighted option; with none, it types.
      if (field.getAttribute('aria-expanded') === 'true' && highlighted(field))
        return;
      if (!waiting.has(field)) {
        if (webos) return;
        // The keyboard's own Enter puts it away, leaving the field read-only.
        if (field instanceof HTMLInputElement) {
          field.blur();
          field.focus();
        }
        return;
      }
      release(field);
      if (webos) {
        // Let this native Select open the keyboard on the now-editable field.
        editing = field;
        e.stopPropagation();
        return;
      }
      e.preventDefault();
      e.stopPropagation();
      // Focus again on an editable field opens the keyboard.
      opening = field;
      field.blur();
      field.focus();
      opening = null;
    },
    true
  );
  document.addEventListener('focusout', (e) => {
    const field = asField(e.target);
    if (!field) return;
    if (webos && managed(field)) hold(field);
    else release(field);
    if (editing === field) stopEditing();
  });
  if (webos) {
    document.addEventListener(
      'keyup',
      (e) => {
        if (e.code === typingKey) typingKey = null;
      },
      true
    );
    document.addEventListener(
      'pointerdown',
      (e) => {
        const field = asField(e.target);
        if (!managed(field)) return;
        release(field);
        field.readOnly = false;
        editing = field;
      },
      true
    );
    document.addEventListener(
      'keyboardStateChange',
      (e) => {
        const field = asField(document.activeElement);
        if (!managed(field) || field !== editing) return;
        const visible = (e as CustomEvent<{ visibility: boolean }>).detail
          ?.visibility;
        // Voice input hides the keyboard, then shows its own UI. Only
        // resume editing if focus stayed on the field the user activated.
        if (visible === true) release(field);
        else if (visible === false && !typingKey) hold(field);
      },
      true
    );
  }
}
