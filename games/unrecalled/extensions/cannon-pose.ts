import type { ArmPoint } from '../effects/fist-glow';

/**
 * Where the EMP cannon sits on U-7's shoulder, in tiles from the shoulder's joint: `lift` above it, `inward` towards
 * the other shoulder, and its breech `back` behind it, so the barrel lies along the top of the shoulder.
 */
export interface CannonMount {
  lift: number;
  inward: number;
  back: number;
}

/** Where the cannon's breech is, and the way along the ground it points, a unit vector. */
export interface CannonPose extends ArmPoint {
  dirX: number;
  dirY: number;
}

/**
 * The cannon on the shoulder whose joint is at `shoulder`, the other shoulder's at `other`: pointing the way U-7's
 * shoulders face, square to the line between them, on the side U-7 faces (`facingX`, `facingY`), or straight along its
 * facing when its shoulders give no line. Writes into `out`.
 */
export function cannonOnShoulder(
  shoulder: ArmPoint, other: ArmPoint, facingX: number, facingY: number, mount: CannonMount, out: CannonPose,
): CannonPose {
  const acrossX = other.x - shoulder.x;
  const acrossY = other.y - shoulder.y;
  const across = Math.hypot(acrossX, acrossY);
  let dirX = facingX;
  let dirY = facingY;
  if (across > 1e-6) {
    dirX = -acrossY / across;
    dirY = acrossX / across;
    if (dirX * facingX + dirY * facingY < 0) {
      dirX = -dirX;
      dirY = -dirY;
    }
  }
  const length = Math.hypot(dirX, dirY) || 1;
  out.dirX = dirX / length;
  out.dirY = dirY / length;
  const inX = across > 1e-6 ? acrossX / across : 0;
  const inY = across > 1e-6 ? acrossY / across : 0;
  out.x = shoulder.x + inX * mount.inward - out.dirX * mount.back;
  out.y = shoulder.y + inY * mount.inward - out.dirY * mount.back;
  out.h = shoulder.h + mount.lift;
  return out;
}
