// Live match loop with HUD, scripted keyboard input and repeatable orb setups.
const {chromium} = require('playwright');
const os = require('node:os');
(async () => {
  const browser = await chromium.launch({channel:'chrome',headless:process.env.HEADED!=='1'});
  try {
    const p = await browser.newPage({viewport:{width:1280,height:720}});
    const errors = [];
    p.on('pageerror', e => errors.push(e.message));
    p.on('console', m => { if (m.type()==='error') errors.push(m.text().slice(0,400)); });
    await p.routeWebSocket('**/*',()=>{});
    await p.addInitScript(()=>localStorage.setItem('bv-quality','Ultra'));
    await p.goto(new URL('/play/?stage=2',process.env.BASE_URL || 'http://127.0.0.1:5173').href);
    await p.waitForFunction(()=>window.__bv?.phase==='match' && __bv.view.ready,null,{timeout:90000});
    await p.evaluate(()=>{
      const gl=document.querySelector('#game').getContext('webgl2');
      if(!gl.getExtension('EXT_color_buffer_float') || gl.drawingBufferWidth !== 1920)
        throw Error('Full Ultra render target unavailable');
    });
    for (const stage of process.env.STAGES || '43210') {
      for (const fighter of process.env.FIGHTERS || '0123') {
        const result = await p.evaluate(async ([stage,i,rounds]) => {
          const {createState, SUB, STAGES, FIGHTERS} = await import('/game/sim/sim.js');
          const s = __bv.state, v = __bv.view;
          const raf = () => new Promise(r=>requestAnimationFrame(()=>r(performance.now())));
          const key = (code,down) => window.dispatchEvent(new KeyboardEvent(down?'keydown':'keyup',{code,bubbles:true}));
          const reset = () => {
            const frame = s.frame;
            Object.assign(s,createState({stage,chars:[i,(i+1)%4]}));
            s.frame = frame;
            s.orb.next = frame + 480;
          };
          reset();
          await raf();
          const start = performance.now();
          while (!v.readyFor(s)) {
            if(performance.now()-start>30000) throw Error('load timeout');
            await raf();
          }
          for(let n=0;n<24;n++) await raf();
          const normal=[], ultimate=[], hits=[], segments=[];
          let last = await raf(), peak={ms:0};
          const sample = async () => {
            const now=await raf();
            if (now-last>peak.ms) peak={ms:now-last,frame:s.frame,action:s.fighters[0].action,mix:v.shot.mix};
            (v.shot.mix>.001?ultimate:normal).push(now-last);
            last=now;
          };
          for(let n=0;n<rounds;n++){
            reset();
            const begin=last, offset=normal.length+ultimate.length;
            key('KeyD',true);
            while(last-begin<220) await sample();
            key('KeyD',false);
            key('Space',true);
            while(last-begin<330) await sample();
            key('Space',false);
            while(last-begin<1800) await sample();
            reset();
            const cast=s.frame;
            s.orb.next=cast+1;
            s.fighters[0].x=0;
            s.fighters[1].x=[400,132,245,220][i]*SUB;
            while(s.frame<cast+1) await sample();
            if(!s.fighters[0].ultimate) throw Error('orb');
            key('KeyK',true);
            while(s.frame<cast+6) await sample();
            key('KeyK',false);
            let close=false;
            while(last-begin<5500 || s.frame<cast+119){
              if(last-begin>12000) throw Error('stalled');
              await sample();
              if(v.shot.mix>.5) close=true;
            }
            segments.push(+(1000*(normal.length+ultimate.length-offset)/(last-begin)).toFixed(1));
            hits.push(s.fighters[1].damage);
            if(!close || v.shot.mix>.05 || hits.at(-1)!==[23,24,28,23][i]) throw Error(JSON.stringify({stage,i,hits,close}));
          }
          function stats(a){
            const ms=a.reduce((a,b)=>a+b,0);
            a.sort((a,b)=>a-b);
            const round=x=>+x.toFixed(1);
            return {fps:round(1000*a.length/ms),samples:a.length,p95:round(a[Math.floor(a.length*.95)]),max:round(a.at(-1)),over25:a.filter(t=>t>25).length};
          }
          return {map:STAGES[stage].name,fighter:FIGHTERS[i].name,hits,segments,peak,normal:stats(normal),ultimate:stats(ultimate),dpr:v.gpu.dpr};
        },[+stage,+fighter,Number(process.env.ROUNDS||3)]);
        console.log(JSON.stringify({...result,load1m:+os.loadavg()[0].toFixed(1)}));
        if(errors.length) throw Error(errors.join('\n'));
      }
    }
  } finally { await browser.close(); }
})().catch(e=>{console.error(e);process.exitCode=1});
