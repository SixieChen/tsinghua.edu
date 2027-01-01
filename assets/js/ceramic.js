/* Two scales of a polycrystalline specimen. The grain faces are sections of
   a seeded 3D Voronoi tessellation clipped to the specimen, in model units. */
import {
  BufferAttribute, BufferGeometry, DoubleSide, Group, InstancedMesh, LineDashedMaterial, LineSegments,
  Matrix4, Mesh, ShaderMaterial, SphereGeometry, Vector3
} from '../vendor/three.r180.min.js';

const tau = Math.PI * 2;
const vec = (x, y, z) => new Vector3(x, y, z);
const axes = [vec(1, 0, 0), vec(0, 1, 0), vec(0, 0, 1)];
const average = points => points.reduce((acc, v) => acc.add(v), new Vector3()).divideScalar(points.length);

function randomSequence(seed) {
  return () => {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}

function box(half) {
  const faces = [];
  for (let i = 0; i < 3; i++) {
    for (const sign of [-1, 1]) {
      const normal = axes[i].clone().multiplyScalar(sign);
      const corners = [[-1,-1],[1,-1],[1,1],[-1,1]].map(([x,y]) =>
        normal.clone().addScaledVector(axes[(i + 1) % 3], x)
          .addScaledVector(axes[(i + 2) % 3], y * sign).multiply(half));
      faces.push({ normal, corners, surface: true });
    }
  }
  return faces;
}

// Intersect a convex polyhedron with n.p <= d, keeping its new closing face.
function cut(faces, n, d, surface = false) {
  const ring = [], clipped = [];
  for (const face of faces) {
    const points = face.corners;
    const corners = [];
    let a = points.at(-1), da = n.dot(a) - d;
    for (const b of points) {
      const db = n.dot(b) - d;
      if ((da <= 0) !== (db <= 0)) {
        const p = a.clone().lerp(b, da / (da - db));
        corners.push(p);
        if (!ring.some(q => q.distanceToSquared(p) < 1e-12)) ring.push(p);
      }
      if (db <= 0) corners.push(b);
      a = b;
      da = db;
    }
    if (corners.length >= 3) clipped.push({ ...face, corners });
  }
  if (ring.length >= 3) {
    const mid = average(ring);
    const u = ring[0].clone().sub(mid).normalize();
    const v = n.clone().cross(u);
    const polar = p => Math.atan2(p.dot(v) - mid.dot(v), p.dot(u) - mid.dot(u));
    ring.sort((a,b) => polar(a) - polar(b));
    clipped.push({ corners: ring, normal: n, surface });
  }
  return clipped;
}

function grainGeometry(section) {
  const random = randomSequence(section ? 939 : 76);
  const half = section ? vec(1.53, .97, .61) : vec(1.55, .36, 1.55);
  const spacing = section ? .424 : .21;
  const seeds = [];
  const cells = half.toArray().map(h => Math.round(2 * h / spacing));
  const coord = (i, axis) => (2 * (i + .08 + random() * .84) / cells[axis] - 1) * half.getComponent(axis);
  for (let i = 0; i < cells[0]; i++) for (let j = 0; j < cells[1]; j++) for (let k = 0; k < cells[2]; k++) {
    const p = vec(coord(i, 0), coord(j, 1), coord(k, 2));
    if (section || Math.hypot(p.x, p.z) < half.x + .04) seeds.push(p);
  }

  const pos = [], normals = [], attributes = [], seams = [], markers = [];
  const sample = randomSequence(1974);
  const bounds = box(half);
  const cylinder = Array.from({length: 96}, (_, i) => vec(Math.cos(i * tau / 96), 0, Math.sin(i * tau / 96)));
  for (const p of seeds) {
    const planes = [];
    for (const q of seeds) {
      const dist2 = q.distanceToSquared(p);
      if (dist2 > 0 && dist2 < 7 * spacing * spacing) planes.push({q,dist2});
    }
    planes.sort((a,b) => a.dist2 - b.dist2);
    let faces = bounds;
    let radius2 = Infinity;
    for (let i = 0; i < planes.length; i++) {
      const {q,dist2} = planes[i];
      if (dist2 > radius2 * 4) break;
      const n = q.clone().sub(p).normalize();
      faces = cut(faces, n, .5 * (p.dot(n) + q.dot(n)));
      if (i === 11 || i === 20) {
        radius2 = 0;
        for (const f of faces) for (const v of f.corners) radius2 = Math.max(radius2, p.distanceToSquared(v));
      }
    }
    if (!section && Math.hypot(p.x, p.z) > half.x - 2 * spacing) {
      for (const n of cylinder) if (p.dot(n) > half.x - 2 * spacing) faces = cut(faces, n, half.x, true);
    }
    if (!faces.length) continue;

    const center = average(faces.map(f => average(f.corners)));
    const shade = random();
    const tilt = vec(random() - .5, random() - .5, random() - .5);
    const shrink = section ? .968 : 1;
    for (const {normal, corners, surface} of faces) {
      if (!section && !surface) continue;
      const middle = average(corners);
      const skin = surface && !section;
      const wall = skin && Math.abs(normal.y) < .1;
      // A small bevel catches the light along each real grain contact.
      const inset = section ? .018 : wall ? 0 : .005;
      const ring = corners.map(v => v.clone().lerp(center, 1 - shrink));
      const joints = [];
      if (wall) {
        for (let i = 0; i < ring.length; i++) {
          const a = ring[i], b = ring[(i + 1) % ring.length];
          if (Math.hypot(a.x-b.x, a.z-b.z) < 1e-6) continue;
          joints.push({a, direction: b.clone().sub(a).cross(normal).normalize()});
        }
      }
      const top = ring.map(v => v.clone().lerp(middle, .1).addScaledVector(normal, inset));
      const faceCenter = average(top).addScaledVector(normal, inset * (shade - .35));
      if (section && surface) {
        // Pairs of sites on exposed facets, one near and one far from a boundary.
        for (let i = 0; i < ring.length; i++) {
          const a = ring[i], b = ring[(i+1) % ring.length];
          if (a.distanceTo(b) < .16 || sample() > .52) continue;
          const site = a.clone().lerp(b,.13+.74*sample());
          if (axes.some((axis,i) => Math.abs(axis.dot(normal)) < .1 &&
            Math.abs(site.getComponent(i)) > half.getComponent(i)-.028)) continue;
          site.addScaledVector(normal,.021);
          markers.push([site.clone().lerp(faceCenter,.43+.27*sample()).addScaledVector(normal,.014),site]);
        }
      }
      function vertex(x, n, edge) {
        pos.push(x.x, x.y, x.z);
        const N = (wall ? vec(x.x,0,x.z).normalize() : n.clone())
          .addScaledVector(tilt, surface ? .235 : .06).normalize();
        normals.push(N.x, N.y, N.z);
        attributes.push(shade, edge, surface ? 1 : 0);
        if (wall) {
          for (let k = 0; k < 4; k++) {
            const joint = joints[k];
            seams.push(joint ? Math.abs(joint.direction.dot(x)-joint.direction.dot(joint.a)) : 1);
          }
        } else seams.push(1,1,1,1);
      }
      for (let i = 0; i < ring.length; i++) {
        const j = (i + 1) % ring.length;
        const a = ring[i], b = ring[j], c = top[j], d = top[i];
        // The vertical seams used to approximate a cylinder are not interfaces.
        if (wall) {
          vertex(a,normal,1); vertex(b,normal,1); vertex(faceCenter,normal,1);
          continue;
        }
        const edge = b.clone().sub(a);
        const slope = edge.cross(d.clone().sub(a)).normalize();
        if (slope.dot(normal) < 0) slope.negate();
        const rim = slope.lerp(normal, .26).normalize();
        vertex(a, rim, 0); vertex(b, rim, 0); vertex(c, normal, .27);
        vertex(a, rim, 0); vertex(c, normal, .27); vertex(d, normal, .27);
        vertex(d, normal, .27); vertex(c, normal, .27); vertex(faceCenter, normal, 1);
      }
    }
  }
  const geometry = new BufferGeometry();
  geometry.userData.markers = markers;
  geometry.setAttribute('seam', new BufferAttribute(new Float32Array(seams),4));
  for (const [key, data] of [['position',pos],['normal',normals],['grain',attributes]]) {
    geometry.setAttribute(key, new BufferAttribute(new Float32Array(data), 3));
  }
  return geometry;
}

const common = `
  varying vec3 p;
  varying vec3 normalV;
  varying vec3 viewer;
`;
const noise = `
  float hash(vec3 v) {
    v = fract(v * vec3(.1031, .1030, .0973));
    v += dot(v, v.yxz + 33.33);
    return fract((v.x + v.y) * v.z);
  }
  float grit(vec3 pos) {
    vec3 i = floor(pos);
    vec3 t = fract(pos);
    t = t * t * (3. - 2. * t);
    return mix(
      mix(mix(hash(i),hash(i+vec3(1,0,0)),t.x),mix(hash(i+vec3(0,1,0)),hash(i+vec3(1,1,0)),t.x),t.y),
      mix(mix(hash(i+vec3(0,0,1)),hash(i+vec3(1,0,1)),t.x),mix(hash(i+vec3(0,1,1)),hash(i+vec3(1,1,1)),t.x),t.y),t.z);
  }
`;
const vertex = `
  p = position;
  normalV = normalMatrix * normal;
  vec4 v = modelViewMatrix * vec4(position,1.);
  viewer = -v.xyz;
  gl_Position = projectionMatrix * v;
`;

function ceramic(section, uniforms) {
  return new Mesh(grainGeometry(section), new ShaderMaterial({
    uniforms, side: DoubleSide,
    defines: section ? { SECTION: 1 } : {},
    vertexShader: common + `
      attribute vec3 grain;
      attribute vec4 seam;
      varying vec4 distances;
      varying vec3 feature;
      void main() {
        distances = seam;
        feature = grain;
        ${vertex}
      }`,
    fragmentShader: common + noise + `
      varying vec4 distances;
      varying vec3 feature;
      uniform float boundary;
      uniform float gap;
      uniform float clock;
      void main() {
        vec3 N = normalize(normalV);
        vec3 V = normalize(viewer);
        float rim = pow(1.-abs(dot(N,V)), 2.9);
        vec3 L = normalize(vec3(-.55,.86,.63));
        float shade = feature.x;
        float edge = min(min(distances.x,distances.y), min(distances.z,distances.w));
        float t = min(feature.y,edge * 27.);
        float rough = grit(p * 128.);
        float fleck = hash(floor(p * 408.));
        float key = max(0., dot(N,L));
        float back = pow(max(0.,dot(N,normalize(vec3(.92,.4,-.18)))),3.);
        float spec = pow(max(0.,dot(N,normalize(V+L))),21.);
        vec3 base = mix(vec3(.055,.11,.23),vec3(.72,.85,1.),shade*.89+.11);
        vec3 color = base * (.088 + key * .85 + .07 * N.y + rough * .072);
        color += vec3(.3,.18,.88) * back + vec3(.28,.57,1.)*rim*.66;
        color += vec3(.19,.32,.59) * spec * (.18+rough);
        color *= .78 + .22 * smoothstep(.0,.26,t);
        color *= .76 + fleck*.29 + .17 * rough;
        color *= 1. - .59 * smoothstep(.84,.97,rough);
        float contact = 1. - smoothstep(.02,.26,t);
        float f = .5+.5*sin(2.3*p.x + 3.9*p.y + 1.8*p.z - clock*.8);
        #ifdef SECTION
          float path = smoothstep(.16,.92,grit(p * 1.23 + vec3(4.3,2.,1.)));
          float mask = max(.0, 1. - abs(p.x+.27*p.y)*.9);
          float pulse = (.23 + .77 * boundary) * (mask*.82 + path*.34)*(.8+.20*f);
          color *= mix(.19,.91,feature.z) * (.72+.28*smoothstep(.07,.45,t));
          color += vec3(.62,.14,2.5) * pulse * (contact*2. + .26*(1.-t));
          color += vec3(.86,.65,1.4)*pulse*pow(contact,7.);
        #else
          float local = smoothstep(.31,.7,grit(p * 1.7));
          float strength = .23 + .77 * boundary;
          float top = smoothstep(.35,.365,p.y);
          float occlusion = 1. - smoothstep(.15,1.72,length(p.xz + vec2(-.42,.24)));
          color *= 1. - top*(.24 + .69*occlusion)* (1.-gap*.12);
          color *= .72 + .28 * smoothstep(-.31,.13,p.y);
          vec3 seam = mix(vec3(.08,1.55,2.7),vec3(1.3,.31,3.2),smoothstep(-1.,1.,p.x));
          color += seam * (contact * .86 + pow(contact,3.) * .84) * strength * (.12 + local*.77) * (.72 + .28*f);
          color += vec3(.041,.12,.32) * pow(abs(p.y)/.37,6.) * (.32+strength*.6);
        #endif
        gl_FragColor = vec4(color,1.);
        #include <colorspace_fragment>
      }`
  }));
}

// Lathed, radiused edges keep the electrode rim reflective at grazing angles.
function electrodeGeometry(radius, height) {
  const y = height / 2, bevel = height * .22, R = radius - bevel;
  const profile = [[0,y,0,1],[R,y,0,1]];
  for (let i = 1; i <= 6; i++) {
    const a = i * Math.PI / 12;
    profile.push([R + bevel * Math.sin(a), y - bevel + bevel * Math.cos(a), Math.sin(a), Math.cos(a)]);
  }
  profile.push(...profile.slice().reverse().map(([r,h,n,m])=>[r,-h,n,-m]));
  const vertices = [], normals = [], indices = [];
  for (let i = 0; i <= 180; i++) {
    const a = tau * i / 180, x = Math.cos(a), z = Math.sin(a);
    for (const [r,h,n,m] of profile) {
      vertices.push(r*x, h, r*z);
      normals.push(n*x, m, n*z);
    }
    if (!i) continue;
    for (let j = 0; j < profile.length - 1; j++) {
      const b = i * profile.length + j, a = b - profile.length;
      indices.push(a,b,b+1, a,b+1,a+1);
    }
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(vertices),3));
  g.setAttribute('normal', new BufferAttribute(new Float32Array(normals),3));
  g.setIndex(indices);
  return g;
}

