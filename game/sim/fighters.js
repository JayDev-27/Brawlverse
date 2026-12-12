import { px } from './fixed.js';

// Grey-box fighters: capsules with real stats and a shared move set. The move set is
// frame data only (plain JSON-shaped objects), so M2 can swap in per-fighter data and
// animations without touching the sim.
//
// Hitbox fields: f0..f1 active frames (1-based), x/y offset from the feet (x is
// forward), r radius, dmg percent, ang launch angle in degrees (0 = forward, 90 = up,
// 270 = down), bkb base knockback, kbg knockback growth.

const hb = (f0, f1, x, y, r, dmg, ang, bkb, kbg) => ({ f0, f1, x: px(x), y: px(y), r: px(r), dmg, ang, bkb, kbg });

// total = frames until the fighter can act again; landing = landing lag for aerials;
// charge = the frame a smash attack holds on while the button is held
export const MOVES = {
  power: { total: 36, landing: 12, hits: [hb(10, 10, 65, 83, 34, 12, 38, 39, 81)] },
  rise: { total: 34, landing: 14, hits: [hb(5, 15, 46, 140, 60, 10, 76, 32, 84)] },
  jab: { total: 17, cancel: 11, hits: [hb(3, 4, 52, 82, 30, 3, 50, 16, 24)] },
  ftilt: { total: 29, hits: [hb(7, 9, 72, 76, 34, 9, 36, 30, 82)] },
  utilt: { total: 30, hits: [hb(6, 11, 18, 158, 42, 7, 88, 32, 86)] },
  dtilt: { total: 23, hits: [hb(5, 7, 68, 18, 30, 6, 72, 30, 62)] },
  fsmash: { total: 50, charge: 10, hits: [hb(16, 18, 88, 80, 42, 16, 38, 40, 102)] },
  usmash: { total: 46, charge: 8, hits: [hb(12, 16, 0, 172, 48, 15, 90, 40, 110)] },
  dsmash: {
    total: 46,
    charge: 7,
    hits: [hb(10, 12, 72, 20, 36, 13, 28, 36, 96), hb(10, 12, -72, 20, 36, 13, 152, 36, 96)],
  },
  nair: { total: 36, landing: 8, hits: [hb(5, 20, 0, 76, 62, 8, 45, 28, 72)] },
  fair: { total: 40, landing: 12, hits: [hb(10, 13, 72, 86, 40, 12, 40, 32, 94)] },
  bair: { total: 36, landing: 10, hits: [hb(8, 11, -72, 76, 38, 13, 140, 34, 96)] },
  uair: { total: 32, landing: 8, hits: [hb(6, 10, 10, 168, 44, 9, 86, 30, 86)] },
  dair: { total: 44, landing: 18, hits: [hb(14, 17, 0, -8, 42, 14, 270, 26, 82)] },
};
export const MOVE_IDS = Object.keys(MOVES);

// Derive a fighter's move set from the shared one. Everything stays an integer.
//   dmg / kbg: percent scale     reach: extra px forward on every hitbox (a weapon)
//   size: extra px of hitbox radius   speed: frames removed (+) or added (-) to startup
//   air: same, for aerials only (applied on top of speed)
const AERIALS = new Set(['nair', 'fair', 'bair', 'uair', 'dair']);
function tune({ dmg = 100, kbg = 100, reach = 0, size = 0, speed = 0, air = 0 } = {}) {
  const out = {};
  for (const id of MOVE_IDS) {
    const m = MOVES[id];
    const shift = -(speed + (AERIALS.has(id) ? air : 0));
    const first = Math.min(...m.hits.map((h) => h.f0));
    const d = Math.max(shift, 2 - first); // never earlier than frame 2
    out[id] = {
      ...m,
      total: Math.max(m.total + d, 8),
      ...(m.charge ? { charge: Math.max(1, m.charge + d) } : {}),
      hits: m.hits.map((h) => ({
        ...h,
        f0: h.f0 + d,
        f1: h.f1 + d,
        x: h.x === 0 ? 0 : h.x + Math.sign(h.x) * px(reach),
        r: h.r + px(size),
        dmg: Math.max(1, Math.round((h.dmg * dmg) / 100)),
        kbg: Math.round((h.kbg * kbg) / 100),
      })),
    };
  }
  return out;
}

const base = {
  height: px(150),
  crouchHeight: px(96),
  radius: px(32),
  halfWidth: px(28),
  jumps: 1, // air jumps after leaving the ground
  squat: 4, // jump-squat frames
};

