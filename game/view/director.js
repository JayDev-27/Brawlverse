// Sample in simulation frames. A rewind, a replay and a slow frame all give the
// same shot. The director never sets a position or a timer on the simulation.
import { ACT, FIGHTERS, MOVE_IDS, SUB } from '../sim/sim.js';

const POWER = MOVE_IDS.indexOf('power');
const U = 1 / (100 * SUB);
const smooth = (start, end, x) => {
  const k = Math.min(1, Math.max(0, (x - start) / (end - start)));
  return k * k * (3 - 2 * k);
};

// First beat reveals the face from the front quarter. The lens comes back
// around to the combat plane as the move reaches its full extent.
const shots = [
  { apex: 8, release: 18, yaw: 0.53, tilt: -0.052, distance: 4.85 },
  { apex: 5, release: 18, yaw: 0.63, tilt: 0.025, distance: 5.2 },
  { apex: 13, release: 30, yaw: 0.39, tilt: 0.13, distance: 5.65 },
  { apex: 16, release: 32, yaw: 0.55, tilt: -0.04, distance: 5.8 },
];

// A portrait, a tracking shot and a pullback. A confirmed finisher
// follows the victim through hitstop, whereas a whiff stays on the caster.
function ultimateShot(state, f, paired) {
  const spec = FIGHTERS[f.char].ultimate;
  const v = state.fighters[1-f.id];
  const t = f.af, start = spec.beats[0], end = spec.beats.at(-1);
  const reveal = smooth(start-10,start+1,t);
  const sweep = smooth(start-2,end+6,t);
  const release = smooth(end+4,spec.total-2,t);
  const age = (state.visualFrame ?? state.frame) - v.hitFrame;
  const hit = !!(f.hitMask & (1<<v.id)) && v.ultimateHit && !v.blocked && age < 16;
  const finish = hit && t >= end;
  const punch = finish ? smooth(-1,5,age)*(1-smooth(8,16,age)) : 0;
  const x = f.x*U, y = f.y*U;
  const dx = (v.x-f.x)*U, dy = (v.y-f.y)*U;
  const reach = [7.9,3.9,5.4,4.6][f.char];
  const include = paired ? 1 : reveal*(1-smooth(reach,reach+1.8,Math.abs(dx))) *
    (1-smooth(2.8,5,Math.abs(dy)));
  const side = f.facing;
  const turn = [0.11, .34*Math.cos(sweep*Math.PI*2), -.21, .56-1.1*sweep][f.char];
  const elevation = [.035, -.04+.18*sweep, .39-.49*sweep, .27-.44*sweep][f.char];
  const pan = paired ? 0 : (1-include)*reveal*[1.6,.38,0,0][f.char]*side;
  const weight = smooth(0,10,t)*(1-release);
  const pull = [6.2,5.55,7.7,7][f.char];
  return {
    x:x+dx*include*(.5+.19*punch)+pan,
    y:y+dy*include*.5+[1.4,1.34,1.61,1.31][f.char]+reveal*([-.47,-.38,-.57,.14][f.char]),
    yaw:paired ? 0 : side*(([1.26,.52,.93,.62][f.char]-.22*smooth(6,start-4,t))*(1-reveal)+turn*reveal),
    pitch:paired ? .16 : -.07+(elevation+.07)*reveal,
    bank:paired ? 0 : side*(.052-.10*sweep-.046*punch),
    distance:Math.max(2.94+(pull-2.94)*reveal-1.15*punch,(Math.abs(dy)+2.45)*include*2.08),
    span:Math.abs(dx)*include*(1-.33*punch), weight,
    speed:paired ? 1 : 1-(.44*(1-reveal)+.14*reveal+.40*punch)*weight,
    paired, fighter:f.id, hit, ultimate:true, color:spec.color, title:spec.name,
  };
}

export function direct(state, mode = 'full') {
  if (mode === 'off' || state.over) return null;
  const pair = state.fighters;
  const ult = pair.filter(f => f.action === ACT.ATTACK && f.move === POWER && f.empowered);
  if (ult.length) return ultimateShot(state,ult[0],mode === 'online' || ult.length > 1);
  const casting = pair.filter((f) => f.action === ACT.ATTACK && f.move === POWER && f.af < shots[f.char].release);
  const hit = pair.find(
    (f) =>
      !f.blocked && !f.ultimateHit &&
      f.hitFrame >= 0 &&
      state.frame - f.hitFrame < 15 &&
      f.action === ACT.HITSTUN &&
      (f.powerHit || f.lastKb >= 132),
  );
  if (!casting.length && !hit) return null;
  const actor = hit ? pair[1 - hit.id] : casting[0];
  const other = pair[1 - actor.id];
  const config = shots[actor.char];
  const fx = actor.x * U,
    fy = actor.y * U;
  const clock = state.visualFrame ?? state.frame;
  const age = hit ? Math.max(0, clock - hit.hitFrame) : actor.af;
  // Once the impact shot has released, don't cut back to the same cast.
  if (!hit && casting.length === 1 && other.powerHit && !other.blocked &&
      other.hitFrame >= 0 && state.frame - other.hitFrame >= 15 &&
      ((actor.hitMask & (1 << other.id)) || state.frame - other.hitFrame <= actor.af)) return null;
  const active = hit ? 1 - smooth(4, 15, age) : 1 - smooth(config.apex, config.release, age);
  const weight = active * (hit ? (casting.includes(actor) ? 1 : smooth(-2, 2, age)) : smooth(0, Math.min(config.apex, 5), age));
  const follow = hit ? smooth(4, 14, age) : smooth(config.apex - 2, config.release, age);
  const paired = mode === 'online' || casting.length === 2;
  const dx = (other.x - actor.x) * U,
    dy = (other.y - actor.y) * U;
  const include = paired ? 1 : hit ? 1 - smooth(2.6, 5, Math.abs(dx)) : 1 - smooth(1.2, 3.2, Math.abs(dx));
  const mid = hit ? 1 - include * 0.5 : include * 0.5;
  const look = (1 - include) * (hit ? 0 : 0.32) * actor.facing;
  const x = fx + dx * mid + look,
    y = fy + dy * mid + (actor.char === 2 ? 1.02 : 0.91);
  const yaw = paired ? 0.035 : actor.facing * config.yaw * (1 - follow) * (hit ? 0.24 : 1);
  const bank = paired ? 0 : actor.facing * (hit ? -0.038 : 0.051);
  const pitch = hit ? 0.09 : config.tilt + follow * 0.12;
  const distance = Math.max(config.distance + (hit ? 0.65 : 0), (Math.abs(dy) * include + 2.55) * 2.05);
  // Use the existing hitstop for the impact shot. Only the local clock can
  // stretch the windup. Network peers always submit inputs at normal speed.
  const speed = mode === 'online' ? 1 : hit ? 0.36 + 0.64 * smooth(3, 15, age)
    : 1 - .58 * smooth(0, 3, age) * active;
  return {
    x,
    y,
    yaw,
    bank,
    pitch,
    distance,
    weight,
    speed,
    paired,
    span: Math.abs(dx) * include,
    fighter: actor.id,
    hit: !!hit,
    color: FIGHTERS[actor.char].color,
    title: hit && !other.powerHit ? 'Impact' : FIGHTERS[actor.char].power.name,
  };
}
