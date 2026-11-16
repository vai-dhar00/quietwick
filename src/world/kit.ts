// Small procedural modelling kit. Geometries and plain materials are cached and
// shared, so switching rooms or redecorating never leaks GPU objects.

import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

const geoCache = new Map<string, THREE.BufferGeometry>();
const matCache = new Map<string, THREE.MeshStandardMaterial>();

function geo<T extends THREE.BufferGeometry>(key: string, make: () => T): T {
  let g = geoCache.get(key);
  if (!g) {
    g = make();
    geoCache.set(key, g);
  }
  return g as T;
}

export interface MatOpts {
  emissive?: string | number;
  emissiveIntensity?: number;
  roughness?: number;
  metalness?: number;
  opacity?: number;
  flat?: boolean;
  side?: THREE.Side;
}

export function mat(color: string | number, o: MatOpts = {}): THREE.MeshStandardMaterial {
  const key = [color, o.emissive ?? '', o.emissiveIntensity ?? '', o.roughness ?? '', o.metalness ?? '', o.opacity ?? '', o.flat ? 1 : 0, o.side ?? ''].join('|');
  let m = matCache.get(key);
  if (!m) {
    m = new THREE.MeshStandardMaterial({
      color,
      roughness: o.roughness ?? 0.86,
      metalness: o.metalness ?? 0,
      emissive: o.emissive ?? 0x000000,
      emissiveIntensity: o.emissiveIntensity ?? 1,
      flatShading: !!o.flat,
      transparent: o.opacity !== undefined && o.opacity < 1,
      opacity: o.opacity ?? 1,
      side: o.side ?? THREE.FrontSide,
    });
    matCache.set(key, m);
  }
  return m;
}

/** A material that is not shared, for things that animate their own colour or glow. */
export function ownMat(color: string | number, o: MatOpts = {}): THREE.MeshStandardMaterial {
  return mat(color, o).clone();
}

function mesh(g: THREE.BufferGeometry, m: THREE.Material, shadow = true): THREE.Mesh {
  const me = new THREE.Mesh(g, m);
  me.castShadow = shadow;
  me.receiveShadow = shadow;
  return me;
}

type C = string | number | THREE.Material;
const asMat = (c: C) => (c instanceof THREE.Material ? c : mat(c));

export function box(w: number, h: number, d: number, c: C): THREE.Mesh {
  return mesh(geo(`b${w}|${h}|${d}`, () => new THREE.BoxGeometry(w, h, d)), asMat(c));
}

export function cyl(rt: number, rb: number, h: number, c: C, seg = 16): THREE.Mesh {
  return mesh(geo(`c${rt}|${rb}|${h}|${seg}`, () => new THREE.CylinderGeometry(rt, rb, h, seg)), asMat(c));
}

export function sphere(r: number, c: C, w = 18, hgt = 14): THREE.Mesh {
  return mesh(geo(`s${r}|${w}|${hgt}`, () => new THREE.SphereGeometry(r, w, hgt)), asMat(c));
}

export function cone(r: number, h: number, c: C, seg = 12): THREE.Mesh {
  return mesh(geo(`k${r}|${h}|${seg}`, () => new THREE.ConeGeometry(r, h, seg)), asMat(c));
}

export function capsule(r: number, len: number, c: C): THREE.Mesh {
  return mesh(geo(`p${r}|${len}`, () => new THREE.CapsuleGeometry(r, len, 6, 12)), asMat(c));
}

export function torus(r: number, tube: number, c: C, arc = Math.PI * 2, seg = 24): THREE.Mesh {
  return mesh(geo(`t${r}|${tube}|${arc}|${seg}`, () => new THREE.TorusGeometry(r, tube, 8, seg, arc)), asMat(c));
}

export function dome(r: number, c: C, thetaLen = Math.PI / 2): THREE.Mesh {
  return mesh(geo(`d${r}|${thetaLen}`, () => new THREE.SphereGeometry(r, 22, 14, 0, Math.PI * 2, 0, thetaLen)), asMat(c));
}

export function plane(w: number, h: number, c: C): THREE.Mesh {
  const m = mesh(geo(`pl${w}|${h}`, () => new THREE.PlaneGeometry(w, h)), asMat(c), false);
  m.receiveShadow = true;
  return m;
}

export function disc(r: number, c: C, seg = 40): THREE.Mesh {
  const m = mesh(geo(`di${r}|${seg}`, () => new THREE.CircleGeometry(r, seg)), asMat(c), false);
  m.receiveShadow = true;
  return m;
}

export function at<T extends THREE.Object3D>(o: T, x: number, y: number, z: number): T {
  o.position.set(x, y, z);
  return o;
}

