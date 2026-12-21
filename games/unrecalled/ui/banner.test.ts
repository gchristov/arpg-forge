import { describe, expect, it } from 'vitest';
import { Banner, type BannerElements } from './banner';

/** Stand-ins for the banner's page elements, enough to tell whether it shows. */
function elements() {
  const classes = new Set<string>();
  const root = { classList: { add: (c: string) => classes.add(c), remove: (c: string) => classes.delete(c) } };
  const el = { root, title: { textContent: '' }, subtitle: { textContent: '' } } as unknown as BannerElements;
  return { el, showing: () => classes.has('show') };
}

describe('the banner', () => {
  it('is taken down by the one it was shown for', () => {
    const { el, showing } = elements();
    const banner = new Banner(el);
    banner.show('Rest', 'Next wave in 3', Infinity, 'rest');
    banner.hideIfShowing('rest');
    expect(showing()).toBe(false);
  });

  it('stays when one shown since replaced it', () => {
    const { el, showing } = elements();
    const banner = new Banner(el);
    banner.show('Rest', 'Next wave in 3', Infinity, 'rest');
    banner.show('Wave 2', '', Infinity);
    banner.hideIfShowing('rest');
    expect(showing()).toBe(true);
  });
});
