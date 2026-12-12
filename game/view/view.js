import { createUltimateFX } from './ultimates.js';
import { platformClearance } from './clearance.js';
import { createOrb } from './orb.js';
import { follow } from './motion.js';
import {createLens} from './lens.js';
import { finish } from '../../src/finish.js';
// Draws the sim state with Three.js. It only reads the state: everything here (camera,
// shake, flashes, squash) is presentation and can use floats and randomness freely.

import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { ACT, FIGHTERS, STAGES, SUB, SHIELD_MAX, activeHitboxes, heightOf, intangible, MOVE_IDS } from '../sim/sim.js';
import { loadFighterModel } from './model.js';
import { createPowers } from './powers.js';
import { buildStage } from './stages.js';

// rigged models per fighter, and their moves file (skeleton-only clips, bound by bone name)
const MODELS = {
  Kael: ['/models/ascendant/kael.glb', '/models/mixamo/kael_moves.glb'],
  Nyx: ['/models/ascendant/nyx.glb', '/models/mixamo/nyx_moves.glb'],
  Bramm: ['/models/ascendant/bramm.glb', '/models/mixamo/bramm_moves.glb'],
  Zephra: ['/models/ascendant/zephra.glb', '/models/mixamo/zephra_moves.glb'],
};
const HEAVY = new Set(['rise', 'fsmash', 'usmash', 'dsmash', 'fair', 'bair', 'dair']);

const U = 1 / (SUB * 100); // sub-pixels -> scene units (100 px = 1 unit)

