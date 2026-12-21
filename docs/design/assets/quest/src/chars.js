import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

const C = (h) => new THREE.Color(h);
export function mat(color, o = {}) {
  return new THREE.MeshPhysicalMaterial({
    color: C(color), roughness: o.rough ?? 0.62, metalness: o.metal ?? 0,
    clearcoat: o.clear ?? 0.25, clearcoatRoughness: 0.45,
    sheen: o.sheen ?? 0.5, sheenRoughness: 0.6, sheenColor: C(o.sheenColor ?? '#ffffff'),
    emissive: C(o.emissive ?? '#000000'), emissiveIntensity: o.ei ?? 0,
  });
}
const glossy = (c) => mat(c, { rough: 0.15, clear: 1, sheen: 0 });
function add(g, m, p = [0, 0, 0], s = [1, 1, 1], r = [0, 0, 0], parent) {
  const mesh = new THREE.Mesh(g, m); mesh.position.set(...p); mesh.scale.set(...s); mesh.rotation.set(...r);
  mesh.castShadow = true; mesh.receiveShadow = true; parent.add(mesh); return mesh;
}
const SPH = new THREE.SphereGeometry(1, 64, 48);
const sph = (P, r, m, p, s = [1, 1, 1], rot) => add(SPH, m, p, s.map((v) => v * r), rot, P);
const cap = (P, r, len, m, p, rot = [0, 0, 0], s = [1, 1, 1]) => add(new THREE.CapsuleGeometry(r, len, 12, 32), m, p, s, rot, P);
const cyl = (P, rt, rb, h, m, p, rot = [0, 0, 0]) => add(new THREE.CylinderGeometry(rt, rb, h, 48), m, p, [1, 1, 1], rot, P);
const cone = (P, r, h, m, p, rot = [0, 0, 0], s = [1, 1, 1]) => add(new THREE.ConeGeometry(r, h, 48), m, p, s, rot, P);
const tor = (P, R, t, m, p, rot = [0, 0, 0], arc = Math.PI * 2) => add(new THREE.TorusGeometry(R, t, 24, 96, arc), m, p, [1, 1, 1], rot, P);
const rbox = (P, w, h, d, rad, m, p, rot = [0, 0, 0]) => add(new RoundedBoxGeometry(w, h, d, 6, rad), m, p, [1, 1, 1], rot, P);

function eyes(P, x, y, z, r = 0.09) {
  for (const sx of [-1, 1]) {
    sph(P, r, glossy('#14110F'), [sx * x, y, z], [1, 1.12, 0.7]);
    sph(P, r * 0.3, mat('#FFFFFF', { rough: 0.1, sheen: 0, ei: 0.6, emissive: '#ffffff' }), [sx * x - r * 0.3, y + r * 0.38, z + r * 0.55]);
  }
}
function cheeks(P, x, y, z, r = 0.09) { for (const sx of [-1, 1]) sph(P, r, mat('#F2A7A0', { rough: 0.8 }), [sx * x, y, z], [1.3, 0.8, 0.4]); }

