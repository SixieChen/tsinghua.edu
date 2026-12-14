import {
  BufferAttribute, BufferGeometry, Color, CylinderGeometry, DoubleSide,
  Group, LineBasicMaterial, LineSegments, Mesh, MeshBasicMaterial,
  PerspectiveCamera, Scene, ShaderMaterial, SphereGeometry, TorusGeometry,
  Vector3, WebGLRenderer
} from '../vendor/three.r180.min.js';

const root = document.documentElement;
const canvas = document.getElementById('crystal-canvas');
const figure = canvas.closest('figure');
const poster = figure.querySelector('.crystal-poster');
const controls = figure.querySelector('.crystal-controls');
const motion = document.getElementById('motion-toggle');
const vacancy = document.getElementById('vacancy-toggle');
const reset = document.getElementById('reset-crystal');
const expand = document.getElementById('expand-crystal');
const overlay = document.getElementById('crystal-dialog');
const label = figure.querySelector('.atom-label');
const status = document.getElementById('crystal-status');
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');

// An analytic studio environment keeps reflections sharp without a large HDR download.
// The view-space softboxes stay fixed as the specimen rotates under the lights.
const vertexShader = `
  varying vec3 surfaceNormal;
  varying vec3 eye;
  void main() {
    vec4 view = modelViewMatrix * vec4(position, 1.);
    surfaceNormal = normalMatrix * normal;
    eye = -view.xyz;
    gl_Position = projectionMatrix * view;
  }
`;
const fragmentShader = `
  uniform vec3 pigment;
  uniform float metal;
  uniform float gloss;
  varying vec3 surfaceNormal;
  varying vec3 eye;
  float panel(vec3 r, vec3 light, vec2 size, float blur) {
    vec3 w = normalize(light);
    vec3 u = normalize(cross(w, vec3(0., 1., .01)));
    vec3 v = cross(u, w);
    float facing = dot(r, w);
    vec2 d = abs(vec2(dot(r, u), dot(r, v))) / max(.001, facing) - size;
    float sd = length(max(d, 0.)) + min(max(d.x, d.y), 0.);
    return step(0., facing) * (1. - smoothstep(-blur, blur, sd));
  }
  void main() {
    vec3 N = normalize(surfaceNormal);
    vec3 V = normalize(eye);
    vec3 R = reflect(-V, N);
    vec3 key = normalize(vec3(-.55, .84, .58));
    float front = clamp(dot(N,V),0.,1.);
    float rim = pow(1.-front, 3.);
    float keyLight = max(dot(N,key),0.);
    float wrap = .5 + .5 * dot(N,key);
    float soft = .014 + .18 * wrap * wrap + .92 * keyLight;
    float bounce = pow(max(0., dot(N, normalize(vec3(.5, -.86, .25)))), 4.);
    vec3 base = pigment * (soft + .095 * bounce);

    // Brushed silver, tinted enamel and the thin frame share a cool sky reflection.
    float horizon = R.y - R.x * .23;
    float sky = smoothstep(.06, .75, horizon);
    float floorBand = 1. - smoothstep(-.88, -.34, horizon);
    vec3 env = vec3(.009,.013,.02) + vec3(.35,.43,.55) * sky;
    env += vec3(.095,.14,.2) * floorBand;
    env += vec3(.1,.13,.18) * exp(-pow(abs(horizon + .32) * 20., 2.));
    vec3 tint = mix(vec3(1.), pigment, .8 * metal);
    vec3 lit = mix(base, pigment * (.02 + .31 * keyLight + env), metal);
    float blur = mix(.46, .042, gloss);
    float window = panel(R, vec3(-.7,1.,.34), vec2(.88,.24), blur);
    float strip = panel(R, vec3(.78,.3,-.78), vec2(.095,1.12), blur);
    float kicker = panel(R, vec3(-.85,-.36,-.72), vec2(.07,.67), blur);
    float band = panel(R, vec3(-.78,.23,.22), vec2(.6,.052), blur);
    float top = panel(R, vec3(.28,.61,-.42), vec2(.7,.18), blur);
    vec3 reflection = vec3(1.,.98,.93) * (window * 1.3 + pow(max(dot(R,key),0.),28.) * .33)
                    + vec3(.77,.89,1.) * (strip * .82 + kicker * .67 + band * .5 + top * .91);
    reflection += vec3(.8,.9,1.) * (.12 * pow(max(0., R.y),6.) + .53 * rim);
    reflection += vec3(1.,.35,.16) * panel(R, vec3(.65,-.53,-.77), vec2(.48,.1), .16) * .53;
    lit += reflection * tint * (.48 + .62 * metal + .14 * rim);
    lit += pigment * .16 * smoothstep(.62, .98, -R.y);
    lit *= mix(.59,1.05,1. - smoothstep(12.9,15.3,eye.z));
    gl_FragColor = vec4(lit, 1.);
    #include <colorspace_fragment>
  }
`;

