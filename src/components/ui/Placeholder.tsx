/** Small tag used wherever content is a placeholder awaiting real Marina FC information. */
export function PlaceholderTag({ children = 'Placeholder' }: { children?: string }) {
  return (
    <span className="ml-2 inline-block rounded border border-dashed border-white/25 px-1.5 py-0.5 align-middle font-display text-[0.65rem] font-semibold uppercase tracking-widest text-mist">
      {children}
    </span>
  )
}
