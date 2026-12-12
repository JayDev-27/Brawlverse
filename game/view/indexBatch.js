import { BufferAttribute } from 'three';

// Projection and bevel shading require per-corner attributes during construction.
// Reuse identical corners after batching without welding UV or normal seams.
export function indexBatch(geometry) {
  const count = geometry.attributes.position.count;
  if (geometry.index || count < 3) return geometry;
  const attrs = Object.entries(geometry.attributes);
  const components = attrs.map(([,a]) => a.itemSize);
  const arrays = attrs.map(([,a]) => a.array);
  const position = arrays[attrs.findIndex(([name]) => name === 'position')];
  const bits = new Uint32Array(position.buffer, position.byteOffset, position.length);
  const buckets = new Uint32Array(2 ** Math.ceil(Math.log2(count * 2)));
  const mask = buckets.length - 1;
  const indices = new Uint32Array(count);
  let unique = 0;
  for (let i = 0; i < count; i++) {
    const p = i*3;
    let h = Math.imul(bits[p],73856093) ^ Math.imul(bits[p+1],19349663) ^ Math.imul(bits[p+2],83492791);
    let slot = (h ^ (h >>> 16)) & mask;
    probe: while (buckets[slot]) {
      const other = buckets[slot]-1;
      for (let a = 0; a < arrays.length; a++) {
        const data = arrays[a], size = components[a];
        for (let j = 0; j < size; j++) {
          if (data[i*size+j] !== data[other*size+j]) {
            slot = (slot+1) & mask;
            continue probe;
          }
        }
      }
      break;
    }
    if (!buckets[slot]) {
      // Write behind the read head. No unprocessed corner can be overwritten.
      if (i !== unique) for (let a = 0; a < arrays.length; a++) {
        const data = arrays[a], size = components[a];
        for (let j=0;j<size;j++) data[unique*size+j] = data[i*size+j];
      }
      buckets[slot] = ++unique;
    }
    indices[i] = buckets[slot]-1;
  }
  if (unique < count) {
    for (const [name,a] of attrs) {
      geometry.setAttribute(name,new BufferAttribute(a.array.slice(0,unique*a.itemSize),a.itemSize,a.normalized));
    }
    geometry.setIndex(new BufferAttribute(unique<=65535 ? new Uint16Array(indices) : indices,1));
  }
  return geometry;
}