export function otter() {
  const P = new THREE.Group();
  const fur = mat('#8A5A3B', { sheenColor: '#E8C9A0' }), cream = mat('#EBD3B0'), light = mat('#F3E3C8'), dark = mat('#5E3A26');
  cap(P, 0.58, 0.55, fur, [0, 0.85, 0], [0, 0, 0], [1, 1, 0.92]);
  sph(P, 0.46, cream, [0, 0.82, 0.3], [1, 1.18, 0.62]);
  sph(P, 0.64, fur, [0, 1.86, 0], [1.1, 0.95, 0.97]);
  sph(P, 0.5, light, [0, 1.76, 0.24], [1.06, 0.8, 0.78]);
  sph(P, 0.21, light, [0, 1.69, 0.6], [1.35, 0.82, 0.85]);
  sph(P, 0.085, glossy('#2B1D18'), [0, 1.77, 0.79], [1.35, 0.9, 0.8]);
  eyes(P, 0.25, 1.93, 0.54); cheeks(P, 0.4, 1.74, 0.48);
  for (const sx of [-1, 1]) {
    sph(P, 0.13, fur, [sx * 0.52, 2.22, -0.02], [1, 0.82, 0.6]); sph(P, 0.07, dark, [sx * 0.52, 2.22, 0.04], [1, 0.8, 0.4]);
    for (const k of [-1, 0, 1]) cyl(P, 0.007, 0.007, 0.38, mat('#F7F1E6', { rough: 0.3 }), [sx * 0.34, 1.7 + k * 0.035, 0.62], [0, 0, Math.PI / 2 + sx * k * 0.12]);
    cap(P, 0.15, 0.32, fur, [sx * 0.42, 1.15, 0.38], [0.9, 0, -sx * 0.5]);
    sph(P, 0.13, dark, [sx * 0.26, 1.02, 0.66], [1, 0.9, 0.9]);
    cap(P, 0.17, 0.12, fur, [sx * 0.27, 0.28, 0.12]);
    sph(P, 0.17, dark, [sx * 0.29, 0.12, 0.26], [1, 0.55, 1.35]);
  }
  tor(P, 0.44, 0.1, mat('#2440E6', { sheenColor: '#9DB0FF' }), [0, 1.32, 0], [Math.PI / 2, 0, 0]);
  rbox(P, 0.16, 0.24, 0.1, 0.04, mat('#2440E6'), [0.12, 1.16, 0.43], [0.3, 0, 0.2]);
  cyl(P, 0.07, 0.07, 0.025, mat('#E2B45B', { metal: 0.9, rough: 0.25, clear: 1, sheen: 0 }), [-0.22, 1.3, 0.42], [Math.PI / 2 - 0.3, 0, 0]);
  const tab = new THREE.Group(); tab.position.set(0, 1.0, 0.72); tab.rotation.set(-0.35, 0, 0); P.add(tab);
  rbox(tab, 0.74, 0.5, 0.05, 0.03, mat('#1B2330', { rough: 0.3, clear: 1, sheen: 0 }), [0, 0, 0]);
  rbox(tab, 0.66, 0.42, 0.01, 0.005, mat('#13235E', { emissive: '#2440E6', ei: 0.35, sheen: 0, rough: 0.2 }), [0, 0, 0.03]);
  [[-0.18, 0.1], [-0.04, 0.18], [0.1, 0.26], [0.22, 0.32]].forEach(([x, h]) => rbox(tab, 0.08, h, 0.01, 0.004, mat('#E2B45B', { emissive: '#E2B45B', ei: 0.7, sheen: 0 }), [x, -0.17 + h / 2, 0.04]));
  cap(P, 0.13, 0.7, fur, [0, 0.35, -0.62], [-1.1, 0, 0], [1.4, 1, 0.6]);
  return P;
}

export function owl() {
  const P = new THREE.Group();
  const teal = mat('#1C8A8C', { sheenColor: '#9FE0DA' }), bellyM = mat('#CFE7E3'), face = mat('#F4F2EA'), orange = mat('#E2A63B'), gold = mat('#E2B45B', { metal: 0.9, rough: 0.25, clear: 1, sheen: 0 });
  sph(P, 0.88, teal, [0, 1.05, 0], [1, 1.12, 0.95]);
  sph(P, 0.62, bellyM, [0, 0.9, 0.38], [1, 1.1, 0.55]);
  for (let i = 0; i < 3; i++) for (let j = -1; j <= 1; j++) sph(P, 0.06, mat('#9CC9C3'), [j * 0.2 + (i % 2) * 0.1, 0.65 + i * 0.22, 0.72 - i * 0.04], [1, 0.6, 0.4]);
  for (const sx of [-1, 1]) {
    sph(P, 0.3, face, [sx * 0.29, 1.5, 0.62], [1, 1, 0.38]);
    tor(P, 0.2, 0.025, gold, [sx * 0.29, 1.52, 0.78]);
    cone(P, 0.12, 0.34, teal, [sx * 0.5, 2.12, 0.05], [0, 0, -sx * 0.45]);
    sph(P, 0.42, teal, [sx * 0.82, 1.0, 0], [0.35, 0.9, 0.75], [0, 0, sx * 0.2]);
    sph(P, 0.11, orange, [sx * 0.24, 0.1, 0.35], [1.2, 0.5, 1.4]);
  }
  eyes(P, 0.29, 1.53, 0.76, 0.13);
  cyl(P, 0.07, 0.07, 0.18, gold, [0, 1.53, 0.8], [0, 0, Math.PI / 2]);
  cone(P, 0.07, 0.18, orange, [0, 1.36, 0.82], [Math.PI * 0.62, 0, 0]);
  cheeks(P, 0.46, 1.32, 0.62);
  cyl(P, 0.08, 0.08, 1.0, mat('#F4F2EA'), [0, 0.62, 0.78], [0, 0, Math.PI / 2]);
  for (const sx of [-1, 1]) cyl(P, 0.1, 0.1, 0.08, mat('#7A4E2D'), [sx * 0.54, 0.62, 0.78], [0, 0, Math.PI / 2]);
  return P;
}

