/** `share` moved a frame of `frameSeconds` towards `target`, at a pace that goes from 0 to 1 in `seconds`. */
export function easeTowards(share: number, target: number, frameSeconds: number, seconds: number): number {
  if (seconds <= 0) return target;
  const step = frameSeconds / seconds;
  return share < target ? Math.min(target, share + step) : Math.max(target, share - step);
}
