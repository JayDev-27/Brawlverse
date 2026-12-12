import * as T from 'three';
import { ACT, MOVE_IDS, SUB } from '../sim/sim.js';

const U = 1 / (100 * SUB);
const powerID = MOVE_IDS.indexOf('power');
// One effect group per seat. All movement is sampled from the sim so rollback,
// hitstop and pause cannot leave a projectile or a trail in the wrong place.
export function createPowers(scene) {
  const flame = new T.Mesh(
    new T.PlaneGeometry(3, 1.8),
    new T.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: T.AdditiveBlending,
      side: T.DoubleSide,
      uniforms: { time: { value: 0 } },
      vertexShader: `varying vec2 v;
      void main(){v=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
      fragmentShader: `varying vec2 v; uniform float time;
      void main(){
        vec2 p=(v-vec2(.7,.5))*vec2(3.,1.8);
        float d=length(p);
        float a=atan(p.y,p.x);
        float ripple=.04*sin(9.*a+time*7.)+.025*cos(15.*a-time*8.);
        float trail=max(0.,-p.x);
        float wave=sin(p.x*8.-time*6.)*.056+sin(p.x*16.+time*8.)*.05;
        float taper=max(.01,1.-trail*.52);
        float tail=abs(p.y+wave*trail)/taper;
        float g=exp(-d*d*4.)+.5*exp(-tail*6.)*taper*step(p.x,0.);
        float core=1.-smoothstep(.13,.37,d+ripple);
        float tongue=(1.-smoothstep(.02,.18,tail))*taper*step(p.x,0.);
        vec3 c=vec3(1.,.19,.015)*g+vec3(1.,.6,.1)*(core+tongue)+vec3(.8,.86,.6)*core*core;
        gl_FragColor=vec4(c,smoothstep(0.,.08,v.x)*smoothstep(.015,.22,c.r));
      }`,
    }),
  );
  const charge = new T.Mesh(flame.geometry, flame.material.clone());
  scene.add(charge);
  const slash = new T.Group(),
    ice = new T.Group(),
    wind = new T.Group();
  // The wake stays behind the duelist. Only the blade edge passes in front.
  const ribbon = (arc) =>
    new T.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      side: T.DoubleSide,
      blending: T.AdditiveBlending,
      uniforms: { strength: { value: 1 }, phase: { value: 0 } },
      vertexShader: `varying vec2 v;void main(){v=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
      fragmentShader: `varying vec2 v;uniform float strength,phase;
      void main(){
        float t=v.x;
        float envelope=sin(3.14159*t);
        float d=abs(v.y-.5+.077*sin(t*15.+phase)+.045*cos(t*32.-phase));
        float streak=exp(-d*10.)+.68*exp(-d*38.);
        vec3 light=mix(vec3(.015,.29,1.),vec3(.7,1.,1.),exp(-d*22.));
        gl_FragColor=vec4(light,strength*streak*envelope*${arc ? '1.' : '0.72'});
      }`,
    });
  for (let i = 0; i < 7; i++) {
    const m = new T.Mesh(new T.PlaneGeometry(1.85 + (i % 3) * 0.32, 0.086 + (i % 2) * 0.09), ribbon(false));
    m.position.set(-1 + (i % 2) * 0.26, 0.26 + i * 0.154, -0.32);
    m.rotation.z = 0.071 + i * 0.008;
    slash.add(m);
  }
  const sweep = new T.PlaneGeometry(1, 1, 84, 6);
  const { position, uv } = sweep.attributes;
  for (let i = 0; i < position.count; i++) {
    const u = uv.getX(i),
      a = (u - 0.5) * 3.48;
    const r = 1.16 + Math.sin(Math.PI * u) * (uv.getY(i) - 0.5) * 0.62;
    position.setXYZ(i, 0.08 + Math.cos(a) * r, 0.83 + Math.sin(a) * r * 0.73, 0.39);
  }
  const edge = new T.Mesh(sweep, ribbon(true));
  sweep.translate(0,-.83,0);
  edge.position.y = .83;
  slash.add(edge);
  const glow = new T.PointLight(0xffffff, 0, 3.25);
  scene.add(glow);
  const shard = new T.CylinderGeometry(0.016, 0.22, 1, 5);
  for (let i = 0; i < 8; i++) {
    const group = new T.Group();
    const side = i % 2 ? 1 : -1;
    group.position.set(side * (0.58 + 0.68 * Math.floor(i / 2)), 0, -0.79);
    for (let j = -1; j <= 1; j++) {
      const crystal = new T.Mesh(
        shard,
        new T.MeshStandardMaterial({
          color: '#04443f',
          emissive: j ? '#042827' : '#07563d',
          flatShading: true,
          metalness: 0.42,
          roughness: 0.25,
        }),
      );
      crystal.material.onBeforeCompile = (shader) => {
        shader.fragmentShader = shader.fragmentShader.replace(
          '#include <opaque_fragment>',
          `
          float edge=pow(1.-abs(dot(normal,normalize(vViewPosition))),2.);
          float facet=fract(sin(dot(floor(normal*7.),vec3(24.,71.,32.)))*4357.);
          outgoingLight *= .22+facet*.81;
          outgoingLight += (.16+facet)*vec3(.027,.74,.44)*pow(vShardHeight,2.)+edge*vec3(.2,1.,.95);
          #include <opaque_fragment>`,
        );
        shader.fragmentShader = 'varying float vShardHeight;\n' + shader.fragmentShader;
        shader.vertexShader =
          'varying float vShardHeight;\n' +
          shader.vertexShader.replace(
            '#include <begin_vertex>',
            `
          #include <begin_vertex>
          vShardHeight=position.y+.5;`,
          );
      };
      crystal.position.set(j * 0.19, j ? 0.27 : 0.51, 0.1 * j);
      crystal.scale.y = j ? 0.67 : 1.18;
      crystal.rotation.z = -side * 0.21 - j * 0.24;
      group.add(crystal);
      const rim = new T.LineSegments(
        new T.EdgesGeometry(shard),
        new T.LineBasicMaterial({ color: '#a3ffbd', transparent: true, opacity: 0.42 }),
      );
      crystal.add(rim);
    }
    ice.add(group);
  }
  for (let i = 0; i < 6; i++) {
    const pts = [];
    for (let j = 0; j <= 36; j++) {
      const u = j / 36,
        a = 4.85 * u + i * 2.4,
        r = 0.56 + i * 0.134 + u * 0.36;
      pts.push(new T.Vector3(r * Math.cos(a), 0.11 + i * 0.23 + u * 0.54, r * Math.sin(a)));
    }
    const path = new T.CatmullRomCurve3(pts);
    const spiral = new T.TubeGeometry(path, 64, 0.086, 8, false);
    const mat = new T.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: T.AdditiveBlending,
      vertexShader: `varying vec2 v; varying float facing;
      void main(){
        v=uv;
        vec4 pos=modelViewMatrix*vec4(position,1.);
        facing=abs(dot(normalize(normalMatrix*normal),normalize(-pos.xyz)));
        gl_Position=projectionMatrix*pos;
      }`,
      fragmentShader: `varying vec2 v;varying float facing;
      void main(){
        float envelope=sin(v.x*3.14159);
        float strand=pow(max(facing,0.),7.);
        float shimmer=.76+.24*sin(v.x*36.+v.y*11.);
        vec3 tint=mix(vec3(.25,.018,.86),vec3(.87,.61,1.),strand);
        gl_FragColor=vec4(tint,envelope*shimmer*(.51*facing+.83*strand));
      }`,
    });
    wind.add(new T.Mesh(spiral, mat));
  }
  // A short, broken ring follows contact through hitstop, even on a slow GPU.
  const impact = new T.Mesh(
    new T.PlaneGeometry(2.7, 2.7),
    new T.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: T.AdditiveBlending,
      uniforms: { age: { value: 0 } },
      vertexShader: `varying vec2 v; void main(){v=uv*2.-1.;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
      fragmentShader: `varying vec2 v;uniform float age;
      void main(){
        float d=length(v),a=atan(v.y,v.x);
        float seed=sin(a*23.+cos(a*7.)*4.);
        float radius=.18+.57*age+.033*seed;
        float ring=exp(-abs(d-radius)*42.)*(.33+.23*cos(5.*a));
        float sparks=pow(max(0.,seed),12.)*exp(-abs(d-radius)*6.);
        float hot=exp(-d*8.)+sparks;
        vec3 c=vec3(.15,.66,1.)*ring+vec3(1.,.59,.19)*hot*1.55;
        gl_FragColor=vec4(c,(1.-age*age)*(1.-smoothstep(.78,.98,d))*smoothstep(.01,.18,length(c)));
      }`,
    }),
  );
  scene.add(impact, flame, slash, ice, wind);
  return (f, tick, hand) => {
    const elapsed = tick - f.hitFrame;
    impact.visible = f.powerHit && !f.blocked && f.hitFrame >= 0 && elapsed < 10;
    if (impact.visible) {
      impact.scale.setScalar(f.ultimateHit ? 1.19 : 1);
      impact.position.set(f.x * U + Math.sign(f.kvx) * -0.21, f.y * U + 0.86, 0.54);
      impact.material.uniforms.age.value = elapsed / 10;
    }
    const active = !f.empowered && f.action === ACT.ATTACK && f.move === powerID;
    const frame = f.af,
      x = f.x * U,
      y = f.y * U;
    charge.visible = active && f.char === 0 && frame < 10;
    if (charge.visible) {
      const size = 0.22 + frame * 0.036;
      charge.scale.set(size * f.facing, size, 1);
      charge.position.set(x + (0.26 + frame * 0.024 - size * 0.6) * f.facing, y + 1.06, 0.24);
      if (hand) {
        const release = T.MathUtils.smoothstep(frame, 6, 10);
        charge.position.lerp(hand, 1-release);
        charge.position.z += .12*(1-release);
      }
      charge.material.uniforms.time.value = frame * 0.12;
    }
    flame.visible = f.boltFrames > 0;
    if (flame.visible) {
      flame.position.set(f.boltX * U - 0.6 * f.boltDir, f.boltY * U, 0.3);
      flame.scale.x = f.boltDir;
      flame.material.uniforms.time.value = f.boltFrames * 0.12;
    }
    // Keep a constant light count to avoid shader compilation mid-attack.
    glow.intensity = 0;
    if (active || flame.visible) {
      glow.color.set([0xff530b, 0x32bcff, 0x48ffa0, 0xa052ff][f.char]);

      glow.position.set(
        flame.visible ? flame.position.x + 0.6 * f.boltDir : x + 0.67 * f.facing,
        flame.visible ? flame.position.y : y + 0.72,
        0.72,
      );
      if (charge.visible) glow.position.copy(charge.position);
      const release = [12, 16, 26, 28][f.char];
      glow.intensity = flame.visible ? 3.7 : T.MathUtils.smoothstep(frame,0,5) *
        (1-T.MathUtils.smoothstep(frame,release,release+7))*1.75;
    }
    slash.visible = active && f.char === 1 && frame >= 4 && frame <= 20;
    if (slash.visible) {
      slash.position.set(x, y, 0);
      slash.scale.x = f.facing;
      edge.rotation.z = .68 - 1.39*T.MathUtils.smoothstep(frame,4,17);
      for (const m of slash.children) {
        m.material.uniforms.strength.value = Math.min(1, (21 - frame) / 6, (frame - 3) / 3);
        m.material.uniforms.phase.value = frame * 0.72;
      }
    }
    ice.visible = active && f.char === 2;
    if (ice.visible) {
      ice.position.set(x, y, 0);
      ice.children.forEach((m, i) => {
        const t = frame - 12 - 3 * Math.floor(i / 2);
        m.visible = t > 0 && t < 15;
        m.scale.y = Math.max(.01,T.MathUtils.smoothstep(t,0,3)*(1-T.MathUtils.smoothstep(t,7,15)));
      });
    }
    wind.visible = active && f.char === 3 && frame <= 33;
    if (wind.visible) {
      wind.position.set(x, y, 0);
      wind.rotation.y = -frame * 0.41;
      wind.scale.setScalar(T.MathUtils.smoothstep(frame,0,6)*(1-T.MathUtils.smoothstep(frame,27,34)));
    }
  };
}
