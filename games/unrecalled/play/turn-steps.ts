/** Radians an actor's facing must change by in a step to count as turning, rather than settling. */
const TURNING = 0.004;

/**
 * Which standing actors are turning on the spot, for a heavy machine to step its feet round as it turns rather than
 * spin on them. An actor turning keeps counting as turning for `holdSeconds` after its facing last changed, so the
 * steps don't stutter between the rules' steps.
 */
export class TurnSteps {
  private readonly actors = new Map<number, { angle: number; left: number }>();

  constructor(private readonly holdSeconds: number) {}

  /** Whether the actor `id`, facing (`facingX`, `facingY`), is turning, `frameSeconds` after it was last asked. */
  turning(id: number, facingX: number, facingY: number, frameSeconds: number): boolean {
    const angle = Math.atan2(facingY, facingX);
    const actor = this.actors.get(id);
    if (!actor) {
      this.actors.set(id, { angle, left: 0 });
      return false;
    }
    const turned = Math.abs(Math.atan2(Math.sin(angle - actor.angle), Math.cos(angle - actor.angle)));
    actor.angle = angle;
    actor.left = turned > TURNING ? this.holdSeconds : Math.max(0, actor.left - frameSeconds);
    return actor.left > 0;
  }

  /** Whether the actor `id` was turning when last asked. */
  wasTurning(id: number): boolean {
    return (this.actors.get(id)?.left ?? 0) > 0;
  }
}

/**
 * Whether a machine should step its feet round as it turns on the spot: a heavy one (`turnPace` in its look), standing,
 * alive and turning, and not winding up or swinging a blow, which its attack clip shows instead; stepping then would cut
 * the blow's clip short, so it would land without a swing to be seen.
 */
export function stepsRound(
  look: { turnPace?: number },
  actor: { dead?: boolean; moving: boolean; swing?: number; windUp?: number },
  turning: () => boolean,
): boolean {
  if (look.turnPace === undefined || actor.dead || actor.moving) return false;
  if ((actor.windUp ?? -1) >= 0 || (actor.swing ?? -1) >= 0) return false;
  return turning();
}
