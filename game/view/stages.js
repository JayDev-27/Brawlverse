import { atmosphere } from './horizon.js';
import { buildWorld } from './world.js';
// Combat and the gallery share world geometry, light rigs and weather.
import * as THREE from 'three';
import { STAGES, SUB } from '../sim/sim.js';

const U = 1 / (SUB * 100); // sub-pixels -> scene units

/* ------------------------------------------------------------------ shared GLSL */

const NOISE = /* glsl */ `
  float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float noise(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1, 0)), u.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), u.x), u.y);
  }
  float fbm(vec2 p) {
    float v = 0.0, a = 0.5;
    for (int i = 0; i < 5; i++) { v += a * noise(p); p = p * 2.03 + 11.7; a *= 0.5; }
    return v;
  }
`;

// drifting points (embers, rain, bubbles, snow), animated entirely on the GPU
function particles({ count, box, size, color, vel, sway = 0, additive = true, opacity = 1, stretch = 0 }) {
  const g = new THREE.BufferGeometry();
  const p = new Float32Array(count * 3);
  const s = new Float32Array(count);
  for (let i = 0; i < count; i++) {
    p[i * 3] = (Math.random() - 0.5) * box[0];
    p[i * 3 + 1] = Math.random() * box[1];
    p[i * 3 + 2] = (Math.random() - 0.5) * box[2];
    s[i] = Math.random();
  }
  g.setAttribute('position', new THREE.BufferAttribute(p, 3));
  g.setAttribute('aSeed', new THREE.BufferAttribute(s, 1));
  const mat = new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uBox: { value: new THREE.Vector3(...box) },
      uBase: { value: 0 },
      uVel: { value: new THREE.Vector3(...vel) },
      uSize: { value: size * Math.min(window.devicePixelRatio || 1, 1.75) },
      uColor: { value: new THREE.Color(color) },
      uSway: { value: sway },
      uOpacity: { value: opacity },
      uStretch: { value: stretch },
    },
    vertexShader: /* glsl */ `
      attribute float aSeed;
      uniform float uTime, uSize, uSway, uBase;
      uniform vec3 uBox, uVel;
      varying float vA;
      void main() {
        vec3 q = position + uVel * uTime * (0.6 + aSeed * 0.8);
        q.x += sin(uTime * (0.6 + aSeed) + aSeed * 40.0) * uSway;
        q.y = mod(q.y, uBox.y);
        float fy = q.y / uBox.y;
        q.x = mod(q.x + uBox.x * 0.5, uBox.x) - uBox.x * 0.5;
        q.y += uBase;
        vec4 mv = modelViewMatrix * vec4(q, 1.0);
        gl_Position = projectionMatrix * mv;
        gl_PointSize = uSize * (0.5 + aSeed) * 10.0 / -mv.z;
        vA = smoothstep(0.0, 0.12, fy) * smoothstep(1.0, 0.85, fy);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor;
      uniform float uOpacity, uStretch;
      varying float vA;
      void main() {
        vec2 c = gl_PointCoord - 0.5;
        c.x *= 1.0 + uStretch * 6.0;
        float a = smoothstep(0.5, 0.0, length(c)) * vA * uOpacity;
        gl_FragColor = vec4(uColor * a, a);
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
  });
  const pts = new THREE.Points(g, mat);
  pts.frustumCulled = false;
  return {
    mesh: pts,
    set base(y) {
      mat.uniforms.uBase.value = y;
    },
    update(t) {
      mat.uniforms.uTime.value = t;
    },
  };
}

// a flat animated surface far below (lava) or around (water) the stage
function surface({ y, size = 220, kind, colorA, colorB, opacity = 1, fog = '#000000' }) {
  const mat = new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uA: { value: new THREE.Color(colorA) },
      uB: { value: new THREE.Color(colorB) },
      uFog: { value: new THREE.Color(fog) },
    },
    vertexShader: /* glsl */ `
      uniform float uTime;
      varying vec2 vW;
      varying float vDist;
      void main() {
        vec4 w = modelMatrix * vec4(position, 1.0);
        w.y+=.079*sin(w.x*1.29+uTime)*cos(w.z*.86+uTime*.74);
        vW = w.xz;
        vec4 mv = viewMatrix * w;
        vDist = -mv.z;
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader:
      NOISE +
      /* glsl */ `
      uniform float uTime;
      uniform vec3 uA, uB, uFog;
      varying vec2 vW;
      varying float vDist;
      void main() {
        vec2 p = vW * ${kind === 'lava' ? '0.36' : '0.35'};
        ${
          kind === 'lava'
            ? `
        float n = fbm(p + vec2(uTime * 0.05, uTime * 0.03));
        float veins = smoothstep(0.42, 0.6, fbm(p * 1.7 - vec2(uTime * 0.08, 0.0) + n));
        vec3 c = mix(uA * 0.049, uA * 0.55, n) + uB * veins * 0.68;
        c+=vec3(1.,.41,.09)*pow(max(0.,1.-abs(n-.43)*3.1),8.)*fbm(p*6.+uTime*.18);
        float a = .94;`
            : `
        float n = fbm(p + vec2(uTime * 0.07, uTime * 0.05));
        float m = fbm(p * 1.9 - vec2(uTime * 0.06, -uTime * 0.04) + n);
        float caustic = pow(1.0 - abs(m - n) * 2.0, 6.0);
        vec3 c = mix(uA, uB, n) + vec3(0.19, 0.86, 0.75) * caustic * 0.46;
        float a = ${opacity.toFixed(2)};`
        }
        c = mix(c, uFog, smoothstep(18.0, 70.0, vDist));
        gl_FragColor = vec4(c, a * (1.0 - smoothstep(22.0, 51.0, vDist)));
        #include <colorspace_fragment>
      }
    `,
    transparent: true,
    depthWrite: false,
    fog: false,
  });
  const m = new THREE.Mesh(new THREE.PlaneGeometry(size, size, 104, 104), mat);
  m.rotation.x = -Math.PI / 2;
  m.position.y = y;
  return {
    mesh: m,
    update(t) {
      mat.uniforms.uTime.value = t;
    },
  };
}

