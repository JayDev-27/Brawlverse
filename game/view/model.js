// Loads a fighter's Mixamo model (and its optional moves file) and poses it from the sim.

import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { clone as cloneSkinned } from 'three/addons/utils/SkeletonUtils.js';
import { pick, resolveClip, sampleTime, AIR_CLIPS, CLIP_WINDOWS } from './anims.js';

const loader = new GLTFLoader();
// each file loads once; every fighter instance (two in a mirror match) gets its own clone
const cache = new Map();
const load = (url) => {
  if (!cache.has(url)) {
    const pending = loader.loadAsync(url).catch(error => {
      cache.delete(url);
      throw error;
    });
    cache.set(url, pending);
  }
  return cache.get(url);
};
const prepared = new WeakSet(); // clips whose root motion is already stripped
const FADE = 0.09; // seconds to blend between clips

// the sim moves the fighter; clips must not carry it away. Pin the hips' sideways
// (and, for airborne clips, vertical) travel to where the clip starts.
function stripRootMotion(clip, idle) {
  const air = AIR_CLIPS.has(clip.name);
  for (const tr of clip.tracks) {
    if (!/Hips\.position$/.test(tr.name)) continue;
    const v = tr.values;
    // These GLBs have a rotated skeleton parent. Local -Z is world up.
    const [x0, y0, z0] = idle || v;
    const startHeight = v[2];
    for (let i = 0; i < v.length; i += 3) {
      v[i] = x0;
      v[i + 1] = y0;
      if (air) v[i + 2] = startHeight;
      else if (clip.name === 'land') v[i + 2] = Math.max(z0, v[i + 2]);
      // Grounded clips can include a full jump in the source capture.
      // Keep its anticipation and crouch but cap the lift above the idle hips.
      else v[i + 2] = Math.max(z0 * 1.08, v[i + 2]);
    }
  }
  return clip;
}

/**
 * @param {string} url base GLB (skinned, with Idle)
 * @param {string} movesUrl optional skeleton-only GLB with one clip per move
 * @param {number} height scene units, feet to head
 * @param {string} name fighter name, for its clip timing table
 */