function finish(color, metal, gloss) {
  return new ShaderMaterial({
    uniforms: {
      pigment: { value: new Color(color) },
      metal: { value: metal },
      gloss: { value: gloss }
    },
    vertexShader, fragmentShader
  });
}

function makeCell() {
  const group = new Group();
  const ball = new SphereGeometry(1, 56, 36);
  const bar = new CylinderGeometry(1, 1, 1, 20, 1, true);
  const axis = new Vector3(0, 1, 0);
  const origin = new Vector3();
  const sites = [];
  const keys = {
    K:  [finish(0xf7f8fa, .72, .54), .238, 'Potassium'],
    Na: [finish(0x67cedf, .49, .67), .215, 'Sodium'],
    Nb: [finish(0xffb842, .65, .7), .268, 'Niobium'],
    O:  [finish(0xff4a22, .12, .59), .165, 'Oxygen']
  };
  const steel = finish(0xc1ccd6, .83, .7);
  const frame = finish(0x9da7af, .72, .51);
  const atom = (position, element) => {
    const [material, radius, name] = keys[element];
    const mesh = new Mesh(ball, material);
    mesh.position.copy(position);
    mesh.scale.setScalar(radius);
    mesh.name = name + ' (' + element + ')';
    group.add(mesh);
    sites.push(mesh);
    return mesh;
  };
  const rod = (a, b, radius, material) => {
    const delta = new Vector3().subVectors(b, a);
    const mesh = new Mesh(bar, material);
    mesh.scale.set(radius, delta.length(), radius);
    mesh.quaternion.setFromUnitVectors(axis, delta.normalize());
    mesh.position.lerpVectors(a, b, .5);
    group.add(mesh);
    return mesh;
  };

  // Mixed A sites at cube vertices. Each Nb is coordinated by six face-center O sites.
  const signs = [-1, 1];
  const corners = [];
  for (const x of signs) for (const y of signs) for (const z of signs) {
    const point = new Vector3(x, y, z);
    for (const other of corners) if (point.distanceToSquared(other) === 4) rod(point, other, .016, frame);
    corners.push(point);
    atom(point, x * y * z > 0 ? 'K' : 'Na');
  }
  atom(origin, 'Nb');
  const oxygen = [];
  for (let i = 0; i < 3; i++) for (const sign of signs) {
    const p = new Vector3().setComponent(i, sign);
    oxygen.push({ mesh: atom(p, 'O'), bond: rod(origin, p, .048, steel), point: p });
  }

  const faces = [];
  const edges = [];
  for (const i of [0, 1]) for (const j of [2, 3]) for (const k of [4, 5]) {
    for (const v of [i, j, k]) faces.push(...oxygen[v].point.toArray());
  }
  for (const [i, a] of oxygen.entries()) for (const b of oxygen.slice(i + 1)) {
    if (a.point.dot(b.point) === 0) edges.push(...a.point.toArray(), ...b.point.toArray());
  }
  const geometry = vertices => new BufferGeometry().setAttribute('position', new BufferAttribute(new Float32Array(vertices), 3));
  // Fading axes suggest the periodic lattice without adding more sites to the cell.
  const extensions = [];
  for (const c of corners) for (let axis = 0; axis < 3; axis++) {
    const p = c.clone().setComponent(axis, c.getComponent(axis) * 2.05);
    extensions.push(...c.toArray(), ...p.toArray());
  }
  group.add(new LineSegments(geometry(extensions), new ShaderMaterial({
    transparent: true, depthWrite: false,
    vertexShader: `
      varying vec3 coordinate;
      void main() {
        coordinate = position;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.);
      }`,
    fragmentShader: `
      varying vec3 coordinate;
      void main() {
        vec3 p = abs(coordinate);
        float d = max(p.x, max(p.y, p.z)) - 1.;
        float dash = 1. - smoothstep(.55,.68,fract(d * 15.));
        gl_FragColor = vec4(.52,.59,.64, dash * (1. - smoothstep(.1,.94,d)) * .54);
      }`
  })));
  const shell = geometry(faces);
  shell.computeVertexNormals();
  const glass = new ShaderMaterial({
    side: DoubleSide, transparent: true, depthWrite: false,
    vertexShader,
    fragmentShader: `
      varying vec3 surfaceNormal;
      varying vec3 eye;
      void main() {
        vec3 n = normalize(surfaceNormal);
        float edge = 1. - abs(dot(n, normalize(eye)));
        float light = abs(dot(n, normalize(vec3(.5,.83,.1))));
        gl_FragColor = vec4(.58,.79,.89, .013 + .085 * light + .19 * edge * edge);
      }
    `
  });
  const polyhedron = new Mesh(shell, glass);
  const outline = new LineSegments(geometry(edges),
    new LineBasicMaterial({color:0xadcfdf, transparent:true, opacity:.65, depthWrite:false}));
  group.add(polyhedron, outline);

  // A broken ring marks the missing oxygen. Remove its Nb-O bond at the same time.
  const missing = oxygen[1];
  const ring = new Group();
  ring.position.copy(missing.point);
  const dash = new TorusGeometry(.178, .012, 8, 12, Math.PI * .115);
  const amber = new MeshBasicMaterial({color:0xff825e});
  for (let i = 0; i < 11; i++) {
    const segment = new Mesh(dash, amber);
    segment.rotation.z = (i / 11) * 2 * Math.PI;
    ring.add(segment);
  }
  ring.visible = false;
  group.add(ring);
  const setDefect = active => {
    ring.visible = active;
    missing.mesh.visible = missing.bond.visible = !active;
    outline.visible = polyhedron.visible = !active;
  };
  return { group, sites, ring, setDefect };
}