// a chain of links between two points, as one instanced mesh
function chain(from, to, mat, link = 0.2) {
  const a = new THREE.Vector3(...from);
  const b = new THREE.Vector3(...to);
  const dir = b.clone().sub(a);
  const n = Math.max(2, Math.floor(dir.length() / (link * 0.94)));
  const geo = new THREE.TorusGeometry(link * 0.5, link * 0.13, 6, 12);
  const im = new THREE.InstancedMesh(geo, mat, n);
  const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.clone().normalize());
  const spin = new THREE.Quaternion();
  const m = new THREE.Matrix4();
  for (let i = 0; i < n; i++) {
    const p = a.clone().lerp(b, i / (n - 1));
    spin.setFromAxisAngle(new THREE.Vector3(0, 1, 0), (i % 2) * Math.PI * 0.5);
    const r = q.clone().multiply(spin);
    m.compose(p, r, new THREE.Vector3(0.78, 1.48, 1));
    im.setMatrixAt(i, m);
  }
  im.castShadow = true;
  return im;
}

// the sim's geometry in scene units
function layout(st) {
  const m = st.main;
  return {
    w: (m.right - m.left) * U,
    h: (m.top - m.bottom) * U,
    cx: ((m.left + m.right) / 2) * U,
    top: m.top * U,
    plats: st.platforms.map((p) => ({ w: (p.right - p.left) * U, x: ((p.left + p.right) / 2) * U, y: p.top * U })),
  };
}

/* ------------------------------------------------------------------ the stages */

function provingGrounds(st, g) {
  const dust = particles({ count: 200, box: [26, 12, 12], size: 1.8, color: '#ffdcaa', vel: [0.5, 0.35, 0], sway: 0.6 });
  g.add(dust.mesh);
  return {
    mood: {
      bg: '#372737',
      fog: ['#714766', 17, 65],
      hemi: ['#adbfff', '#573750', 0.8],
      key: ['#ffe0b8', 2.6],
      exposure: 1.05,
    },
    update(t) {
      dust.update(t);
    },
  };
}

function cinderForge(st, g) {
  const sea = surface({ y: -4.9, kind: 'lava', colorA: '#ff3c0a', colorB: '#ffb04a', fog: '#2a0c05' });
  g.add(sea.mesh);
  const under = new THREE.PointLight('#ff5a14', 70, 26, 1.5);
  under.position.set(0, -4.5, 1.5);
  g.add(under);
  const embers = particles({ count: 260, box: [34, 16, 14], size: 1.6, color: '#ff8a3a', vel: [0.15, 1.1, 0], sway: 0.6 });
  embers.base = -6;
  g.add(embers.mesh);
  return {
    mood: {
      bg: '#1a0805',
      fog: ['#873024', 16, 60],
      hemi: ['#ff9a5a', '#200805', 0.45],
      key: ['#ffb27a', 2.1],
      exposure: 1.0,
    },
    update(t) {
      sea.update(t);
      embers.update(t);
      under.intensity = 55 + Math.sin(t * 2.3) * 8 + Math.sin(t * 5.1) * 4;
    },
  };
}

