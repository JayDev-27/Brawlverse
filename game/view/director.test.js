import test from 'node:test';
import assert from 'node:assert/strict';
import { createState, step, BTN, SUB, FIGHTERS, hash } from '../sim/sim.js';
import { direct } from './director.js';

for (const [i, fighter] of FIGHTERS.entries()) {
  test(fighter.power.name + ' focuses the caster, preserves network speed and releases the camera', () => {
    const s = createState({ chars: [i, 0] });
    step(s, [BTN.POWER, 0]);
    for (let j = 0; j < 5; j++) step(s, [0, 0]);
    const before = hash(s);
    const close = direct(s),
      online = direct(s, 'online');
    assert.equal(close.title, fighter.power.name);
    assert.ok(close.weight > 0.9 && close.speed < 1 && close.distance < 6);
    assert.equal(online.speed, 1);
    assert.equal(online.paired, true);
    assert.ok(online.span > 3);
    assert.equal(direct(s, 'off'), null);
    assert.equal(hash(s), before);
    for (let j = 0; j < 120; j++) step(s, [0, 0]);
    assert.equal(direct(s), null);
  });
}

test('only an unblocked projectile cuts to its target after the cast', () => {
  for (const blocked of [false, true]) {
    const state = createState({ chars: [0, 1], stage: 2 });
    state.fighters[1].x = state.fighters[0].x + 675 * SUB;
    step(state, [BTN.POWER, 0]);
    for (let j = 0; j < 45; j++) step(state, [0, blocked && j >= 36 ? BTN.SHIELD : 0]);
    if (blocked) assert.equal(direct(state), null);
    else {
      assert.equal(direct(state).hit, true);
      assert.equal(direct(state).fighter, 0);
      assert.equal(direct(state, 'online').speed, 1);
    }
  }
});

test('hitstop cannot restart a released cast shot', () => {
  for (const [char, gap] of [400,132,245,220].entries()) {
    const s = createState({chars:[char,(char+1)%4]});
    s.fighters[1].x = s.fighters[0].x + gap*SUB;
    let impact = false;
    for (let n=0; n<85; n++) {
      step(s,[n === 0 ? BTN.POWER : 0,0]);
      const shot = direct(s);
      if (shot?.hit) impact = true;
      if (impact && shot) assert.ok(shot.hit, FIGHTERS[char].name);
    }
    assert.ok(impact);
    assert.equal(direct(s),null);
  }
});
