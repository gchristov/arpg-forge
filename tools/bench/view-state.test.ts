import { describe, expect, it } from 'vitest';
import { pinchStep } from './gestures';
import { decodeView, encodeView, type BenchView } from './view-state';

const VIEW: BenchView = {
  subject: 'U-7', clip: 'Punch', time: 0.216, playing: false, speed: 0.25, turn: 0.785, pitch: 25, closeness: 6,
  focus: { x: 0, y: 0, h: 0.62 }, light: 'plain', dressed: false, toggles: { plating: 1, wear: 0.4 },
};

describe('the bench view in the address', () => {
  it('comes back as it was', () => {
    expect(decodeView(`#${encodeView(VIEW)}`, { ...VIEW, subject: 'Crawler', toggles: { plating: 0, wear: 0 } })).toEqual(VIEW);
  });

  it('takes what an address leaves out or gets wrong from the fallback, and keeps the camera in range', () => {
    const view = decodeView('#s=Loader&speed=3&pitch=200&light=dusk&f=1,2&tg.wear=x&tg.unknown=1', VIEW);
    expect(view).toEqual({ ...VIEW, subject: 'Loader', pitch: 89 });
  });
});

describe('a pinch', () => {
  it('zooms by how much further apart the fingers are and pans by how far their middle moved', () => {
    const step = pinchStep([{ x: 0, y: 0 }, { x: 100, y: 0 }], [{ x: 10, y: 5 }, { x: 210, y: 5 }]);
    expect(step).toEqual({ scale: 2, dx: 60, dy: 5 });
  });
});
