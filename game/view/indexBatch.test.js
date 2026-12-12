import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import { indexBatch } from './indexBatch.js';

test('batch indexing preserves the triangle stream including hard normals, shades and UV seams', () => {
  const geo = new T.BoxGeometry(3,5,1,4,4,4).toNonIndexed();
  const shades = new Float32Array(geo.attributes.position.count*3).fill(1);
  shades[3] = .98;
  geo.setAttribute('color', new T.BufferAttribute(shades,3));
  geo.attributes.uv.setX(2,.0123432);
  const before = geo.clone();
  const result = indexBatch(geo);
  assert.ok(result.attributes.position.count < before.attributes.position.count/2);
  const expanded = result.toNonIndexed();
  for (const [name, attr] of Object.entries(before.attributes))
    assert.deepEqual(expanded.attributes[name].array,attr.array);
});
