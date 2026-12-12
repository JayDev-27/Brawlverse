import { FIGHTERS as roster } from '../game/sim/fighters.js';


import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { initHero } from './hero.js';
import { initStages } from './stages.js';
import { initFighters } from './fighters3d.js';
import { clamp01, smooth, sectionProgress, onScreen, textEl } from './util.js';

gsap.registerPlugin(ScrollTrigger);
document.documentElement.classList.add('js');

const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
const lite = matchMedia('(max-width: 900px)').matches || (navigator.deviceMemory || 8) <= 4;
const FRAME_COUNT = 128;
const HERO_V = 2;
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];

/* ---------- nav ---------- */
const nav = $('#nav');
const toggle = $('#menu-toggle');
function menu(open) {
  toggle.setAttribute('aria-expanded', String(open));
  nav.classList.toggle('expanded', open);
}
toggle.onclick = () => {
  const open = !nav.classList.contains('expanded');
  menu(open);
  if (open) $('#links a').focus({ preventScroll: true });
};
document.addEventListener('click', (e) => {
  if (!toggle.contains(e.target)) menu(false);
});
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && nav.classList.contains('expanded')) {
    menu(false);
    toggle.focus();
  }
});
nav.addEventListener('focusout', (e) => {
  if (!nav.contains(e.relatedTarget)) menu(false);
});
const shadeNav = () => nav.classList.toggle('scrolled', scrollY > 48);
addEventListener('scroll', shadeNav, { passive: true });
shadeNav();

/* ---------- hero ---------- */
const heroEl = $('#hero');
const hero = initHero({
  canvas: $('#hero-canvas'),
  frameCount: reduced ? 0 : FRAME_COUNT,
  // bump HERO_V whenever the clip is regenerated: frames are served immutable
  frameUrl: (i) => `/frames/f_${String(i).padStart(3, '0')}.webp?v=${HERO_V}`,
  poster: reduced ? `/media/hero_end.webp?v=${HERO_V}` : `/media/hero_start.webp?v=${HERO_V}`,
  lite,
});
const heroTitle = $('#hero-title');
const heroShade = $('#hero-shade');
const heroBars = $('#hero-bars');
const heroBar = $('#hero-bar');
const heroCount = $('#hero-count');
const beats = $$('.beat').map((el) => ({ el, a: +el.dataset.in, b: +el.dataset.out }));

const wordmark = $('#wordmark');
const poster = $('#poster');
if (!reduced)
  for (let i = 0; i < 34; i++) {
    const spark = document.createElement('i');
    spark.style.cssText =
      'left:' +
      Math.random() * 100 +
      '%;animation-delay:-' +
      Math.random() * 9 +
      's;animation-duration:' +
      (4 + Math.random() * 6) +
      's';
    poster.append(spark);
  }

// once the letters have landed, the title takes a pointer-following colour light
const lightWordmark = () => {
  const firstLine = wordmark.firstElementChild;
  if (reduced || !matchMedia('(hover: hover)').matches) return;
  const toX = gsap.quickTo(firstLine, '--hx', { duration: 0.6, ease: 'power3.out' });
  const toY = gsap.quickTo(firstLine, '--hy', { duration: 0.6, ease: 'power3.out' });
  const hero = $('#hero');
  hero.addEventListener('pointermove', (e) => {
    const b = firstLine.getBoundingClientRect();
    toX(((e.clientX - b.left) / b.width) * 100);
    toY(((e.clientY - b.top) / b.height) * 100);
    wordmark.classList.add('is-hot');
  });
  hero.addEventListener('pointerleave', () => wordmark.classList.remove('is-hot'));
};
lightWordmark();
let heroP = sectionProgress(heroEl);
addEventListener('pageshow', () => {
  heroP = sectionProgress(heroEl);
  if (!reduced) updateHero(0);
});
function updateHero(dt) {
  const target = sectionProgress(heroEl);
  const prev = heroP;
  heroP += (target - heroP) * Math.min(1, dt * 9);
  if (Math.abs(target - heroP) < 0.0004) heroP = target;
  const p = heroP;

  // the footage starts moving on the first pixel of scroll
  hero?.setProgress(clamp01(p / 0.93), ((p - prev) / Math.max(dt, 0.001)) * 9000);

  // title: zoom through and out
  const t = clamp01(p / 0.13);
  heroTitle.style.opacity = 1 - t * t;
  heroTitle.style.transform = `scale(${1 + t * 1.9})`;
  heroTitle.style.visibility = t >= 1 ? 'hidden' : '';
  heroTitle.style.pointerEvents = t > 0.88 ? 'none' : '';

  poster.style.opacity = 1 - smooth(0.014, 0.15, p);
  heroShade.style.opacity = 1 - smooth(0.02, 0.16, p) * 0.5;
  heroBars.style.setProperty('--bars', smooth(0.08, 0.2, p) * (1 - smooth(0.86, 0.93, p)));

  for (const { el, a, b } of beats) {
    const o = smooth(a, a + 0.045, p) * (1 - smooth(b - 0.045, b, p));
    el.style.opacity = o;
    el.style.transform = `translate3d(0, ${(1 - smooth(a, a + 0.07, p)) * 46 - smooth(b - 0.07, b, p) * 30}px, 0)`;
  }
  heroBar.style.transform = `scaleX(${p})`;
  const count = String(Math.round(p * 100)).padStart(2, '0');
  if (heroCount.textContent !== count) heroCount.textContent = count;
}

