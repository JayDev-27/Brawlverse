import test from 'node:test';
import assert from 'node:assert/strict';
import { createState, step, BTN, SUB, hash } from '../sim/sim.js';
import { snapshot, sampleMotion, follow } from './motion.js';

test('fractional render poses interpolate without mutating simulation or history', () => {
  const state = createState({ chars: [0,1] });
  step(state,[BTN.RIGHT,0]);
  const prev = snapshot(state);
  step(state,[BTN.RIGHT,0]);
  const before = hash(state);
  for (const t of [.25,.5,.75]) {
    const pose = sampleMotion(prev,state,t).fighters[0];
    const a = prev.fighters[0], b = state.fighters[0];
    assert.equal(pose.x, a.x+(b.x-a.x)*t);
    assert.equal(pose.af, a.af+t);
  }
  assert.equal(hash(state),before);
});

test('rewinds, teleports and the frame of contact are never blended', () => {
  const state = createState({chars:[1,0]});
  state.fighters[1].x = state.fighters[0].x+132*SUB;
  step(state,[BTN.POWER,0]);
  for(let i=0;i<4;i++) step(state,[0,0]);
  const prev = snapshot(state);
  assert.equal(sampleMotion(prev,state,.5),state);
  step(state,[0,0]);
  assert.ok(state.fighters[1].damage);
  assert.deepEqual(sampleMotion(prev,state,.2).fighters,state.fighters);
  const next = snapshot(state);
  step(state,[0,0]);
  state.fighters[0].x += 500*SUB;
  assert.equal(sampleMotion(next,state,.5).fighters[0].x,state.fighters[0].x);
});

test('camera response is independent of display refresh for a stationary subject', () => {
  for(const fps of [30,60,120,240]) {
    const lens={z:16}, velocity={};
    for(let i=0;i<fps/10;i++) follow(lens,velocity,'z',6,30,1/fps);
    assert.ok(Math.abs(lens.z-(6+40*Math.exp(-3)))<1e-10);
  }
});
