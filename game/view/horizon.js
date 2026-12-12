import * as T from 'three';
import { ImprovedNoise } from 'three/addons/math/ImprovedNoise.js';

// The sky is sampled along the world-space eye ray. All silhouettes, including
// the skyline and the distant ridges, have their own positions and depth.
export function atmosphere(id, group, noise) {
  const sky = new T.Mesh(
    new T.SphereGeometry(126, 48, 32),
    new T.ShaderMaterial({
      side: T.BackSide,
      depthWrite: false,
      uniforms: { seconds: { value: 0 } },
      vertexShader: `varying vec3 ray;
    void main(){ray=(modelMatrix*vec4(position,1.)).xyz-cameraPosition;
      gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
      fragmentShader:
        noise +
        `
      varying vec3 ray; uniform float seconds;
      void main(){
        vec3 d=normalize(ray);
        float h=d.y;
        vec2 q=vec2(atan(d.x,-d.z),h);
        vec2 p=q*vec2(3.,8.)+vec2(.016*seconds,0.);
        float n=fbm(p+fbm(p*1.54));
        float fine=fbm(p*4.3+2.2*n);
        float haze=exp(-abs(h+.045)*5.);
        vec3 c;
        ${
          [
            `float sun=distance(q,vec2(-.349,-.047));
         c=mix(vec3(.023,.025,.095),vec3(.91,.231,.087),haze*haze);
         c=mix(c,vec3(.044,.037,.105),smoothstep(.26,.72,n+.21*fine));
         c+=vec3(1.,.39,.11)*(.082/(sun+.033))*(.35+fine);
         c+=vec3(1.,.85,.6)*(1.-smoothstep(.025,.028,sun));
         c=mix(c,vec3(.235,.18,.32)*(.58+fine),smoothstep(.09,.35,-h));`,
            `float glow=exp(-length(q-vec2(.13,.015))*5.);
         c=mix(vec3(.037,.006,.011),vec3(.29,.022,.004),haze*(.45+n));
         c+=vec3(1.,.35,.024)*glow*(.17+1.04*fine);
         c*=1.-.86*smoothstep(.35,.78,n+fine*.23);`,
            `c=mix(vec3(.005,.003,.038),vec3(.076,.062,.23),haze*(.71+fine));
         c+=vec3(.1,.012,.19)*smoothstep(.36,.79,n);`,
            `float beam=exp(-abs(d.x+.27*h)*3.);
         c=mix(vec3(.002,.028,.062),vec3(.01,.56,.66),smoothstep(-.51,.23,h)*(.35+.67*beam));
         c+=vec3(.16,.64,.72)*pow(max(0.,n+.34*fine),4.)*beam*smoothstep(-.1,.28,h);`,
            `c=mix(vec3(.006,.009,.048),vec3(.084,.18,.365),haze*(.48+n));
         float moon=distance(q,vec2(.259,.008));
         c+=vec3(.34,.53,.85)*.023/(moon+.015);
         c+=vec3(.58,.63,.71)*(.55+fine)*(1.-smoothstep(.041,.043,moon));
         float line=h+.014-.041*sin(12.*q.x+seconds*.21)-.024*sin(q.x*26.);
         float band=exp(-abs(line)*(line<0.?88.:12.));
         float curtain=noise(vec2(q.x*134.+seconds*.65+line*18.,seconds*.09));
         c+=mix(vec3(.015,.78,.48),vec3(.38,.032,.67),smoothstep(-.4,.31,sin(9.*q.x)))*band*(.5+curtain)*.95;
         c+=smoothstep(.998,1.,hash(floor(q*487.)))*.74;`,
          ][id]
        }
        gl_FragColor=vec4(c,1.);
        #include <colorspace_fragment>
      }`,
    }),
  );
  sky.name = 'Atmosphere';
  sky.renderOrder = 900;
  group.add(sky);
  return (time) => (sky.material.uniforms.seconds.value = time);
}

// A displaced, indexed height field. Eroded faces have slope-dependent frost,
// exposed rock and mineral streaks. Vents follow the same height function.
function landscape(id, g, rand, animate, halo) {
  const volcano = id === 1;
  const ice = id === 4;
  const field = new ImprovedNoise();
  const rock = new T.TextureLoader().load('/terrain/rock_face_03_color.jpg');
  rock.wrapS = rock.wrapT = T.RepeatWrapping;
  rock.colorSpace = T.SRGBColorSpace;
  const geometry = new T.PlaneGeometry(144, 65, 352, 174);
  geometry.rotateX(-Math.PI / 2);
  geometry.translate(0, 0, -43);
  const { position, uv } = geometry.attributes;
  function height(x, z) {
    let amp = 4.3,
      f = 0.082,
      h = 0;
    for (let i = 0; i < 6; i++) {
      h += amp * (0.47 - Math.abs(field.noise(x * f, 18.73, z * f)));
      f *= 2.12;
      amp *= 0.61;
    }
    const r = Math.hypot(x - 5.4, z + 33);
    if (volcano) return -8.68 + Math.max(0, 13.6 - Math.max(2.2, r) * 0.92) + h * 0.77 + Math.min(1, r / 16) * h * 0.7;
    const peak = (a, b, s) => Math.max(0, s - Math.hypot((x - a) * 0.87, z - b) * 0.99);
    const ridge = Math.max(peak(-10, -36, 14), peak(5, -29, 11.6), peak(13, -32, 14), peak(-26, -23, 14), peak(29, -23, 15));
    return -12.7 + ridge + 1.52 * h + Math.max(0, -z - 37) * 0.24 + (ice ? 0 : -4);
  }
  for (let i = 0; i < position.count; i++) {
    const x = position.getX(i),
      z = position.getZ(i);
    const y = height(x, z);
    position.setY(i, y);
    uv.setXY(i, x * 0.15, (z - y) * 0.16);
  }
  geometry.computeVertexNormals();
  const material = new T.ShaderMaterial({
    uniforms: { rock: { value: rock }, time: { value: 0 } },
    vertexShader: `varying vec3 w,N; varying vec2 v;
    void main(){w=position;N=normal;v=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader: `uniform sampler2D rock;uniform float time;
    varying vec3 w,N;varying vec2 v;
    void main(){
      float detail=texture2D(rock,v).r;
      float crags=texture2D(rock,v*vec2(1.93,.9)+.7*detail).r;
      float grain=texture2D(rock,v*5.).r;
      float ledge=clamp((detail+crags+grain)*1.48,0.,1.);
      vec3 n=normalize(N);
      float side=clamp(dot(n,normalize(vec3(-.86,.47,.22))),0.,1.);
      float depth=distance(cameraPosition,w);
      vec3 color;
      ${
        volcano
          ? `
      vec2 q=w.xz-vec2(5.4,-33.);
      float r=length(q);
      float a=atan(q.x,q.y);
      float channel=abs(sin(a*10.+.55*cos(2.1*r+a*3.)+detail*1.4));
      float crack=exp(-channel*15.)*(1.-smoothstep(8.,16.,r));
      float heat=exp(-max(0.,r-2.)*.85);
      color=vec3(.085,.021,.013)*(.16+side*ledge*3.+detail*1.8);
      color+=vec3(1.,.123,.008)*(heat+crack*(.88+.28*sin(r*4.-time*3.)));
      color+=vec3(1.,.64,.05)*heat*heat;
      color*=.65+grain*1.62; color=mix(color,vec3(.153,.015,.004),smoothstep(27.,81.,depth)*.77);
      `
          : `
      float frost=smoothstep(.71,.93,n.y+.71*(ledge-.62)+w.y*.043);
      side*=.58+.9*ledge;
      color=mix(vec3(.021,.047,.088)*(1.+detail*1.8),vec3(.38,.63,.92),frost)*(.22+1.51*side)*(.26+ledge);
      color*=.56+grain*1.72; color=mix(color,vec3(.047,.093,.206),smoothstep(22.,80.,depth)*.76);
      color+=vec3(.021,.04,.089)*(1.-smoothstep(-11.,-.5,w.y));
      `
      }
      gl_FragColor=vec4(color,1.);
      #include <colorspace_fragment>
    }`,
  });
  const mesh = new T.Mesh(geometry, material);
  mesh.name = volcano ? 'Caldera' : 'Glacier range';
  g.add(mesh);
  animate.push((t) => (material.uniforms.time.value = t));
  if (volcano) {
    const plume = halo(5.4, 3.19, -31, '#ff530b', 17, 12, 0.99);
    animate.push((t) => (plume.material.opacity = 0.83 + 0.14 * Math.sin(t * 5)));
    for (let j = 0; j < 12; j++) {
      const smoke = halo(5.35, 5, -32, '#ff6e27', 4, 5, 0.24);
      animate.push((t) => {
        const u = (t * 0.125 + j / 12) % 1;
        smoke.position.set(5.4 + u * 3 + Math.sin(j + u * 6) * u * 1.7, 3.11 + u * 8, -32 + Math.cos(j) * u * 2);
        smoke.scale.setScalar(2 + u * 8);
        smoke.material.opacity = 0.38 * (1 - u);
      });
    }
  }
}

// Architectural glass with a separate lit interior grid for each tower.
// Its world-space projection wraps all four sides and compresses in perspective.
function metropolis({ add, block, animate, rand, dark, halo }) {
  const facade = new T.ShaderMaterial({
    vertexShader: `varying vec3 p,n;
      void main(){p=position;n=normal;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader: `varying vec3 p,n;
      float h(vec2 a){return fract(sin(dot(a,vec2(12.924,76.11)))*3511.12);}
      void main(){
        vec2 uv=vec2(abs(n.x)>.5?p.z:p.x,p.y)*vec2(6.3,4.3);
        vec2 cell=floor(uv),f=fract(uv);
        float seed=h(floor(p.xz*.2));
        vec3 tint=mix(vec3(.028,.34,.58),vec3(.57,.04,.31),seed);
        float windowLight=step(.64,h(cell+floor(p.z)));
        vec2 edge=smoothstep(vec2(.108,.164),vec2(.16,.23),.5-abs(f-.5));
        float bar=step(.87,h(vec2(cell.y,floor(p.x*.5))));
        vec3 c=vec3(.005,.008,.035)+tint*(.009+.023*abs(n.x));
        c+=mix(tint,vec3(.81,.69,.54),step(.88,h(cell)))*edge.x*edge.y*windowLight*(.21+.7*bar)*(.22+h(cell*2.));
        c+=tint*.34*bar*step(.91,f.y);
        c+=vec3(.009,.024,.062)*pow(max(0.,dot(n,normalize(cameraPosition-p))),4.);
        float mist=smoothstep(22.,79.,length(cameraPosition-p))*.82;
        c=mix(c,vec3(.029,.027,.096),mist);
        c+=vec3(.017,.003,.049)*(1.-smoothstep(-14.,4.,p.y));
        gl_FragColor=vec4(c,1.);
        #include <colorspace_fragment>
      }`,
  });
  const cyan = new T.MeshBasicMaterial({ color: '#28f4ff', toneMapped: false });
  const pink = new T.MeshBasicMaterial({ color: '#ff288a', toneMapped: false });
  for (let row = 0; row < 4; row++) {
    for (let i = -14; i <= 14; i++) {
      const x = i * 3.85 + rand() * 1.3;
      const z = -13 - row * 9 - rand() * 5;
      const y = rand() * 13 - 6 + row * 1.7;
      const top = Math.abs(x) < 6 && row < 3 ? y - 6 : y;
      const width = 1.7 + rand() * 1.75;
      const neon = rand() > 0.5 ? cyan : pink;
      block(facade, x, top * 0.5 - 12, z, width, 24 + top, 3);
      block(dark, x, top + 0.17, z, width * 0.75, 0.34, 2.3);
      block(facade, x, top + 0.54, z, width * 0.5, 0.66, 1.8);
      block(neon, x, top - 0.22, z + 1.51, width, 0.043, 0.055);
      block(neon, x + width * 0.42, top - 2.35, z + 1.51, 0.056, 4.7, 0.06);
      if (i % 3 === 0) {
        block(dark, x, top + 1.5, z, 0.087, 3, 0.087);
        block(pink, x, top + 3, z, 0.12, 0.14, 0.12);
      }
      if (row === 0 && Math.abs(i) < 7) {
        halo(x + 0.42 * width, top - 2.35, z + 1.6, neon.color, 1.65, 9, 0.56);
        for (let j = 0; j < 5; j++) block(neon, x - width * 0.28, top - 1 - j * 0.4, z + 1.52, 0.53 - j * 0.071, 0.1, 0.07);
      }
    }
  }
  // Lit corners, maintenance spines and roof beacons.
  for (const side of [-1, 1]) {
    for (let i = 0; i < 4; i++) {
      const x = side * (7.48 + i * 4.47),
        z = -10 - i * 2.56,
        y = 4.3 + rand() * 5.8;
      const m = i % 2 ? cyan : pink;
      block(facade, x, y - 12, z, 2.48, 24, 2.5);
      for (const sign of [-1, 1]) {
        block(dark, x + sign * 1.24, y - 12, z + 1.2, 0.21, 24, 0.28);
        block(m, x + sign * 1.18, y - 9, z + 1.36, 0.064, 17, 0.074);
        halo(x + sign * 1.18, y - 5, z + 1.49, m.color, 1.31, 15, 0.62);
      }
      for (let k = 0; k < 9; k++) block(dark, x, y - k * 1.57, z + 1.26, 2.6, 0.1, 0.24);
      for (let k = 0; k < 3; k++) add(new T.TorusGeometry(0.48 + k * 0.14, 0.033, 4, 4), m, x, 1, z + 1.47);
      halo(x, 1, z + 1.49, m.color, 3.47, 3.47, 0.79);
    }
  }
  for (const side of [-1, 1]) {
    const tower = side * 3.57;
    for (let j = 0; j < 5; j++) {
      const x = tower + side * (0.45 * j);
      block(facade, x, -6 + j * 0.95, -24, 0.74, 18 + j * 0.48, 2.52);
      block(j % 2 ? cyan : pink, x, -4 + j * 0.95, -22.68, 0.041, 13 + j * 0.48, 0.051);
    }
    halo(tower, 1, -22, side < 0 ? '#37f2ff' : '#ff2adf', 3.46, 14, 0.61);
  }
  // Elevated magnetic guideways curve up through the traffic lanes.
  for (let j = 0; j < 3; j++) {
    const curve = new T.CatmullRomCurve3(
      Array.from({ length: 14 }, (_, i) => {
        const x = (i - 6) * 5;
        return new T.Vector3(x, -3.3 + 1.79 * j + 1.42 * Math.sin(x * 0.21 + j), -9.4 - j * 5 + 2 * Math.sin(x * 0.13));
      }),
    );
    add(new T.TubeGeometry(curve, 96, 0.088, 6), dark, 0, 0, 0);
    add(new T.TubeGeometry(curve, 96, 0.035, 5), j % 2 ? pink : cyan, 0, 0.061, 0.14);
    for (let i = 0; i < 7; i++) {
      const light = halo(0, 0, 0, j % 2 ? '#ff3e95' : '#58efff', 1.56, 0.43, 0.93);
      animate.push((t) => {
        curve.getPointAt((t * 0.078 + i / 7) % 1, light.position);
        light.position.y += 0.21;
      });
    }
  }
  for (let i = 0; i < 3; i++) {
    add(new T.TorusGeometry(3.82 + i * 0.18, 0.046, 6, 92), i === 1 ? cyan : pink, 1, 2.09, -17, [1.39, 0, 0]);
  }
  for (let k = 0; k < 3; k++) halo(1, 2.09, -17, '#bb4cff', 11, 2, 0.28);
}

export function horizon(ctx) {
  const { id, g, add, block, drum, rock, halo, animate, rand, main, trim, dark, lit, hot, stratum } = ctx;
  mist(ctx);
  if (id === 1 || id === 4) landscape(id, g, rand, animate, halo);
  if (id === 2) metropolis(ctx);
  if (id === 1) {
    for (const side of [-1, 1]) {
      for (let i = 0; i < 10; i++) {
        const x = side * (7 + rand() * 24),
          z = -12 - rand() * 18,
          y = rand() * 6 - 1;
        drum(dark, x, y - 6, z, 0.76, 12, 1.2, 12);
        for (let j = 0; j < 4; j++) {
          drum(main, x, y - 0.2 - j * 1.4, z, 1, 0.27, 1, 16);
          drum(lit, x, y - 0.39 - j * 1.4, z, 0.93, 0.09, 0.93, 16);
        }
        halo(x, y + 0.09, z, '#ff5110', 3, 4, 0.67);
        drum(dark, x, y + 0.56, z, 0.43, 1.12, 0.73);
        drum(hot, x, y + 1.14, z, 0.41, 0.095);
      }
      for (let j = 0; j < 7; j++) {
        const x = side * (4 + j * 3.2),
          z = -13;
        block(dark, x, -3, z, 0.5, 5.7, 0.72);
        block(main, x, -0.19, z, 3.2, 0.34, 0.66);
        block(lit, x, -0.02, z + 0.35, 3.15, 0.049, 0.06);
        block(dark, x, -1.63, z, 3.22, 0.23, 0.56);
        block(main, x, -0.82, z, 3.2, 0.12, 0.6);
        for (let k = -2; k <= 2; k++) block(main, x + k * 0.57, -0.88, z, 0.082, 1.63, 0.25);
        block(trim, x, -0.91, z, 0.2, 2.21, 0.21, 0, 0.88);
        block(trim, x, -0.91, z, 0.2, 2.21, 0.21, 0, -0.88);
      }
    }
    for (let i = 0; i < 36; i++) {
      const x = rand() * 44 - 22,
        z = -6 - rand() * 22;
      rock(stratum, x, -5.3, z, 1.4, rand() * 2.25, 1.39);
    }
  }
  if (id === 0 || id === 3) {
    // Successive colonnades follow concentric arcs. Each lintel and arch is
    // oriented along the tangent so the openings remain clear in profile.
    for (let tier = 0; tier < 3; tier++) {
      const radius = 14 + tier * 10,
        step = 4.6 / radius;
      for (let j = -Math.floor(1.49 / step); j <= Math.floor(1.49 / step); j++) {
        const a = j * step;
        const x = radius * Math.sin(a),
          z = -radius * Math.cos(a) - 3;
        const y = id === 3 ? -1.63 + tier * 2.81 : rand() * 9 - 9;
        if (id === 0) {
          if (rand() < 0.61 || Math.abs(x) < 5) continue;
          if (rand() < 0.42) {
            rock(stratum, x, y - 1.92, z, 1.5, 1.73, 1.7, 2);
            drum(main, x, y - 0.16, z, 0.98, 0.42, 1.21);
            drum(trim, x, y + 0.63, z, 0.19, 1.48, 0.25);
            continue;
          }
          rock(stratum, x, y - 1.5, z, 1.78 + rand(), 1.85 + rand(), 2, 2);
          drum(main, x, y, z, 2, 0.42, 2.1);
          for (let k = 0; k < 6; k++) {
            const b = (k * Math.PI) / 3;
            rock(stratum, x + Math.cos(b) * 1.22, y - 1.3, z + Math.sin(b) * 1.22, 0.73, 1 + rand() * 1.81, 0.67);
            drum(main, x + Math.cos(b) * 1.56, y + 1.35, z + Math.sin(b) * 1.56, 0.16, 2.31, 0.21, 8);
          }
          drum(trim, x, y + 2.51, z, 1.88, 0.22, 1.96);
          drum(main, x, y + 2.99, z, 0.27, 0.82, 1.91, 8);
          drum(lit, x, y + 3.42, z, 0.19, 0.18);
          continue;
        }
        const broken = rand() < 0.16;
        drum(main, x, y - 4.21, z, 0.38, 8.42, 0.61, 14);
        for (const [h, r] of [
          [-0.51, 0.52],
          [-0.21, 0.64],
          [0.02, 0.79],
        ])
          drum(main, x, y + h, z, r, 0.22, r * 0.96, 10);
        drum(trim, x, y - 0.39, z, 0.56, 0.055);
        if (!broken) {
          const b = a + step / 2,
            px = radius * Math.sin(b),
            pz = -radius * Math.cos(b) - 3;
          for (let k = 0; k < 2; k++)
            add(new T.TorusGeometry(2.29, 0.32 + k * 0.061, 7, 24, Math.PI), main, px, y, pz + k * 0.27, [0, -b, 0]);
          add(new T.BoxGeometry(4.61, 0.39, 1.33), main, px, y + 2.59, pz, [0, -b, 0]);
          add(new T.BoxGeometry(4.64, 0.083, 1.4), trim, px, y + 2.83, pz, [0, -b, 0]);
        }
        if (!broken && tier < 2) {
          for (let k = 0; k < 13; k++) {
            const b = a + step * rand(),
              len = 0.16 + rand() ** 3 * 1.6;
            const px = (radius - 0.74) * Math.sin(b),
              pz = -(radius - 0.74) * Math.cos(b) - 3;
            add(new T.ConeGeometry(0.034 + rand() * 0.089, len, 5), main, px, y + 2.71 - len * 0.5, pz, [
              Math.PI,
              0,
              rand() * 0.2,
            ]);
          }
          if (j % 3 === 0) {
            for (let k = -3; k <= 3; k++) {
              const h = 0.65 + rand() * 1.2;
              add(new T.CylinderGeometry(0.061, 0.122, h, 6), trim, x + k * 0.112, y + 2.85 + h * 0.47, z, [
                0,
                0,
                -k * 0.16,
              ]);
              rock(main, x + k * 0.192, y + 2.91, z, 0.25, 0.29, 0.27);
            }
          }
        }
        if (tier === 0 && !broken) {
          halo(x, y + 0.36, z + 0.19, '#4fffee', 1.65, 2.24, 0.72);
          drum(lit, x, y + 0.32, z, 0.14, 0.26);
          for (let k = 0; k < 7; k++)
            rock(stratum, x + rand() - 0.5, y + 2.73, z + rand() - 0.5, 0.48, 0.21 + rand() * 0.37, 0.44);
        }
      }
    }
  }
  if (id === 3) {
    const turquoise = new T.MeshStandardMaterial({ color: '#095c59', emissive: '#031714', roughness: 0.84 });
    const coral = new T.MeshStandardMaterial({ color: '#942657', emissive: '#280721', roughness: 0.82 });
    const time = { value: 0 };
    animate.push((t) => (time.value = t));
    main.onBeforeCompile = (shader) => {
      shader.uniforms.seconds = time;
      shader.vertexShader =
        'varying vec3 reef;\n' +
        shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nreef=position;');
      shader.fragmentShader =
        'uniform float seconds; varying vec3 reef;\n' +
        shader.fragmentShader.replace(
          '#include <opaque_fragment>',
          `
        vec2 p=reef.xy*4.+reef.z*.64;
        float t=seconds*.54;
        float f=sin(p.x+sin(p.y+t))+cos(1.3*p.y+cos(p.x+t*.87));
        outgoingLight+=vec3(.01,.32,.28)*exp(-abs(f)*9.)*max(0.,normal.y+.31);
        #include <opaque_fragment>`,
        );
    };
    // Branches taper at every fork. Keep the reef below the fighting plane.
    const branch = (x, y, z, angle, len, r, level, mat) => {
      const dx = -Math.sin(angle) * len,
        dy = Math.cos(angle) * len;
      add(new T.CylinderGeometry(r * 0.63, r, len + r * 0.38, 6), mat, x + dx * 0.5, y + dy * 0.5, z, [0, 0, angle]);
      if (!level) return;
      for (const side of [-1, 1]) {
        branch(
          x + dx,
          y + dy,
          z + side * r,
          angle * 0.73 + side * (0.2 + 0.59 * rand()),
          len * (0.51 + 0.29 * rand()),
          r * 0.62,
          level - 1,
          mat,
        );
      }
    };
    for (let j = 0; j < 21; j++) {
      const x = rand() * 34 - 17,
        z = -8 - rand() * 6;
      rock(stratum, x, -2.46, z, 1.13, 1.51, 0.87, 2);
      for (let k = -1; k <= 1; k++) {
        branch(x + k * 0.27, -1.21, z, 0.24 * k, 0.34 + rand() * 0.42, 0.083, 3, rand() > 0.31 ? turquoise : coral);
      }
    }
    // A shoal moves through the gaps between the rings.
    const fish = new T.InstancedMesh(new T.SphereGeometry(1, 8, 5), new T.MeshStandardMaterial({ color: 0x103848 }), 84);
    const tails = new T.InstancedMesh(new T.ConeGeometry(0.56, 0.91, 3).rotateZ(-Math.PI / 2), fish.material, fish.count);
    tails.frustumCulled = false;
    g.add(tails);
    fish.frustumCulled = false;
    g.add(fish);
    const o = new T.Object3D();
    animate.push((t) => {
      for (let i = 0; i < fish.count; i++) {
        const u = t * 0.84 + i * 0.13;
        o.position.set(((u + 16) % 32) - 16, 2.33 + Math.sin(u * 0.53) + 0.5 * Math.cos(i * 93), -9 - Math.cos(i * 17) * 2);
        o.rotation.y = 0.34 * Math.cos(t * 8 + i);
        o.scale.set(0.136, 0.043, 0.021);
        o.updateMatrix();
        fish.setMatrixAt(i, o.matrix);
        o.translateX(-0.147);
        o.scale.set(0.102, 0.137, 0.019);
        o.updateMatrix();
        tails.setMatrixAt(i, o.matrix);
      }
      fish.instanceMatrix.needsUpdate = tails.instanceMatrix.needsUpdate = true;
    });
    for (let j = 0; j < 60; j++) {
      const x = rand() * 52 - 26,
        z = -6 - rand() * 30;
      rock(stratum, x, -4.4, z, 2, 2.25, 2, 2);
    }
  }
  if (id === 4) {
    for (let i = 0; i < 56; i++) {
      const x = rand() * 48 - 24,
        z = -9 - rand() * 9;
      const h = rand() * 4 + 1;
      rock(stratum, x, -12, z, 2.4, h, 2, 2);
      if (i % 3 === 0) {
        add(new T.CylinderGeometry(0.024, 0.42, 2, 5), lit, x, -12 + h, z, [0, 0, rand() - 0.5]);
        halo(x, -12 + h, z, '#2cceff', 2.6, 3.5, 0.7);
      }
    }
  }
}

// Banks of drifting fog at different elevations. Density is sampled from
// world coordinates so a pan reveals new detail without dragging the fog.
function mist({ id, g, animate }) {
  const uniform = { value: 0 };
  const material = new T.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: T.DoubleSide,
    forceSinglePass: true,
    uniforms: { clock: uniform, hue: { value: new T.Color([0x987798, 0xd44917, 0x743eaf, 0x0ac7bb, 0x89b8ec][id]) } },
    vertexShader: `varying vec3 p;varying vec2 v;
      void main(){v=uv;p=(modelMatrix*vec4(position,1.)).xyz;
      gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);}`,
    fragmentShader: `uniform vec3 hue;uniform float clock;varying vec2 v;varying vec3 p;
      float h(vec2 a){return fract(sin(dot(a,vec2(82.13,12.43)))*7117.11);}
      float n(vec2 a){
        vec2 i=floor(a),f=fract(a);f=f*f*(3.-2.*f);
        return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+1.),f.x),f.y);
      }
      void main(){
        vec2 q=p.xy*vec2(.3,.66)+p.z+vec2(.052*clock,.017*clock);
        float f=.52*n(q)+.27*n(q*2.5)+.135*n(q*5.6)+.068*n(q*11.);
        float fade=pow(max(0.,sin(v.y*3.14159)),2.);
        gl_FragColor=vec4(hue*(.73+f),fade*smoothstep(.23,.87,f)*.64);
        #include <colorspace_fragment>
      }`,
  });
  for (let i = 0; i < 3; i++) {
    const mesh = new T.Mesh(new T.PlaneGeometry(105, 6 + i * 2), material);
    mesh.position.set(0, [-5.2, -3.8, -3.4, -2.1, -5.2][id] + i * 1.01, -7 - 7 * i);
    mesh.rotation.y = (i - 1) * 0.17;
    g.add(mesh);
  }
  animate.push((t) => (uniform.value = t));
}