// FX lights stay in the scene so a cast never changes the shader variant.
// Skip the BRDF for lights Three already determined have zero contribution.
const lightChunk = THREE.ShaderChunk.lights_fragment_begin.replace(
  /(getPointLightInfo\([^;]+;[^]*?)RE_Direct\(/,
  '$1if ( directLight.visible ) RE_Direct('
);
const preparedLighting = new WeakSet();
function prepareLighting(material) {
  if (!material?.isMeshStandardMaterial || preparedLighting.has(material)) return;
  preparedLighting.add(material);
  const compile = material.onBeforeCompile;
  const key = material.customProgramCacheKey();
  material.customProgramCacheKey = () => key + '-local-lights';
  material.onBeforeCompile = function(shader, renderer) {
    compile.call(this, shader, renderer);
    shader.fragmentShader = shader.fragmentShader.replace('#include <lights_fragment_begin>', lightChunk);
  };
}

export function createView(canvas, { audio = null } = {}) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.info.autoReset = false; // counted per frame below, shadow pass included

  const lens=createLens(renderer);
  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#0b0912');
  scene.fog = new THREE.Fog('#0b0912', 18, 46);
  const pmrem = new THREE.PMREMGenerator(renderer);
  const room = new RoomEnvironment();
  scene.environment = pmrem.fromScene(room, 0.04).texture;
  room.dispose();
  pmrem.dispose();
  scene.environmentIntensity = 0.43;

  const camera = new THREE.PerspectiveCamera(30, 1, 0.1, 200);
  camera.position.set(0, 2.2, 18);

  /* ---------- light (each stage sets its own mood) ---------- */
  const hemi = new THREE.HemisphereLight('#9fb2ff', '#1a1020', 0.55);
  scene.add(hemi);
  const key = new THREE.DirectionalLight('#fff1e0', 2.4);
  key.position.set(4, 10, 8);
  key.castShadow = true;
  key.shadow.mapSize.set(2048, 1024);
  Object.assign(key.shadow.camera, { left: -9, right: 9, top: 6, bottom: -3, near: 1, far: 30 });
  key.shadow.camera.updateProjectionMatrix();
  key.shadow.bias = -0.0004;
  key.shadow.normalBias = 0.02;
  scene.add(key);
  // rim lights in each player's colour, behind them
  const rims = [new THREE.PointLight('#ffffff', 18, 30, 2), new THREE.PointLight('#ffffff', 18, 30, 2)];
  rims[0].position.set(-9, 4, -3);
  rims[1].position.set(9, 4, -3);
  scene.add(...rims);
  // soft fill from the camera side so dark armour still reads
  const fill = new THREE.DirectionalLight('#cfd8ff', 0.9);
  fill.position.set(-2, 3, 12);
  scene.add(fill);
  /* ---------- stage ---------- */
  let stageId = -1;
  let stageV = null;
  let blastLine = null;
  function setStage(id) {
    if (stageV) {
      scene.remove(stageV.group);
      stageV.dispose();
    }
    if (blastLine) {
      scene.remove(blastLine);
      blastLine.geometry.dispose();
      blastLine.material.dispose();
    }
    stageId = id;
    stageV = buildStage(id);
    scene.add(stageV.group);
    const m = stageV.mood;
    scene.background = new THREE.Color(m.fog[0]);
    scene.fog = new THREE.Fog(m.fog[0], m.fog[1], m.fog[2]);
    hemi.color.set(m.hemi[0]);
    hemi.groundColor.set(m.hemi[1]);
    hemi.intensity = m.hemi[2];
    key.color.set(m.key[0]);
    key.intensity = m.key[1];
    renderer.toneMappingExposure = m.exposure;
    // blast zone outline (debug view only)
    const b = STAGES[id].blast;
    blastLine = new THREE.LineLoop(
      new THREE.BufferGeometry().setFromPoints(
        [
          [b.left, b.bottom],
          [b.right, b.bottom],
          [b.right, b.top],
          [b.left, b.top],
        ].map(([x, y]) => new THREE.Vector3(x * U, y * U, 0))
      ),
      new THREE.LineDashedMaterial({ color: '#ff4f8b', dashSize: 0.3, gapSize: 0.2 })
    );
    blastLine.computeLineDistances();
    if (blastLine) blastLine.visible = debug;
    scene.add(blastLine);
  }

  /* ---------- fighters (rebuilt when a player picks someone else) ---------- */
  const fighters = [null, null];
  const fx = new THREE.Group();
  scene.add(fx);
  const drawOrb = createOrb(fx);
  const ultimates = [createUltimateFX(fx),createUltimateFX(fx)];
  const powers = [createPowers(fx),createPowers(fx)];
  function makeFighter(char, i, mirror) {
    const c = FIGHTERS[char];
    const color = new THREE.Color(c.color);
    const R = c.radius * U;
    const H = c.height * U;
    const root = new THREE.Group();
    const body = new THREE.Group(); // squash and stretch happen here, around the feet
    root.add(body);
    const mat = new THREE.MeshStandardMaterial({
      color,
      roughness: 0.38,
      metalness: 0.1,
      emissive: color,
      emissiveIntensity: 0.12,
      transparent: true,
    });
    const capsule = new THREE.Mesh(new THREE.CapsuleGeometry(R, H - 2 * R, 8, 20), mat);
    capsule.position.y = H / 2;
    capsule.castShadow = true;
    body.add(capsule);
    // visor on the facing side, so you can read which way a fighter looks
    const visor = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.09, R * 1.3), new THREE.MeshBasicMaterial({ color: '#fff7ea' }));
    visor.position.set(R * 0.85, H - R * 1.05, 0);
    body.add(visor);
    // player marker above the head (white for the second player in a mirror match)
    const marker = new THREE.Mesh(
      new THREE.ConeGeometry(0.09, 0.16, 3),
      new THREE.MeshBasicMaterial({ color: mirror ? '#ffffff' : color, toneMapped: false })
    );
    marker.rotation.z = Math.PI;
    marker.position.y = H + 0.32;
    marker.material.depthTest = false;
    marker.renderOrder = 8;
    marker.material.transparent = true;
    root.add(marker);
    // shield bubble
    const shield = new THREE.Mesh(
      new THREE.SphereGeometry(1, 32, 16),
      new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.35, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false })
    );
    shield.position.y = H * 0.5;
    root.add(shield);
    // respawn halo
    const halo = new THREE.Mesh(new THREE.TorusGeometry(0.42, 0.025, 8, 48), new THREE.MeshBasicMaterial({ color, toneMapped: false }));
    halo.rotation.x = Math.PI / 2;
    halo.position.y = -0.04;
    root.add(halo);
    // hurt capsule (debug)
    const hurt = new THREE.Mesh(
      new THREE.CapsuleGeometry(R, H - 2 * R, 4, 12),
      new THREE.MeshBasicMaterial({ color: '#ffd84d', wireframe: true, transparent: true, opacity: 0.35 })
    );
    hurt.position.y = H / 2;
    hurt.visible = false;
    root.add(hurt);
    // the rigged model hangs here once it has loaded; until then the capsule stands in
    const rig = new THREE.Group();
    root.add(rig);
    const contact = new THREE.Mesh(new THREE.PlaneGeometry(1.43,.85),new THREE.ShaderMaterial({
      transparent:true, depthWrite:false,
      vertexShader:`varying vec2 v;void main(){v=uv*2.-1.;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
      fragmentShader:`varying vec2 v;void main(){gl_FragColor=vec4(.019,.012,.03,.74*pow(max(0.,1.-dot(v,v)),2.));}`
    }));
    contact.rotation.x=-Math.PI/2;
    contact.position.y=.012;
    contact.renderOrder=-2;
    root.add(contact);
    scene.add(root);
    rims[i].color.set(c.color);
    const v = { contact, char, root, body, rig, mat, capsule, visor, marker, shield, halo, hurt, color, H, model: null, gone: false };
    Object.assign(v, { seenHit: -1, seenKo: -1, squash: 1, prevAction: -1, prevMove: -1, prevJumps: c.jumps, prevGrounded: true, lastAf: 0 });
    const urls = MODELS[c.name];
    if (urls) {
      loadFighterModel(urls[0], urls[1], H * 1.08, c.name)
        .then((m) => {
          if (v.gone) return; // replaced while loading
          v.model = m;
          m.root.traverse(o => {
            if (!o.isMesh) return;
            finish(o.material,c.name);
            prepareLighting(o.material);
          });
          rig.add(m.root);
          capsule.visible = visor.visible = false;
        })
        .catch((err) => console.warn(`${c.name}: model failed to load, keeping the capsule`, err));
    }
    return v;
  }
  function syncFighters(state) {
    state.fighters.forEach((f, i) => {
      const mirror = i === 1 && state.fighters[0]?.char === f.char;
      if (fighters[i] && fighters[i].char === f.char && fighters[i].mirror === mirror) return;
      if (fighters[i]) {
        fighters[i].gone = true;
        const old = fighters[i];
        scene.remove(old.root);
        // GLB geometry and maps are cached. Only the per-instance resources go away.
        old.root.traverse(o => {
          if (o.isSkinnedMesh) o.skeleton.dispose();
          if (!o.isMesh) return;
          if (!old.model?.materials.includes(o.material)) o.geometry.dispose();
          o.material.dispose();
        });
      }
      fighters[i] = makeFighter(f.char, i, mirror);
      fighters[i].mirror = mirror;
    });
  }

  // hitbox pool (debug)
  const hitPool = Array.from({ length: 20 }, () => {
    const m = new THREE.Mesh(
      new THREE.CircleGeometry(1, 32),
      new THREE.MeshBasicMaterial({ color: '#ff3b3b', transparent: true, opacity: 0.5, depthTest: false, toneMapped: false })
    );
    m.renderOrder = 10;
    m.visible = false;
    scene.add(m);
    return m;
  });

  /* ---------- effects ---------- */
  const sparkGeo = new THREE.RingGeometry(0.7, 1, 40);
  const effects = [];
  // Each impact is one draw call, with tapered shards radiating from contact.
  const shards = new THREE.BufferGeometry();
  const points = [];
  for (let i=0; i<20; i++) {
    const a=i*Math.PI/10, x=Math.cos(a), y=Math.sin(a);
    const r=.65+(i*17%11)/15;
    points.push(.22*x+.045*y,.22*y-.045*x,0, r*x,r*y,0, .22*x-.045*y,.22*y+.045*x,0);
  }
  shards.setAttribute('position',new THREE.Float32BufferAttribute(points,3));
  // Reuse burst meshes across hits, trails and knockouts. Keeping the
  // materials alive also keeps their GPU programs resident between moves.
  const idleEffects = [];
  function makeBurst(geometry) {
    const m = new THREE.Mesh(geometry,new THREE.MeshBasicMaterial({
      transparent:true, blending:THREE.AdditiveBlending, depthWrite:false, toneMapped:false,
    }));
    m.visible=false;
    fx.add(m);
    return {m,age:0,life:0,size:0};
  }
  idleEffects.push(makeBurst(sparkGeo),makeBurst(shards));
  function burst(x,y,color,size,life) {
    const e = idleEffects.pop() ?? makeBurst(sparkGeo);
    e.age=0;
    e.life=life;
    e.size=size;
    e.m.geometry=life===.32 ? shards : sparkGeo;
    e.m.material.color.set(color);
    e.m.position.set(x,y,.6);
    e.m.visible=true;
    effects.push(e);
  }

  // A compile alone can still defer Metal pipeline creation and vertex
  // uploads until the first draw. Prime the actual framebuffer format while
  // the loading screen is up. The normal pass clears it before presentation.
  let primedFormat = null, primedStage = null;
  function primeEffects(ultra) {
    if (primedFormat===ultra && primedStage===stageV) return;
    // A side-on arena may hide whole material batches until the camera
    // orbits. Include them in the loading draw, then restore normal culling.
    const culled=[];
    stageV.group.traverse(o=>{
      if (Array.isArray(o.material)) o.material.forEach(prepareLighting);
      else prepareLighting(o.material);
      if (o.frustumCulled && (o.isMesh || o.isPoints || o.isLine)) {
        culled.push(o);
        o.frustumCulled=false;
      }
    });
    const hidden=[];
    const reveal=o=>{
      if (!o.visible) {
        hidden.push(o);
        o.visible=true;
      }
    };
    fx.traverse(reveal);
    for (const f of fighters) {
      reveal(f.shield);
      reveal(f.halo);
    }
    const oldScissor=renderer.getScissor(new THREE.Vector4());
    const enabled=renderer.getScissorTest();
    try {
      renderer.setScissor(0,0,4,4);
      renderer.setScissorTest(true);
      // Exercise the depth resolve and lens pipeline before the first cast.
      lens(scene,camera,ultra ? 1 : 0,ultra);
      primedFormat=ultra;
      primedStage=stageV;
    } finally {
      renderer.setScissor(oldScissor);
      renderer.setScissorTest(enabled);
      for (const o of hidden) o.visible=false;
      for (const o of culled) o.frustumCulled=true;
    }
  }

  /* ---------- camera ---------- */
  const cam = { x: 0, y: 1.8, z: 16 };
  let shake = 0;
  let debug = false;
  let lastGpu = { calls: 0, triangles: 0 };
  let lastT = performance.now();

  function resize() {
    const w = canvas.clientWidth;
    const h = canvas.clientHeight;
    renderer.setSize(w, h, false);
    camera.aspect = w / Math.max(1, h);
    camera.updateProjectionMatrix();
  }
  resize();
  window.addEventListener('resize', resize);

  // weaker GPUs: if frames keep running slow, render fewer pixels (never goes back up
  // mid-session, so it cannot oscillate). Long gaps from a hidden tab are ignored.
  let quality="Auto";
  let slowAvg = 1 / 60;
  let lastDrop = 0;
  function adaptResolution(now, dt) {
    if (quality!=="Auto" || dt <= 0 || dt > 0.1) return;
    slowAvg += (dt - slowAvg) * 0.05;
    const dpr = renderer.getPixelRatio();
    if (slowAvg > 1 / 48 && dpr > 1 && now - lastDrop > 2500) {
      lastDrop = now;
      slowAvg = 1 / 60;
      renderer.setPixelRatio(Math.max(1, Math.round((dpr - 0.25) * 100) / 100));
      resize();
    }
  }

  const frame = document.querySelector('#cinema-frame');
  const title = frame.querySelector('span');
  const lensMotion = { strength: 0 };
  let velocity = {}, mix = 0, focus = null, lastCut = -1;
  function frameCamera(state, dt, intro, shot) {
    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;
    for (const f of state.fighters) {
      if (f.action === ACT.DEAD) continue;
      const x = f.x * U;
      const y = f.y * U;
      minX = Math.min(minX, x);
      maxX = Math.max(maxX, x);
      minY = Math.min(minY, y);
      maxY = Math.max(maxY, y + 1.5);
    }
    if (minX === Infinity) {
      minX = -3;
      maxX = 3;
      minY = 0;
      maxY = 2;
    }
    // Keep the pickup in reach of the normal camera on the outer terraces.
    if (state.orb.active) {
      minX = Math.min(minX, state.orb.x * U);
      maxX = Math.max(maxX, state.orb.x * U);
      maxY = Math.max(maxY, state.orb.y * U + .32);
    }
    // keep a little of the stage in frame so the eye always has the floor as an anchor
    // and leave room under the floor for the HUD cards
    const duel = THREE.MathUtils.smoothstep(6-(maxX-minX),0,4) *
      (1-THREE.MathUtils.smoothstep(Math.max(Math.abs(minX),Math.abs(maxX)),3,6));
    minX = Math.min(minX, -4.2+duel*2);
    maxX = Math.max(maxX, 4.2-duel*2);
    minY = Math.min(minY, -2.2+duel*1.25);
    maxY = Math.max(maxY, 2.4-duel*.65);
    const cx = (minX + maxX) / 2;
    const cy = (minY + maxY) / 2;
    const w = maxX - minX + 4.5;
    const h = maxY - minY + 3;
    const t = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
    const z = THREE.MathUtils.clamp(Math.max(h / (2 * t), w / (2 * t * camera.aspect)), 10, 34);
    const k = 1 - Math.exp(-dt * 4.5);
    cam.x += (cx * 0.85 - cam.x) * k;
    cam.y += (cy + 0.82-duel*.26 - cam.y) * k;
    cam.z += (z - cam.z) * k;
    const sx = Math.sin(lastT*.105) * .37 * shake;
    const sy = Math.sin(lastT*.079) * .29 * shake;
    // Sweep down to the fixed fighting plane before controls become active.
    const arc = intro * intro * (3 - 2 * intro);
    const yaw = arc * .37;
    const distance = cam.z * (1 + arc * .14);
    if (state.frame===0 || intro) { lensMotion.strength=0; velocity={}; focus=null; }
    if (shot) {
      if (!focus) focus={...shot};
      Object.assign(focus,{paired:shot.paired,fighter:shot.fighter,title:shot.title,hit:shot.hit,ultimate:shot.ultimate});

      for (const key of ['x','y','yaw','bank','pitch','distance','span']) follow(focus,velocity,key,shot[key],42,dt);
      frame.classList.toggle('ultimate',!!shot.ultimate);
      frame.style.setProperty('--accent',shot.color);
      if(title.textContent!==shot.title) title.textContent=shot.title;
    }
    follow(lensMotion,velocity,'strength',(shot?.weight??0)*(shot?.paired ? .72:1),shot?46:28,dt);
    mix=THREE.MathUtils.clamp(lensMotion.strength,0,1);
    if (mix < .002) {
      mix = 0;
      if (!shot && focus) {
        focus = null;
        velocity = {};
        lensMotion.strength = 0;
      }
    }
    const intensity = mix;
    const aimX=THREE.MathUtils.lerp(cam.x, focus?.x??0, intensity);
    const aimY=THREE.MathUtils.lerp(cam.y, focus?.y??0, intensity);
    const tight = focus ? Math.max(focus.distance,(focus.span+2.95)/(2*t*camera.aspect)) : distance;
    const radius = THREE.MathUtils.lerp(distance, Math.min(distance,tight),intensity);
    const angle = yaw + intensity*(focus?.yaw??0);
    const elevation = THREE.MathUtils.lerp(.19+arc*.12,focus?.pitch??0,intensity);
    const damp=1-.82*intensity;
    camera.position.set(aimX + cam.x*.17*(1-intensity) + sx*damp + radius*Math.sin(angle),
      aimY+sy*damp+radius*elevation,radius*Math.cos(angle));
    camera.lookAt(aimX+sx*.5*damp,aimY+sy*.5*damp,0);
    camera.rotateZ(intensity*(focus?.bank??0));
    if (lastCut !== intensity) {
      lastCut = intensity;
      frame.style.setProperty('--cut',String(intensity));
    }
    document.body.classList.toggle('is-cinematic',intensity>.38);
    for(const v of fighters) if(v) v.marker.visible=intensity<.3;
    shake *= Math.exp(-dt * 9);
  }

  const panOf = (f) => Math.max(-1, Math.min(1, f.x / (STAGES[stageId].blast.right * 0.6)));

  // sounds for things that just started: swings, jumps, landings, shield breaks
  function cues(f, v) {
    if (!audio) return;
    const pan = panOf(f);
    const newAttack = f.action === ACT.ATTACK && (v.prevAction !== ACT.ATTACK || v.prevMove !== f.move || f.af < v.lastAf);
    if (newAttack && MOVE_IDS[f.move] === 'power') audio.power(f.char,pan);
    else if (newAttack) audio.swing(HEAVY.has(MOVE_IDS[f.move]), pan);
    if (f.action === ACT.ATTACK && f.empowered) {
      const beats = FIGHTERS[f.char].ultimate.beats;
      const from = newAttack ? -1 : v.lastAf;
      if (newAttack) audio.ultimate(f.char,pan,false);
      for (const n of beats) if (from<n && f.af>=n) audio.ultimate(f.char,pan,n===beats.at(-1));
    }
    const jumped = !f.grounded && f.vy > 0 && (f.jumpsLeft < v.prevJumps || (v.prevGrounded && f.action === ACT.AIR));
    if (jumped) audio.jump(pan);
    else if (!v.prevGrounded && f.grounded && f.action === ACT.LAND) audio.land(pan);
    if (f.action === ACT.SHIELDBREAK && v.prevAction !== ACT.SHIELDBREAK) audio.shieldBreak(pan);
    v.prevAction = f.action;
    v.prevMove = f.move;
    v.prevJumps = f.jumpsLeft;
    v.prevGrounded = f.grounded;
    v.lastAf = f.af;
  }

  function drawFighter(state, f, v, dt, now) {
    const c = FIGHTERS[f.char];

    const dead = f.action === ACT.DEAD;
    v.root.visible = !dead;

    // KO: a burst at the blast line, a hard shake
    if (f.koFrame !== v.seenKo && f.koFrame >= 0) {
      v.seenKo = f.koFrame;
      burst(f.koX * U, f.koY * U, v.color, 4, 0.9);
      burst(f.koX * U, f.koY * U, '#ffffff', 2.4, 0.5);
      shake = Math.max(shake, 0.6);
      audio?.ko(panOf(f));
    }
    ultimates[f.id](f,state.fighters[1-f.id],state.visualFrame ?? state.frame);
    if (dead) return powers[f.id](f,state.frame);

    // a new hit: spark, flash, shake scaled by knockback
    if (f.hitFrame !== v.seenHit && f.hitFrame >= 0) {
      v.seenHit = f.hitFrame;
      const hx = f.x * U;
      const hy = f.y * U + v.H * 0.55;
      burst(hx, hy, f.blocked ? v.color : '#fff1c9', f.blocked ? 0.7 : f.ultimateHit ? .58 : 0.6 + f.lastKb / 160, 0.32);
      shake = Math.max(shake, Math.min(0.5, f.lastKb / 300));
      if (f.blocked) audio?.block(panOf(f));
      else audio?.hit(f.lastKb, panOf(f));
    }
    if (f.action === ACT.HITSTUN && !f.hitlag && f.lastKb > 70 && v.trailFrame !== state.frame) {
      v.trailFrame = state.frame;
      burst(f.x*U, f.y*U+v.H*.55, v.color, .24, .16);
    }
    if (f.action === ACT.ATTACK && MOVE_IDS[f.move] === 'rise' && f.af < 18 && v.trailFrame !== state.frame) {
      v.trailFrame = state.frame;
      burst(f.x*U, f.y*U+.25, v.color, .53, .23);
    }
    cues(f, v);

    let x = f.x * U;
    const y = f.y * U;
    if (f.hitlag > 0 && f.action === ACT.HITSTUN) x += Math.sin(now*.095) * .026;
    const arena = STAGES[state.stage];
    v.root.position.set(x, y, platformClearance(arena.platforms,x,y,v.H));
    const floor = f.surf > 0 ? arena.platforms[f.surf-1] : arena.main;
    v.contact.visible = f.grounded;
    v.contact.position.z = f.surf > 0 ? -.14 : 0;
    v.contact.scale.y = f.surf > 0 ? .48 : 1;
    v.contact.scale.x = THREE.MathUtils.clamp(Math.min(floor.right*U-x,x-floor.left*U)/.715,0,1);
    v.body.rotation.y = f.facing > 0 ? 0 : Math.PI;

    // squash on landing and jump-squat, stretch while rising fast
    let sy = 1;
    if (f.action === ACT.CROUCH) sy = heightOf(f) / c.height;
    else if (f.action === ACT.SQUAT) sy = 0.86;
    else if (f.action === ACT.LAND) sy = 0.82 + 0.18 * Math.min(1, f.af / Math.max(1, f.lag));
    else if (!f.grounded && f.vy > 0) sy = 1 + Math.min(0.12, f.vy / (SUB * 120));
    v.squash += (sy - v.squash) * (1 - Math.exp(-dt * 30));
    v.body.scale.set(1 / Math.sqrt(v.squash), v.squash, 1 / Math.sqrt(v.squash));

    // tumble spin while launched hard
    v.body.rotation.z = f.action === ACT.HITSTUN && f.lastKb > 80 ? Math.sin(f.af * .21) * .36 : 0;

    // material: white flash on hit, fade while intangible, pulse while charging
    const flash = f.hitFrame >= 0 && state.frame - f.hitFrame < 6 && !f.blocked;
    v.mat.emissive.set(flash ? '#ffffff' : v.color);
    let glow = 0.12;
    if (flash) glow = 0.9;
    else if (f.action === ACT.ATTACK && f.charge > 0) glow = 0.3 + 0.25 * Math.sin(now * 0.03);
    else if (f.action === ACT.SHIELDBREAK) glow = 0.4 + 0.3 * Math.sin(now * 0.025);
    v.mat.emissiveIntensity = glow;
    const opacity = intangible(f) && f.action !== ACT.RESPAWN ? 0.45 + 0.15 * Math.sin(now * 0.04) : 1;
    v.mat.opacity = opacity;

    if (v.model) {
      v.model.update(f, dt);
      // side-on to the fight, turned a little toward the camera so faces read
      const yaw = f.facing * (Math.PI / 2 - .45);
      const turn = f.action === ACT.ATTACK ? 39 : 23;
      v.rig.rotation.y = !v.posed || !state.frame ? yaw : THREE.MathUtils.damp(v.rig.rotation.y,yaw,turn,dt);
      v.posed = true;
      const lean = f.action === ACT.RUN ? -.075*f.facing : v.body.rotation.z*.6;
      v.rig.rotation.z = THREE.MathUtils.damp(v.rig.rotation.z,lean,21,dt);
      const ry = f.action === ACT.CROUCH ? 1 : 1 + (v.squash-1)*.32;
      v.rig.scale.set(1 / Math.sqrt(ry), ry, 1 / Math.sqrt(ry));
      v.model.keepAboveFloor(f.grounded ? y : null);
      for (const m of v.model.materials) {
        m.emissive.set(flash ? '#ffb273' : f.ultimate ? '#ffad20' : v.color);
        m.emissiveIntensity = flash ? .26*(1-(state.frame-f.hitFrame)/6) : f.ultimate ? .075+.035*Math.sin(state.frame*.1) : Math.max(0, glow - 0.12);
        m.opacity = opacity;
      }
    }
    const hand = f.char === 0 && f.action === ACT.ATTACK && MOVE_IDS[f.move] === 'power'
      ? v.model?.leadingHand(f.facing) : null;
    powers[f.id](f,Math.max(f.hitFrame,state.visualFrame ?? state.frame),hand);

    const shielding = f.action === ACT.SHIELD || f.action === ACT.SHIELDSTUN;
    v.shield.visible = shielding;
    if (shielding) {
      const s = 0.45 + 0.55 * (f.shield / SHIELD_MAX);
      v.shield.scale.setScalar(s * v.H * 0.62);
      v.shield.material.opacity = 0.22 + 0.25 * (1 - f.shield / SHIELD_MAX);
    }
    v.halo.visible = f.action === ACT.RESPAWN;
    v.marker.position.y = v.H * v.squash + 0.54 + Math.sin(now * 0.004 + f.id) * 0.03;

    v.hurt.visible = debug;
    v.hurt.scale.y = heightOf(f) / c.height;
    v.hurt.position.y = (v.H * v.hurt.scale.y) / 2;
  }

  function render(state, intro = 0, shot = null) {
    const now = performance.now();
    const dt = Math.min(0.1, (now - lastT) / 1000);
    lastT = now;

    if (state.frame < (render.lastFrame ?? 0)) {
      for (const v of fighters) if (v) v.seenHit = v.seenKo = -1;
      for (const e of effects) e.age = e.life;
      shake = 0;
    }
    render.lastFrame = state.frame;
    if (state.stage !== stageId) setStage(state.stage);
    syncFighters(state);
    primeEffects(quality==='Ultra');
    drawOrb(state);
    state.fighters.forEach((f, i) => drawFighter(state, f, fighters[i], dt, now));

    let n = 0;
    if (debug) {
      for (const f of state.fighters) {
        const boxes = activeHitboxes(f);
        if (f.boltFrames) boxes.push({x:f.boltX,y:f.boltY,r:FIGHTERS[0].moves.power.hits[0].r});
        for (const h of boxes) {
          const m = hitPool[n++];
          if (!m) break;
          m.visible = true;
          m.position.set(h.x * U, h.y * U, 0.9);
          m.scale.setScalar(h.r * U);
        }
      }
    }
    for (let i = n; i < hitPool.length; i++) hitPool[i].visible = false;
    if (blastLine) blastLine.visible = debug;

    for (let i = effects.length - 1; i >= 0; i--) {
      const e = effects[i];
      e.age += dt;
      const t = e.age / e.life;
      if (t >= 1) {
        e.m.visible=false;
        idleEffects.push(e);
        effects.splice(i, 1);
        continue;
      }
      e.m.scale.setScalar(0.15 + e.size * (1 - Math.pow(1 - t, 3)));
      e.m.material.opacity = 1 - t;
    }

    frameCamera(state, dt, intro, shot);
    stageV.update(now / 1000, camera);
    if(stageV.mirror)stageV.mirror.visible=quality==='Ultra' && camera.position.y>.1 && renderer.extensions.has('EXT_color_buffer_float');
    adaptResolution(now, dt);
    renderer.info.reset();
    lens(scene,camera,mix,quality==='Ultra');
    lastGpu = { calls: renderer.info.render.calls, triangles: renderer.info.render.triangles };
  }

  return {
    render,
    resize,
    setQuality(level){
      quality=level;
      renderer.setPixelRatio(level==='Fast'?.75:level==='Ultra'?Math.min(2,Math.max(1.5,devicePixelRatio)):Math.min(devicePixelRatio,1.75));
      resize();
    },
    readyFor(state) {
      return this.ready && stageId === state.stage && fighters.every((v,i) => v.char === state.fighters[i].char);
    },
    get ready() {return stageV?.ready && fighters.length===2 && fighters.every(v=>v?.model);},
    get shot() { return {mix,focus,position:camera.position.toArray()}; },
    setDebug(on) {
      debug = on;
    },
    get debug() {
      return debug;
    },
    // what one frame costs the GPU (shadow pass included): draw calls and triangles
    get gpu() {
      return { ...lastGpu, dpr: renderer.getPixelRatio() };
    },
    // loaded rigged models, for dev tooling
    get models() {
      return fighters.map((v) => v?.model ?? null);
    },
  };
}