/* ---------- statement: words light up as you read ---------- */
const statement = $('#statement');
statement.replaceChildren(
  ...statement.textContent
    .trim()
    .split(/\s+/)
    .flatMap((w, i) => (i ? [' ', textEl('span', 'w', w)] : [textEl('span', 'w', w)])),
);
const words = $$('.w', statement);
function updateStatement() {
  const r = statement.getBoundingClientRect();
  const p = clamp01((innerHeight * 0.85 - r.top) / (innerHeight * 0.55 + r.height * 0.6));
  const n = Math.round(p * words.length);
  words.forEach((w, i) => w.classList.toggle('on', i < n));
}

/* ---------- fighters ---------- */
const FIGHTERS = [
  {
    name: 'Kael',
    role: 'Bruiser · Cinder Forge',
    color: '#ff6a2b',
    img: '/media/fighter_kael_cut.webp?v=2',
    model: '/models/ascendant/kael.glb',
    idle: 'Idle',
    intro: 'Attack',
    desc: 'Slow to start, impossible to stop. Full plate and heavy blows that end stocks early.',
    stats: [9, 4, 5],
  },
  {
    name: 'Nyx',
    role: 'Duelist · Neon Abyss',
    color: '#39d5ff',
    img: '/media/fighter_nyx_cut.webp?v=2',
    model: '/models/ascendant/nyx.glb',
    idle: 'Idle',
    desc: 'A long blade and a fast dash that punishes anything left hanging.',
    stats: [6, 8, 9],
  },
  {
    name: 'Bramm',
    role: 'Heavyweight · Sunken Colosseum',
    color: '#4dff9a',
    img: '/media/fighter_bramm_cut.webp?v=2',
    model: '/models/ascendant/bramm.glb',
    idle: 'Idle',
    glow: 0.45,
    desc: 'The hardest fighter to launch. Shrugs off light hits and answers with the whole arena.',
    stats: [10, 2, 6],
  },
  {
    name: 'Zephra',
    role: 'Acrobat · Frostspire Summit',
    color: '#c77dff',
    img: '/media/fighter_zephra_cut.webp?v=2',
    model: '/models/ascendant/zephra.glb',
    idle: 'Idle',
    desc: 'Lives in the air. Extra jumps, flying kicks, and the best recovery in the roster.',
    stats: [4, 10, 5],
  },
];
const fightersEl = $('#fighters');
const fightersSticky = $('#fighters-sticky');
const ultimatePreview = $('#ultimate-preview');
const fighterFx = initFighters({ canvas: $('#fighters-canvas'), fighters: FIGHTERS, lite, reduced });
if (!fighterFx) document.documentElement.classList.add('no-webgl');
else {
  ultimatePreview.hidden = false;
  ultimatePreview.onclick = () => fighterFx.preview(true);
}
const fEls = {
  ghost: $('#fighter-ghost'),
  no: $('#fighter-no'),
  role: $('#fighter-role'),
  name: $('#fighter-name'),
  desc: $('#fighter-desc'),
  stats: $$('#fighter-stats div'),
  dots: $$('#fighter-dots button'),
  fallback: $('#fighter-fallback'),
};
/* outlined name behind the model: an svg so its stroke can be drawn and lit */
const SVGNS = 'http://www.w3.org/2000/svg';
function renderGhost(name) {
  const g = fEls.ghost;
  g.textContent = '';
  g.classList.add('is-svg');
  const svg = document.createElementNS(SVGNS, 'svg');
  const layer = (cls) => {
    const t = document.createElementNS(SVGNS, 'text');
    t.setAttribute('class', cls);
    t.setAttribute('x', '0');
    t.setAttribute('dominant-baseline', 'alphabetic');
    t.textContent = name.toUpperCase();
    svg.appendChild(t);
    return t;
  };
  const fill = layer('ghost__fill');
  const base = layer('ghost__base');
  const runs = reduced ? [] : [layer('ghost__run'), layer('ghost__run ghost__run--b')];
  g.appendChild(svg);
  // size the svg to the text so the existing centring transform keeps working
  const fit = () => {
    const b = base.getBBox();
    const pad = 8;
    svg.setAttribute('viewBox', `${b.x - pad} ${b.y - pad} ${b.width + pad * 2} ${b.height + pad * 2}`);
    svg.setAttribute('width', b.width + pad * 2);
    svg.setAttribute('height', b.height + pad * 2);
  };
  fit();
  document.fonts?.ready.then(fit);
  if (reduced) return;
  // draw-in: the outline traces itself, the runners and fill follow
  gsap.fromTo(
    base,
    { strokeDasharray: 1200, strokeDashoffset: 1200 },
    { strokeDashoffset: 0, duration: 1.8, ease: 'power2.inOut' },
  );
  gsap.fromTo(
    [fill, ...runs],
    { opacity: 0 },
    { opacity: 1, duration: 1, delay: 0.9, ease: 'power1.out', clearProps: 'opacity' },
  );
}
addEventListener('resize', () => fighterNow >= 0 && renderGhost(FIGHTERS[fighterNow].name));