function initialize(gl) {
  const renderer = new WebGLRenderer({canvas, context: gl, alpha: true, antialias: true});
  const scene = new Scene();
  const cell = makeCell();
  scene.add(cell.group);
  const camera = new PerspectiveCamera(30, 1, .1, 30);
  camera.position.z = 14;
  camera.updateMatrixWorld();
  const view = canvas.parentElement;
  const angle = { x: .245, y: -.51, z: -.14 };
  let width = 1, height = 1, phase = 0, pitch = angle.x, yaw = angle.y;
  let inView = true, dragging = null, last = 0, frame = 0, lost = false;
  let paused = reducedMotion.matches;
  try { paused ||= ['paused','off'].includes(localStorage.getItem('sixie-motion')); } catch (_) {}

  const position = new Vector3();
  const draw = () => {
    if (lost) return;
    cell.group.rotation.set(pitch - .04 * Math.sin(phase * .76), yaw + .12 * Math.sin(phase), angle.z, 'ZXY');
    cell.ring.quaternion.copy(cell.group.quaternion).invert();
    renderer.render(scene, camera);
  };
  const resize = () => {
    width = Math.max(1, view.clientWidth);
    height = Math.max(1, view.clientHeight);
    // Bound GPU cost, including on high-DPI phones and in the enlarged view.
    renderer.setPixelRatio(Math.min(Math.max(devicePixelRatio || 1, 1.5), 2, Math.sqrt(2300000 / (width * height))));
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    camera.zoom = 1.92 * Math.min(1, camera.aspect);
    camera.updateProjectionMatrix();
    draw();
  };
  function tick(now) {
    frame = 0;
    if (now - last >= 1000 / 35) {
      phase += Math.min(now - last, 65) * .00035;
      last = now;
      draw();
    }
    frame = requestAnimationFrame(tick);
  }
  const schedule = () => {
    const run = !paused && !document.hidden && inView && !dragging && !lost;
    if (run && !frame) {
      last = performance.now();
      frame = requestAnimationFrame(tick);
    } else if (!run && frame) {
      cancelAnimationFrame(frame);
      frame = 0;
    }
  };
  const setLabel = (button, text) => {
    button.title = text;
    button.setAttribute('aria-label', text);
  };
  const pause = (value, persist = false) => {
    paused = value;
    root.dataset.motion = paused ? 'paused' : 'running';
    setLabel(motion, paused ? 'Resume rotation' : 'Pause rotation');
    if (persist) {
      try { localStorage.setItem('sixie-motion', paused ? 'paused' : 'running'); } catch (_) {}
    }
    schedule();
  };
  motion.addEventListener('click', () => pause(!paused, true));
  reducedMotion.addEventListener('change', event => { if (event.matches) pause(true); });
  document.addEventListener('visibilitychange', schedule);
  if (window.IntersectionObserver) {
    new IntersectionObserver(entries => {
      inView = entries[0].isIntersecting;
      schedule();
    }).observe(view);
  }
  if (window.ResizeObserver) new ResizeObserver(resize).observe(view);
  else window.addEventListener('resize', resize);

  const restore = () => {
    phase = 0;
    yaw = angle.y;
    pitch = angle.x;
    label.hidden = true;
    draw();
  };
  reset.addEventListener('click', restore);
  vacancy.addEventListener('click', () => {
    const active = !cell.ring.visible;
    cell.setDefect(active);
    vacancy.setAttribute('aria-checked', String(active));
    vacancy.title = active ? 'Restore the oxygen site' : 'Show an oxygen vacancy';
    label.hidden = true;
    status.textContent = active ? 'One face-center oxygen and its bond are removed.' : 'All oxygen sites are occupied.';
    canvas.setAttribute('aria-label', active ? 'KNN unit cell with one oxygen vacancy' : 'KNN unit cell');
    draw();
  });

  // Reuse the same scene and WebGL context in the native modal.
  const anchor = figure.nextElementSibling;
  expand.hidden = typeof overlay.showModal !== 'function';
  expand.addEventListener('click', () => {
    if (overlay.open) {
      overlay.close();
      return;
    }
    overlay.append(figure);
    overlay.showModal();
    setLabel(expand, 'Exit enlarged view');
    resize();
    expand.focus({preventScroll:true});
  });
  overlay.addEventListener('close', () => {
    anchor.before(figure);
    setLabel(expand, 'Enlarge model');
    resize();
    expand.focus({preventScroll:true});
  });

  function showAtom(event) {
    const rect = canvas.getBoundingClientRect();
    const x = event.clientX - rect.left, y = event.clientY - rect.top;
    let closest = Infinity, title;
    for (const site of [...cell.sites, cell.ring]) {
      if (!site.visible) continue;
      site.getWorldPosition(position);
      const distance = camera.position.z - position.z;
      if (distance >= closest) continue;
      position.project(camera);
      const radius = site === cell.ring ? .18 : site.scale.x;
      const pixels = radius * camera.projectionMatrix.elements[5] * height / (2 * distance);
      if (Math.hypot(x - (1 + position.x) * width / 2, y - (1 - position.y) * height / 2) < pixels + 3) {
        title = site.name || 'Oxygen vacancy';
        closest = distance;
      }
    }
    label.hidden = !title;
    if (!title) return;
    label.textContent = title;
    label.style.left = Math.max(0, Math.min(x + 12, width - label.offsetWidth)) + 'px';
    label.style.top = Math.max(0, y - label.offsetHeight - 12) + 'px';
    clearTimeout(labelTimeout);
    labelTimeout = setTimeout(() => { label.hidden = true; }, 1800);
  }
  let labelTimeout;
  canvas.addEventListener('pointerdown', event => {
    if (event.button !== 0 || !event.isPrimary) return;
    dragging = {id:event.pointerId, x:event.clientX, y:event.clientY, moved:false};
    label.hidden = true;
    canvas.setPointerCapture(event.pointerId);
    schedule();
  });
  canvas.addEventListener('pointermove', event => {
    if (!dragging) {
      if (event.pointerType !== 'touch') showAtom(event);
      return;
    }
    if (event.pointerId !== dragging.id) return;
    const dx = event.clientX - dragging.x, dy = event.clientY - dragging.y;
    if (!dragging.moved && Math.hypot(dx,dy) < 3) return;
    dragging.moved = true;
    yaw += dx * .009;
    pitch += dy * .009;
    dragging.x = event.clientX;
    dragging.y = event.clientY;
    draw();
  });
  const endDrag = event => {
    if (dragging?.id !== event.pointerId) return;
    if (!dragging.moved && event.type === 'pointerup') showAtom(event);
    dragging = null;
    schedule();
  };
  canvas.addEventListener('pointerup', endDrag);
  canvas.addEventListener('pointercancel', endDrag);
  canvas.addEventListener('lostpointercapture', endDrag);
  canvas.addEventListener('pointerleave', event => { if (event.pointerType !== 'touch') label.hidden = true; });
  canvas.addEventListener('keydown', event => {
    if (!['ArrowLeft','ArrowRight','ArrowUp','ArrowDown','Home'].includes(event.key)) return;
    event.preventDefault();
    label.hidden = true;
    if (event.key === 'Home') return restore();
    if (event.key === 'ArrowRight') yaw += .16;
    if (event.key === 'ArrowLeft') yaw -= .16;
    if (event.key === 'ArrowDown') pitch += .16;
    if (event.key === 'ArrowUp') pitch -= .16;
    draw();
  });

  const showLive = active => {
    canvas.hidden = controls.hidden = !active;
    poster.hidden = active;
    canvas.dataset.ready = String(active);
    label.hidden = true;
  };
  canvas.addEventListener('webglcontextlost', event => {
    event.preventDefault();
    lost = true;
    if (overlay.open) overlay.close();
    showLive(false);
    schedule();
  });
  canvas.addEventListener('webglcontextrestored', () => {
    lost = false;
    showLive(true);
    resize();
    schedule();
  });
  canvas.tabIndex = 0;
  resize();
  showLive(true);
  pause(paused);
}

try {
  const gl = canvas.getContext('webgl2', {antialias:true, alpha:true, powerPreference:'low-power'});
  if (gl) initialize(gl);
} catch (error) {
  // Keep the actual specimen visible when WebGL is unavailable or disabled.
  canvas.hidden = controls.hidden = true;
  poster.hidden = false;
  console.warn('Using the static KNN model.', error);
}
