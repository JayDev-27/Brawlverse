import { indexBatch } from './indexBatch.js';
import { horizon } from './horizon.js';
// Stage geometry is static except for the explicitly animated groups. Batch the
// pieces by material so a wall of individual stones still costs one draw.
import * as T from 'three';
import { deck, spill } from './scenery.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const PI = Math.PI;
const vec = (x, y, z) => new T.Vector3(x, y, z);
const loader = new T.TextureLoader();
const palette = ['large_sandstone_blocks', 'rusty_metal_02', 'metal_plate_02', 'mossy_sandstone', 'rock_face_03'];
function pbr(id, color, metalness, roughness, scale) {
  const load = (kind) => {
    const t = loader.load('/terrain/' + id + '_' + kind + '.jpg');
    if (kind === 'color') t.colorSpace = T.SRGBColorSpace;
    t.wrapS = t.wrapT = T.RepeatWrapping;
    t.repeat.setScalar(scale);
    t.anisotropy = 4;
    return t;
  };
  return new T.MeshStandardMaterial({
    map: load('color'),
    normalMap: load('normal'),
    roughnessMap: load('rough'),
    normalScale: new T.Vector2(0.85, 0.85),
    color,
    metalness,
    roughness,
    vertexColors: true,
  });
}
function batch(parent) {
  const batches = new Map();
  function add(geo, mat, x, y, z, rotation = [0, 0, 0], size = [1, 1, 1], brightness = 1) {
    if (geo.index) geo = geo.toNonIndexed();
    geo.scale(...size);
    geo.applyMatrix4(new T.Matrix4().makeRotationFromEuler(new T.Euler(...rotation)));
    geo.translate(x, y, z);
    const { position: p, normal: n, uv } = geo.attributes;
    const colors = new Float32Array(p.count * 3);
    // Project in metres along the dominant face axis, including the bevels.
    for (let i = 0; i < p.count; i += 3) {
      const ax = Math.abs(n.getX(i)),
        ay = Math.abs(n.getY(i)),
        az = Math.abs(n.getZ(i));
      for (let j = i; j < i + 3; j++) {
        const u = ax > az && ax > ay ? p.getZ(j) : p.getX(j);
        const v = ay > ax && ay > az ? -p.getZ(j) : p.getY(j);
        if (mat.normalMap) uv.setXY(j, u, v);
        const shade = brightness * (0.82 + 0.18 * n.getY(j));
        colors.fill(shade, 3 * j, 3 * j + 3);
      }
    }
    geo.setAttribute('color', new T.BufferAttribute(colors, 3));
    if (!batches.has(mat)) batches.set(mat, []);
    batches.get(mat).push(geo);
  }
  function flush() {
    for (const [mat, geos] of batches) {
      const mesh = new T.Mesh(indexBatch(mergeGeometries(geos)), mat);
      mesh.receiveShadow = true;
      parent.add(mesh);
    }
    batches.clear();
  }
  return { add, flush };
}

