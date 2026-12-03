import { BiSearch } from 'react-icons/bi';

export function CommandPaletteButton({
  label,
  onOpen,
}: {
  label: string;
  onOpen: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onOpen}
      aria-label={label}
      className="flex h-9 flex-1 items-center gap-2 truncate rounded-lg border border-[--border] bg-white/[0.03] px-3 text-sm text-[--muted] transition-colors hover:bg-[--subtle] hover:text-[--foreground]"
    >
      <BiSearch className="text-base shrink-0" />
      <span className="flex-1 text-left">{label}…</span>
    </button>
  );
}
