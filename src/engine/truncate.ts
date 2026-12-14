import type { Episode } from './types';

/**
 * The first `steps` steps of an episode: what was recorded when the episode ended there. Ids stay
 * the same, so a hypothesis that would have been born later is kept and never comes alive.
 */
export function truncate(ep: Episode, steps: number): Episode {
  if (steps >= ep.steps) return ep;
  const width = steps + 1;
  const evidence = new Float32Array(ep.count * width);
  for (let h = 0; h < ep.count; h++) {
    evidence.set(ep.evidence.subarray(h * ep.width, h * ep.width + width), h * width);
  }
  const aliveByObject = new Int32Array(ep.objects.length * width);
  for (let o = 0; o < ep.objects.length; o++) {
    aliveByObject.set(ep.aliveByObject.subarray(o * ep.width, o * ep.width + width), o * width);
  }
  return {
    ...ep,
    steps,
    width,
    evidence,
    aliveByObject,
    death: ep.death.map((d) => (d > steps ? -1 : d)),
    burst: ep.burst.slice(0, width),
    bornAt: ep.bornAt.slice(0, width),
    deletedAt: ep.deletedAt.slice(0, width),
    alive: ep.alive.slice(0, width),
  };
}
