import test from 'node:test';
import assert from 'node:assert/strict';
import { STAGES, SUB } from '../sim/sim.js';
import { platformClearance } from './clearance.js';

test('fighters clear the underside of each shelf and plant on its upper lip', () => {
  for (const stage of STAGES) for (const p of stage.platforms) {
    const x = (p.left+p.right)/(200*SUB);
    const y = p.top/(100*SUB);
    const at = (offset) => platformClearance([p],x,y-offset,1.8);
    assert.ok(at(1.5) > .6);
    assert.ok(at(.2)>0 && at(.2)<at(.5));
    assert.ok(at(0)<1e-9);
    assert.equal(at(-1),0);
    assert.equal(at(3),0);
    assert.equal(platformClearance([p],p.right/(100*SUB)+2,y-1,1.8),0);
  }
});