export function beaver() {
  const P = new THREE.Group();
  const fur = mat('#7A4E2D', { sheenColor: '#D9B48A' }), tan = mat('#C9A27A'), dark = mat('#4A3426'), white = mat('#FBF8F0', { rough: 0.2, clear: 1, sheen: 0 });
  cap(P, 0.6, 0.5, fur, [0, 0.85, 0], [0, 0, 0], [1, 1, 0.92]);
  sph(P, 0.46, tan, [0, 0.8, 0.32], [1, 1.15, 0.6]);
  sph(P, 0.63, fur, [0, 1.82, 0], [1.08, 0.95, 0.96]);
  sph(P, 0.27, tan, [0, 1.66, 0.5], [1.4, 0.85, 0.85]);
  sph(P, 0.09, glossy('#22160F'), [0, 1.76, 0.73], [1.4, 0.9, 0.8]);
  rbox(P, 0.07, 0.12, 0.04, 0.015, white, [-0.04, 1.5, 0.72]); rbox(P, 0.07, 0.12, 0.04, 0.015, white, [0.04, 1.5, 0.72]);
  eyes(P, 0.25, 1.92, 0.52); cheeks(P, 0.42, 1.7, 0.44);
  for (const sx of [-1, 1]) {
    sph(P, 0.11, fur, [sx * 0.5, 2.15, 0], [1, 0.8, 0.6]);
    cap(P, 0.15, 0.3, fur, [sx * 0.5, 1.1, 0.25], [0.5, 0, -sx * 0.35]);
    cap(P, 0.17, 0.12, dark, [sx * 0.27, 0.28, 0.1]);
    sph(P, 0.18, dark, [sx * 0.29, 0.12, 0.24], [1, 0.5, 1.35]);
  }
  const hat = new THREE.Group(); hat.position.set(0, 2.18, 0); hat.rotation.set(-0.12, 0, 0.06); P.add(hat);
  const yellow = mat('#E2A63B', { rough: 0.3, clear: 1, sheen: 0 });
  add(new THREE.SphereGeometry(0.5, 48, 24, 0, Math.PI * 2, 0, Math.PI / 2), yellow, [0, 0, 0], [1.05, 0.85, 1.05], [0, 0, 0], hat);
  cyl(hat, 0.66, 0.66, 0.04, yellow, [0, 0.0, 0.08]);
  rbox(hat, 0.08, 0.36, 0.5, 0.03, yellow, [0, 0.22, 0], [0, 0, 0]);
  cyl(P, 0.1, 0.1, 0.9, mat('#7D90FF'), [-0.6, 0.95, 0.35], [0.3, 0, 1.2]);
  rbox(P, 0.55, 0.08, 0.85, 0.04, dark, [0, 0.12, -0.75], [0.25, 0, 0]);
  return P;
}

export function redpanda() {
  const P = new THREE.Group();
  const rust = mat('#C4532B', { sheenColor: '#FFB38A' }), white = mat('#F6F1E8'), dark = mat('#3A1F17'), gray = mat('#8C8E95', { metal: 0.8, rough: 0.3, clear: 1, sheen: 0 });
  cap(P, 0.56, 0.5, rust, [0, 0.85, 0], [0, 0, 0], [1, 1, 0.92]);
  sph(P, 0.42, mat('#9A3F22'), [0, 0.78, 0.3], [1, 1.1, 0.55]);
  sph(P, 0.64, rust, [0, 1.84, 0], [1.12, 0.93, 0.96]);
  for (const sx of [-1, 1]) {
    sph(P, 0.2, white, [sx * 0.36, 1.68, 0.44], [1.2, 0.95, 0.6]);
    sph(P, 0.16, white, [sx * 0.26, 2.05, 0.46], [1, 0.6, 0.35]);
    cone(P, 0.18, 0.3, rust, [sx * 0.52, 2.28, 0], [0, 0, -sx * 0.4]);
    cone(P, 0.11, 0.18, white, [sx * 0.52, 2.27, 0.06], [0, 0, -sx * 0.4]);
    cap(P, 0.15, 0.3, dark, [sx * 0.46, 1.1, 0.3], [0.7, 0, -sx * 0.4]);
    cap(P, 0.17, 0.12, dark, [sx * 0.27, 0.28, 0.1]);
    sph(P, 0.18, dark, [sx * 0.29, 0.12, 0.24], [1, 0.5, 1.35]);
  }
  sph(P, 0.2, white, [0, 1.64, 0.56], [1.3, 0.8, 0.8]);
  sph(P, 0.075, glossy('#1A0F0B'), [0, 1.72, 0.74], [1.35, 0.9, 0.8]);
  eyes(P, 0.25, 1.86, 0.55); cheeks(P, 0.44, 1.62, 0.44);
  const g = new THREE.Group(); g.position.set(0, 2.08, 0.3); g.rotation.set(-0.5, 0, 0); P.add(g);
  for (const sx of [-1, 1]) { tor(g, 0.13, 0.04, dark, [sx * 0.18, 0, 0.32]); sph(g, 0.11, mat('#7FD3E0', { rough: 0.05, clear: 1, sheen: 0, emissive: '#2C7F99', ei: 0.4 }), [sx * 0.18, 0, 0.3], [1, 1, 0.3]); }
  tor(P, 0.66, 0.04, dark, [0, 2.06, 0], [Math.PI / 2 - 0.35, 0, 0]);
  const tail = new THREE.Group(); tail.position.set(0.35, 0.4, -0.55); tail.rotation.set(0.3, 0.6, -0.5); P.add(tail);
  for (let i = 0; i < 6; i++) sph(tail, 0.2 - i * 0.012, i % 2 ? dark : rust, [0, i * 0.2, 0], [1, 0.75, 1]);
  const ham = new THREE.Group(); ham.position.set(0.62, 1.05, 0.48); ham.rotation.set(0.2, 0, -0.5); P.add(ham);
  cyl(ham, 0.035, 0.035, 0.7, mat('#7A4E2D'), [0, 0, 0]);
  rbox(ham, 0.34, 0.14, 0.14, 0.03, gray, [0, 0.36, 0]);
  return P;
}

