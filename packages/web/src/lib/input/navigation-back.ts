/** The current page on the navigation, or a reachable fallback only when
 * the shell knows the current page was explicitly hidden by the user. */
export function navigationBackEntry(
  nav: HTMLElement,
  canFocus: (el: HTMLElement) => boolean
): HTMLElement | undefined {
  // Narrow windows and overflow menus hide some navigation entries.
  const current = [
    ...nav.querySelectorAll<HTMLElement>('[aria-current=page]'),
  ].find((el) => el.getClientRects().length);
  if (current || !nav.closest('[data-nav-back-fallback]')) return current;
  const reachable = [
    ...nav.querySelectorAll<HTMLElement>('[data-ui=nav-item]'),
  ].filter((el) => canFocus(el));
  // Home might itself be in the top-tab overflow or outside a closed corner
  // menu. Use the first reachable entry then, rather than a hidden button.
  return reachable.find((el) => el.dataset.name === 'home') ?? reachable[0];
}
