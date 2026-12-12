import { ACT, SUB } from '../sim/sim.js';

// The local driver mutates its state. Keep only the last completed interval.
export function snapshot(state) {
  return { frame: state.frame, stage: state.stage, fighters: state.fighters.map(f => ({ ...f })) };
}

export function sampleMotion(prev, state, alpha) {
  if (!prev || state.over || state.stage !== prev.stage || state.frame !== prev.frame + 1) return state;
  const t = Math.max(0, Math.min(1, alpha));
  const fighters = state.fighters.map((f, i) => {
    const a = prev.fighters[i];
    if (!a || a.char !== f.char || a.stocks !== f.stocks || f.action === ACT.DEAD ||
        f.action === ACT.RESPAWN || a.hitFrame !== f.hitFrame || f.hitlag > a.hitlag ||
        Math.hypot(f.x-a.x, f.y-a.y) > 90*SUB) return f;
    const mix = key => a[key] + (f[key]-a[key])*t;
    const pose = { ...f, x: mix('x'), y: mix('y') };
    if (a.action === f.action && a.move === f.move && f.af === a.af+1) pose.af = mix('af');
    if (a.boltFrames && f.boltFrames && a.boltDir === f.boltDir) {
      pose.boltX = mix('boltX');
      pose.boltY = mix('boltY');
      pose.boltFrames = mix('boltFrames');
    }
    return pose;
  });
  return { ...state, fighters, visualFrame: prev.frame + t };
}

// Exact critically damped response to a fixed target over dt seconds.
export function follow(values, velocities, key, target, rate, dt) {
  const offset = values[key] - target;
  const v = velocities[key] ?? 0;
  const c = v + rate * offset;
  const decay = Math.exp(-rate * dt);
  velocities[key] = (v - c*dt*rate)*decay;
  values[key] = target + (offset + c*dt)*decay;
}