export function rabbit() {
  const P = new THREE.Group();
  const fur = mat('#F4F0E8', { sheenColor: '#FFFFFF' }), pink = mat('#F2A7A0'), red = mat('#BF3328', { sheenColor: '#FF9A8A' }), wood = mat('#B9874F');
  cap(P, 0.55, 0.5, fur, [0, 0.82, 0], [0, 0, 0], [1, 1, 0.92]);
  rbox(P, 0.9, 0.7, 0.62, 0.25, mat('#FFFFFF', { rough: 0.8 }), [0, 0.8, 0.06]);
  sph(P, 0.08, mat('#2440E6'), [0.2, 0.95, 0.4], [1, 1, 0.3]); sph(P, 0.06, mat('#E2B45B'), [-0.15, 0.7, 0.4], [1, 1, 0.3]);
  sph(P, 0.62, fur, [0, 1.8, 0], [1.08, 0.95, 0.96]);
  for (const sx of [-1, 1]) {
    cap(P, 0.15, 0.75, fur, [sx * 0.24, 2.6, -0.05], [0, 0, -sx * 0.18], [1, 1, 0.6]);
    cap(P, 0.08, 0.6, pink, [sx * 0.245, 2.6, 0.02], [0, 0, -sx * 0.18], [1, 1, 0.4]);
    cap(P, 0.15, 0.3, fur, [sx * 0.46, 1.08, 0.3], [0.7, 0, -sx * 0.4]);
    cap(P, 0.17, 0.12, fur, [sx * 0.27, 0.28, 0.1]);
    sph(P, 0.18, fur, [sx * 0.29, 0.12, 0.24], [1, 0.5, 1.35]);
  }
  sph(P, 0.18, mat('#FFFFFF'), [0, 1.64, 0.52], [1.4, 0.8, 0.8]);
  sph(P, 0.07, glossy('#E58A8A'), [0, 1.73, 0.7], [1.3, 0.9, 0.8]);
  eyes(P, 0.25, 1.88, 0.52); cheeks(P, 0.42, 1.66, 0.46);
  const beret = new THREE.Group(); beret.position.set(0.18, 2.32, 0.05); beret.rotation.set(-0.1, 0, -0.35); P.add(beret);
  sph(beret, 0.4, red, [0, 0, 0], [1.15, 0.35, 1.05]); cyl(beret, 0.02, 0.03, 0.1, red, [0, 0.16, 0]);
  const br = new THREE.Group(); br.position.set(0.6, 1.1, 0.45); br.rotation.set(0.2, 0, -0.45); P.add(br);
  cyl(br, 0.03, 0.04, 0.8, wood, [0, 0, 0]); cyl(br, 0.045, 0.045, 0.08, mat('#C9CCD3', { metal: 0.9, rough: 0.3, sheen: 0 }), [0, 0.43, 0]);
  cone(br, 0.05, 0.16, mat('#2440E6', { rough: 0.3, clear: 1 }), [0, 0.55, 0], [Math.PI, 0, 0]);
  const pal = new THREE.Group(); pal.position.set(-0.55, 1.0, 0.5); pal.rotation.set(1.1, 0.2, 0.4); P.add(pal);
  sph(pal, 0.32, wood, [0, 0, 0], [1.2, 1, 0.12]);
  [['#2440E6', -0.15, 0.12], ['#E2B45B', 0.08, 0.16], ['#BF3328', 0.2, -0.02], ['#1C8A8C', -0.05, -0.12]].forEach(([c, x, y]) => sph(pal, 0.06, mat(c, { rough: 0.2, clear: 1 }), [x, y, 0.04], [1, 1, 0.5]));
  return P;
}
