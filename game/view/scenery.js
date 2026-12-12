import { Reflector } from 'three/addons/objects/Reflector.js';
// The project's paintings supply the weathering and inlay on the walkable
// surface. Each tile still has its own bevel, normals and roughness.
import * as T from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const plates = [
  // art, rear Y, front Y, rear half-width and front half-width in artwork UVs
  ['hero_start', 0.643, 0.696, 0.227, 0.263],
  ['stage_cinder', 0.548, 0.641, 0.37, 0.478],
  ['stage_neon', 0.507, 0.606, 0.391, 0.476],
  ['stage_sunken', 0.59, 0.647, 0.362, 0.465],
  ['stage_frostspire', 0.59, 0.655, 0.36, 0.425],
];

export function deck(id, group, width, depth, base) {
  const [name, rear, front, left, right] = plates[id];
  const map = new T.TextureLoader().load('/media/' + name + '.webp');
  map.anisotropy = 8;
  map.channel = 1;
  map.colorSpace = T.SRGBColorSpace;
  const steel = id === 1 || id === 2;
  const mat = new T.MeshStandardMaterial({
    map,
    color: id === 3 ? 0x96c3cd : 0xffffff,
    normalMap: base.normalMap,
    roughnessMap: base.roughnessMap,
    normalScale: new T.Vector2(0.42, 0.42),
    roughness: id === 2 ? 0.55 : 0.87,
    metalness: steel ? 0.3 : 0.08,
    emissiveMap: map,
    emissive: 0xffffff,
    emissiveIntensity: id === 2 ? 0.65 : id === 3 ? 0.08 : 0.24,
  });
  const pieces = [];
  const n = steel ? 9 : 13;
  for (let i = 0; i < n; i++) {
    const a = width / n;
    const g = new RoundedBoxGeometry(a - 0.006, 0.225, depth, 2, 0.023);
    g.translate(-width / 2 + (i + 0.5) * a, -0.1125, 0);
    const { position: p, uv } = g.attributes;
    const uv1 = uv.clone();
    for (let j = 0; j < p.count; j++) {
      const x = p.getX(j),
        z = p.getZ(j),
        y = p.getY(j);
      const k = T.MathUtils.clamp(z / depth + 0.5, 0, 1);
      uv1.setXY(
        j,
        (id === 0 ? 0.66 : 0.5) + (x / width) * 2 * (left + (right - left) * k),
        1 - rear - (front - rear) * k + Math.min(y, 0) * 0.137,
      );
      uv.setXY(j, x, -z);
    }
    g.setAttribute('uv1', uv1);
    pieces.push(g);
  }
  const floor = new T.Mesh(mergeGeometries(pieces), mat);
  floor.receiveShadow = true;
  group.add(floor);
  if (id === 2 || id === 4) group.add(wetSurface(id, width, depth, base.normalMap));
}

// Lava spilling over the forged edges. Geometry follows the lip, then drops
// vertically into the reservoir. Noise flows along arc length in UV space.
export function spill(group, x, z, side) {
  const material = new T.ShaderMaterial({
    uniforms: { time: { value: 0 } },
    side: T.DoubleSide,
    transparent: true,
    depthWrite: false,
    vertexShader: `varying vec2 v;
      void main(){v=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader: `varying vec2 v;uniform float time;
      void main(){
        float t=v.x*38.-time*5.;
        float molten=.52+.24*sin(t+sin(v.y*31.))+.21*cos(1.7*t+v.y*24.);
        float core=pow(max(0.,sin(v.y*6.283)),4.);
        vec3 c=mix(vec3(1.,.065,.003),vec3(1.,.86,.12),clamp(molten*core*1.5,0.,1.));
        gl_FragColor=vec4(c,(.7+.3*molten)*(1.-smoothstep(.72,1.,v.x)));
        #include <colorspace_fragment>
      }`,
  });
  const curve = new T.CatmullRomCurve3([
    new T.Vector3(x, 0, -1.43),
    new T.Vector3(x, 0.01, z - 0.35),
    new T.Vector3(x, -0.05, z + 0.06),
    new T.Vector3(x + side * 0.03, -0.38, z + 0.11),
    new T.Vector3(x + side * 0.08, -4.8, z + 0.19),
  ]);
  const mesh = new T.Mesh(new T.TubeGeometry(curve, 68, 0.073, 10, false), material);
  group.add(mesh);
  return (t) => (material.uniforms.time.value = t);
}

// Oblique clipping keeps everything below the deck out of the mirrored view.
// Distort the reflected image with the same surface normals as the tiles.
export function wetSurface(id, width, depth, normalMap) {
  const shader = Reflector.ReflectorShader;
  const surface = new Reflector(new T.PlaneGeometry(width - 0.04, depth - 0.04), {
    textureWidth: 640,
    textureHeight: 360,
    multisample: 0,
    clipBias: 0.001,
    shader: {
      ...shader,
      vertexShader: shader.vertexShader
        .replace('void main()', 'varying vec2 tile; void main()')
        .replace('vUv =', 'tile=uv; vUv ='),
      fragmentShader: `
        uniform sampler2D tDiffuse, relief;
        varying vec4 vUv;
        varying vec2 tile;
        void main(){
          vec2 at=vUv.xy/vUv.w;
          vec3 n=texture2D(relief,tile*vec2(5.,1.25)).xyz-.5;
          at+=n.xy*vec2(.016,.035);
          vec3 c=texture2D(tDiffuse,at).rgb*.5;
          c+=texture2D(tDiffuse,at+vec2(.001,.005)).rgb*.25;
          c+=texture2D(tDiffuse,at-vec2(.001,.005)).rgb*.25;
          gl_FragColor=vec4(c,clamp(${id === 2 ? '.34' : '.16'}-.57*abs(n.x),.05,.43));
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    },
  });
  // The reflection is only sampled on the deck. Its projected vertical
  // bounds match the real camera on the mirror plane (including camera roll).
  // Keep a margin for normal-map displacement and the three filter taps.
  const target = surface.getRenderTarget();
  const reflect = surface.onBeforeRender;
  const corner = new T.Vector3();
  const eyeSpace = new T.Matrix4();
  surface.onBeforeRender = function(renderer, scene, camera, ...args) {
    eyeSpace.multiplyMatrices(camera.matrixWorldInverse, this.matrixWorld);
    let low=1, high=-1;
    for (const x of [-width/2,width/2]) for (const y of [-depth/2,depth/2]) {
      corner.set(x,y,0).applyMatrix4(eyeSpace);
      if (corner.z >= -camera.near) {
        low=-1;
        high=1;
        break;
      }
      corner.applyMatrix4(camera.projectionMatrix);
      low=Math.min(low,corner.y);
      high=Math.max(high,corner.y);
    }
    const bottom=Math.max(0,Math.floor((low+1)*target.height*.5)-9);
    const top=Math.min(target.height,Math.ceil((high+1)*target.height*.5)+9);
    if (top<=bottom) return;
    target.scissorTest=true;
    target.scissor.set(0,bottom,target.width,top-bottom);
    reflect.call(this,renderer,scene,camera,...args);
  };
  surface.material.uniforms.relief = { value: normalMap };
  surface.material.transparent = true;
  surface.material.depthWrite = false;
  surface.rotation.x = -Math.PI / 2;
  surface.position.y = 0.003;
  surface.renderOrder = -3;
  surface.visible = false;
  return surface;
}