export function rot<T extends THREE.Object3D>(o: T, x: number, y: number, z: number): T {
  o.rotation.set(x, y, z);
  return o;
}

export function scl<T extends THREE.Object3D>(o: T, x: number, y = x, z = x): T {
  o.scale.set(x, y, z);
  return o;
}

export function group(...children: THREE.Object3D[]): THREE.Group {
  const g = new THREE.Group();
  for (const c of children) g.add(c);
  return g;
}

export function noShadow<T extends THREE.Object3D>(o: T): T {
  o.traverse((c) => {
    c.castShadow = false;
  });
  return o;
}

/** Tag an object (and its subtree) as clickable. */
export function interactive<T extends THREE.Object3D>(o: T, action: string, label: string): T {
  o.userData.action = action;
  o.userData.label = label;
  return o;
}

export function shade(hex: string, amount: number): string {
  const c = new THREE.Color(hex);
  const hsl = { h: 0, s: 0, l: 0 };
  c.getHSL(hsl);
  c.setHSL(hsl.h, hsl.s, Math.min(1, Math.max(0, hsl.l + amount)));
  return '#' + c.getHexString();
}

/** A vertical gradient texture, used for skies and backdrops. */
export function gradientTexture(stops: [number, string][], w = 4, h = 256): THREE.CanvasTexture {
  const cv = document.createElement('canvas');
  cv.width = w;
  cv.height = h;
  const ctx = cv.getContext('2d')!;
  const g = ctx.createLinearGradient(0, 0, 0, h);
  for (const [p, c] of stops) g.addColorStop(p, c);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export function canvasTexture(w: number, h: number, draw: (ctx: CanvasRenderingContext2D) => void): THREE.CanvasTexture {
  const cv = document.createElement('canvas');
  cv.width = w;
  cv.height = h;
  draw(cv.getContext('2d')!);
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

/** Dispose everything unique to a subtree (cached geometry/materials are left alone). */
export function disposeTree(root: THREE.Object3D) {
  const sharedG = new Set(geoCache.values());
  const sharedM = new Set<THREE.Material>(matCache.values());
  root.traverse((o) => {
    const m = o as THREE.Mesh;
    if (m.geometry && !sharedG.has(m.geometry)) m.geometry.dispose();
    const mats = Array.isArray(m.material) ? m.material : m.material ? [m.material] : [];
    for (const mm of mats) {
      if (sharedM.has(mm)) continue;
      const tex = (mm as THREE.MeshStandardMaterial).map;
      if (tex) tex.dispose();
      mm.dispose();
    }
  });
}

export function disposeKit() {
  geoCache.forEach((g) => g.dispose());
  matCache.forEach((m) => m.dispose());
  geoCache.clear();
  matCache.clear();
}

/**
 * Fold the static meshes under `root` into one mesh per material, so a piece of
 * furniture costs a handful of draw calls instead of dozens. Anything marked
 * `userData.dyn` (and everything below it) is left alone, as are floors.
 * Returns the merged meshes; their geometries are owned by the caller.
 */
export function mergeStatic(root: THREE.Object3D): THREE.Mesh[] {
  root.updateMatrixWorld(true);
  const inv = new THREE.Matrix4().copy(root.matrixWorld).invert();
  const buckets = new Map<string, { m: THREE.Material; geos: THREE.BufferGeometry[]; cast: boolean }>();
  const gone: THREE.Mesh[] = [];
  const walk = (o: THREE.Object3D) => {
    if (o.userData.dyn || o.userData.floor || (o as THREE.InstancedMesh).isInstancedMesh || (o as THREE.Light).isLight) return;
    const me = o as THREE.Mesh;
    if (me.isMesh && !Array.isArray(me.material) && me.geometry.index && o !== root) {
      const key = me.material.uuid + (me.castShadow ? '|c' : '|n');
      let b = buckets.get(key);
      if (!b) buckets.set(key, (b = { m: me.material, geos: [], cast: me.castShadow }));
      b.geos.push(me.geometry.clone().applyMatrix4(new THREE.Matrix4().multiplyMatrices(inv, me.matrixWorld)));
      gone.push(me);
    }
    for (const c of o.children.slice()) walk(c);
  };
  walk(root);
  const out: THREE.Mesh[] = [];
  for (const b of buckets.values()) {
    const g = mergeGeometries(b.geos, false);
    for (const x of b.geos) x.dispose();
    if (!g) continue;
    const mesh = new THREE.Mesh(g, b.m);
    mesh.castShadow = b.cast;
    mesh.receiveShadow = true;
    root.add(mesh);
    out.push(mesh);
  }
  for (const me of gone) me.removeFromParent();
  return out;
}
