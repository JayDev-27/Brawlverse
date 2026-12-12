import test from 'node:test';
import assert from 'node:assert/strict';
import { ACT, BTN, FIGHTERS, STAGES, SUB, createState, step, snapshot, hash } from '../sim/sim.js';
import { pick } from './anims.js';
import { direct } from './director.js';

function cast(char, stage, facing, opponent, gap = [400,132,245,220][char]) {
  const s = createState({ chars:[char,(char+1)%4],stage });
  const [a,b] = s.fighters;
  a.x = 0;
  a.facing = facing;
  a.ultimate = true;
  b.x = facing * gap * SUB;
  b.facing = -facing;
  step(s,[BTN.POWER,opponent]);
  return s;
}

for (const [char,{ultimate}] of FIGHTERS.entries()) {
  test(ultimate.name+' connects once per beat in either direction and rolls back cleanly', () => {
    for (const stage of STAGES.keys()) for (const facing of [-1,1]) {
      const s = cast(char,stage,facing,0);
      const [a,b] = s.fighters;
      const events = [];
      const clips = new Set();
      let replay;
      for(let n=0;n<130;n++) {
        step(s,[0,0]);
        if(n===35) replay=snapshot(s);
        else if(replay) step(replay,[0,0]);
        if(replay) assert.equal(hash(s),hash(replay));
        if(b.hitFrame===s.frame) events.push(a.af);
        if (a.action!==ACT.ATTACK) continue;
        const before=hash(s);
        const shot=direct(s);
        clips.add(pick(a).name);
        assert.equal(direct(s,'online').speed,1);
        assert.equal(direct(s,'off'),null);
        assert.equal(shot.title,ultimate.name);
        assert.ok(shot.speed>0 && shot.speed<=1);
        assert.ok([shot.distance,shot.x,shot.y,shot.pitch,shot.yaw].every(Number.isFinite));
        assert.equal(hash(s),before);
        if (a.af===12) assert.ok(shot.distance<3.5 && shot.weight>.95);
        if (char===3 && a.af===55) assert.ok(b.y>SUB*130);
      }
      assert.deepEqual(events,ultimate.beats);
      assert.ok(clips.size>=2);
      assert.equal(direct(s),null);
    }
  });

  test(ultimate.name+' can miss, be shielded or be interrupted', () => {
    for (const [gap,guard] of [[-550,0],[undefined,BTN.SHIELD],[68,BTN.ATTACK]]) {
      const s = cast(char,0,1,guard,gap);
      const [a,b] = s.fighters;
      for(let i=0;i<130;i++) {
        step(s,[0,guard]);
        if (direct(s)?.ultimate) assert.equal(direct(s).hit,false);
      }
      assert.equal(a.ultimate,false);
      assert.equal(b.damage,0);
      if (guard===BTN.SHIELD) assert.equal(b.blocked,true);
      if (guard===BTN.ATTACK) assert.ok(a.damage>0);
      assert.equal(direct(s),null);
    }
  });
}