const metal = {
  vertexShader: common + `void main() { ${vertex} }`,
  fragmentShader: common + noise + `
    uniform float side;
    uniform float gap;
    uniform float voltage;
    void main() {
      vec3 N = normalize(normalV);
      vec3 V = normalize(viewer);
      vec3 R = reflect(-V,N);
      float r = length(p.xz);
      float azimuth = atan(p.z,p.x);
      float u = R.x * .72 + R.y*.28;
      float radial = (.5 + .5 * cos(azimuth * 2. - 1.1));
      float brush = hash(vec3(floor(420.*r),1.,.28))-.5;
      float speckle = hash(floor(340.*p))-.5;
      float environment = .085 + .42 * smoothstep(-.2,.75,R.y);
      environment += .92 * exp(-pow(abs(R.x+.51)*4.,2.));
      environment += .54 * exp(-pow(abs(R.x-.69)*9.,2.));
      environment += .64 * exp(-pow(abs(R.y-.42)*7.,2.));
      environment += .29 * exp(-pow(abs(R.y+.52)*6.,2.));
      float top = smoothstep(.74,.99,abs(p.y)/.035);
      float sweep = pow(radial, 6.) + .49*pow(1.-radial, 13.);
      float disk = .065 + .39*radial + sweep*.39 + .16*smoothstep(-1.,1.,-p.x);
      disk += .71 * exp(-pow(abs(p.x*.72-p.z*.55+u+.42)*1.78, 2.));
      disk += .34 * exp(-pow(abs(r-1.404)*96.,2.));
      float l = mix(environment,disk,top) * (1.+.13*brush+.065*speckle);
      l *= 1. - .32 * smoothstep(.95,.992,cos((r-1.307)*155.))*smoothstep(1.275,1.315,r)*top;
      float inner = step(0., -side*p.y)*top;
      l *= 1. - .83 * inner * (1. - smoothstep(.23,1.74,length(p.xz + vec2(-.56,.08)))) * (1.16-gap*.13);
      float violet = smoothstep(-1.4,1.2,p.x+.32*p.z);
      vec3 metal = mix(vec3(.056,.42,.98),vec3(.41,.145,1.),violet);
      vec3 highlight = vec3(.8,.93,1.);
      vec3 color = mix(metal * pow(l,1.5),highlight * l, smoothstep(.64,1.65,l)*.96);
      vec3 edge = mix(vec3(.09,.83,1.6),vec3(.86,.37,1.8),violet);
      color += edge * (pow(1.-abs(dot(V,N)),4.) * .62 + .56 * smoothstep(1.402,1.42,r));
      float signV = side*voltage;
      vec3 tint = mix(vec3(.04,.84,1.),vec3(.79,.19,1.),step(0.,signV));
      color += tint * abs(signV) * (.055 + .64 * smoothstep(1.35,1.422,r));
      gl_FragColor = vec4(color,1.);
      #include <colorspace_fragment>
    }`
};

