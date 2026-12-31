/**
 * A filled silhouette of each kind of machine, for the HUD's Link slots, drawn in the text's colour on a 24 by 24 grid:
 * the crawler low and wide on its legs, the loader tall and broad with heavy arms, the sentry floating, its gun
 * forward, and the tracker standing tall, its blade raised. A kind without one of its own gets the crawler's.
 */
const SHAPES: Record<string, string> = {
  crawler: 'M6 9h12l2 5H4zM5 15l-3 5h2l3-4zM19 15l3 5h-2l-3-4zM10 15l-1 5h2l1-5zM14 15l1 5h-2l-1-5zM9 6h6v3H9z',
  loader: 'M8 3h8v5H8zM5 9h14v8H5zM2 9h3v9H2zM19 9h3v9h-3zM7 17h4v5H7zM13 17h4v5h-4z',
  sentry: 'M6 8h10l3 4-3 4H6l-2-4zM16 11h6v2h-6zM10 3h2v5h-2zM8 18h6l-1 3h-4z',
  tracker: 'M9 2h5v4H9zM7 7h9v7H7zM4 8h3v6H4zM16 8h3v4h-3zM18 11l4-9h1l-3 10zM8 15h3v7H8zM12 15h3v7h-3z',
};

/** The silhouette of a machine of `kind`, as SVG markup. */
export function machineSilhouette(kind: string): string {
  const shape = SHAPES[kind] ?? SHAPES.crawler;
  return `<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="${shape}"/></svg>`;
}