let fighterNow = -1;
function setFighter(i) {
  if (i === fighterNow) return;
  const dir = i > fighterNow ? 1 : -1;
  const first = fighterNow < 0;
  fighterNow = i;
  const f = FIGHTERS[i];
  fightersSticky.style.setProperty('--fc', f.color);
  fEls.dots.forEach((b, k) => {
    b.classList.toggle('is-active', k === i);
    b.setAttribute('aria-pressed', String(k === i));
  });
  fighterFx?.go(i, dir);
  const swap = () => {
    renderGhost(f.name);
    fEls.no.textContent = `0${i + 1}`;
    fEls.role.textContent = f.role;
    fEls.name.textContent = f.name;
    fEls.desc.textContent = f.desc;
    const play = $('#pick-fighter'),
      power = $('#preview');
    play.textContent = 'Play as ' + f.name;
    play.href = '/play/?cpu&p1=' + i + '&p2=' + ((i + 1) % 4) + '&stage=' + (i + 1);
    ultimatePreview.querySelector('strong').textContent = roster[i].ultimate.name;
    ultimatePreview.setAttribute('aria-label','Play ultimate preview: '+roster[i].ultimate.name);
    power.textContent = roster[i].power.name;
    power.title = 'Preview ' + power.textContent + ' · ' + roster[i].power.hint;
    power.hidden = !fighterFx;
    power.onclick = () => fighterFx.preview();
    fEls.fallback.src = f.img;
    fEls.stats.forEach((row, k) => {
      row.querySelector('dd').style.setProperty('--v', f.stats[k] / 10);
      row.querySelector('span').textContent = String(f.stats[k]).padStart(2, '0');
    });
  };
  swap();
  if (reduced || first) return;
  const text = [fEls.role, fEls.name, fEls.desc];
  gsap.killTweensOf([...text, fEls.ghost]);
  gsap
    .timeline()
    .fromTo(text, { y: 40 * dir, opacity: 0 }, { y: 0, opacity: 1, duration: 0.8, stagger: 0.07, ease: 'expo.out' })
    .fromTo(
      fEls.ghost,
      { opacity: 0, xPercent: 8 * dir },
      { opacity: 1, xPercent: 0, duration: 1.1, ease: 'expo.out' },
      '<',
    );
}
setFighter(0);
function picker(buttons, select) {
  buttons.forEach((button, index) => {
    button.onclick = () => {
      select(index);
      // Keep the preview visible when switching from a partially scrolled section.
      const section = button.closest('section');
      const bounds = section.getBoundingClientRect();
      if (bounds.top <= 0 && bounds.bottom >= innerHeight - 1) return;
      rememberSelection(section);
      if (Math.abs(bounds.top) > 48)
        section.scrollIntoView({ behavior: reduced ? 'instant' : 'smooth' });
    };
    button.onkeydown = (e) => {
      const delta = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -1, ArrowDown: 1 }[e.key];
      if (!delta) return;
      e.preventDefault();
      const next = buttons[(index + delta + buttons.length) % buttons.length];
      next.focus({ preventScroll: true });
      next.click();
    };
  });
}
picker(fEls.dots, setFighter);

