import { MathUtils } from 'three';
import { SUB } from '../sim/sim.js';

const U = 1 / (100 * SUB);

// Pass-through shelves end a little in front of z=0. Bring the fighter
// forward while underneath one, returning to the lip when landing on it.
export function platformClearance(platforms, x, y, height) {
  let depth = 0;
  for (const shelf of platforms) {
    const gap = shelf.top * U - y;
    if (gap <= 0 || gap >= height + 1.1) continue;
    const outside = Math.max(shelf.left * U - x, x - shelf.right * U);
    const overlap = 1 - MathUtils.smoothstep(outside, .48, 1.18);
    const below = MathUtils.smoothstep(gap, 0, .46);
    const above = 1 - MathUtils.smoothstep(gap, height + .55, height + 1.1);
    depth = Math.max(depth, .64 * overlap * below * above);
  }
  return depth;
}
