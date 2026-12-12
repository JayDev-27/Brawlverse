import test from 'node:test';
import assert from 'node:assert/strict';
import { createState, step, STAGES, FIGHTERS, ACT, BTN } from './sim.js';
import { createCPU } from './cpu.js';

test('every fighter can finish a CPU duel on each arena', () => {
  for (const [stage, arena] of STAGES.entries()) {
    for (const char of FIGHTERS.keys()) {
      const i = stage * FIGHTERS.length + char;
      const state = createState({ stage, chars: [char, (char + 1) % FIGHTERS.length], stocks: 1 });
      const left = createCPU((i + 1) % 3, 0, 991 + i);
      const right = createCPU(i % 3);
      while (!state.over && state.frame < 7200) step(state, [left(state), right(state)]);
      assert.ok(state.over, arena.name + ' with ' + FIGHTERS[char].name);
    }
  }
});

test('CPU tries to return to the stage and climbs from a ledge', () => {
  const state = createState();
  const cpu = createCPU();
  const f = state.fighters[1];
  Object.assign(f, { grounded: false, action: ACT.AIR, x: STAGES[0].main.right + 100 });
  assert.equal(cpu(state), BTN.LEFT | BTN.JUMP);
  Object.assign(f, { action: ACT.LEDGE, af: 10 });
  assert.equal(cpu(state), BTN.UP);
});
