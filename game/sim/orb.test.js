import test from 'node:test';
import assert from 'node:assert/strict';
import { ACT, BTN, SUB, FIGHTERS, STAGES, createState, step, hash, snapshot } from './sim.js';

function run(s,n) {
  for(let i=0;i<n;i++) step(s,[0,0]);
}

for (const [char, fighter] of FIGHTERS.entries()) {
  test(fighter.name + ' can collect an orb and spend it once on Power', () => {
    const s = createState({ chars:[char,(char+1)%4] });
    const [a,b] = s.fighters;
    run(s,479);
    assert.equal(s.orb.active,false);
    run(s,1);
    assert.ok(s.orb.active);
    a.x = s.orb.x;
    a.cooldown = 120;
    run(s,1);
    assert.ok(a.ultimate && !s.orb.active);
    assert.equal(a.cooldown,0);
    b.x = a.x + [400,132,245,220][char]*SUB;
    step(s,[BTN.POWER,0]);
    assert.ok(!a.ultimate && a.empowered);
    run(s,110);
    assert.ok(b.ultimateHit);
    assert.equal(b.damage,[23,24,28,23][char]);
    run(s,fighter.power.cooldown);
    step(s,[BTN.POWER,0]);
    assert.ok(a.cooldown && !a.empowered);
  });
}

test('orb collection, respawn and hashing are rollback-safe', () => {
  const s = createState();
  const a = s.fighters[0];
  a.x = 0;
  run(s,479);
  const copy = snapshot(s);
  run(s,1);
  assert.notEqual(hash(s),hash({...s,orb:copy.orb}));
  assert.ok(a.ultimate);
  a.x = STAGES[0].blast.right + SUB;
  run(s,1);
  assert.equal(a.ultimate,false);
  run(s,899);
  assert.ok(s.orb.active);
  assert.equal(s.orb.y,STAGES[0].platforms[0].top+84*SUB);
  run(copy,1);
  copy.fighters[0].x = STAGES[0].blast.right + SUB;
  run(copy,900);
  assert.equal(hash(copy),hash(s));
});

for(const [stage, arena] of STAGES.entries()) {
  test(arena.name + ' supports landing, pickup and drop-through on every terrace', () => {
    assert.equal(arena.platforms.length,5);
    for(const [index,platform] of arena.platforms.entries()) {
      const s = createState({stage});
      const f = s.fighters[0];
      Object.assign(f,{x:(platform.left+platform.right)/2,y:platform.top+SUB,vy:-2*SUB,
        grounded:false,action:ACT.AIR,surf:-1});
      Object.assign(s.orb,{next:1,index:index+1});
      run(s,1);
      assert.equal(f.surf,index+1);
      assert.ok(f.ultimate);
      run(s,16);
      step(s,[BTN.DOWN,0]);
      run(s,3);
      assert.ok(f.y<platform.top);
    }
  });
}
