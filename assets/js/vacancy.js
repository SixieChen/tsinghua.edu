/* Nearest-neighbour vacancy exchange in a KNN perovskite slab. */
import {
  Color, CylinderGeometry, Group, Mesh, MeshBasicMaterial, ShaderMaterial,
  SphereGeometry, TorusGeometry, Vector3
} from '../vendor/three.r180.min.js';

const tau = 2 * Math.PI;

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
    lit *= mix(.59,1.05,1. - smoothstep(8.25,10.75,eye.z));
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

export function makeVacancy() {
  const group = new Group();
  const ball = new SphereGeometry(1, 40, 24);
  const bar = new CylinderGeometry(1, 1, 1, 20, 1, true);
  const axis = new Vector3(0, 1, 0);
  const V = (x,y,z) => new Vector3(x,y,z);
  const sites = [];
  const keys = {
    K:  [finish(0xf7f8fa, .72, .54), .141, 'Potassium'],
    Na: [finish(0x67cedf, .49, .67), .128, 'Sodium'],
    Nb: [finish(0xffb842, .65, .7), .184, 'Niobium'],
    O:  [finish(0xff4a22, .12, .59), .116, 'Oxygen']
  };
  const steel = finish(0xc1ccd6, .83, .7);
  const frame = finish(0x798590, .65, .51);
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

  // 2 x 2 x 1 cells. Shared vertices and face centres each have one mesh.
  const s = .656, directions = [V(1,0,0), V(0,1,0), V(0,0,1)];
  const nodes = new Map();
  for (const x of [-2,0,2]) for (const y of [-2,0,2]) for (const z of [-1,1]) {
    const position = V(x,y,z).multiplyScalar(s);
    atom(position, ((x+y+z+1)/2)%2 ? 'Na' : 'K');
    directions.forEach((v,i) => {
      if (position.getComponent(i) < (i === 2 ? 1 : 2) * s) {
        rod(position,position.clone().addScaledVector(v,2*s),.008,frame);
      }
    });
  }

  const start = V(1,1,1).multiplyScalar(s);
  const end = V(0,1,0).multiplyScalar(s);
  const moving = atom(start, 'O');
  const contacts = [];
  for (const x of [-1,1]) for (const y of [-1,1]) {
    const nb = V(x,y,0).multiplyScalar(s);
    atom(nb,'Nb');
    for (const v of directions) for (const sign of [-1,1]) {
      const position = nb.clone().addScaledVector(v,sign*s);
      const key = position.toArray().join(',');
      const bond = rod(nb,position,.028,steel);
      if (position.equals(start) || position.equals(end)) {
        contacts.push({bond, atStart:position.equals(start)});
      } else if (!nodes.has(key)) nodes.set(key,atom(position,'O'));
    }
  }
  const ring = new Group();
  const glow = new MeshBasicMaterial({color:0xff8556,transparent:true});
  const dash = new TorusGeometry(.16,.015,9,12,Math.PI*.122);
  for (let i=0; i<10; i++) {
    const arc = new Mesh(dash,glow);
    arc.rotation.z = i*tau/10;
    ring.add(arc);
  }
  group.add(ring);
  const curve = V(.15,1.14,.85).multiplyScalar(s);
  return {
    group, sites, ring,
    get vacancyOpacity() { return glow.opacity; },
    update(time) {
      const phase = ((time % 8 + 8) % 8) / 4;
      const t = Math.max(0, Math.min(1, (1 - Math.abs(phase-1) - .29) / .42));
      const delta = t*t*(3-2*t);
      moving.position.copy(start).multiplyScalar((1-delta)**2)
        .addScaledVector(curve,2*delta*(1-delta)).addScaledVector(end,delta**2);
      for (const {bond,atStart} of contacts) {
        bond.visible = atStart ? delta < .07 : delta > .93;
      }
      ring.position.copy(delta < .5 ? end : start);
      ring.quaternion.copy(group.quaternion).invert();
      glow.opacity = Math.abs(2*delta-1);
    }
  };
}
