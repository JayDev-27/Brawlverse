import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import { buildStage } from './stages.js';
import { STAGES } from '../sim/sim.js';

test('every arena has a finite, animated 3D environment and releases its textures', (t) => {
  // Only replace the browser image sources. Use actual Three.js geometry and materials.
  t.mock.method(T.TextureLoader.prototype, 'load', () => new T.Texture({ width: 1, height: 1 }));
  globalThis.window = { devicePixelRatio: 1 };
  globalThis.document = {
    createElement: () => ({
      getContext: () => ({
        createRadialGradient: () => ({ addColorStop() {} }),
        fillRect() {},
      }),
    }),
  };
  t.after(() => {
    delete globalThis.window;
    delete globalThis.document;
  });
  for (const id of STAGES.keys()) {
    const world = buildStage(id);
    const sky = world.group.getObjectByName('Atmosphere');
    assert.ok(sky.geometry.isSphereGeometry || sky.geometry.type === 'SphereGeometry');
    assert.equal(world.ready, true);
    const camera = new T.PerspectiveCamera(30, 16 / 9, 0.1, 200);
    camera.position.set(3, 1, 5);
    world.update(1, camera);
    world.group.updateMatrixWorld();
    assert.equal(sky.material.uniforms.seconds.value, 1);
    const textures = new Set();
    let far = 0;
    world.group.traverse((o) => {
      if (o.material?.map) textures.add(o.material.map);
      if (!o.isMesh || o === sky) return;
      const pos = o.geometry.attributes.position;
      assert.ok(pos.array.every(Number.isFinite), STAGES[id].name);
      for (let i = 0; i < pos.count; i++) if (pos.getZ(i) + o.position.z < -15) far++;
    });
    assert.ok(far > 500, STAGES[id].name);
    assert.equal(Boolean(world.mirror), id === 2 || id === 4);
    assert.ok(textures.size > 0);
    for (const texture of textures) texture.addEventListener('dispose', () => textures.delete(texture));
    world.dispose();
    assert.equal(textures.size, 0);
  }
});
