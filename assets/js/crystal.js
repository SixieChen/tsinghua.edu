import { createSpectrum } from './impedance.js';

const figure = document.querySelector('.specimen');
const $ = selector => figure.querySelector(selector);
const root = document.documentElement;
const canvas = $('#crystal-canvas');
const view = $('.sample-view');
const poster = $('#specimen-poster');
const tag = $('.model-tag');
const label = $('.atom-label');
const action = $('#sample-action');
const motion = $('#motion-toggle');
const reset = $('#reset-crystal');
const expand = $('#expand-crystal');
const overlay = document.getElementById('crystal-dialog');
const tabs = [...figure.querySelectorAll('[data-mode]')];
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
const chart = createSpectrum(figure);
const base = new URL('.',poster.src);
const modes = {
  ceramic: {
    angle: [.339,-.49,.234], width: 4.46, height: 3.67, rotatedHeight: 3.94,
    name: 'KNN piezoelectric ceramic between gold electrodes',
    text: 'An AC voltage probes charge transport within grains and across their boundaries.',
    action: 'AC voltage',
    active: 'The poled ceramic expands and contracts as the electric field reverses.',
    note: 'direct-bridge-between-defects-and-impedance-spectroscopy'
  },
  point: {
    angle: [.21,.45,-.12], width: 4.55, height: 4.01, rotatedHeight: 4.42,
    name: 'Oxygen exchange with a vacant site in KNN',
    text: 'As an oxygen ion hops to a neighboring site, the vacancy moves in the opposite direction.',
    action: 'Hop to the next site',
    note: 'defect-chemistry-of-electroceramics'
  },
  boundary: {
    angle: [.38,-.56,.14], width: 4.62, height: 3.42, rotatedHeight: 4.08,
    name: 'A cross section of KNN with highlighted grain boundaries',
    text: 'The low-frequency arc shows the grain boundary response.',
    action: 'Defect segregation',
    active: 'Charged defects gather at grain boundaries and can change the resistance across them.',
    note: 'defect-redistribution-grain-boundaries-and-fatigue'
  }
};

let mode = 'ceramic';
let time = 0, previous = 0, frame = 0;
let effect = 0, target = 0, hop = 0;
let inView = true, drag = null, live = null, labelTimer;
let paused = reduced.matches;
try { paused ||= ['off','paused'].includes(localStorage.getItem('sixie-motion')); } catch (_) {}

function setLabel(button, name) {
  button.title = name;
  button.setAttribute('aria-label',name);
}

function paint() {
  const fraction = chart.render(time,mode);
  if (live && !live.lost) live.draw(fraction);
}

function tick(now) {
  if (now - previous >= 1000 / 33) {
    const dt = Math.min(80,now-previous)/1000;
    time += dt;
    effect += Math.max(-dt*1.45,Math.min(dt*1.45,target-effect));
    previous = now;
    paint();
  }
  frame = requestAnimationFrame(tick);
}

function schedule() {
  const run = !paused && inView && !document.hidden && !drag;
  if (run && !frame) {
    previous = performance.now();
    frame = requestAnimationFrame(tick);
  } else if (!run && frame) {
    cancelAnimationFrame(frame);
    frame = 0;
  }
}

function pause(value, persist = false) {
  paused = value;
  if (paused && effect !== target) {
    effect = target;
    paint();
  }
  root.dataset.motion = paused ? 'paused' : 'running';
  setLabel(motion, paused ? 'Play animation' : 'Pause animation');
  if (persist) {
    if (!paused) chart.release();
    try { localStorage.setItem('sixie-motion', paused ? 'paused' : 'running'); } catch (_) {}
  }
  schedule();
}

function resetAction() {
  effect = target = hop = 0;
  action.textContent = modes[mode].action;
  if (mode === 'point') action.removeAttribute('aria-pressed');
  else action.setAttribute('aria-pressed','false');
  $('.view-note').textContent = modes[mode].text;
}

function setView(next) {
  mode = next;
  time = 0;
  drag = null;
  label.hidden = true;
  const spec = modes[mode];
  figure.dataset.scale = mode;
  tabs.forEach(button => button.setAttribute('aria-pressed',String(button.dataset.mode === mode)));
  resetAction();
  $('.read-note').hash = spec.note;
  poster.alt = spec.name;
  const source = new URL(mode + '.webp',base);
  if (poster.src !== source.href && (!live || live.lost)) poster.src = source;
  canvas.setAttribute('aria-label',spec.name);
  chart.release();
  if (live && !live.lost) live.select();
  paint();
  schedule();
}

function resize() {
  if (live && !live.lost) live.resize();
  paint();
}

function usePoster(on) {
  if (live) live.lost = on;
  action.hidden = on;
  canvas.hidden = on;
  canvas.dataset.ready = String(!on);
  tag.hidden = true;
  if (on) {
    const source = new URL(mode + '.webp',base);
    if (poster.src !== source.href) poster.src = source;
  }
  label.hidden = true;
  poster.hidden = !on;
}