/* ---------- stages ---------- */
const STAGES = [
  { name: 'Cinder Forge', desc: 'A foundry hung on chains inside a live volcano. Take the high grate or flank from the outer decks.' },
  { name: 'Neon Abyss', desc: 'A rain-slick helipad between towers. A long way down on both sides.' },
  { name: 'Sunken Colosseum', desc: 'A drowned arena where the old champions still watch from the walls.' },
  { name: 'Frostspire Summit', desc: 'An ice bridge under the aurora. Footing is a privilege here.' },
  { name: 'Proving Grounds', desc: 'A ring suspended above the clouds. Use the high platforms to escape a corner.' },
];
const stagesEl = $('#stages');
const stageFx = initStages({ canvas: $('#stages-canvas'), lite, reduced });
const stageBtns = $$('#stages-list button');
const stageName = $('#stage-name');
const stageDesc = $('#stage-desc');
const stageIdx = $('#stage-idx');
let stageNow = -1;
function setStage(i) {
  if (i === stageNow) return;
  const first = stageNow < 0;
  stageNow = i;
  const s = STAGES[i];
  stageBtns.forEach((b, k) => {
    b.classList.toggle('is-active', k === i);
    b.setAttribute('aria-pressed', String(k === i));
  });
  stageFx.go(i);
  const swap = () => {
    stageName.textContent = s.name;
    $('#play-stage').href = '/play/?cpu&stage=' + ((i + 1) % 5);
    stageDesc.textContent = s.desc;
    stageIdx.textContent = `0${i + 1}`;
  };
  swap();
  if (reduced || first) return;
  gsap.killTweensOf([stageName, stageDesc]);
  gsap
    .timeline()
    .fromTo(
      [stageName, stageDesc],
      { y: 50, opacity: 0 },
      { y: 0, opacity: 1, duration: 0.8, stagger: 0.08, ease: 'expo.out' },
    );
}
setStage(0);
picker(stageBtns, setStage);
// When the viewport rotates, the trailer and introduction above the gallery
// reflow. Re-anchor after layout settles, unless the user has moved on.
let selectedSection;
let settle;
function rememberSelection(section) {
  selectedSection=section;
  clearTimeout(settle);
  settle=setTimeout(()=>{
    if(selectedSection===section && Math.abs(section.getBoundingClientRect().top)>2)
      section.scrollIntoView({behavior:'instant'});
  },300);
}
function releaseSelection(){
  selectedSection=null;
  clearTimeout(settle);
}
for(const type of ['wheel','touchstart','pointerdown','keydown'])
  window.addEventListener(type,releaseSelection,{passive:true});
