import * as T from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { buildStage } from '../game/view/stages.js';

// Build the same world used in combat, only when the gallery enters view.
export function initStages({ canvas, lite, reduced }) {
  let failed = false;
  let visible = false,
    renderer,
    stage,
    selected = 1,
    current = -1,
    last = 0,
    elapsed = 0;
  let travel = .5;
  let requested = 0,
    yaw = 0,
    loadStart = 0;
  const camera = new T.PerspectiveCamera(33, 1, 0.1, 200);
  const scene = new T.Scene();
  const key = new T.DirectionalLight(),
    hemisphere = new T.HemisphereLight();
  key.position.set(4, 10, 8);
  scene.add(key, hemisphere);
  function resize() {
    if (!renderer || !canvas.clientHeight) return;
    renderer.setSize(canvas.clientWidth, canvas.clientHeight, false);
    camera.aspect = canvas.clientWidth / canvas.clientHeight;
    camera.updateProjectionMatrix();
  }
  function mount() {
    if (renderer) return;
    renderer = new T.WebGLRenderer({ canvas, antialias: true });
    renderer.setPixelRatio(Math.min(devicePixelRatio, lite ? 1 : 1.4));
    renderer.toneMapping = T.ACESFilmicToneMapping;
    const pmrem = new T.PMREMGenerator(renderer);
    const room = new RoomEnvironment();
    scene.environment = pmrem.fromScene(room, 0.04).texture;
    scene.environmentIntensity = 0.43;
    pmrem.dispose();
    room.dispose();
    resize();
  }
  function change() {
    if (stage) {
      scene.remove(stage.group);
      stage.dispose();
    }
    current = selected;
    stage = buildStage(current);
    loadStart = performance.now();
    scene.add(stage.group);
    const { fog, hemi, key: k, exposure } = stage.mood;
    scene.fog = new T.Fog(...fog);
    hemisphere.color.set(hemi[0]);
    hemisphere.groundColor.set(hemi[1]);
    hemisphere.intensity = hemi[2];
    key.color.set(k[0]);
    key.intensity = k[1];
    renderer.toneMappingExposure = exposure;
  }
  function draw(now) {
    if (!visible) return;
    if (current !== selected) change();
    if (!stage.ready && now - loadStart < 5200) return;
    if (!reduced && now - last < 12) return;
    const dt = Math.min(0.07, (now - last) * 0.001);
    last = now;
    if (!reduced) elapsed += dt;
    yaw += (requested - yaw) * (1 - Math.exp(-4 * dt));
    const a = 0.19 + Math.sin(elapsed * 0.21) * 0.16 + yaw + (travel-.5)*.84;
    const radius = T.MathUtils.clamp(24 / camera.aspect, 14, 26) * (1.08 - .14*Math.sin(Math.PI*travel));
    camera.position.set(radius * Math.sin(a), radius * (.26 - travel*.148), radius * Math.cos(a));
    camera.lookAt(0, -radius * 0.004, 0);
    stage.update(elapsed, camera);
    renderer.render(scene, camera);
    canvas.style.opacity = 1;
  }
  function tick(now) {
    if (!visible) return;
    draw(now);
    if (!reduced || canvas.style.opacity !== '1') requestAnimationFrame(tick);
  }
  function poster() {
    canvas.parentElement.style.backgroundImage = 'url(/arenas/' + selected + '.jpg)';
    canvas.style.opacity = 0;
  }
  poster();
  canvas.parentElement.addEventListener('pointermove', (e) => {
    if (!reduced) requested = (e.clientX / innerWidth - 0.5) * 0.63;
  });
  window.addEventListener('resize', () => {
    resize();
    if (visible && reduced) draw(performance.now());
  });
  return {
    setTravel(value) { travel = value; },
    go(i) {
      const id = (i + 1) % 5;
      if (id === selected) return;
      selected = id;
      poster();
      if (reduced && visible) requestAnimationFrame(tick);
    },
    setVisible(v) {
      if (failed || v === visible) return;
      visible = v;
      if (v) {
        try {
          mount();
        } catch {
          failed = true;
          visible = false;
          return;
        }
        requestAnimationFrame(tick);
      }
    },
  };
}