// Static renders and the plot are usable even when the browser lacks WebGL 2.
function setup() {
  $('.scale-tabs').hidden = $('.specimen-tools').hidden = false;
  expand.hidden = typeof overlay.showModal !== 'function';
  tabs.forEach(button => button.addEventListener('click', () => {
    setView(button.dataset.mode);
    if (!paused && !reduced.matches && view.animate) {
      view.animate([{opacity:.5,transform:'scale(.966)'}, {opacity:1,transform:'scale(1)'}],
        {duration:400,easing:'cubic-bezier(.2,.7,.2,1)'});
    }
  }));
  chart.setup(paint);
  action.addEventListener('click', () => {
    if (mode === 'point') {
      // Step one oxygen hop and hold both the site and the spectrum for inspection.
      const phase = (time + hop) % 8;
      hop = phase < 2 || phase >= 6 ? 4-time : -time;
      pause(true);
    } else {
      target = 1-target;
      if (paused) effect = target;
      action.setAttribute('aria-pressed',String(!!target));
      $('.view-note').textContent = target ? modes[mode].active : modes[mode].text;
    }
    paint();
  });
  reset.addEventListener('click', () => { chart.reset(); setView(mode); });
  motion.addEventListener('click', () => pause(!paused,true));
  reduced.addEventListener('change', e => { if (e.matches) pause(true); });
  expand.addEventListener('click', () => {
    if (overlay.open) return overlay.close();
    overlay.append(figure);
    chart.fitPlot();
    overlay.showModal();
    setLabel(expand,'Exit enlarged view');
    expand.focus({preventScroll:true});
    resize();
  });
  overlay.addEventListener('close', () => {
    overlay.before(figure);
    chart.fitPlot();
    if (mode !== 'point') resetAction();
    setLabel(expand,'Explore model');
    expand.focus({preventScroll:true});
    resize();
  });

  if (window.ResizeObserver) new ResizeObserver(resize).observe(view);
  else addEventListener('resize',resize);
  if (window.IntersectionObserver) {
    new IntersectionObserver(entries => {
      inView = entries[0].isIntersecting;
      schedule();
    }).observe(figure);
  }
  document.addEventListener('visibilitychange',schedule);
  usePoster(true);
  setView(mode);
  pause(paused);
}

