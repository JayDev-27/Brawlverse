import * as T from 'three';
import { ACT, MOVE_IDS, SUB } from '../sim/sim.js';

const U = 1 / (100 * SUB);
const gold = 0xffbd37;

// All timings come from the simulated pickup and cast, including rewinds.
export function createOrb(scene) {
  const orb = new T.Group();
  const core = new T.Mesh(new T.IcosahedronGeometry(.145, 2),
    new T.MeshStandardMaterial({color:gold, metalness:.65, roughness:.2, emissive:0xff7f09, emissiveIntensity:1.36,flatShading:true}));
  const orbit = new T.Mesh(new T.TorusGeometry(.213,.014,6,48),
    new T.MeshBasicMaterial({color:0xffefb4,toneMapped:false}));
  const cross = orbit.clone();
  cross.rotation.x = Math.PI / 2;
  const corona = new T.Sprite(new T.SpriteMaterial({blending:T.AdditiveBlending,depthWrite:false,toneMapped:false}));
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 128;
  const ctx = canvas.getContext('2d');
  const gradient = ctx.createRadialGradient(64,64,0,64,64,64);
  gradient.addColorStop(0,'#ffffed');
  gradient.addColorStop(.21,'#ffd767ed');
  gradient.addColorStop(.44,'#ff982669');
  gradient.addColorStop(1,'#ff800000');
  ctx.fillStyle=gradient;
  ctx.fillRect(0,0,128,128);
  corona.material.map = new T.CanvasTexture(canvas);
  corona.scale.setScalar(1.05);
  const lamp = new T.PointLight(gold,0,2.5);
  orb.add(core,orbit,cross,corona);
  scene.add(orb,lamp);
  const trails = [0,1].map(() => {
    const ring = new T.Mesh(new T.TorusGeometry(.52,.016,6,64),
      new T.MeshBasicMaterial({color:gold,transparent:true,depthWrite:false,blending:T.AdditiveBlending,toneMapped:false}));
    const dust = new T.BufferGeometry();
    dust.setAttribute('position',new T.Float32BufferAttribute(Array.from({length:36},(_,i) =>
      [.47*Math.sin(i*2.4),i/22,.47*Math.cos(i*2.4)]).flat(),3));
    const sparks = new T.Points(dust,new T.PointsMaterial({color:gold, size:.072, transparent:true,
      depthWrite:false, map:corona.material.map,blending:T.AdditiveBlending,toneMapped:false}));
    scene.add(ring,sparks);
    return {ring,sparks};
  });
  return state => {
    const {active,x,y,next} = state.orb;
    const tick = state.visualFrame ?? state.frame;
    const t = tick/60;
    orb.visible = active;
    lamp.intensity = 0;
    if (active) {
      orb.position.set(x*U,y*U+.048*Math.sin(t*4),.09);
      orb.scale.setScalar(.1+.9*T.MathUtils.smoothstep(tick-next,0,12));
      orb.rotation.set(.65,t*2.7,t*1.8);
      lamp.position.copy(orb.position);
      lamp.intensity = 1.9+.5*Math.sin(t*6);
    }
    for (const f of state.fighters) {
      const {ring,sparks} = trails[f.id];
      const casting = f.empowered && f.action===ACT.ATTACK && MOVE_IDS[f.move]==='power';
      const age = tick-f.pickupFrame;
      const pickup = f.pickupFrame>=0 && age<24;
      sparks.visible = f.ultimate || casting;
      ring.visible = pickup || (casting && f.af<22);
      if (sparks.visible) {
        sparks.position.set(f.x*U,f.y*U,0);
        sparks.rotation.y = t*5;
        sparks.scale.setScalar(casting ? 1.35 : 1);
      }
      if (ring.visible) {
        const progress = Math.max(0,pickup ? age/24 : f.af/22);
        ring.rotation.x = pickup ? 0 : Math.PI/2;
        ring.position.set(f.x*U,f.y*U+(pickup ? .81 : .08),.16);
        ring.scale.setScalar(.35+progress*(pickup?2:5));
        ring.material.opacity = 1-progress;
      }
    }
  };
}