function neonAbyss(st, g) {
  const rain = particles({
    count: 900,
    box: [36, 18, 16],
    size: 0.9,
    color: '#a8dcff',
    vel: [-0.6, -14, 0],
    additive: true,
    opacity: 0.4,
    stretch: 1,
  });
  rain.base = -4;
  g.add(rain.mesh);
  const city = new THREE.PointLight('#ff3df0', 30, 24, 1.6);
  city.position.set(-6, -4, 2);
  const city2 = new THREE.PointLight('#2de2ff', 30, 24, 1.6);
  city2.position.set(6, -4, 2);
  g.add(city, city2);
  return {
    mood: {
      bg: '#0a0614',
      fog: ['#1a0b2a', 16, 49],
      hemi: ['#ff7be3', '#06121a', 0.45],
      key: ['#d8e6ff', 1.8],
      exposure: 1.05,
    },
    update(t) {
      rain.update(t);
    },
  };
}

function sunkenColosseum(st, g) {
  const water = surface({ y: -1.41, kind: 'water', colorA: '#05343c', colorB: '#0d7f8a', opacity: 0.41, fog: '#06303a' });
  g.add(water.mesh);
  const bubbles = particles({
    count: 160,
    box: [30, 12, 10],
    size: 1.1,
    color: '#8ff6ff',
    vel: [0, 0.5, 0],
    sway: 0.25,
    opacity: 0.7,
  });
  bubbles.base = -1;
  g.add(bubbles.mesh);
  // shafts of light from the surface far above
  const rayMat = new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0 } },
    vertexShader: /* glsl */ `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
    fragmentShader: /* glsl */ `
      uniform float uTime; varying vec2 vUv;
      void main(){
        float a = smoothstep(0.0, 0.5, vUv.x) * smoothstep(1.0, 0.5, vUv.x) * smoothstep(0.0, 0.6, vUv.y);
        a *= 0.08 + 0.04 * sin(uTime * 0.7 + vUv.y * 3.0);
        gl_FragColor = vec4(vec3(0.19, 0.81, 0.87), a*1.36);
      }`,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  for (const [x, r] of [
    [-6, 0.34],
    [-4, 0.29],
    [-2.6, 0.22],
    [-1, 0.18],
    [1.5, -0.12],
    [4, -0.25],
    [5.2, -0.31],
    [7, -0.37],
  ]) {
    const ray = new THREE.Mesh(new THREE.PlaneGeometry(2.4, 26), rayMat);
    ray.position.set(x, 9, -4);
    ray.rotation.z = r;
    g.add(ray);
  }
  return {
    mood: {
      bg: '#031a1f',
      fog: ['#095569', 14, 57],
      hemi: ['#86fff0', '#04161a', 0.6],
      key: ['#dcfff7', 2.0],
      exposure: 1.05,
    },
    update(t) {
      water.update(t);
      bubbles.update(t);
      rayMat.uniforms.uTime.value = t;
    },
  };
}

function frostspireSummit(st, g) {
  const flakes = particles({
    count: 500,
    box: [36, 16, 14],
    size: 1.3,
    color: '#ffffff',
    vel: [0.8, -1.2, 0],
    sway: 0.8,
    additive: false,
    opacity: 0.85,
  });
  flakes.base = -4;
  g.add(flakes.mesh);
  return {
    mood: {
      bg: '#060a1a',
      fog: ['#4468a1', 15, 53],
      hemi: ['#a8d6ff', '#0a1020', 0.55],
      key: ['#e8f1ff', 2.1],
      exposure: 1.05,
    },
    update(t) {
      flakes.update(t);
    },
  };
}

const BUILDERS = [provingGrounds, cinderForge, neonAbyss, sunkenColosseum, frostspireSummit];

/** Build stage `id` into a fresh group. Returns { group, mood, update(t), dispose() }. */
export function buildStage(id) {
  const st = STAGES[id];
  const group = new THREE.Group();
  group.name = `stage:${st.name}`;
  const updateWorld = buildWorld(id, layout(st), group, chain);
  const weather = atmosphere(id, group, NOISE);
  const built = BUILDERS[id](st, group);
  const textures = new Set();
  group.traverse((o) => {
    for (const m of [o.material].flat()) {
      if (!m) continue;
      for (const t of [m.map, m.normalMap, m.roughnessMap, ...Object.values(m.uniforms || {}).map((u) => u.value)])
        if (t?.isTexture && !t.isRenderTargetTexture) textures.add(t);
    }
  });
  return {
    group,
    mirror: group.children.find((o) => o.isReflector),
    get ready() {
      for (const t of textures) if (!t.image) return false;
      return true;
    },
    mood: built.mood,
    update(t) {
      built.update(t);
      updateWorld(t);
      weather(t);
    },
    dispose() {
      const disposed = new Set();
      for (const t of textures) t.dispose();
      group.traverse((o) => {
        if (!o.isSprite) o.geometry?.dispose();
        if (o.isReflector) {
          o.dispose();
          return;
        }
        if (o.isInstancedMesh) o.dispose();
        const mats = Array.isArray(o.material) ? o.material : o.material ? [o.material] : [];
        for (const m of mats) {
          if (disposed.has(m)) continue;
          disposed.add(m);
          m.dispose();
        }
      });
    },
  };
}