window.addEventListener('resize',()=>{
  if(selectedSection)rememberSelection(selectedSection);
});
/* Re-align after GSAP restores the pre-refresh scroll offset. */
ScrollTrigger.addEventListener('refresh',()=>{
  if(selectedSection)selectedSection.scrollIntoView({behavior:'instant'});
});
/* ---------- one loop reads scroll and drives each visible scene ---------- */
let lastT = performance.now(), sceneDirty = true;
let scrub = 0, travel = 0, fighterTarget = 0, stageTarget = 0;
let heroOn = false, fOn = false, sOn = false;
const links = $$('#links a[href^="#"]').map(link => [link,$(link.hash)]);
function markDirty() { sceneDirty = true; }
addEventListener('scroll',markDirty,{passive:true});
addEventListener('resize',markDirty);
new ResizeObserver(markDirty).observe(document.body);
function frame(now) {
  const dt = Math.min(0.05,(now-lastT)/1000);
  lastT = now;
  if (sceneDirty) {
    sceneDirty = false;
    heroOn = onScreen(heroEl);
    fOn = onScreen(fightersEl);
    sOn = onScreen(stagesEl);
    const pinned = !reduced && fightersEl.offsetHeight > innerHeight+40;
    fighterTarget = pinned ? smooth(.025,.965,sectionProgress(fightersEl)) : 0;
    stageTarget = !reduced && stagesEl.offsetHeight>innerHeight+40 ? sectionProgress(stagesEl) : .5;
    const amount = scrollY/Math.max(1,document.documentElement.scrollHeight-innerHeight);
    const active = links.filter(([,section])=>section && section.getBoundingClientRect().top<innerHeight*.4).at(-1);
    for (const item of links) item[0].classList.toggle('current',item===active);
    nav.style.setProperty('--read',clamp01(amount));
    if (!reduced) updateStatement();
    hero?.setVisible(heroOn);
    fighterFx?.setVisible(fOn);
    stageFx?.setVisible(sOn);
  }
  if (heroOn && !reduced) updateHero(dt);
  const blend = 1-Math.exp(-dt*12);
  if (fOn && !reduced) {
    scrub += (fighterTarget-scrub)*blend;
    fighterFx?.setScroll(scrub);
  }
  if (sOn && !reduced) {
    travel += (stageTarget-travel)*blend;
    stageFx.setTravel(travel);
  }
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

/* ---------- reveals ---------- */
if (!reduced) {
  $$(
    '.friend__left > *, .build__head > *, .intro .label, .faq__left > *, .faq details, .cta > .label, .cta > h2, .cta > p, .cta > .cta__actions, .foot__top > *',
  ).forEach((el) => {
    gsap.from(el, { opacity: 0, y: 44, duration: 1.1, ease: 'expo.out', scrollTrigger: { trigger: el, start: 'top 90%' } });
  });
  gsap.from('.intro__meta div', {
    yPercent: 50, opacity: 0, stagger: .18, ease: 'power2.out',
    scrollTrigger: {trigger: '.intro__meta', start: 'top 96%', end: 'top 68%', scrub: .35},
  });
  gsap.fromTo('.cta__video', {scale:1.22, yPercent:-5}, {
    scale:1.08, yPercent:3, ease:'none',
    scrollTrigger: {trigger:'#cta',start:'top bottom',end:'bottom top',scrub:.45}
  });
  $$('.step').forEach((el) => {
    gsap.to(el, {'--step-fill': 1, ease:'none',
      scrollTrigger: {trigger:el,start:'top 82%',end:'top 48%',scrub:.25}
    });
    gsap.from(el, { opacity: 0, y: 50, duration: 1.1, ease: 'expo.out', scrollTrigger: { trigger: el, start: 'top 86%' } });
  });
  gsap.from('.pipe article', {
    opacity: 0,
    y: 50,
    duration: 1.1,
    stagger: 0.1,
    ease: 'expo.out',
    scrollTrigger: { trigger: '.pipe', start: 'top 86%' },
  });
}
addEventListener('load', () => ScrollTrigger.refresh());

/* ---------- footer wordmark: letters rise in with scroll, light follows the pointer ---------- */
{
  const mark = $('.foot__mark');
  const word = mark.textContent.trim();
  const letters = (cls) => [...word].map((ch) => textEl('span', cls, ch));
  const glow = textEl('span', 'foot__glow');
  glow.append(...letters(''));
  mark.replaceChildren(...letters('ch'), glow);
  mark.classList.add('is-split');
  const chars = mark.querySelectorAll('.ch');
  if (reduced) {
    mark.classList.add('is-in');
  } else {
    gsap.set(chars, { yPercent: 115, rotateX: -70, opacity: 0 });
    gsap.to(chars, {
      yPercent: 0,
      rotateX: 0,
      opacity: 1,
      ease: 'power3.out',
      stagger: { each: 0.06, from: 'center' },
      scrollTrigger: {
        trigger: mark,
        start: 'top bottom',
        end: 'bottom bottom-=40',
        scrub: 0.8,
        onLeave: () => mark.classList.add('is-in'),
        onEnterBack: () => mark.classList.add('is-in'),
        onLeaveBack: () => mark.classList.remove('is-in', 'is-hot'),
      },
    });
    // pointer light: track inside the footer, fall back to the idle sweep when it leaves
    const foot = mark.closest('footer');
    foot.addEventListener('pointermove', (e) => {
      if (!mark.classList.contains('is-in')) return;
      const b = mark.getBoundingClientRect();
      mark.style.setProperty('--mx', `${((e.clientX - b.left) / b.width) * 100}%`);
      mark.style.setProperty('--my', `${((e.clientY - b.top) / b.height) * 100}%`);
      mark.classList.add('is-hot');
    });
    foot.addEventListener('pointerleave', () => mark.classList.remove('is-hot'));
    // a light hover lift on the letter under the pointer
    chars.forEach((ch) =>
      ch.addEventListener('pointerenter', () => {
        if (!mark.classList.contains('is-in')) return;
        gsap.fromTo(
          ch,
          { yPercent: 0 },
          { yPercent: -9, duration: 0.35, ease: 'power2.out', yoyo: true, repeat: 1, overwrite: true },
        );
      }),
    );
  }
}

/* ---------- closing video: plays only while on screen ---------- */
const ctaVideo = $('#cta-video');
const ctaToggle = $('#cta-toggle');
let ctaPaused = reduced;
const syncCta = (inView) => {
  if (inView && !ctaPaused) ctaVideo.play().catch(() => {});
  else ctaVideo.pause();
  ctaToggle.textContent = ctaPaused ? 'Play video' : 'Pause video';
  ctaToggle.setAttribute('aria-pressed', String(ctaPaused));
};
let ctaInView = false;
new IntersectionObserver(
  ([e]) => {
    ctaInView = e.isIntersecting;
    syncCta(ctaInView);
  },
  { threshold: 0.15 },
).observe($('#cta'));
ctaToggle.addEventListener('click', () => {
  ctaPaused = !ctaPaused;
  syncCta(ctaInView);
});

/* footer roster links jump straight to that fighter */
$$('[data-fighter]').forEach((a) =>
  a.addEventListener('click', (e) => {
    e.preventDefault();
    setFighter(+a.dataset.fighter);
    fightersEl.scrollIntoView();
  }),
);

/* ---------- build pipeline: light runs through the four steps in turn ---------- */
{
  const pipe = $('.pipe');
  const steps = $$('.pipe article');
  let tl = null;
  const build = () => {
    tl = gsap.timeline({ repeat: -1, repeatDelay: 0.6 });
    tl.add(() => steps.forEach((s) => s.classList.remove('is-on', 'is-done')));
    tl.set(steps, { '--p': 0, '--spark': 0 });
    steps.forEach((s, i) => {
      tl.add(() => {
        steps.forEach((o, k) => o.classList.toggle('is-on', k === i));
        if (i) steps[i - 1].classList.add('is-done');
      });
      tl.set(s, { '--spark': 1 });
      tl.to(s, { '--p': 1, duration: 1.7, ease: 'power1.inOut' });
      tl.to(s, { '--spark': 0, duration: 0.25 }, '>-0.1');
    });
    tl.add(() => steps[steps.length - 1].classList.add('is-done'), '+=0.3');
    tl.to(steps, { '--p': 0, duration: 0.5, ease: 'power2.in', stagger: 0.05 }, '+=0.8');
  };
  if (reduced) {
    steps.forEach((s) => s.style.setProperty('--p', 1));
  } else if (steps.length) {
    pipe.classList.add('is-live');
    build();
    tl.pause();
    ScrollTrigger.create({
      trigger: pipe,
      start: 'top 85%',
      end: 'bottom top',
      onToggle: (self) => (self.isActive ? tl.play() : tl.pause()),
    });
  }
}