export function makeSpecimen(section) {
  const group = new Group();
  const uniforms = {boundary: {value:.5}, clock: {value:0}, gap: {value:1}, voltage: {value:0}};
  const body = ceramic(section, uniforms);
  group.add(body);
  if (section) {
    const sites = body.geometry.userData.markers;
    const spotMaterial = new ShaderMaterial({
      vertexShader: `
        varying vec3 n;
        void main() {
          n = normalMatrix*normal;
          gl_Position = projectionMatrix*modelViewMatrix*instanceMatrix*vec4(position,1.);
        }`,
      fragmentShader: `
        varying vec3 n;
        void main() {
          vec3 N = normalize(n);
          float key = max(0.,dot(N,normalize(vec3(-.52,.78,.52))));
          float glint = pow(max(0.,dot(N,normalize(vec3(-.3,.35,.87)))),24.);
          vec3 c = vec3(.6,.037,1.)*(.17+key) + .9*glint;
          gl_FragColor = vec4(c,1.);
          #include <colorspace_fragment>
        }`
    });
    const spots = new InstancedMesh(new SphereGeometry(.022,12,10),spotMaterial,sites.length);
    const matrix = new Matrix4(), p = new Vector3();
    let previous = null;
    group.add(spots);
    return {
      group,
      update(time, loss, effect, expanded) {
        uniforms.clock.value = time;
        uniforms.boundary.value = loss * (1 - (expanded ? .85 : .54)*effect);
        if (previous === effect) return;
        previous = effect;
        sites.forEach(([bulk, boundary],i) => {
          // Stagger migration so nearby defects reach the boundary at different times.
          const delay = (i * .618 % 1) * .34;
          const progress = Math.min(1,Math.max(0,(effect - delay)/.66));
          p.lerpVectors(bulk,boundary,progress);
          spots.setMatrixAt(i,matrix.makeTranslation(p.x,p.y,p.z));
        });
        spots.instanceMatrix.needsUpdate = true;
      }
    };
  }
  const plate = electrodeGeometry(1.42,.07);
  const electrodes = [-1,1].map(side => {
    const disk = new Mesh(plate, new ShaderMaterial({
      ...metal, uniforms: {...uniforms, side:{value:side}}
    }));
    group.add(disk);
    return disk;
  });
  const guides = [];
  for (const a of [.08, 1.24, 2.77, 4.39]) {
    guides.push(1.35*Math.cos(a),-1,1.35*Math.sin(a),1.35*Math.cos(a),1,1.35*Math.sin(a));
  }
  const g = new BufferGeometry();
  g.setAttribute('position',new BufferAttribute(new Float32Array(guides),3));
  const lines = new LineSegments(g,new LineDashedMaterial({
    color:0xc3dfff, dashSize:.035, gapSize:.046, transparent:true, opacity:.58
  }));
  lines.computeLineDistances();
  group.add(lines);
  return {
    group,
    update(time, loss, effect) {
      const spread = 1 - effect;
      // Slow, magnified converse piezoelectric strain, separate from the RC sweep.
      const voltage = Math.cos(time * 3.8) * effect;
      const thickness = 1 + .085 * voltage;
      body.scale.y = thickness;
      uniforms.voltage.value = voltage;
      uniforms.clock.value = time;
      uniforms.boundary.value = loss;
      uniforms.gap.value = spread;
      const offset = .365*thickness + .035 + spread*(.685 + Math.sin(time*.83)*.032);
      electrodes[0].position.y = -offset;
      electrodes[1].position.y = offset;
      lines.scale.y = offset;
      lines.visible = spread > .02;
    }
  };
}
