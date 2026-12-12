import * as T from 'three';
import { ACT, FIGHTERS, MOVE_IDS, SUB } from '../sim/sim.js';

const U = 1/(100*SUB);
const {sin,cos,PI} = Math;
const ease = (a,b,x) => T.MathUtils.smoothstep(x,a,b);
const gate = (t,a,b,c,d) => ease(a,b,t)*(1-ease(c,d,t));
const power = MOVE_IDS.indexOf('power');

// Geometry is allocated once per seat. The ribbon centreline is sampled in
// world space, so the camera can look into the spirals and behind the arcs.
function ribbon(group, count=84) {
  let lastTime, lastTint;
  const geo = new T.PlaneGeometry(1,1,count,1);
  const pos = geo.attributes.position;
  pos.setUsage(T.DynamicDrawUsage);
  const mat = new T.ShaderMaterial({
    transparent:true, depthWrite:false, side:T.DoubleSide, blending:T.AdditiveBlending,
    uniforms:{tint:{value:new T.Color()},strength:{value:0},phase:{value:0}},
    vertexShader:`varying vec2 v;
      void main(){v=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader:`varying vec2 v;uniform vec3 tint;uniform float strength,phase;
      void main(){
        float w=abs(v.y*2.-1.);
        float flame=.8+.2*sin(38.*v.x-phase+4.*sin(16.*v.x+phase*.4));
        float halo=pow(max(0.,1.-w),2.);
        float core=exp(-w*14.);
        float ends=smoothstep(0.,.065,min(v.x,1.-v.x));
        vec3 rgb=mix(sqrt(tint),vec3(1.),.83*core);
        gl_FragColor=vec4(rgb,strength*ends*(halo*flame+.85*core));
      }`,
  });
  mat.forceSinglePass=true;
  const m = new T.Mesh(geo,mat);
  m.frustumCulled=false;
  group.add(m);
  return (color,t,amount,path) => {
    m.visible=amount>.001;
    if (!m.visible) return;
    // During impact freeze the camera keeps moving, but the strip does not.
    if (lastTime===t && lastTint===color && mat.uniforms.strength.value===amount) return;
    lastTime=t;
    lastTint=color;
    mat.uniforms.tint.value.set(color);
    mat.uniforms.phase.value=t*.48;
    mat.uniforms.strength.value=amount;
    for(let i=0;i<=count;i++){
      const p = path(i/count);
      const x=p[0],y=p[1],z=p[2],dx=p[3],dy=p[4],dz=p[5];
      pos.setXYZ(i,x+dx,y+dy,z+dz);
      pos.setXYZ(i+count+1,x-dx,y-dy,z-dz);
    }
    pos.needsUpdate=true;
  };
}

export function createUltimateFX(scene) {
  // Avoid allocating a six-element array per vertex in the hot path.
  const point = new Float64Array(6);
  function strip(x,y,z,dx,dy,dz) {
    point[0]=x; point[1]=y; point[2]=z;
    point[3]=dx; point[4]=dy; point[5]=dz;
    return point;
  }
  const root = new T.Group();
  scene.add(root);
  const bands = Array.from({length:10},()=>ribbon(root));
  const light = new T.PointLight(0xffffff,0,4.8);
  scene.add(light);
  const shards = new T.InstancedMesh(new T.OctahedronGeometry(1),
    new T.MeshBasicMaterial({toneMapped:false,transparent:true,blending:T.AdditiveBlending,depthWrite:false}),128);
  const pillars = new T.InstancedMesh(new T.OctahedronGeometry(1),
    new T.MeshStandardMaterial({color:0x18a084,metalness:.48,roughness:.25,flatShading:true,emissive:0x034936}),32);
  const matrix = new T.Object3D();
  for (const m of [shards,pillars]) {
    m.frustumCulled=false;
    m.instanceMatrix.setUsage(T.DynamicDrawUsage);
    root.add(m);
  }
  function instance(mesh,x,y,z,sx,sy,sz,angle) {
    matrix.position.set(x,y,z);
    matrix.rotation.set(.09,angle*3,angle);
    matrix.scale.set(sx,sy,sz);
    matrix.updateMatrix();
    mesh.setMatrixAt(mesh.count++,matrix.matrix);
  }
  return (f,v,clock) => {
    root.visible = f.action===ACT.ATTACK && f.move===power && f.empowered;
    light.intensity=0;
    if (!root.visible) return;
    const spec=FIGHTERS[f.char].ultimate;
    const t=f.af, first=spec.beats[0], last=spec.beats.at(-1);
    const color=spec.color;
    const charge=gate(t,0,12,first-4,first+6);
    const active=gate(t,first-7,first,last+3,last+15);
    const beat=spec.beats.reduce((p,n)=>Math.max(p,gate(t,n-3,n,n+1,n+8)),0);
    const age=clock-v.hitFrame;
    const landed=v.ultimateHit && !v.blocked && (f.hitMask & (1<<v.id)) && age>=0 && age<18;
    root.position.set(f.x*U,f.y*U,0);
    root.scale.x=f.facing;
    light.color.set(color);
    light.position.set(f.x*U+f.facing*.63,f.y*U+(f.char===2 ? .34 : 1.24),.86);
    light.intensity=charge*2.4+active*1.65+beat*3.5;
    pillars.count=shards.count=0;
    let used=0;
    const draw=(amount,path,tint=color)=>bands[used++](tint,t,amount,path);
    // Rotating segmented halo behind the portrait.
    for(let i=0;i<3;i++) draw(charge*.84,u=>{
      const a=u*1.83+i*2*PI/3+t*.061;
      const r=.51+.32*charge+.045*sin(u*PI*3);
      return strip(cos(a)*r,1.19+sin(a)*r,-.51,.09*cos(a),.09*sin(a),0);
    });
    if(f.char===0) {
      // A central white-hot lance wrapped by six streams of hot gas.
      for(let j=0;j<7;j++) draw(active*(j===0 ? .94:.44),u=>{
        const a=u*15-t*.38+j*PI/3;
        const r=j===0?0:(.23+.17*beat+.06*sin(26*u+t))*(1-u*.48);
        const w=j===0?.43+.18*beat:.19;
        return strip(.24+7.3*u,.90+r*sin(a),r*cos(a),0,w,j===0?0:w*cos(a));
      },j===0?'#ffca65':j%2?'#ff3d0b':color);
    } else if(f.char===1) {
      // Two intersecting cuts and a final crescent. Anchor the wakes to
      // the dash path rather than dragging them with the moving fighter.
      const offset=.33*(T.MathUtils.clamp(t-18,0,7)-T.MathUtils.clamp(t-31,0,7)+T.MathUtils.clamp(t-47,0,2));
      for(const [j,n] of spec.beats.entries()){
        const strength=gate(t,n-4,n,n+3,n+15);
        for(const sign of [-1,1]) draw(strength*(sign===1?1:.47),u=>{
          const a=(u-.5)*2.9;
          const tilt=[.57,-.62,1.04][j];
          const x=sin(a)*2.05, y=.27*cos(a)+.09*sign;
          return strip(1.27-offset+x*cos(tilt)-y*sin(tilt),.88+x*sin(tilt)+y*cos(tilt),
            cos(a)*.82-.32,-.21*sin(tilt),.21*cos(tilt),.03);
        },j===1?'#597cff':color);
      }
    } else if(f.char===2) {
      // Two rows of faceted spires with a luminous fault between them.
      for(let i=-7;i<=7;i++){
        const k=Math.abs(i);
        const h=gate(t,44+k*.53,51+k*.33,61,78)*(.92+1.34*Math.abs(cos(3.92*i)));
        for(const side of [-1,1]){
          const size=h*(side===1 ? .35*T.MathUtils.smoothstep(k,1,3) : 1);
          if(size>.001)instance(pillars,i*.57,size*.16,side===1 ? .8 : -.91,.34,size,.32,-i*.047);
        }
      }
      for(let i=0;i<5;i++)draw(active*.64,u=>{
        const x=(u-.5)*8.9;
        return strip(x,.07+.047*sin(83*u+i),.44*sin(x*3+i)+.17*i-.29,0,.21,.12);
      },i%2?'#caff85':color);
      for (const sign of [-1,1]) draw(beat,u=>{
        const a=u*PI*2;
        const r=1+(1-beat)*3.5;
        return strip(r*cos(a),.22+sign*.1,r*sin(a),0,.16,0);
      });
    } else {
      // A conical vortex, counter-rotating filaments and forked plasma.
      for(let j=0;j<5;j++)draw(active*.53,u=>{
        const a=u*(j===4?-18:12)+j*1.51-t*.32;
        const r=.45+1.48*u+.24*sin(8*u+t*.18)+.31*beat;
        return strip(r*cos(a),.06+u*4.5,r*sin(a),.1*cos(a),.32,.1*sin(a));
      },j%2?'#7164ff':color);
      for(const sign of [-1,1])draw(beat*.92,u=>{
        const x=sign*(.28+u*1.18+.17*sin(39*u+t)+.086*cos(107*u-t));
        return strip(x,u*5,.22*sin(u*13),.15,0,0);
      },'#f5caff');
    }
    while(used<bands.length) bands[used++](color,t,0);
    const energy=charge+active;
    shards.material.color.set(color);
    shards.material.opacity=Math.min(1,energy+.35*beat);
    for(let i=0;i<128;i++){
      const a=i*2.39996;
      const u=(i*.618+t*.035)%1;
      const r=charge>active?1.7*(1-u):.47+1.9*u;
      let x=r*cos(a), y=1+r*sin(a), z=.61*sin(a*7);
      if (active>charge) {
        if(f.char===0){x=7.4*u;y=.9+.8*sin(a)*u;}
        if(f.char===2){x=4.4*cos(a);y=2.4*u*(1-u)*3;}
        if(f.char===3){x=r*cos(a+t*.21);z=r*sin(a+t*.21);y=4*u;}
      }
      if(landed && i<54){
        const radius=(.2+age*.105)*(1+.3*cos(a*6));
        x=(v.x-f.x)*U*f.facing+radius*cos(a);
        y=(v.y-f.y)*U+.84+radius*sin(a);
        z=.41+.14*sin(a*4);
      }
      const size=.015+.018*sin(u*PI);
      instance(shards,x,y,z,size*.53,size*(1.8+beat*3),size*.6,a-PI/2);
    }
    shards.instanceMatrix.needsUpdate=pillars.instanceMatrix.needsUpdate=true;
  };
}
