import { createSpectrum } from './impedance.js?v=2';

const figure = document.querySelector('.specimen');
const $ = selector => figure.querySelector(selector);
const root = document.documentElement;
const field = $('.model-field');
const canvas = $('#crystal-canvas');
const label = $('.atom-label');
const motion = $('#motion-toggle');
const expand = $('#expand-crystal');
const overlay = document.getElementById('crystal-dialog');
const voltage = $('#ac-drive');
const segregation = $('#segregation');
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
const chart = createSpectrum(figure);

let time = 0, previous = 0, frame = 0;
let drive = 0, charge = 0, hop = 0;
let inView = true, drag = null, live = null, labelTimer;
let paused = reduced.matches;
try { paused ||= ['off','paused'].includes(localStorage.getItem('sixie-motion')); } catch (_) {}

function setLabel(button, name) {
  button.title = name;
  button.setAttribute('aria-label', name);
}

const enabled = button => button.getAttribute('aria-pressed') === 'true';
const ease = v => v*v*(3-2*v);
const approach = (v, target, step) => v + Math.max(-step, Math.min(step, target-v));

function paint() {
  const fraction = chart.render(time);
  if (live && !live.lost) live.draw(fraction);
}

function tick(now) {
  if (now - previous >= 1000 / 33) {
    const dt = Math.min(80,now-previous)/1000;
    time += dt;
    drive = approach(drive, Number(enabled(voltage)), dt*1.45);
    charge = approach(charge, Number(enabled(segregation)), dt*.44);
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
  root.dataset.motion = paused ? 'paused' : 'running';
  setLabel(motion, paused ? 'Play animation' : 'Pause animation');
  if (persist) {
    if (!paused) chart.release();
    try { localStorage.setItem('sixie-motion', paused ? 'paused' : 'running'); } catch (_) {}
  }
  schedule();
}

function reset() {
  time = hop = drive = 0;
  charge = paused ? 1 : 0;
  voltage.setAttribute('aria-pressed','false');
  segregation.setAttribute('aria-pressed','true');
  label.hidden = true;
  live?.reset();
  chart.release();
  paint();
}

function resize() {
  if (live && !live.lost) live.resize();
  paint();
}

function usePoster(on) {
  if (live) live.lost = on;
  $('.experiments').hidden = on;
  canvas.hidden = on;
  canvas.dataset.ready = String(!on);
  label.hidden = true;
  for (const element of field.querySelectorAll('[data-model]')) {
    element.querySelector('img').hidden = !on;
    if (on) {
      element.removeAttribute('tabindex');
      element.removeAttribute('aria-describedby');
    } else {
      element.tabIndex = 0;
      element.setAttribute('aria-describedby','model-help');
    }
  }
}

function setup() {
  $('.specimen-tools').hidden = false;
  expand.hidden = typeof overlay.showModal !== 'function';
  chart.setup(paint);
  for (const button of [voltage, segregation]) {
    button.addEventListener('click', () => {
      button.setAttribute('aria-pressed', String(!enabled(button)));
      if (paused) {
        if (button === voltage) drive = Number(enabled(voltage));
        else charge = Number(enabled(segregation));
      }
      paint();
    });
  }
  $('#ion-hop').addEventListener('click', () => {
    const phase = (time + hop) % 8;
    hop = phase < 2 || phase >= 6 ? 4-time : -time;
    pause(true);
    paint();
  });
  $('#reset-crystal').addEventListener('click', reset);
  motion.addEventListener('click', () => pause(!paused,true));
  reduced.addEventListener('change', e => { if (e.matches) pause(true); });
  expand.addEventListener('click', () => {
    if (overlay.open) return overlay.close();
    overlay.append(figure);
    overlay.showModal();
    setLabel(expand,'Exit enlarged view');
    expand.focus({preventScroll:true});
    resize();
  });
  overlay.addEventListener('close', () => {
    overlay.before(figure);
    setLabel(expand,'Explore model');
    expand.focus({preventScroll:true});
    resize();
  });

  if (window.ResizeObserver) new ResizeObserver(resize).observe(field);
  else addEventListener('resize',resize);
  if (window.IntersectionObserver) {
    new IntersectionObserver(entries => {
      inView = entries[0].isIntersecting;
      schedule();
    }).observe(figure);
  }
  document.addEventListener('visibilitychange',schedule);
  usePoster(true);
  pause(paused);
  charge = paused ? 1 : 0;
  paint();
}

// A single transparent canvas renders the specimen and its two magnified views.
// Each camera is framed by its own responsive, keyboard-accessible HTML element.
async function initialize3D() {
  const gl = canvas.getContext('webgl2',{antialias:true,alpha:true,powerPreference:'low-power'});
  if (!gl) return;
  const [T,{makeSpecimen},{makeVacancy}] = await Promise.all([
    import('../vendor/three.r180.min.js'), import('./ceramic.js?v=2'), import('./vacancy.js?v=2')
  ]);
  const renderer = new T.WebGLRenderer({canvas,context:gl,antialias:true,alpha:true});
  renderer.setClearColor(0x000000, 0);
  renderer.autoClear = false;
  const distance = 9.6;
  const pos = new T.Vector3();
  const satellite = $('.satellite');
  const grainLine = $('.grain-link'), boundaryLine = $('.boundary-link');
  let width, height;

  function createView(key, model, angle, minWidth, minHeight, rotatedHeight) {
    const element = $('.' + key);
    const scene = new T.Scene();
    scene.add(model.group);
    const camera = new T.PerspectiveCamera(24,1,.1,40);
    camera.position.z = distance;
    camera.updateMatrixWorld();
    let pitch, yaw, left, top, w, h;
    const [x,y,roll] = angle;

    function frameModel() {
      const amount = Math.min(1, Math.hypot(pitch-x,yaw-y)*1.6);
      const span = Math.max(minHeight+(rotatedHeight-minHeight)*amount, minWidth*h/w);
      camera.aspect = w/h;
      camera.zoom = 2*distance*Math.tan(Math.PI*camera.fov/360)/span;
      camera.updateProjectionMatrix();
    }
    function fit(rect) {
      const bounds = element.getBoundingClientRect();
      left = bounds.left-rect.left;
      top = bounds.top-rect.top;
      w = Math.max(1,bounds.width);
      h = Math.max(1,bounds.height);
      frameModel();
    }
    function restore() {
      pitch = x;
      yaw = y;
      if (w) frameModel();
    }
    function draw(fraction) {
      const offset = (key === 'point' ? .064 : .115) * Math.sin(time*.46);
      model.group.rotation.set(pitch+.024*Math.sin(time*.7),yaw+offset,roll,'ZXY');
      const effect = key === 'boundary' ? charge : drive;
      model.update(key === 'point' ? time+hop : time, fraction, ease(effect), overlay.open);
      renderer.setViewport(left, height-top-h, w, h);
      renderer.render(scene,camera);
    }

    function inspect(e) {
      if (!model.sites) return;
      const bounds = element.getBoundingClientRect();
      const u = e.clientX-bounds.left, v = e.clientY-bounds.top;
      let nearest = Infinity, name;
      for (const mesh of [...model.sites,model.ring]) {
        mesh.getWorldPosition(pos);
        const z = distance-pos.z;
        if (z >= nearest) continue;
        pos.project(camera);
        const radius = (mesh === model.ring ? .16 : mesh.scale.x)*camera.projectionMatrix.elements[5]*h/(2*z);
        if (Math.hypot(u-(1+pos.x)*w/2,v-(1-pos.y)*h/2) <= radius+3) {
          name = mesh.name || 'Oxygen vacancy';
          nearest = z;
        }
      }
      label.hidden = !name;
      if (!name) return;
      label.textContent = name;
      label.style.left = Math.max(0,Math.min(width-label.offsetWidth,left+u+14))+'px';
      label.style.top = Math.max(0,top+v-label.offsetHeight-12)+'px';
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
    element.addEventListener('keydown',e => {
      const keys = {ArrowLeft:[-.15,0],ArrowRight:[.15,0],ArrowUp:[0,-.12],ArrowDown:[0,.12]};
      if (e.key === 'Home') {
        e.preventDefault();
        restore();
        paint();
      } else if (Object.hasOwn(keys,e.key)) {
        e.preventDefault();
        turn(...keys[e.key]);
      }
    });
    element.addEventListener('pointerdown',e => {
      if (e.button || !e.isPrimary || canvas.hidden) return;
      drag = {id:e.pointerId,x:e.clientX,y:e.clientY,moved:false};
      label.hidden = true;
      element.setPointerCapture(e.pointerId);
      schedule();
    });
    element.addEventListener('pointermove',e => {
      if (canvas.hidden) return;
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
    element.addEventListener('pointerleave', e => { if (e.pointerType !== 'touch') label.hidden = true; });
    const end = e => {
      if (drag?.id !== e.pointerId) return;
      if (!drag.moved && e.type === 'pointerup') inspect(e);
      drag = null;
      paint();
      schedule();
    };
    for (const name of ['pointerup','lostpointercapture','pointercancel']) element.addEventListener(name,end);
    restore();
    return {fit,draw,restore};
  }

  const views = [
    createView('ceramic', makeSpecimen(false), [.339,-.49,.234], 3.86,3.67,3.94),
    createView('point', makeVacancy(), [.21,.45,-.12], 4.22,4.01,4.42),
    createView('boundary', makeSpecimen(true), [.38,-.56,.14], 3.95,3.42,4.08)
  ];
  function fit() {
    const rect = field.getBoundingClientRect();
    width = Math.max(1,rect.width);
    height = Math.max(1,rect.height);
    const dpr = Math.min(Math.max(devicePixelRatio || 1,1.5),2,Math.sqrt(1900000 / (width*height)));
    if (renderer.getPixelRatio() !== dpr) renderer.setPixelRatio(dpr);
    renderer.setSize(width,height,false);
    views.forEach(view => view.fit(rect));
    label.hidden = true;
  }
  function draw(fraction) {
    renderer.clear();
    views.forEach(view => view.draw(fraction));
    const phase = .48 + time*.26;
    satellite.setAttribute('cx', (185*Math.cos(phase)).toFixed(2));
    satellite.setAttribute('cy', (73*Math.sin(phase)).toFixed(2));
    grainLine.style.opacity = .95-.48*fraction;
    boundaryLine.style.opacity = .47+.48*fraction;
  }
  canvas.addEventListener('webglcontextlost', e => {
    e.preventDefault();
    drag = null;
    usePoster(true);
    schedule();
  });
  canvas.addEventListener('webglcontextrestored', () => {
    usePoster(false);
    resize();
  });
  live = {draw,resize:fit,reset:() => views.forEach(view => view.restore()),lost:false};
  usePoster(false);
  resize();
}

setup();
initialize3D().catch(error => {
  usePoster(true);
  console.warn('Using rendered ceramic views.',error);
});
