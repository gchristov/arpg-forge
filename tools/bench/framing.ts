import { clamp } from '../../engine/core/math';
import { framing, screenZoom } from '../../engine/render/camera-angle';
import { TILE_PIXELS } from '../../engine/render/camera-lens';
import type { CameraLook } from '../../engine/render/look';
import type { BodyPart } from './config';

/** A point in the world: `x` and `y` along the ground, `h` up, in tiles. */
export interface WorldPoint {
  x: number;
  y: number;
  h: number;
}

/**
 * The game's camera always looks down the map's diagonal, from +x and +y, so the bench turns the subject rather than
 * the camera: as the game shows it, lit as it is when it faces that way. A turn of 0 faces the camera.
 */
export const QUICK_TURNS = { front: 0, threeQuarter: Math.PI / 4, side: Math.PI / 2, back: Math.PI } as const;
export type QuickTurn = keyof typeof QUICK_TURNS;

/** How steeply the bench lets the camera look down, in degrees: never from below the floor, nor straight down. */
export const PITCH_RANGE: readonly [number, number] = [5, 89];
/** How far the bench lets the camera zoom, against a tile 64 pixels wide on a typical screen. */
export const CLOSENESS_RANGE: readonly [number, number] = [0.3, 40];

/** Which way along the ground a subject turned `turn` radians from facing the camera faces. */
export function facingFor(turn: number): { x: number; y: number } {
  const angle = Math.PI / 4 + turn;
  return { x: Math.sin(angle), y: Math.cos(angle) };
}

/**
 * The point on the ground the camera looks at, so that `point` is in the middle of the screen: where the line from the
 * camera through it meets the ground, the camera looking down `pitch` degrees.
 */
export function groundTargetFor(point: WorldPoint, pitch: number): { x: number; y: number } {
  const elevation = (clamp(pitch, ...PITCH_RANGE) * Math.PI) / 180;
  const along = point.h / Math.tan(elevation) / Math.SQRT2;
  return { x: point.x - along, y: point.y - along };
}

/** The closeness that shows `span` tiles across `share` of the screen's shorter side, under this camera. */
export function closenessToShow(span: number, width: number, height: number, camera: CameraLook, share = 0.8): number {
  const pixelsPerTile = (share * Math.min(width, height)) / Math.max(span, 0.01);
  return clamp((pixelsPerTile * Math.SQRT2) / (TILE_PIXELS * zoomAtOne(camera, width, height)), ...CLOSENESS_RANGE);
}

/** With perspective, the camera stands at least this many tiles from what it's on, clear of the lens's near plane. */
const NEAREST = 0.7;

/**
 * The closeness to give the engine's camera, which zooms where it looks on the ground, so that the bench's `closeness`
 * holds at its focus `height` tiles up instead, nearer the camera along its line of sight. Without perspective
 * they're the same; with it, what's nearer is drawn larger, so the camera is drawn back to match, and never nearer the
 * focus than `NEAREST`.
 */
export function groundCloseness(closeness: number, height: number, camera: CameraLook, width: number, screenHeight: number): number {
  const { fieldOfView } = framing(camera, width, screenHeight);
  if (fieldOfView <= 0) return closeness;
  const zoom = zoomAtOne(camera, width, screenHeight);
  // The camera stands `reach / pixels per tile` back from what it frames at that many pixels to a tile.
  const reach = screenHeight / 2 / Math.tan((fieldOfView * Math.PI) / 360);
  const atFocus = Math.min(pixelsPerTile(closeness, camera, width, screenHeight), reach / NEAREST);
  const along = height / Math.sin((clamp(camera.pitch, ...PITCH_RANGE) * Math.PI) / 180);
  const onGround = reach / (reach / atFocus + along);
  return (onGround * Math.SQRT2) / (TILE_PIXELS * zoom);
}

/** Screen pixels to a tile at a closeness of `closeness`, without perspective, or where the bench's focus is with it. */
export function pixelsPerTile(closeness: number, camera: CameraLook, width: number, height: number): number {
  return (TILE_PIXELS * zoomAtOne(camera, width, height) * closeness) / Math.SQRT2;
}

/** How much the camera zooms at a closeness of 1 on a screen of this size, held either way. */
function zoomAtOne(camera: CameraLook, width: number, height: number): number {
  return screenZoom({ ...camera, closeness: 1, portrait: undefined }, width, height);
}

/**
 * `focus` moved so what's shown follows a drag of (`dx`, `dy`) screen pixels, the camera looking down `pitch` degrees
 * with `pixelsPerTile` pixels to a tile where it looks.
 */
export function panned(focus: WorldPoint, dx: number, dy: number, pitch: number, pixelsPerTile: number): WorldPoint {
  const elevation = (pitch * Math.PI) / 180;
  const right = dx / pixelsPerTile;
  const up = -dy / pixelsPerTile;
  // Across the screen is along (1, -1) on the ground; up it leans back from the camera as it rises.
  const back = (Math.sin(elevation) * up) / Math.SQRT2;
  return {
    x: focus.x - right / Math.SQRT2 + back,
    y: focus.y + right / Math.SQRT2 + back,
    h: focus.h - Math.cos(elevation) * up,
  };
}

/** Where on a subject `height` tiles tall a close-up looks without bones to go by, and how much of it it shows. */
const BODY_PARTS: Record<BodyPart, { at: number; span: number }> = {
  feet: { at: 0.06, span: 0.4 },
  hands: { at: 0.5, span: 0.55 },
  // Room for the hand raised to the shoulder and thrust out, as in a cast.
  leftArm: { at: 0.62, span: 0.9 },
  head: { at: 0.9, span: 0.35 },
};

/** Bone names most rigs use for each close-up. */
export const USUAL_BONES: Record<BodyPart, readonly string[]> = {
  feet: ['foot_l', 'foot_r'],
  hands: ['hand_l', 'hand_r'],
  leftArm: ['upperarm_l', 'hand_l'],
  head: ['head'],
};

/**
 * Where a close-up of `part` looks, from the subject's feet, and how many tiles it shows: the middle of the bones
 * found (relative to the feet), with room round them, or a share of `height` when none are.
 */
export function closeUp(part: BodyPart, height: number, bones: readonly WorldPoint[]): { focus: WorldPoint; span: number } {
  const { at, span } = BODY_PARTS[part];
  if (bones.length === 0) return { focus: { x: 0, y: 0, h: height * at }, span: height * span };
  const middle = {
    x: bones.reduce((sum, b) => sum + b.x, 0) / bones.length,
    y: bones.reduce((sum, b) => sum + b.y, 0) / bones.length,
    h: bones.reduce((sum, b) => sum + b.h, 0) / bones.length,
  };
  const apart = Math.max(...bones.map((b) => Math.hypot(b.x - middle.x, b.y - middle.y, b.h - middle.h)));
  return { focus: middle, span: Math.max(height * span, apart * 2 * 1.4) };
}