// the roster: ids are positions in this list, and also what the netcode sends
export const FIGHTERS = [
  {
    ...base,
    name: 'Kael',
    power: { name: 'Ember Bolt', clip: 'ftilt', cooldown: 180, hint: 'Launch a fireball across the arena.' },
    recovery: { name: 'Cinder Lift', clip: 'usmash', vx: px(7), vy: px(20) },
    role: 'Bruiser',
    color: '#ff6a2b',
    // slow to start, hits like a falling anvil
    moves: tune({ dmg: 110, kbg: 104, speed: -1 }),
    weight: 112,
    runSpeed: px(6.6),
    groundAccel: px(1.1),
    friction: px(0.55),
    airSpeed: px(4.6),
    airAccel: px(0.34),
    gravity: px(0.78),
    maxFall: px(13),
    fastFall: px(19),
    fullHop: px(17.5),
    shortHop: px(11),
    airJump: px(16.5),
  },
  {
    ...base,
    name: 'Nyx',
    power: { name: 'Flash Cut', clip: 'fsmash', cooldown: 156, hint: 'Dash through enemies with a sweeping slash.' },
    recovery: { name: 'Sky Pierce', clip: 'uair', vx: px(10), vy: px(18) },
    role: 'Duelist',
    color: '#39d5ff',
    // the greatsword: longer reach, quicker strikes, a little less weight behind them
    moves: tune({ dmg: 90, kbg: 98, reach: 34, size: 4, speed: 2 }),
    weight: 94,
    height: px(146),
    runSpeed: px(7.8),
    groundAccel: px(1.4),
    friction: px(0.7),
    airSpeed: px(5.2),
    airAccel: px(0.42),
    gravity: px(0.74),
    maxFall: px(12.5),
    fastFall: px(18.5),
    fullHop: px(17.5),
    shortHop: px(10.5),
    airJump: px(16.5),
  },
  {
    ...base,
    name: 'Bramm',
    power: { name: 'Rift Break', clip: 'dsmash', cooldown: 240, hint: 'Erupt crystals on both sides while grounded.' },
    recovery: { name: 'Fault Line', clip: 'utilt', vx: px(5), vy: px(21) },
    role: 'Heavyweight',
    color: '#4dff9a',
    // the hardest to launch, and every hit is a wrecking ball; pays for it in speed
    moves: tune({ dmg: 128, kbg: 108, size: 10, reach: 10, speed: -3 }),
    weight: 136,
    height: px(178),
    crouchHeight: px(116),
    radius: px(40),
    halfWidth: px(36),
    runSpeed: px(5.4),
    groundAccel: px(0.9),
    friction: px(0.6),
    airSpeed: px(3.9),
    airAccel: px(0.28),
    gravity: px(0.86),
    maxFall: px(14),
    fastFall: px(20),
    fullHop: px(16),
    shortHop: px(10),
    airJump: px(14.5),
  },
  {
    ...base,
    name: 'Zephra',
    power: { name: 'Cyclone', clip: 'nair', cooldown: 210, hint: 'Pull nearby opponents in, then launch them upward.' },
    recovery: { name: 'Cyclone Kick', clip: 'uair', vx: px(8), vy: px(21) },
    role: 'Acrobat',
    color: '#c77dff',
    // lives in the air: two extra jumps, fast aerials, light and easy to launch
    moves: tune({ dmg: 85, kbg: 94, speed: 1, air: 2 }),
    weight: 80,
    height: px(140),
    crouchHeight: px(88),
    radius: px(28),
    halfWidth: px(25),
    jumps: 2,
    runSpeed: px(7.4),
    groundAccel: px(1.5),
    friction: px(0.75),
    airSpeed: px(6),
    airAccel: px(0.5),
    gravity: px(0.64),
    maxFall: px(11),
    fastFall: px(16.5),
    fullHop: px(18),
    shortHop: px(11.5),
    airJump: px(15.5),
  },
];

// Power timing is independent of the shared normal-attack speed modifiers.
FIGHTERS[0].moves.power = MOVES.power;
FIGHTERS[1].moves.power = {total: 31, landing: 12, hits: [hb(5,15,58,84,66,13,31,41,91)]};
FIGHTERS[2].moves.power = {total: 54, landing: 18, hits:
  [0,1,2,3].flatMap(i => [-1,1].map(d => hb(15+3*i,20+3*i,d*(35+i*75),39,53,17,d>0?66:114,51,94)))};
FIGHTERS[3].moves.power = {total: 43, landing: 10, hits: [hb(22,29,0,76,145,11,84,53,100)]};

// Each beat can connect once. The last beat determines the launch direction.
const pulse = (frame, boxes, damage, angle, base, growth) =>
  boxes.map(([x,y,r]) => hb(frame,frame+4,x,y,r,damage,x<0 ? 180-angle : angle,base,growth));
const ray = Array.from({length:11}, (_,i) => [45+i*67,90,52]);
const fissure = [-4,-3,-2,-1,0,1,2,3,4].map(i => [i*94,42,65]);
const ultimates = [
  {
    name:'Solar Rupture', color:'#ff8835', total:83, beats:[27,40,53],
    hint:'Channel three pulses of fire straight across the arena.',
    hits:[...pulse(27,ray,4,0,6,0),...pulse(40,ray,4,0,6,0),...pulse(53,ray,15,29,63,106)],
  },
  {
    name:'Phantom Divide', color:'#69edff', total:75, beats:[21,34,48],
    hint:'Dash through your rival, cut back, then strike upward.',
    hits:[...pulse(21,[[35,84,103]],5,0,3,0),...pulse(34,[[0,84,118]],5,0,3,0),
      ...pulse(48,[[46,98,132]],14,51,62,108)],
  },
  {
    name:'Jade Cataclysm', color:'#67ffbf', total:91, beats:[29,51],
    hint:'Stagger nearby foes on both sides, then erupt a ridge of crystals.',
    hits:[...pulse(29,fissure,7,0,3,0),...pulse(51,fissure.map(([x])=>[x,114,126]),21,76,69,104)],
  },
  {
    name:'Tempest Ascension', color:'#cf95ff', total:88, beats:[25,39,55],
    hint:'Pull enemies into a rising vortex and launch them vertically.',
    hits:[...pulse(25,[[0,100,170]],4,90,77,0),...pulse(39,[[0,156,194]],5,90,89,0),
      ...pulse(55,[[0,195,223]],14,90,68,102)],
  },
];
FIGHTERS.forEach((fighter,i) => fighter.ultimate = ultimates[i]);