async function initialize3D() {
  const gl = canvas.getContext('webgl2',{antialias:true,alpha:true,powerPreference:'low-power'});
  if (!gl) return;
  const [T,{makeSpecimen},{makeVacancy}] = await Promise.all([
    import('../vendor/three.r180.min.js'), import('./ceramic.js'), import('./vacancy.js')
  ]);
  const renderer = new T.WebGLRenderer({canvas,context:gl,antialias:true,alpha:true});
  const scene = new T.Scene();
  const distance = 9.6;
  const camera = new T.PerspectiveCamera(24,1,.1,40);
  camera.position.z = distance;
  camera.updateMatrixWorld();
  const models = new Map();
  const pos = new T.Vector3();
  let model, pitch, yaw, roll, width, height, span;

  // Ease back just enough to keep the corners in frame during manual rotation.
  function frameModel() {
    const spec = modes[mode];
    const [x,y] = spec.angle;
    const amount = Math.min(1, Math.hypot(pitch-x,yaw-y)*1.6);
    const next = Math.max(spec.height+(spec.rotatedHeight-spec.height)*amount, spec.width*height/width);
    if (next === span && camera.aspect === width/height) return;
    span = next;
    camera.aspect = width / height;
    camera.zoom = 2*distance*Math.tan(Math.PI*camera.fov/360)/span;
    camera.updateProjectionMatrix();
  }

  function fit() {
    width = Math.max(1,view.clientWidth);
    height = Math.max(1,view.clientHeight);
    const dpr = Math.min(Math.max(devicePixelRatio || 1,1.25),2,Math.sqrt(1900000 / (width*height)));
    renderer.setPixelRatio(dpr);
    renderer.setSize(width,height,false);
    frameModel();
  }
  function select() {
    if (model) scene.remove(model.group);
    if (!models.has(mode)) models.set(mode, mode === 'point' ? makeVacancy() : makeSpecimen(mode === 'boundary'));
    model = models.get(mode);
    scene.add(model.group);
    [pitch,yaw,roll] = modes[mode].angle;
    tag.querySelector('span').textContent = mode === 'point' ? 'O vacancy' : 'KNN';
    fit();
  }
  const axis = new T.Vector3(0,1,0);
  function draw(fraction) {
    const offset = (mode === 'point' ? .064 : .115) * Math.sin(time*.46);
    model.group.rotation.set(pitch+.024*Math.sin(time*.7),yaw+offset,roll,'ZXY');
    // On the homepage, show segregation once. In the enlarged view the visitor controls it.
    const progress = mode === 'boundary' && !overlay.open
      ? (paused && !time ? 1 : Math.min(1,Math.max(0,(time-.5)/2.3))) : effect;
    model.update(mode === 'point' ? time + hop : time, fraction, progress*progress*(3-2*progress), overlay.open);
    renderer.render(scene,camera);
    // Keep the leader on the model; drop it whenever the available margin is too small.
    if (mode === 'boundary' || width < 485 || drag ||
        Math.abs(pitch - modes[mode].angle[0]) > .25 || Math.abs(yaw - modes[mode].angle[1]) > .35) {
      tag.hidden = true;
      return;
    }
    if (mode === 'point') model.ring.getWorldPosition(pos);
    else model.group.localToWorld(pos.set(1.32,-.04,.79).applyAxisAngle(axis,-yaw-offset));
    pos.project(camera);
    const x = (1+pos.x)*width/2, y = (1-pos.y)*height/2;
    const rise = mode === 'point' ? Math.round(height / span * .31) : 0;
    const end = width - (mode === 'ceramic' ? 60 : 96);
    tag.hidden = x > end-rise-18 || y-rise < 12 || y > height-15;
    if (!tag.hidden) {
      tag.style.opacity = model.vacancyOpacity ?? 1;
      tag.style.setProperty('--rise', rise+'px');
      tag.style.setProperty('--tag-x', x.toFixed(1)+'px');
      tag.style.setProperty('--tag-y', (y-rise).toFixed(1)+'px');
      tag.style.setProperty('--tag-width', (end-x).toFixed(1)+'px');
    }
  }

  function inspect(e) {
    if (!model.sites) return;
    const bounds = canvas.getBoundingClientRect();
    const x = e.clientX-bounds.left, y = e.clientY-bounds.top;
    let nearest = Infinity, name;
    for (const mesh of [...model.sites,model.ring]) {
      mesh.getWorldPosition(pos);
      const z = distance-pos.z;
      if (z >= nearest) continue;
      pos.project(camera);
      const radius = (mesh === model.ring ? .16 : mesh.scale.x)*camera.projectionMatrix.elements[5]*height/(2*z);
      if (Math.hypot(x-(1+pos.x)*width/2,y-(1-pos.y)*height/2) <= radius+3) {
        name = mesh.name || 'Oxygen vacancy';
        nearest = z;
      }
    }
    label.hidden = !name;
    if (!name) return;
    label.textContent = name;
    label.style.left = Math.max(0,Math.min(width-label.offsetWidth,x+14))+'px';
    label.style.top = Math.max(0,y-label.offsetHeight-12)+'px';
    clearTimeout(labelTimer);
    labelTimer = setTimeout(() => {label.hidden = true;},1800);
  }

  const turn = (dx,dy) => {
    pitch = Math.max(-Math.PI/2,Math.min(Math.PI/2,pitch+dy));
    yaw += dx;
    frameModel();
    label.hidden = true;
    paint();
  };
  canvas.addEventListener('keydown',e => {
    const keys = {ArrowLeft:[-.15,0],ArrowRight:[.15,0],ArrowUp:[0,-.12],ArrowDown:[0,.12]};
    if (e.key === 'Home') {
      e.preventDefault();
      setView(mode);
    } else if (Object.hasOwn(keys,e.key)) {
      e.preventDefault();
      turn(...keys[e.key]);
    }
  });
  canvas.addEventListener('pointerdown',e => {
    if (e.button || !e.isPrimary) return;
    drag = {id:e.pointerId,x:e.clientX,y:e.clientY,moved:false};
    label.hidden = true;
    canvas.setPointerCapture(e.pointerId);
    schedule();
  });
  canvas.addEventListener('pointermove',e => {
    if (!drag) {
      if (e.pointerType !== 'touch') inspect(e);
      return;
    }
    if (drag.id !== e.pointerId) return;
    const dx = e.clientX-drag.x, dy = e.clientY-drag.y;
    if (!drag.moved && Math.hypot(dx,dy) < 3) return;
    drag.moved = true;
    drag.x = e.clientX;
    drag.y = e.clientY;
    turn(dx*.01,dy*.009);
  });
  canvas.addEventListener('pointerleave', e => { if (e.pointerType !== 'touch') label.hidden = true; });
  const end = e => {
    if (drag?.id !== e.pointerId) return;
    if (!drag.moved && e.type === 'pointerup') inspect(e);
    drag = null;
    paint();
    schedule();
  };
  for (const name of ['pointerup','lostpointercapture','pointercancel']) canvas.addEventListener(name,end);
  canvas.addEventListener('webglcontextlost', e => {
    e.preventDefault();
    drag = null;
    usePoster(true);
    schedule();
  });
  canvas.addEventListener('webglcontextrestored', () => {
    select();
    usePoster(false);
    paint();
  });
  canvas.tabIndex = 0;
  select();
  live = {select,draw,resize:fit,lost:false};
  usePoster(false);
  paint();
}

setup();
initialize3D().catch(error => {
  usePoster(true);
  console.warn('Using rendered ceramic views.',error);
});
