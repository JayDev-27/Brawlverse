import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ACT, BTN, SUB, FIGHTERS, createState, step, snapshot, hash } from './sim.js';

function duel(char, gap) {
  const s = createState({ chars: [char, 1], stage: 2 });
  s.fighters[1].x = s.fighters[0].x + gap * SUB;
  step(s, [BTN.POWER, 0]);
  return s;
}
function run(s, n, opponent = 0) {
  for (let i = 0; i < n; i++) step(s, [0, opponent]);
}

test('Ember Bolt survives the cast and can be blocked or replayed', () => {
  const s = duel(0, 675);
  run(s, 36);
  assert.ok(s.fighters[0].boltFrames && s.fighters[0].action !== ACT.ATTACK);
  const replay = snapshot(s),
    shield = snapshot(s);
  run(s, 9);
  run(replay, 9);
  run(shield, 9, BTN.SHIELD);
  assert.equal(hash(s), hash(replay));
  assert.equal(s.fighters[1].damage, 12);
  assert.equal(s.fighters[0].boltFrames, 0);
  assert.ok(shield.fighters[1].blocked);
  assert.equal(shield.fighters[1].damage, 0);
});

test('Flash Cut travels through the target and damages it only once', () => {
  const s = duel(1, 132);
  run(s, 52);
  assert.ok(s.fighters[0].x > s.fighters[1].x);
  assert.equal(s.fighters[1].damage, 13);
});

test('Rift Break reaches both sides and requires the ground', () => {
  for (const side of [-1, 1]) {
    const s = duel(2, side * 245);
    run(s, 34);
    assert.equal(s.fighters[1].damage, 17);
    assert.equal(Math.sign(s.fighters[1].kvx), side);
  }
  const s = createState({ chars: [2, 0] });
  step(s, [BTN.JUMP, 0]);
  run(s, 10);
  step(s, [BTN.POWER, 0]);
  assert.equal(s.fighters[0].cooldown, 0);
});

test('Cyclone pulls a distant opponent inward before the launch', () => {
  const s = duel(3, 265);
  run(s, 17);
  assert.ok(s.fighters[1].x - s.fighters[0].x < 150 * SUB);
  assert.equal(s.fighters[1].damage, 0);
  run(s, 8);
  assert.ok(s.fighters[1].kvy > 0);
});

test('each fighter must wait for the cooldown before recasting', () => {
  for (const [char, c] of FIGHTERS.entries()) {
    const s = duel(char, 700);
    run(s, 65);
    step(s, [BTN.POWER, 0]);
    assert.equal(s.fighters[0].cooldown, c.power.cooldown - 66);
    run(s, s.fighters[0].cooldown);
    step(s, [BTN.POWER, 0]);
    assert.equal(s.fighters[0].cooldown, c.power.cooldown);
  }
});
