import { describe, expect, it } from 'vitest';
import type { PadLike } from '../../../engine/input/gamepad';
import { PAD_RUMBLE, PadRumble } from './pad-rumble';

const pad: PadLike = { connected: true, buttons: [], axes: [] };

function rumbler(padInUse: PadLike | null = pad) {
  const played: Array<{ strong: number; weak: number; seconds: number }> = [];
  const rumble = new PadRumble(PAD_RUMBLE, () => padInUse, (_, strong, weak, seconds) => played.push({ strong, weak, seconds }));
  return { rumble, played };
}

describe('PadRumble', () => {
  it('rumbles harder and longer for a bigger shake', () => {
    const { rumble, played } = rumbler();
    rumble.shake(0.08, 0);
    rumble.shake(0.55, 10);
    const [tick, burst] = played;
    expect(burst!.strong).toBeGreaterThan(tick!.strong);
    expect(burst!.weak).toBeGreaterThan(tick!.weak);
    expect(burst!.seconds).toBeGreaterThan(tick!.seconds);
  });

  it("lets a stronger rumble under way play out, and doesn't restart one for every small hit", () => {
    const { rumble, played } = rumbler();
    rumble.shake(0.5, 0);
    rumble.shake(0.08, 0.05);
    rumble.shake(0.5, 0.05);
    expect(played).toHaveLength(1);
    rumble.shake(0.6, 0.05);
    expect(played).toHaveLength(2);
    rumble.shake(0.08, 1);
    expect(played).toHaveLength(3);
  });

  it('stays still when turned off or while no pad is in use', () => {
    const off = rumbler();
    off.rumble.on = false;
    off.rumble.shake(0.5, 0);
    expect(off.played).toHaveLength(0);
    const noPad = rumbler(null);
    noPad.rumble.shake(0.5, 0);
    expect(noPad.played).toHaveLength(0);
  });
});