export function buildWorld(id, L, g, chain) {
  let seed = 1231 + id;
  const rand = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
  const { add, flush } = batch(g);
  const animate = [];
  const machine = id === 1 || id === 2,
    frost = id === 4;
  const main = pbr(
    palette[id],
    ['#dfc3b1', '#b79780', '#8190aa', '#a6ccc5', '#adc7e9'][id],
    machine ? 0.64 : 0.08,
    machine ? 0.8 : 1,
    machine ? 0.44 : 0.28,
  );
  const stratum = machine
    ? main
    : pbr(id === 3 ? 'large_sandstone_blocks' : 'rock_face_03', id === 3 ? '#83b8ae' : '#827d90', 0.05, 1, 0.34);
  const white = frost ? pbr('snow_02', '#f3fbff', 0, 1, 0.42) : main;
  const solid = (color, m = 0.2, r = 0.62) =>
    new T.MeshStandardMaterial({ color, metalness: m, roughness: r, vertexColors: true });
  const light = (color) => new T.MeshBasicMaterial({ color, toneMapped: false });
  const dark = solid(machine ? '#181b26' : '#292736', 0.64, 0.5);
  const trim = solid(['#e9a450', '#ba7540', '#677f9d', '#b9a065', '#62758c'][id], 0.73, 0.33);
  const emission = ['#64fff0', '#ff731a', '#22edff', '#74ffe0', '#8adfff'][id];
  const lit = light(emission),
    hot = light(id === 2 ? '#ff2da8' : '#ffbf63');
  const w = L.w / 2;
  function block(mat, x, y, z, a, b, c, r = 0, rot = 0, shade = 1) {
    const geo = r ? new RoundedBoxGeometry(a, b, c, 1, Math.min(r, a / 2, b / 2, c / 2)) : new T.BoxGeometry(a, b, c);
    add(geo, mat, x, y, z, [0, 0, rot], [1, 1, 1], shade);
  }
  function drum(mat, x, y, z, r, h, base = r, segments = 24) {
    add(new T.CylinderGeometry(r, base, h, segments), mat, x, y, z);
  }
  function hoop(mat, x, y, z, r, tube) {
    add(new T.TorusGeometry(r, tube, 6, 64), mat, x, y, z);
  }
  function rock(mat, x, y, z, a, b, c, detail = 1) {
    const geo = new T.IcosahedronGeometry(1, detail);
    const p = geo.attributes.position;
    const offset = rand() * 9;
    for (let i = 0; i < p.count; i++) {
      const u = p.getX(i),
        v = p.getY(i),
        d = p.getZ(i);
      const f = 1 + 0.15 * Math.sin(7 * u + offset) * Math.cos(5 * v + 2 * d) + 0.08 * Math.sin(11 * d + v);
      p.setXYZ(i, u * f, v * f, d * f);
    }
    geo.computeVertexNormals();
    add(geo, mat, x, y, z, [0, rand() * PI, rand() * 0.45 - 0.225], [a, b, c], 0.65 + rand() * 0.45);
  }
  // Soft light scattered by mist around bright lens and furnace elements.
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const ctx = c.getContext('2d'),
    grad = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
  for (const [p, a] of [
    [0, 1],
    [0.12, 0.55],
    [0.38, 0.18],
    [1, 0],
  ])
    grad.addColorStop(p, 'rgba(255,255,255,' + a + ')');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 128, 128);
  const soft = new T.CanvasTexture(c);
  function halo(x, y, z, color, a, b = a, opacity = 0.55) {
    const m = new T.Sprite(
      new T.SpriteMaterial({
        map: soft,
        color,
        transparent: true,
        depthWrite: false,
        opacity,
        blending: T.AdditiveBlending,
        toneMapped: false,
      }),
    );
    m.scale.set(a, b, 1);
    m.position.set(x, y, z);
    g.add(m);
    return m;
  }
  function arch(x, y, z, r, thick, depth, mat) {
    // Radial stone voussoirs, with individual weathering.
    for (let i = 0; i < 17; i++) {
      const a = (i * PI) / 17 + 0.005,
        b = ((i + 1) * PI) / 17 - 0.005;
      const shape = new T.Shape();
      const outer = r + thick * (i === 8 ? 1.24 : 1);
      shape.moveTo(Math.cos(a) * r, Math.sin(a) * r);
      for (const [u, v] of [
        [b, r],
        [b, outer],
        [a, outer],
      ])
        shape.lineTo(Math.cos(u) * v, Math.sin(u) * v);
      shape.closePath();
      add(
        new T.ExtrudeGeometry(shape, { depth, bevelSize: 0.009, bevelThickness: 0.01, bevelSegments: 1 }),
        mat,
        x,
        y,
        z,
        [],
        [1, 1, 1],
        0.7 + 0.5 * rand(),
      );
    }
  }
  function column(x, y, z, h, r, mat) {
    drum(mat, x, y + h / 2, z, r * 0.83, h, r, 16);
    for (let i = 0; i < 12; i++) {
      const a = (i * PI) / 6;
      drum(mat, x + Math.cos(a) * r * 0.88, y + h / 2, z + Math.sin(a) * r * 0.88, r * 0.108, h * 0.91, r * 0.15, 6);
    }
    for (const s of [0, h]) {
      block(mat, x, y + s, z, r * 2.9, 0.21, r * 2.9, 0.04);
      for (let i = 1; i <= 3; i++)
        drum(i === 2 ? trim : mat, x, y + s + (s ? -1 : 1) * 0.115 * i, z, r * (1.34 - i * 0.08), 0.105);
    }
  }
  function hangingBanner(x, y, z, length) {
    const geo = new T.PlaneGeometry(0.86, length, 8, 20);
    const attr = geo.attributes.position;
    const base = attr.array.slice();
    const flag = new T.Mesh(
      geo,
      new T.MeshStandardMaterial({ color: frost ? '#6c1124' : '#971d32', side: T.DoubleSide, roughness: 0.84 }),
    );
    // Woven borders and a central star follow the waving fabric UVs.
    flag.material.onBeforeCompile = (shader) => {
      shader.vertexShader =
        'varying vec2 cloth;\n' +
        shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\ncloth=uv;');
      shader.fragmentShader =
        'varying vec2 cloth;\n' +
        shader.fragmentShader.replace(
          '#include <color_fragment>',
          `
        #include <color_fragment>
        vec2 q=(cloth-vec2(.5,.62))*vec2(1.,2.6);
        float r=length(q),a=atan(q.y,q.x);
        float gold=step(abs(abs(q.x)-.437),.011)+step(abs(r-.242),.008);
        gold+=step(r,.08+.19*pow(abs(cos(4.*a)),8.));
        diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.81,.52,.23),min(1.,gold)*.81);
        diffuseColor.rgb*=.81+.19*sin(cloth.x*24.);
      `,
        );
    };
    flag.position.set(x, y - length / 2, z);
    g.add(flag);
    block(trim, x, y, z, 1.16, 0.055, 0.055);
    animate.push((t) => {
      for (let i = 0; i < attr.count; i++) {
        const u = base[3 * i],
          v = 0.5 - base[3 * i + 1] / length;
        attr.setXYZ(
          i,
          u + v * 0.38 * Math.sin(t * 1.7 + v * 4 + x),
          base[3 * i + 1] + v ** 9 * Math.abs(u) * 0.9,
          v * 0.24 * Math.sin(6 * u + v * 6 + t * 3),
        );
      }
      attr.needsUpdate = true;
      geo.computeVertexNormals();
    });
  }
  function gear(x, y, z, r, dir) {
    const wheel = new T.Group();
    wheel.position.set(x, y, z);
    g.add(wheel);
    const b = batch(wheel);
    for (const s of [0.32, 0.85, 1]) b.add(new T.TorusGeometry(r * s, r * 0.058, 8, 48), s === 0.85 ? trim : dark, 0, 0, 0);
    for (let i = 0; i < 28; i++) {
      const a = (i * PI) / 14;
      b.add(new T.BoxGeometry(0.14 * r, 0.17 * r, 0.22 * r), dark, Math.sin(a) * r * 1.04, Math.cos(a) * r * 1.04, 0, [
        0,
        0,
        -a,
      ]);
      if (i % 4 === 0)
        b.add(new T.BoxGeometry(0.12 * r, 0.7 * r, 0.15 * r), main, Math.sin(a) * r * 0.57, Math.cos(a) * r * 0.57, 0, [
          0,
          0,
          -a,
        ]);
    }
    b.flush();
    animate.push((t) => (wheel.rotation.z = dir * t * 0.23));
  }
  // Recessed, bevelled landing surfaces match the simulation at y=0.
  const depth = machine ? 2.75 : 3.05;
  const front = depth / 2;
  deck(id, g, L.w, depth, white);
  for (const p of L.plats) {
    block(white, p.x, p.y - 0.083, -.81, p.w, 0.166, 1.76, 0.04);
    block(machine ? dark : main, p.x, p.y - 0.216, -.84, p.w * 0.88, 0.13, 1.54, 0.04);
    block(lit, p.x, p.y - 0.07, 0.074, p.w * 0.96, 0.019, 0.026);
    // Inset tread plates and recessed supports share the stage's material batches.
    const count = Math.ceil(p.w * (machine ? 5 : 2.3));
    for (let i=0;i<count;i++) {
      const x = p.x + ((i+.5)/count-.5)*p.w;
      block(machine ? dark : white,x,p.y-.006,-.79,p.w/count-.018,.024,1.46,0,0,.76+.21*rand());
      if (machine) block(trim,x,p.y-.211,-.041,.032,.115,.06,0,.42);
      if (frost) {
        const h = .18+.45*rand();
        add(new T.ConeGeometry(.07,h,5),main,x,p.y-.22-h/2,-.24,[Math.PI,0,0]);
      }
    }
    if (!machine && !frost) {
      block(trim,p.x,p.y-.285,-.84,p.w*.67,.049,1.35,.012);
      block(stratum,p.x,p.y-.36,-.85,p.w*.45,.124,1.12,.035);
      hoop(trim,p.x,p.y-.23,-.022,.133,.019);
      add(new T.OctahedronGeometry(.089),lit,p.x,p.y-.23,-.018);
    }
    for (const sign of [-1, 1]) {
      add(new T.CylinderGeometry(.036,.036,.036,8),dark,p.x+sign*p.w*.4,p.y-.146,.101,[PI/2,0,0]);
      block(trim, p.x + sign * p.w * 0.4, p.y - 0.152, -.80, 0.088, 0.274, 1.79, 0.018);
      if (machine) {
        const v = p.x + sign * p.w * 0.31;
        drum(dark, v, p.y - 0.31, -1.1, 0.23, 0.19, 0.14);
        drum(lit, v, p.y - 0.42, -1.1, 0.135, 0.045);
        halo(v, p.y - 0.47, -1.04, emission, 0.56, 0.5);
      }
    }
  }

  if (machine) {
    // Structural beams, recessed heat exchangers and service pipes.
    block(dark, 0, -0.65, 0, L.w - 0.16, 0.88, depth - 0.34, 0.09);
    for (const y of [-0.27, -1.09]) {
      block(main, 0, y, 0, L.w, 0.135, depth + 0.05, 0.035);
      block(trim, 0, y - 0.062, front + 0.04, L.w, 0.039, 0.04);
    }
    for (let i = 0; i < 9; i++) {
      const a = L.w / 9,
        x = -w + (i + 0.5) * a;
      block(trim, x, -0.18, 0, 0.115, 0.2, depth + 0.12, 0.025);
      block(dark, x, -0.66, front - 0.03, a - 0.12, 0.62, 0.21, 0.055);
      block(id === 1 ? lit : dark, x, -0.66, front + 0.082, a - 0.24, 0.085, 0.024);
      if (id === 1)
        for (let j = -3; j <= 3; j++) block(main, x + j * 0.12, -0.66, front + 0.115, 0.073, 0.51, 0.12, 0.01, -0.31);
      else {
        block(dark, x, -0.66, front + 0.113, a - 0.27, 0.314, 0.055, 0.024);
        block(trim, x, -0.66, front + 0.147, a - 0.33, 0.068, 0.024);
      }
      for (const s of [-1, 1]) {
        block(main, x + s * (a / 2 - 0.078), -0.66, front, 0.132, 0.75, 0.34, 0.025);
        for (const y of [-0.4, -0.92])
          add(new T.CylinderGeometry(0.041, 0.041, 0.04, 6), trim, x + s * (a / 2 - 0.078), y, front + 0.18, [PI / 2, 0, 0]);
      }
      if (i % 2 === 0) halo(x, -0.66, front + 0.22, emission, 1.4, 0.91, 0.34);
      block(main, x, -1.52, 0.7, 0.13, 1.22, 0.19, 0, i % 2 ? 0.81 : -0.81);
    }
    // Exposed cable loops and riveted diagonal trusses below the deck.
    for (const s of [-1, 1]) {
      for (let i = 0; i < 4; i++) {
        const x = s * (1.1 + i * 1.23);
        const path = new T.CatmullRomCurve3([
          vec(x - 0.99, -0.81, 0.66),
          vec(x - 0.6, -1.29, 0.79),
          vec(x, -1.52 - 0.23 * (i % 2), 1),
          vec(x + 0.74, -1.12, 0.84),
        ]);
        add(new T.TubeGeometry(path, 20, 0.046, 6, false), dark, 0, 0, 0);
      }
      block(main, s * w * 0.71, -1.16, 0.49, 0.94, 0.53, 1.63, 0.051);
      for (let i = 0; i < 7; i++) block(trim, s * w * 0.71 - 0.31 + i * 0.101, -1.16, 1.32, 0.033, 0.34, 0.036);
    }
    for (let i = 0; i < 8; i++) {
      const x = -w + ((i + 0.5) * L.w) / 8;
      block(main, x, -0.665, front + 0.24, 0.12, 1.32, 0.14, 0.021, i % 2 ? 0.94 : -0.94);
      for (const sign of [-1, 1])
        add(
          new T.CylinderGeometry(0.049, 0.049, 0.031, 8),
          trim,
          x + sign * 0.43,
          -0.665 + sign * (i % 2 ? -0.31 : 0.31),
          front + 0.317,
          [PI / 2, 0, 0],
        );
    }
  }
  if (id === 1) {
    gear(0, -0.77, front + 0.55, 0.515, -1);
    for (const s of [-1, 1]) {
      g.add(chain([s * (w - 0.21), 0.01, -1], [s * (w + 3.5), 10, -5], main, 0.28));
      gear(s * 8.45, 1.51, -5.7, 1.82, s);
      gear(s * 6.53, -1.17, -5.7, 1.14, -s * 2);
      animate.push(spill(g, s * (w - 0.39), front + 0.16, s));
      for (let j = 0; j < 3; j++) {
        const x = s * (10.35 + j * 2.9),
          z = -10 - j;
        drum(dark, x, 1, z, 1, 26, 1.48);
        for (let k = 0; k < 9; k++) {
          drum(main, x, k * 1.35 - 4, z, 1.47, 0.23);
          drum(lit, x, k * 1.35 - 4.16, z, 1.39, 0.07);
        }
        block(lit, x + 1.5, 0, z, 0.23, 18, 0.26);
        halo(x + 1.5, 0.6, z + 0.4, '#ff4900', 2.6, 17);
      }
    }
    // Truss bridge across the furnace shaft.
    for (const y of [-2.55, -1.55]) block(main, 0, y, -8, 26, 0.19, 1.2);
    for (let j = -14; j <= 14; j++) block(dark, j, -2.05, -7.55, 0.115, 1.45, 0.12, 0, j % 2 ? 0.78 : -0.78);
    halo(0, -2, -5, '#ff5a05', 13, 4, 0.8);
  }
  if (id === 2) {
    // Towers use emissive windows, with different floor heights and roof lines.
    const glass = solid('#172038', 0.64, 0.24);
    const windows = [light('#5076a0'), light('#308ca6'), light('#93467a'), light('#e69273')];
    for (let i = -7; i <= 7; i++) {
      if (Math.abs(i) < 5) continue;
      const x = i * 2.45,
        z = -10 - rand() * 9,
        top = rand() * 6 - 4 + (Math.abs(i) < 3 ? -4 : 0);
      block(glass, x, top - 9, z, 2.15, 18, 2.6, 0.08);
      block(dark, x, top + 0.23, z, 1.64, 0.46, 2);
      block(i % 2 ? lit : hot, x - 0.94, top - 8, z + 1.31, 0.038, 15, 0.04);
      for (let row = 0; row < 28; row++)
        for (let col = 0; col < 5; col++) {
          if (rand() < 0.51) continue;
          block(windows[Math.floor(rand() * 4)], x - 0.68 + col * 0.35, top - 0.4 - row * 0.36, z + 1.31, 0.24, 0.13, 0.012);
        }
      if (i % 3 === 0) {
        drum(dark, x, top + 1.18, z, 0.04, 1.6);
        halo(x, top + 2, z, '#ff1641', 0.6);
      }
    }
    for (const s of [-1, 1]) {
      block(main, s * w * 0.71, -7, -0.23, 0.96, 12, 1.15);
      block(s < 0 ? hot : lit, s * w * 0.71, -7, 0.36, 0.065, 12, 0.031);
      block(dark, s * (w - 0.1), 0.11, -1, 0.17, 0.22, 0.17);
      halo(s * (w - 0.1), 0.24, -1, '#ff1845', 0.65);
      const ship = new T.Group();
      g.add(ship);
      const b = batch(ship);
      b.add(new RoundedBoxGeometry(1.65, 0.32, 0.67, 2, 0.12), dark, 0, 0, 0);
      b.add(new T.BoxGeometry(1.26, 0.052, 0.1), s > 0 ? hot : lit, 0, 0.02, 0.34);
      b.add(new T.BoxGeometry(2.28, 0.035, 0.07), lit, -s * 1.72, -0.08, 0);
      b.flush();
      animate.push((t) =>
        ship.position.set(s * (((t * 4.5 + 9 * s + 30) % 32) - 16), s * 1.15 + 2 + Math.sin(t) * 0.21, -6),
      );
    }
    for (const sign of [-1, 1]) {
      for (let i = 0; i < 6; i++) {
        const x = sign * (w - 0.12 - 0.44 * i);
        block(dark, x, 0.31, -1.31, 0.049, 0.63, 0.054);
        if (i % 2 === 0) {
          block(hot, x, 0.66, -1.31, 0.059, 0.089, 0.059);
          halo(x, 0.66, -1.3, '#ff2151', 0.56);
        }
      }
      for (const y of [0.19, 0.51]) block(trim, sign * (w - 1.22), y, -1.31, 2.26, 0.041, 0.048);
      for (let i = 0; i < 3; i++) {
        const x = sign * (1.05 + i * 1.69);
        block(hot, x, -0.115, front + 0.02, 0.47, 0.049, 0.03);
        halo(x, -0.11, front + 0.09, '#ff1690', 1.5, 0.61, 0.67);
      }
    }
  }
  if (id === 0) {
    block(stratum, 0, -0.49, 0, L.w - 0.16, 0.53, depth - 0.19, 0.07);
    block(trim, 0, -0.26, 0, L.w + 0.035, 0.065, depth + 0.04, 0.019);
    for (let i = 0; i < 19; i++) {
      const x = ((i - 9) * w) / 10;
      const h = (1 - Math.abs(x) / w) * 1.65 + 0.5 + rand() * 0.56;
      rock(stratum, x, -h * 0.63 - 0.41, 0, 0.53 + rand() * 0.45, h * 0.51, 1.46, 2);
      rock(main, x, -0.81 - rand() * 0.29, 1.09, 0.54, 0.52 + rand() * 0.29, 0.39, 2);
    }
  }
  if (id === 0) {
    // Tiered stone fascia and a carved central medallion.
    for (let i = 0; i < 12; i++) {
      const x = L.w * ((i + 0.5) / 12 - 0.5);
      block(main, x, -0.68, front - 0.15, L.w / 12 - 0.012, 0.78, 0.36, 0.05, 0, 0.74 + rand() * 0.35);
      block(trim, x, -0.48, front + 0.039, L.w / 12 - 0.08, 0.044, 0.038);
      block(main, x, -1.09, front - 0.11, L.w / 12 - 0.04, 0.15, 0.36, 0.036);
      for (let j = -2; j <= 2; j++) block(trim, x + j * 0.143, -0.77, front + 0.051, 0.074, 0.074, 0.036, 0, PI / 4);
    }
    add(new T.CylinderGeometry(0.61, 0.64, 0.19, 32), stratum, 0, -0.71, front + 0.12, [PI / 2, 0, 0]);
    for (const r of [0.33, 0.42, 0.6]) hoop(r === 0.42 ? lit : trim, 0, -0.71, front + 0.235, r, 0.034);
    for (let i = 0; i < 8; i++) block(trim, 0, -0.71, front + 0.25, 0.061, 0.68, 0.051, 0, (i * PI) / 4);
    halo(0, -0.71, front + 0.32, emission, 1.45);
  }
  if (id === 0) {
    for (const s of [-1, 1]) {
      const x = s * 5.58;
      column(x, -1.5, -3.8, 5.5, 0.41, main);
      hangingBanner(x, 3.63, -3.18, 2.5);
      g.add(chain([s * (w - 0.32), -0.29, 0], [s * 10, -5, 1], trim, 0.24));
      for (let i = 0; i < 7; i++) {
        const u = s * (6 + i * 1.9),
          z = -17 - rand() * 8,
          y = rand() * 3 - 6;
        rock(stratum, u, y, z, 1.25, 1.65, 1.11);
        column(u, y + 1.33, z, 1 + rand() * 3, 0.25, main);
      }
    }
    for (let i = 0; i < 3; i++) {
      const r = 3.3 + i * 0.22;
      hoop(i === 1 ? lit : trim, 0, 2.62, -9, r, i === 1 ? 0.023 : 0.087);
    }
    for (let j = 0; j < 48; j++) {
      const a = (j * PI) / 24;
      block(
        j % 6 ? trim : lit,
        3.51 * Math.sin(a),
        2.62 + 3.51 * Math.cos(a),
        -8.95,
        0.073,
        j % 6 ? 0.19 : 0.56,
        0.15,
        0,
        -a,
      );
    }
  }
  if (id === 3) {
    const solidVine = solid('#45602b', 0.04, 0.96),
      coral = solid('#ed60aa', 0.02, 0.7);
    // The arch openings remain clear all the way through to the water.
    for (let j = -3; j <= 3; j++) {
      const x = j * 1.94;
      arch(x, -1.23, front - 0.53, 0.71, 0.295, 0.53, main);
      for (const side of [-1, 1]) column(x + side * 0.87, -2.13, front - 0.26, 0.89, 0.163, main);
      for (let i = 0; i < 24; i++) {
        const u = x + rand() * 1.89 - 0.945;
        const len = 0.085 + rand() ** 3 * 0.71;
        for (let k = 0; k < len; k += 0.083) {
          const offset = Math.sin(k * 11 + i) * 0.04;
          add(new T.SphereGeometry(0.05, 5, 4).scale(0.67, 1.48, 0.4), solidVine, u + offset, -0.245 - k, front + 0.084, [
            0,
            0.2,
            offset * 17,
          ]);
        }
        rock(main, u, -0.246, front, 0.12, 0.065, 0.088);
        add(new T.ConeGeometry(0.018 + rand() * 0.035, len, 5), solidVine, u, -0.24 - len / 2, front + 0.03, [PI, 0, 0]);
      }
    }
    for (const sign of [-1, 1]) {
      for (let i = 0; i < 4; i++) {
        const x = sign * (8.21 + i * 1.12);
        column(x, -3.1, -5 - i * 2, 5.44, 0.43, main);
        arch(x, 2.34, -5.36 - i * 2, 1.23, 0.37, 0.68, main);
      }
      for (let i = 0; i < 12; i++) {
        const x = sign * (6.6 + rand() * 1.38),
          z = rand() * 2;
        rock(stratum, x, -1.25, z, 0.58, 0.54, 0.47);
        for (let k = -2; k <= 2; k++) {
          const len = 0.19 + rand() * 0.42;
          add(new T.ConeGeometry(0.048, len, 5), k % 2 ? lit : coral, x + 0.075 * k, -1.1 + len * 0.5, z, [0, 0, -0.35 * k]);
        }
      }
    }
  }
  if (frost) {
    for (let j = -10; j <= 10; j++) {
      const x = j * 0.54;
      rock(white, x, -0.18, 1.39, 0.42, 0.145 + rand() * 0.093, 0.21);
      for (let k = 0; k < 3; k++) {
        const h = 0.2 + rand() * 0.8;
        add(new T.ConeGeometry(0.051 + rand() * 0.055, h, 6), k === 1 ? white : main, x + k * 0.16, -0.29 - h / 2, 1.47, [
          PI,
          0,
          rand() * 0.13,
        ]);
      }
    }
    const crystal = new T.MeshStandardMaterial({
      color: '#b7e5ff',
      emissive: '#08314d',
      roughness: 0.18,
      metalness: 0.37,
      flatShading: true,
    });
    arch(0, -6.19, -0.52, 5.18, 0.62, 1.93, main);
    for (const s of [-1, 1]) {
      for (let i = 0; i < 9; i++) {
        const x = s * (3.2 + i * 0.31);
        rock(main, x, -1.36, 0.25, 0.7, 1.24, 0.9, 2);
        const len = 0.52 + rand() ** 2 * 1.49;
        add(new T.CylinderGeometry(0.17, 0.01, len, 6), crystal, x, -len * 0.49 - 0.36, 1.06, [
          0,
          0,
          s * (rand() - 0.45) * 0.32,
        ]);
        halo(x, -1.5, 1.41, '#0db9ff', 0.73, 2.41, 0.4);
      }
      column(s * 6.51, -1.6, -3.75, 5.76, 0.39, main);
      hangingBanner(s * 5.78, 3.85, -3.5, 2.54);
      arch(s * 8.13, 4.17, -4.18, 1.32, 0.5, 0.6, main);
      const x = s * 5.17;
      column(x, -1.5, -2.21, 2.3, 0.29, main);
      drum(dark, x, 1.02, -2.21, 0.48, 0.32, 0.19);
      const fire = halo(x, 1.47, -2.17, '#ff7327', 1.83, 2.54, 0.92);
      const lamp = new T.PointLight('#ff7521', 6, 4);
      lamp.position.set(x, 1.42, -2.15);
      g.add(lamp);
      const flame = new T.Mesh(
        new T.PlaneGeometry(0.99, 1.28),
        new T.ShaderMaterial({
          uniforms: { uTime: { value: 0 } },
          transparent: true,
          depthWrite: false,
          blending: T.AdditiveBlending,
          vertexShader: `varying vec2 v;
          void main(){v=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
          fragmentShader: `varying vec2 v;uniform float uTime;
          void main(){
            float t=uTime, y=v.y, x=(v.x-.5)*2.;
            x+=y*(.22*sin(8.*y-5.*t)+.085*cos(17.*y-7.*t));
            float flicker=sin(13.*x+7.*y-6.*t)*.07+sin(26.*x-13.*y+9.*t)*.04;
            float strength=.72-.84*y-abs(x)+flicker;
            vec3 c=mix(vec3(1.,.14,.01),vec3(1.,.91,.45),smoothstep(.04,.47,strength));
            gl_FragColor=vec4(c,smoothstep(-.12,.11,strength)*smoothstep(0.,.09,y));
          }`,
        }),
      );
      flame.position.copy(lamp.position);
      flame.position.y = 1.71;
      g.add(flame);
      animate.push((t) => {
        const f = 1 + 0.17 * Math.sin(14 * t + x) + 0.12 * Math.cos(21 * t);
        lamp.intensity = 7 * f;
        fire.scale.y = 2.51 * f;
        flame.material.uniforms.uTime.value = t + x;
      });
    }
  }
  horizon({ id, g, add, block, drum, rock, halo, animate, rand, main, trim, dark, lit, hot, stratum });
  flush();
  return (t) => {
    for (const fn of animate) fn(t);
  };
}
