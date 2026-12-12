// Optional browser benchmark. Run against the Vite dev server using Playwright and installed Chrome.
// The paused game supplies a real renderer. Drive the same 60 Hz simulation and camera
// from requestAnimationFrame without counting navigation, stage loading or manual input time.
const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch({ channel: 'chrome' });
  const p = await b.newPage({
    viewport: { width: +process.env.WIDTH || 1280, height: ((+process.env.WIDTH || 1280) * 9) / 16 },
  });
  let errors = [];
  p.on('pageerror', (e) => {
    console.log(e.message);
    errors.push(e);
  });
  p.on('console', (m) => {
    if (m.type() === 'error' || m.text().includes('failed to load')) {
      console.log(m.text().slice(0, 250));
      errors.push(m);
    }
  });
  await p.routeWebSocket('**/*', () => {});
  await p.goto(new URL('/play/?p1=kael&p2=nyx&stage=2', process.env.BASE_URL || 'http://127.0.0.1:5173').href);
  await p.waitForFunction(() => window.__bv?.phase === 'match' && __bv.view.ready);
  console.log(
    await p.evaluate((q) => {
      __bv.pause();
      document.querySelector('#pause').hidden = true;
      document.body.classList.remove('paused');
      __bv.view.setQuality(q);
      let gl = document.querySelector('#game').getContext('webgl2');
      return gl.getParameter(gl.getExtension('WEBGL_debug_renderer_info').UNMASKED_RENDERER_WEBGL);
    }, process.env.QUALITY || 'Ultra'),
  );
  for (const stage of process.env.STAGES || '01234')
    for (const char of process.env.FIGHTERS || '0123') {
      const r = await p.evaluate(
        async ([stage, i]) => {
          const { createState, step, BTN, SUB, FIGHTERS } = await import('/game/sim/sim.js');
          const { direct } = await import('/game/view/director.js');
          const { snapshot, sampleMotion } = await import('/game/view/motion.js');
          const v = __bv.view,
            s = createState({ chars: [i, (i + 1) % 4], stage });
          const raf = () => new Promise((r) => requestAnimationFrame(() => r(performance.now())));
          v.render(s);
          const deadline = performance.now() + 30000;
          while (!v.ready) {
            if (performance.now()>deadline) throw Error('Stage or fighter load timed out');
            await raf();
          }
          for (let j = 0; j < 15; j++) {
            await raf();
            v.render(s);
          }
          let last = await raf(),
            regular = [],
            ult = [],
            cpu = [],
            acc = 0,
            prev = null;
          for (let j = 0; j < 38; j++) {
            step(s, [j < 7 ? BTN.RIGHT : j === 8 ? BTN.JUMP : 0, 0]);
            v.render(s);
            let t = await raf();
            regular.push(t - last);
            last = t;
          }
          Object.assign(s, createState({ chars: [i, (i + 1) % 4], stage }));
          const [x, y] = s.fighters;
          x.x = 0;
          s.frame = 479;
          step(s, [0, 0]);
          y.x = [400, 132, 245, 220][i] * SUB;
          if (!x.ultimate) throw Error('orb');
          step(s, [BTN.POWER, 0]);
          let peak,
            hit = false;
          while (s.frame < 608 && cpu.length < 1000) {
            let t = performance.now();
            acc += (direct(s)?.speed ?? 1) * Math.min(4, (ult.at(-1) || 16.67) * 0.06);
            while (acc >= 1) {
              prev = snapshot(s);
              step(s, [0, 0]);
              acc--;
            }
            const pose = sampleMotion(prev, s, acc),
              shot = direct(pose);
            v.render(pose, 0, shot);
            if (shot?.hit) hit = true;
            if (!peak || v.gpu.triangles > peak.triangles) peak = v.gpu;
            cpu.push(performance.now() - t);
            let now = await raf();
            if (shot) ult.push(now - last);
            last = now;
          }
          const stats = (arr) => {
            let sort = [...arr].sort((a, b) => a - b);
            return [
              +((1000 * arr.length) / arr.reduce((a, b) => a + b, 0)).toFixed(1),
              +sort[Math.floor(arr.length * 0.95)].toFixed(1),
              +sort.at(-1).toFixed(1),
              arr.filter((t) => t > 25).length,
            ];
          };
          if (s.frame < 608 || !hit || y.damage !== [23, 24, 28, 23][i] || v.shot.mix > 0.05)
            throw Error(JSON.stringify({ i, stage, d: y.damage, hit, m: v.shot.mix }));
          const summarize = (times) => {
            const [fps, p95Ms, maxMs, framesOver25Ms] = stats(times);
            return { fps, p95Ms, maxMs, framesOver25Ms, samples: times.length };
          };
          return {
            stage,
            fighter: FIGHTERS[i].name,
            normal: summarize(regular),
            ultimate: summarize(ult),
            cpu95Ms: stats(cpu)[1],
            peak,
          };
        },
        [+stage, +char],
      );
      console.log(JSON.stringify(r));
    }
  console.log('errors', errors.length);
  await b.close();
  if (errors.length) process.exitCode = 1;
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