export async function loadFighterModel(url, movesUrl, height, name) {
  const windows = CLIP_WINDOWS[name] || {};
  const [base, moves] = await Promise.all([load(url), movesUrl ? load(movesUrl).catch(() => null) : null]);
  const model = cloneSkinned(base.scene);
  const materials = [];
  model.traverse((o) => {
    if (!o.isMesh) return;
    o.castShadow = true;
    o.frustumCulled = false; // skinned bounds lag behind the pose
    o.material = o.material.clone();
    // Only the original translucent hair needs two passes. Opaque surfaces
    // are flagged transparent for dodge fades, but can draw both sides at once.
    o.material.forceSinglePass = !o.material.transparent;
    o.material.transparent = true;
    materials.push(o.material);
  });

  const root = new THREE.Group();
  root.add(model);

  const clips = new Map();
  const animations = [...base.animations, ...(moves?.animations || [])];
  const idle = animations.findLast(c => c.name === 'Idle')?.tracks.find(t => /Hips\.position$/.test(t.name))?.values;
  for (const c of animations) {
    if (!prepared.has(c)) {
      stripRootMotion(c, idle);
      prepared.add(c);
    }
    clips.set(c.name, c);
  }
  const mixer = new THREE.AnimationMixer(model);
  const actions = new Map();
  const actionFor = (name) => {
    if (!actions.has(name)) {
      const a = mixer.clipAction(clips.get(name));
      a.play();
      a.paused = true;
      a.setEffectiveWeight(0);
      actions.set(name, a);
    }
    return actions.get(name);
  };
  const has = (n) => clips.has(n);

  // normalise from the skeleton in the idle pose, not the mesh bounds (skinned bounds
  // are the bind pose, and props like a raised sword would shrink the character)
  if (clips.has('Idle')) actionFor('Idle').setEffectiveWeight(1);
  mixer.update(0);
  model.updateMatrixWorld(true);
  const bone = (re) => {
    let found = null;
    model.traverse((o) => {
      if (!found && o.isBone && re.test(o.name)) found = o;
    });
    return found;
  };
  const p = new THREE.Vector3();
  const top = bone(/HeadTop_End$/) || bone(/Head$/);
  const feet = [bone(/LeftToe_End$/) || bone(/LeftFoot$/), bone(/RightToe_End$/) || bone(/RightFoot$/)].filter(Boolean);
  const hips = bone(/Hips$/);
  if (top && feet.length && hips) {
    const yTop = top.getWorldPosition(p).y;
    const yFeet = Math.min(...feet.map((b) => b.getWorldPosition(p).y));
    const hip = hips.getWorldPosition(new THREE.Vector3());
    const k = height / (yTop - yFeet);
    model.scale.multiplyScalar(k);
    model.position.set(-hip.x * k, -yFeet * k, -hip.z * k);
  } else {
    const box = new THREE.Box3().setFromObject(model);
    const size = box.getSize(new THREE.Vector3());
    const k = height / size.y;
    model.scale.multiplyScalar(k);
    model.position.set(-(box.min.x + size.x / 2) * k, -box.min.y * k, -(box.min.z + size.z / 2) * k);
  }
  if (clips.has('Idle')) actionFor('Idle').setEffectiveWeight(0);

  let cur = null; // { name, action }
  const hands = [bone(/LeftHand$/), bone(/RightHand$/)].filter(Boolean);
  const palms = hands.map(() => new THREE.Vector3());
  let outgoing = [];
  let fade = FADE;
  let blend = 1;

  return {
    root,
    materials,
    // Correct the blended render pose only. A grounded slam can have
    // negative toe height even after removing hip translation.
    keepAboveFloor(floor) {
      root.position.y = 0;
      if (floor === null || !feet.length) return;
      let lowest = Infinity;
      for (const foot of feet) lowest = Math.min(lowest, foot.getWorldPosition(p).y);
      const scale = root.parent?.matrixWorld.elements[5] || 1;
      if (lowest < floor + .012 && scale > .1)
        root.position.y = Math.min(.3, (floor + .012 - lowest) / scale);
    },
    leadingHand(facing) {
      hands.forEach((hand,i) => hand.getWorldPosition(palms[i]));
      return palms.reduce((best,h) => !best || (h.x-best.x)*facing > 0 ? h : best, null);
    },
    clipNames: [...clips.keys()],
    // what is playing, for dev tooling
    debug() {
      return [...actions].map(([n, a]) => `${n}${cur?.name === n ? '*' : ''} w${a.getEffectiveWeight().toFixed(2)} t${a.time.toFixed(2)} en${+a.enabled}`);
    },
    // pose the model for this sim state; dt is wall time, used only for blending
    update(f, dt) {
      const p = pick(f);
      const name = resolveClip(p.name, has);
      if (!cur || cur.name !== name) {
        // Retain the entire pose on interruption, including unfinished fades.
        outgoing = [...actions.values()].map(a => [a, a.getEffectiveWeight()]).filter(([,w]) => w > 0);
        cur = { name, action: actionFor(name) };
        fade = p.attack ? Math.min(FADE, Math.max(.025, p.attack.hits[0].f0 / 75))
          : name === 'hurt' || name === 'tumble' ? .045 : .115;
        blend = outgoing.length ? 0 : 1;
      }
      blend = Math.min(1, blend + dt / fade);
      const weight = blend*blend*(3-2*blend);
      cur.action.time = sampleTime(p, cur.action.getClip().duration, windows[name]);
      cur.action.setEffectiveWeight(weight);
      for (const [a,w] of outgoing) {
        a.setEffectiveWeight(w*(1-weight) + (a === cur.action ? weight : 0));
      }
      if (blend === 1 && outgoing.length) outgoing = [];
      mixer.update(0);
    },
  };
}
