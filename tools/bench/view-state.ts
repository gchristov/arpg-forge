import { clamp } from '../../engine/core/math';
import { CLOSENESS_RANGE, PITCH_RANGE, type WorldPoint } from './framing';

/** The light a subject is shown under: the game's own, or a plain neutral one for checking a kit as it comes. */
export type BenchLight = 'game' | 'plain';

/** How fast the bench plays what it shows, its clip and the game's effects alike, against real time. */
export const BENCH_SPEEDS = [1, 0.5, 0.25, 0.1] as const;

/**
 * Everything the bench shows, kept in the page's address so a reload, or a link, comes back to it: the subject, its
 * clip and how far into it, whether it plays and how fast (one of `BENCH_SPEEDS`), how it's turned, the camera, where it looks (from the subject's feet),
 * the light, whether the game's dressing is on, and the game's toggles.
 */
export interface BenchView {
  subject: string;
  clip: string;
  time: number;
  playing: boolean;
  speed: number;
  turn: number;
  pitch: number;
  closeness: number;
  focus: WorldPoint;
  light: BenchLight;
  dressed: boolean;
  toggles: Record<string, number>;
}

const TOGGLE = 'tg.';

/** The view as the part of an address after `#`. */
export function encodeView(view: BenchView): string {
  const params = new URLSearchParams({
    s: view.subject,
    c: view.clip,
    t: round(view.time),
    play: view.playing ? '1' : '0',
    speed: round(view.speed),
    turn: round(view.turn),
    pitch: round(view.pitch),
    z: round(view.closeness),
    f: [view.focus.x, view.focus.y, view.focus.h].map(round).join(','),
    light: view.light,
    dress: view.dressed ? '1' : '0',
  });
  for (const [id, value] of Object.entries(view.toggles)) params.set(TOGGLE + id, round(value));
  return params.toString();
}

/** The view in an address's `#` part, taking from `fallback` whatever it doesn't say or says wrongly. */
export function decodeView(hash: string, fallback: BenchView): BenchView {
  const params = new URLSearchParams(hash.replace(/^#/, ''));
  const number = (key: string, otherwise: number): number => {
    const value = Number(params.get(key) ?? NaN);
    return params.has(key) && Number.isFinite(value) ? value : otherwise;
  };
  const flag = (key: string, otherwise: boolean): boolean => (params.has(key) ? params.get(key) === '1' : otherwise);
  const focus = (params.get('f') ?? '').split(',').map(Number);
  const toggles = { ...fallback.toggles };
  for (const id of Object.keys(toggles)) toggles[id] = number(TOGGLE + id, toggles[id]!);
  const light = params.get('light');
  const speed = number('speed', fallback.speed);
  return {
    subject: params.get('s') ?? fallback.subject,
    clip: params.get('c') ?? fallback.clip,
    time: Math.max(0, number('t', fallback.time)),
    playing: flag('play', fallback.playing),
    speed: BENCH_SPEEDS.some((s) => s === speed) ? speed : fallback.speed,
    turn: number('turn', fallback.turn),
    pitch: clamp(number('pitch', fallback.pitch), ...PITCH_RANGE),
    closeness: clamp(number('z', fallback.closeness), ...CLOSENESS_RANGE),
    focus: focus.length === 3 && focus.every(Number.isFinite) ? { x: focus[0]!, y: focus[1]!, h: focus[2]! } : fallback.focus,
    light: light === 'game' || light === 'plain' ? light : fallback.light,
    dressed: flag('dress', fallback.dressed),
    toggles,
  };
}

const round = (value: number): string => String(Math.round(value * 1000) / 1000);
