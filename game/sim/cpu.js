import { ACT, BTN, STAGES, SUB, FIGHTERS, SPECIAL } from './sim.js';

const { LEFT, RIGHT, UP, DOWN, JUMP, ATTACK, STRONG, SHIELD } = BTN;
const toward = (x) => (x < 0 ? LEFT : RIGHT);

// A local controller. Decisions persist between reaction frames, just like held buttons.
export function createCPU(level = 1, seat = 1, seed = 137) {
  const reaction = [16, 9, 5][level];
  let next = 0,
    held = 0;
  function chance(p) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296 < p;
  }
  return (state) => {
    const me = state.fighters[seat],
      foe = state.fighters[1 - seat];
    const dx = (foe.x - me.x) / SUB,
      dy = (foe.y - me.y) / SUB;
    const dist = Math.abs(dx),
      dir = toward(dx);
    const edge = (STAGES[state.stage].main.right - Math.abs(me.x)) / SUB;
    const home = toward(-me.x);
    if (me.action === ACT.DEAD) return (held = 0);
    if (me.action === ACT.LEDGE) return (held = me.af < 8 ? 0 : UP);
    if (me.action === ACT.RESPAWN) return (held = dir);
    if (!me.grounded && edge < 0) {
      next = 0;
      if (me.action === ACT.AIR && me.vy <= 0 && me.y < 95 * SUB) {
        if (me.jumpsLeft && !(me.held & JUMP)) return home | JUMP;
        if (!me.jumpsLeft && !me.recoveryUsed && me.y < 45 * SUB) return home | SPECIAL;
        if (!me.jumpsLeft && !me.airdodgeUsed && me.y < 35 * SUB) return home | UP | SHIELD;
      }
      return (held = home);
    }
    if (state.frame < next) return held;
    next = state.frame + reaction;
    if (foe.action === ACT.DEAD || foe.action === ACT.RESPAWN) return (held = Math.abs(me.x) > 120 * SUB ? home : 0);
    if (me.action === ACT.ATTACK || me.hitstun) return (held = me.grounded ? 0 : home);
    if (edge < 72 && dir !== home && dist > 135) return (held = home);
    if (state.orb.active && !me.ultimate && dist > 165 && chance(.78)) {
      const x = (state.orb.x-me.x)/SUB;
      const y = (state.orb.y-me.y)/SUB;
      if (Math.abs(x) < 120 && y > 165 && (me.grounded || (me.jumpsLeft && me.vy <= 0)))
        return (held = toward(x) | JUMP);
      if (me.surf > 0 && y < 0) return (held = me.held & DOWN ? 0 : DOWN);
      if (Math.abs(x) > 24) return (held = toward(x));
    }
    if (me.surf > 0 && dy < -100 && dist < 145) return (held = me.held & DOWN ? 0 : DOWN);
    if (
      dist < 156 &&
      Math.abs(dy) < 140 &&
      foe.action === ACT.ATTACK &&
      me.shield > 12 * SUB &&
      chance([0.05, 0.36, 0.72][level])
    )
      return (held = SHIELD);
    if (me.action === ACT.SHIELD) return (held = 0);
    if (dy > 175 && dist < 190 && (me.grounded || (me.jumpsLeft && me.vy <= 0))) return (held = dir | JUMP);
    if (held & (ATTACK | STRONG)) return (held = 0);
    const powerRange = [600, 330, 265, 250][me.char];
    if (
      !me.cooldown &&
      me.grounded &&
      dist < powerRange &&
      Math.abs(dy) < 106 &&
      (me.char !== 0 || dist > 150) &&
      chance([0.12, 0.32, 0.5][level])
    )
      return (held = dir | BTN.POWER);
    const reach = FIGHTERS[me.char].moves.ftilt.hits[0];
    if (dist < (reach.x + reach.r) / SUB + 23 && Math.abs(dy) < 180) {
      if (chance([0.38, 0.13, 0.02][level])) return (held = 0);
      const power = chance(foe.damage >= 65 ? 0.82 : 0.35);
      const aim = dy > 100 && dist < 75 ? UP : dy < -85 ? DOWN : dir;
      return (held = aim | (power ? STRONG : ATTACK));
    }
    if (me.grounded && dist > 180 && dist < 320 && chance(0.12)) return (held = dir | JUMP);
    return (held = dist > 35 ? dir : 0);
  };
}
