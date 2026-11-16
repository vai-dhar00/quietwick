// Builds one diorama room: the shared shell and furniture, plus what makes each
// environment its own place (architecture, scenery, weather, and the way the
// room visibly grows with completed sessions).

import * as THREE from 'three';
import { FLAME, FLAME_RING } from '../core/lore';
import type { EnvId } from '../core/types';
import { buildNook, type Nook } from './nook';
import { buildWickCandle } from './decor';
import { at, box, canvasTexture, cone, cyl, disc, dome, gradientTexture, group, interactive, mat, mergeStatic, noShadow, ownMat, plane, rot, scl, shade, sphere, torus } from './kit';

export type TimeOfDay = 'dawn' | 'day' | 'dusk' | 'night';

export const ROOM = { x0: -5, x1: 5, z0: -4, z1: 4, h: 4.2, deskY: 0.87 };

export const ANCHORS = {
  avatar: new THREE.Vector3(0.4, 0, -0.5),
  desk: new THREE.Vector3(0.4, 0, 0.42),
  deskL: new THREE.Vector3(-0.62, ROOM.deskY, 0.5),
  deskR: new THREE.Vector3(1.42, ROOM.deskY, 0.5),
  floorL: new THREE.Vector3(-3.5, 0, 1.3),
  floorR: new THREE.Vector3(3.5, 0, -2.2),
  wall: new THREE.Vector3(1.75, 2.45, -4),
  rug: new THREE.Vector3(0.4, 0, 0.3),
  ceiling: new THREE.Vector3(0, 3.95, -3.95),
  companion: new THREE.Vector3(1.75, 0, 1.5),
  guests: [new THREE.Vector3(-2.2, 0, -1.3), new THREE.Vector3(2.7, 0, -0.1), new THREE.Vector3(-1.9, 0, 2.3), new THREE.Vector3(3.0, 0, 2.3), new THREE.Vector3(-3.4, 0, -0.2)],
};

interface Palette {
  wall: string;
  wainscot: string;
  trim: string;
  floorA: string;
  floorB: string;
  wood: string;
  bg: string;
  plank: number;
}

const PALETTES: Record<EnvId, Palette> = {
  library: { wall: '#40524a', wainscot: '#5b3d2e', trim: '#3a271e', floorA: '#8a5f43', floorB: '#7a5239', wood: '#6b4631', bg: '#15121c', plank: 0.5 },
  cabin: { wall: '#9a6b47', wainscot: '#7d5437', trim: '#5e3d27', floorA: '#b4835a', floorB: '#a4744d', wood: '#7a4f33', bg: '#171520', plank: 0.8 },
  observatory: { wall: '#2e3358', wainscot: '#3c416e', trim: '#caa45d', floorA: '#5a5f8a', floorB: '#4d527c', wood: '#5a4636', bg: '#0b0c1c', plank: 1.0 },
};

const THEMES: Record<string, Partial<Palette>> = {
  'theme-sage': { wall: '#a9bfa5', wainscot: '#e7dfcc', trim: '#cfc4ab', floorA: '#d9c7a4', floorB: '#cdb991' },
  'theme-rose': { wall: '#d9a9a0', wainscot: '#f0d9cc', trim: '#b98678', floorA: '#c99c84', floorB: '#bb8c74' },
  'theme-ink': { wall: '#28304f', wainscot: '#1f2640', trim: '#caa45d', floorA: '#5a4636', floorB: '#4e3c2e' },
};

interface Sky {
  top: string;
  mid: string;
  low: string;
  key: string;
  keyI: number;
  hemiSky: string;
  hemiGround: string;
  hemiI: number;
  fillI: number;
  warm: number;
  glass: string;
}

const SKIES: Record<TimeOfDay, Sky> = {
  night: { top: '#0b0e24', mid: '#1b2148', low: '#3a3f6e', key: '#9db4ff', keyI: 1.6, hemiSky: '#6c7cc0', hemiGround: '#4a3540', hemiI: 1.0, fillI: 0.75, warm: 1, glass: '#2a3560' },
  dusk: { top: '#2a2b5e', mid: '#b9647c', low: '#f5b27c', key: '#ffb08a', keyI: 2.0, hemiSky: '#c59ab0', hemiGround: '#4a3540', hemiI: 0.95, fillI: 0.6, warm: 0.85, glass: '#7a5a80' },
  dawn: { top: '#56689e', mid: '#e7b0a6', low: '#ffe2b4', key: '#ffd9b0', keyI: 2.0, hemiSky: '#d6c4d0', hemiGround: '#5a4a48', hemiI: 1.05, fillI: 0.65, warm: 0.6, glass: '#9a8fa8' },
  day: { top: '#6aa2d4', mid: '#b5d9ee', low: '#eef5ef', key: '#fff2d8', keyI: 2.6, hemiSky: '#e3eef5', hemiGround: '#7a6a5a', hemiI: 1.35, fillI: 0.8, warm: 0.3, glass: '#a9cfe6' },
};

export interface RoomInfo {
  trophies: number;
  capsules: number;
  capsuleReady: boolean;
  audioOn: boolean;
  candlesToday: number;
  date: Date;
}

export interface GrowthItem {
  color: string;
  minutes: number;
}

function plankTexture(a: string, b: string, plank: number, tiles = false): THREE.CanvasTexture {
  const t = canvasTexture(512, 512, (c) => {
    c.fillStyle = a;
    c.fillRect(0, 0, 512, 512);
    if (tiles) {
      const n = 8;
      const s = 512 / n;
      for (let i = 0; i < n; i++)
        for (let j = 0; j < n; j++) {
          c.fillStyle = (i + j) % 2 ? b : a;
          c.fillRect(i * s + 1, j * s + 1, s - 2, s - 2);
          if ((i * 7 + j * 3) % 11 === 0) {
            c.fillStyle = 'rgba(202,164,93,0.5)';
            c.beginPath();
            c.arc(i * s + s / 2, j * s + s / 2, 3, 0, Math.PI * 2);
            c.fill();
          }
        }
      return;
    }
    const rows = Math.round(8 / plank);
    const rh = 512 / rows;
    for (let r = 0; r < rows; r++) {
      const off = (r % 2) * 120 + ((r * 53) % 60);
      for (let x = -200; x < 512; x += 240) {
        c.fillStyle = (r + Math.floor(x / 240)) % 2 ? b : a;
        c.fillRect(x + off, r * rh, 238, rh - 2);
      }
      c.fillStyle = 'rgba(0,0,0,0.16)';
      c.fillRect(0, r * rh + rh - 2, 512, 2);
    }
    for (let i = 0; i < 260; i++) {
      c.fillStyle = i % 2 ? 'rgba(255,255,255,0.035)' : 'rgba(0,0,0,0.05)';
      c.fillRect((i * 131) % 512, (i * 71) % 512, 40 + (i % 30), 1);
    }
  });
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

export class Room {
  root = new THREE.Group();
  bg: THREE.Color;
  readonly id: EnvId;
  private pal: Palette;
  private own: THREE.Object3D[] = [];
  private updaters: ((t: number, dt: number, reduced: boolean) => void)[] = [];
  private hemi!: THREE.HemisphereLight;
  private key!: THREE.DirectionalLight;
  private fill!: THREE.DirectionalLight;
  private warmLights: { light: THREE.PointLight; base: number }[] = [];
  private lamp!: THREE.PointLight;
  private lampShade!: THREE.MeshStandardMaterial;
  private lampOn = true;
  private warmScale = 1;
  /** Full-canvas sky gradient; the World uses it as the scene background. */
  skyTex: THREE.Texture | null = null;
  onSky: (() => void) | null = null;
  private glassMat!: THREE.MeshStandardMaterial;
  private hourHand!: THREE.Object3D;
  private minHand!: THREE.Object3D;
  private ring: THREE.Mesh | null = null;
  private ringProgress = -1;
  private clockG!: THREE.Group;
  private calendarMat!: THREE.MeshStandardMaterial;
  private calendarDay = '';
  private trophyG = new THREE.Group();
  private jarG = new THREE.Group();
  private jarGlow!: THREE.MeshStandardMaterial;
  private candleG = new THREE.Group();
  private candleFlames: THREE.Mesh[] = [];
  private radioDial!: THREE.MeshStandardMaterial;
  private growthMesh: THREE.InstancedMesh | null = null;
  private growthPoints: THREE.Points | null = null;
  private fireLight: THREE.PointLight | null = null;
  private particleScale = 1;
  private particles: THREE.Object3D[] = [];
  private wallStars!: THREE.MeshStandardMaterial;
  private nook: Nook | null = null;
  private remembered = false;
  private win = { x0: -3.1, x1: 0.1, y0: 1.25, y1: 3.55 };
  private info: RoomInfo | null = null;

  constructor(id: EnvId, theme: string, quality: 'high' | 'balanced' | 'low') {
    this.id = id;
    this.pal = { ...PALETTES[id], ...(THEMES[theme] ?? {}) };
    this.bg = new THREE.Color(this.pal.bg);
    this.particleScale = quality === 'low' ? 0.4 : quality === 'balanced' ? 0.75 : 1;
    if (id === 'observatory') this.win = { x0: -3.6, x1: 0.6, y0: 1.0, y1: 3.75 };
    this.buildLights(quality);
    this.buildShell();
    this.buildFurniture();
    if (id === 'library') this.buildLibrary();
    else if (id === 'cabin') this.buildCabin();
    else this.buildObservatory();
  }

  // ---------------------------------------------------------------- lights

  private buildLights(quality: string) {
    this.hemi = new THREE.HemisphereLight('#6474b8', '#3a2a38', 0.7);
    this.root.add(this.hemi);
    this.key = new THREE.DirectionalLight('#9db4ff', 1.4);
    this.key.position.set(-3.5, 9, -11);
    this.key.target.position.set(0.5, 0, 1.5);
    this.root.add(this.key, this.key.target);
    if (quality !== 'low') {
      this.key.castShadow = true;
      const s = quality === 'high' ? 2048 : 1024;
      this.key.shadow.mapSize.set(s, s);
      const cam = this.key.shadow.camera;
      cam.left = -9;
      cam.right = 9;
      cam.top = 9;
      cam.bottom = -9;
      cam.near = 1;
      cam.far = 32;
      this.key.shadow.bias = -0.0006;
      this.key.shadow.normalBias = 0.03;
      this.key.shadow.radius = 4;
    }
    this.fill = new THREE.DirectionalLight('#ffe8d0', 0.5);
    this.fill.position.set(7, 8, 9);
    this.root.add(this.fill);

    this.lamp = new THREE.PointLight('#ffc98a', 2.4, 9, 1.6);
    this.lamp.position.set(ANCHORS.desk.x - 0.95, 1.55, ANCHORS.desk.z - 0.15);
    this.root.add(this.lamp);
  }

  private addWarm(color: string, intensity: number, dist: number, x: number, y: number, z: number): THREE.PointLight {
    const l = new THREE.PointLight(color, intensity, dist, 1.7);
    l.position.set(x, y, z);
    this.root.add(l);
    this.warmLights.push({ light: l, base: intensity });
    return l;
  }

  setTime(tod: TimeOfDay) {
    const s = { ...SKIES[tod] };
    if (this.id === 'library') {
      // Overcast, rainy version of each hour.
      const grey = new THREE.Color('#59627a');
      for (const k of ['top', 'mid', 'low'] as const) s[k] = '#' + new THREE.Color(s[k]).lerp(grey, 0.45).getHexString();
      s.keyI *= 0.75;
    }
    if (this.id === 'observatory') {
      // Above the clouds it is always the edge of night.
      const deep = new THREE.Color('#0d1030');
      for (const k of ['top', 'mid'] as const) s[k] = '#' + new THREE.Color(s[k]).lerp(deep, tod === 'night' ? 0.6 : 0.8).getHexString();
      s.low = '#' + new THREE.Color(s.low).lerp(new THREE.Color('#3a3f7a'), 0.6).getHexString();
      s.keyI = Math.min(s.keyI, 1.7);
      s.hemiI = Math.min(s.hemiI, 0.95);
      s.warm = Math.max(s.warm, 0.8);
    }
    this.hemi.color.set(s.hemiSky);
    this.hemi.groundColor.set(s.hemiGround);
    this.hemi.intensity = s.hemiI;
    this.key.color.set(s.key);
    this.key.intensity = s.keyI;
    this.fill.intensity = s.fillI;
    this.warmScale = s.warm;
    for (const w of this.warmLights) w.light.intensity = w.base * (0.45 + 0.55 * s.warm);
    this.applyLamp();
    this.glassMat.color.set(s.glass);
    this.glassMat.emissive.set(s.glass);
    this.skyTex?.dispose();
    // The lower part fades into the room's own dark so the island sits in dusk, not on a horizon.
    this.skyTex = gradientTexture([[0, s.top], [0.34, s.mid], [0.56, s.low], [0.78, this.pal.bg], [1, this.pal.bg]]);
    this.onSky?.();
  }

  /** Hide falling rain / snow entirely (the "still weather" comfort setting). */
  setCalm(calm: boolean) {
    for (const p of this.particles) p.visible = !calm;
  }

  setLamp(on: boolean) {
    this.lampOn = on;
    this.applyLamp();
  }

  private applyLamp() {
    this.lamp.intensity = this.lampOn ? 1.5 + 1.3 * this.warmScale : 0;
    // A discovery, not a feature: with the lamp out, a sky someone painted on the wall shows itself.
    if (this.wallStars) this.wallStars.emissiveIntensity = this.lampOn ? (this.remembered ? 0.5 : 0) : 2.2;
    this.lampShade.emissiveIntensity = this.lampOn ? 1.5 : 0.05;
  }

  // ---------------------------------------------------------------- shell

  private buildShell() {
    const p = this.pal;
    const r = this.root;
    const wallM = mat(p.wall);
    const trimM = mat(p.trim);
    const W = this.win;
    const H = ROOM.h;
    const T = 0.3;

    // Base slab and floor
    r.add(at(box(10.3 + 0.4, 0.5, 8.3 + 0.4, mat(shade(p.wood, -0.12))), -0.15, -0.27, -0.15));
    const ft = plankTexture(p.floorA, p.floorB, p.plank, this.id === 'observatory');
    ft.repeat.set(2.5, 2);
    const floorM = new THREE.MeshStandardMaterial({ map: ft, roughness: 0.82 });
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(10, 8), floorM);
    floor.rotation.x = -Math.PI / 2;
    floor.position.set(0, 0.001, 0);
    floor.receiveShadow = true;
    floor.userData.floor = true;
    this.own.push(floor);
    r.add(floor);

    // Back wall, built around the window opening
    const zc = ROOM.z0 - T / 2;
    r.add(at(box(W.x0 - (ROOM.x0 - T), H, T, wallM), (W.x0 + ROOM.x0 - T) / 2, H / 2, zc));
    r.add(at(box(ROOM.x1 - W.x1, H, T, wallM), (ROOM.x1 + W.x1) / 2, H / 2, zc));
    r.add(at(box(W.x1 - W.x0, W.y0, T, wallM), (W.x0 + W.x1) / 2, W.y0 / 2, zc));
    r.add(at(box(W.x1 - W.x0, H - W.y1, T, wallM), (W.x0 + W.x1) / 2, (H + W.y1) / 2, zc));
    // Left wall
    r.add(at(box(T, H, 8, wallM), ROOM.x0 - T / 2, H / 2, 0));
    // Wall caps
    r.add(at(box(10.3, 0.12, T + 0.1, trimM), -0.15, H + 0.06, zc));
    r.add(at(box(T + 0.1, 0.12, 8, trimM), ROOM.x0 - T / 2, H + 0.06, 0));

    // Wainscot + baseboards
    const wains = mat(p.wainscot);
    const wh = 1.05;
    r.add(at(box(W.x0 - ROOM.x0, wh, 0.06, wains), (W.x0 + ROOM.x0) / 2, wh / 2, ROOM.z0 + 0.03));
    r.add(at(box(ROOM.x1 - W.x1, wh, 0.06, wains), (ROOM.x1 + W.x1) / 2, wh / 2, ROOM.z0 + 0.03));
    r.add(at(box(W.x1 - W.x0, Math.min(wh, W.y0), 0.06, wains), (W.x0 + W.x1) / 2, Math.min(wh, W.y0) / 2, ROOM.z0 + 0.03));
    r.add(at(box(0.06, wh, 8, wains), ROOM.x0 + 0.03, wh / 2, 0));
    r.add(at(box(10, 0.07, 0.09, trimM), 0, wh + 0.03, ROOM.z0 + 0.045));
    r.add(at(box(0.09, 0.07, 8, trimM), ROOM.x0 + 0.045, wh + 0.03, 0));

    // Window: frame, mullions, glass
    const ww = W.x1 - W.x0;
    const whh = W.y1 - W.y0;
    const cx = (W.x0 + W.x1) / 2;
    const cy = (W.y0 + W.y1) / 2;
    const fr = mat(this.id === 'observatory' ? '#caa45d' : shade(p.wood, -0.05), this.id === 'observatory' ? { metalness: 0.6, roughness: 0.4 } : {});
    r.add(at(box(ww + 0.24, 0.12, 0.42, fr), cx, W.y1 + 0.06, zc));
    r.add(at(box(ww + 0.36, 0.1, 0.56, fr), cx, W.y0 - 0.05, zc + 0.06));
    for (const x of [W.x0 - 0.06, W.x1 + 0.06]) r.add(at(box(0.12, whh, 0.42, fr), x, cy, zc));
    const cols = this.id === 'observatory' ? 4 : 3;
    for (let i = 1; i < cols; i++) r.add(at(box(0.07, whh, 0.1, fr), W.x0 + (ww / cols) * i, cy, zc));
    r.add(at(box(ww, 0.07, 0.1, fr), cx, W.y0 + whh * 0.62, zc));
    this.glassMat = ownMat('#2a3560', { emissive: '#2a3560', emissiveIntensity: 0.35, opacity: 0.22, roughness: 0.1 });
    const glass = new THREE.Mesh(new THREE.PlaneGeometry(ww, whh), this.glassMat);
    glass.position.set(cx, cy, zc);
    interactive(glass, 'use:window', 'Window');
    this.own.push(glass);
    r.add(glass);

    // Outdoor ledge behind the house (the observatory floats instead)
    if (this.id !== 'observatory') {
      r.add(at(box(15.4, 0.5, 4.2, mat(this.id === 'cabin' ? '#e9eef5' : '#26352f')), -0.15, -0.27, -6.55));
    }
  }

  // ---------------------------------------------------------------- furniture

  private buildFurniture() {
    const p = this.pal;
    const r = this.root;
    const wood = mat(p.wood);
    const woodD = mat(shade(p.wood, -0.08));
    const brass = mat('#caa45d', { metalness: 0.65, roughness: 0.38 });
    const D = ANCHORS.desk;

    // Desk
    const desk = new THREE.Group();
    desk.add(at(box(2.75, 0.07, 1.15, mat(shade(p.wood, 0.1))), 0, ROOM.deskY - 0.035, 0));
    desk.add(at(box(2.6, 0.14, 1.0, woodD), 0, ROOM.deskY - 0.14, 0));
    for (const [x, z] of [[-1.25, -0.45], [1.25, -0.45], [-1.25, 0.45], [1.25, 0.45]] as const) desk.add(at(box(0.09, ROOM.deskY - 0.2, 0.09, wood), x, (ROOM.deskY - 0.2) / 2, z));
    desk.add(at(box(0.7, 0.42, 0.9, woodD), 0.9, ROOM.deskY - 0.42, 0));
    for (let i = 0; i < 2; i++) desk.add(at(sphere(0.03, brass, 8, 6), 0.9, ROOM.deskY - 0.33 - i * 0.2, 0.47));
    desk.position.copy(D);
    r.add(desk);

    // Notebook hot-spot (tasks) — the open book in front of the avatar is part of the avatar prop;
    // this is the planner beside it.
    const planner = new THREE.Group();
    planner.add(at(box(0.36, 0.035, 0.46, mat('#c8553d')), 0, 0.018, 0));
    planner.add(at(box(0.33, 0.012, 0.43, mat('#f6efe0')), 0, 0.04, 0));
    planner.add(at(box(0.03, 0.05, 0.46, mat('#8a3a2a')), -0.165, 0.025, 0));
    planner.add(at(rot(cyl(0.012, 0.012, 0.3, mat('#f2cc8f'), 6), Math.PI / 2, 0, 0.6), 0.09, 0.055, 0.02));
    planner.position.set(D.x + 0.72, ROOM.deskY, D.z - 0.05);
    planner.rotation.y = -0.25;
    interactive(planner, 'tasks', 'Planner · tasks & quests');
    r.add(planner);

    // Desk lamp (click to switch)
    const lampG = new THREE.Group();
    lampG.add(at(cyl(0.13, 0.15, 0.04, brass, 16), 0, 0.02, 0));
    lampG.add(at(rot(cyl(0.016, 0.016, 0.5, brass, 8), 0, 0, -0.25), 0.06, 0.28, 0));
    lampG.add(at(rot(cyl(0.016, 0.016, 0.4, brass, 8), 0, 0, 0.75), 0.0, 0.62, 0));
    this.lampShade = ownMat('#ffe6b8', { emissive: '#ffc878', emissiveIntensity: 1.5 });
    const shadeMesh = at(rot(cone(0.17, 0.2, this.lampShade, 16), 0, 0, 0.5), -0.19, 0.74, 0);
    shadeMesh.castShadow = false;
    lampG.add(shadeMesh);
    lampG.position.set(D.x - 1.05, ROOM.deskY, D.z - 0.32);
    interactive(lampG, 'lamp', 'Desk lamp');
    r.add(lampG);

    // Sill cabinet under the window
    const W = this.win;
    const cab = new THREE.Group();
    const cw = W.x1 - W.x0 + 0.2;
    cab.add(at(box(cw, 0.8, 0.62, wood), 0, 0.4, 0));
    cab.add(at(box(cw + 0.08, 0.06, 0.7, mat(shade(p.wood, 0.1))), 0, 0.83, 0));
    const doors = 4;
    for (let i = 0; i < doors; i++) {
      const dx = -cw / 2 + (cw / doors) * (i + 0.5);
      cab.add(at(box(cw / doors - 0.08, 0.6, 0.02, woodD), dx, 0.4, 0.315));
      cab.add(at(sphere(0.022, brass, 8, 6), dx + (i % 2 ? -1 : 1) * (cw / doors / 2 - 0.1), 0.42, 0.335));
    }
    cab.position.set((W.x0 + W.x1) / 2, 0, ROOM.z0 + 0.36);
    r.add(cab);
    const sillY = 0.86;

    // Radio (audio mixer)
    const radio = new THREE.Group();
    radio.add(at(box(0.56, 0.32, 0.22, mat('#d9a47a')), 0, 0.17, 0));
    radio.add(at(box(0.6, 0.04, 0.26, mat('#6b4a3a')), 0, 0.345, 0));
    radio.add(at(rot(cyl(0.1, 0.1, 0.02, mat('#3b3550'), 18), Math.PI / 2, 0, 0), -0.13, 0.17, 0.115));
    for (let i = 0; i < 3; i++) radio.add(at(rot(torus(0.03 + i * 0.025, 0.005, mat('#8a7f96')), 0, 0, 0), -0.13, 0.17, 0.128));
    this.radioDial = ownMat('#ffe6b8', { emissive: '#f5a94e', emissiveIntensity: 0.2 });
    radio.add(at(box(0.2, 0.09, 0.02, this.radioDial), 0.13, 0.22, 0.115));
    for (const dx of [0.07, 0.19]) radio.add(at(rot(cyl(0.028, 0.028, 0.03, brass, 12), Math.PI / 2, 0, 0), dx, 0.1, 0.12));
    radio.add(at(rot(cyl(0.006, 0.006, 0.42, brass, 5), 0, 0, -0.5), 0.3, 0.52, -0.05));
    radio.position.set(W.x0 + 0.5, sillY, ROOM.z0 + 0.36);
    radio.rotation.y = 0.18;
    interactive(radio, 'audio', 'Radio · sound mixer');
    r.add(radio);

    // Time-capsule jar
    this.jarG.position.set(W.x0 + 1.35, sillY, ROOM.z0 + 0.4);
    interactive(this.jarG, 'capsules', 'Time capsules');
    this.jarGlow = ownMat('#fff1c9', { emissive: '#ffd27a', emissiveIntensity: 0 });
    r.add(this.jarG);

    // Today's candles
    this.candleG.position.set(W.x1 - 1.25, sillY, ROOM.z0 + 0.42);
    interactive(this.candleG, 'today', "Today's candles");
    r.add(this.candleG);

    // Clock (focus timer)
    this.clockG = new THREE.Group();
    const face = canvasTexture(256, 256, (c) => {
      c.fillStyle = '#f6efe0';
      c.beginPath();
      c.arc(128, 128, 128, 0, Math.PI * 2);
      c.fill();
      c.fillStyle = '#3a2f45';
      for (let i = 0; i < 12; i++) {
        const a = (i / 12) * Math.PI * 2;
        const big = i % 3 === 0;
        c.save();
        c.translate(128 + Math.sin(a) * 100, 128 - Math.cos(a) * 100);
        c.rotate(a);
        c.fillRect(big ? -4 : -2, -9, big ? 8 : 4, big ? 20 : 12);
        c.restore();
      }
    });
    this.clockG.add(rot(cyl(0.5, 0.5, 0.08, mat(shade(p.wood, -0.05)), 36), Math.PI / 2, 0, 0));
    const faceM = new THREE.Mesh(new THREE.CircleGeometry(0.42, 40), new THREE.MeshStandardMaterial({ map: face, roughness: 0.8 }));
    faceM.position.z = 0.045;
    this.own.push(faceM);
    this.clockG.add(faceM);
    const hand = (len: number, w: number, c: string) => {
      const pivot = new THREE.Group();
      pivot.add(at(box(w, len, 0.012, mat(c)), 0, len / 2 - 0.03, 0));
      pivot.position.z = 0.06;
      return pivot;
    };
    this.hourHand = hand(0.22, 0.035, '#3a2f45');
    this.minHand = hand(0.33, 0.024, '#3a2f45');
    this.minHand.position.z = 0.068;
    this.clockG.add(this.hourHand, this.minHand, at(sphere(0.03, brass, 10, 8), 0, 0, 0.07));
    this.clockG.position.set(3.35, 3.05, ROOM.z0 + 0.04);
    interactive(this.clockG, 'focus', 'Clock · start a focus session');
    r.add(this.clockG);

    // Calendar (today / planning)
    const cal = new THREE.Group();
    this.calendarMat = new THREE.MeshStandardMaterial({ roughness: 0.9 });
    const cm = new THREE.Mesh(new THREE.PlaneGeometry(0.62, 0.78), this.calendarMat);
    cm.position.z = 0.03;
    this.own.push(cm);
    cal.add(at(box(0.66, 0.82, 0.03, mat('#f6efe0')), 0, 0, 0.012), cm, at(box(0.7, 0.07, 0.05, mat('#c8553d')), 0, 0.41, 0.02));
    cal.position.set(3.35, 1.85, ROOM.z0 + 0.02);
    interactive(cal, 'today', 'Calendar · today');
    r.add(cal);

    // Painted-over stars on the back wall: the same colour as the wall until the lamp goes out.
    this.wallStars = ownMat(p.wall, { emissive: '#cfe6ff', emissiveIntensity: 0 });
    for (const [sx, sy] of FLAME) {
      const st = sphere(0.022, this.wallStars, 8, 6);
      st.castShadow = false;
      r.add(at(st, 1.75 + sx * 1.5, 3.42 + sy * 0.62, ROOM.z0 + 0.012));
    }
    // The fifteenth mark: a ring with no star in it, at the wick.
    const ring = torus(0.03, 0.006, this.wallStars, Math.PI * 2, 14);
    ring.castShadow = false;
    r.add(at(ring, 1.75 + FLAME_RING[0] * 1.5, 3.42 + FLAME_RING[1] * 0.62, ROOM.z0 + 0.012));
    for (let i = 0; i < 16; i++) {
      const st = sphere(0.014, this.wallStars, 6, 5);
      st.castShadow = false;
      r.add(at(st, 0.5 + ((i * 0.618) % 1) * 4.2, 2.95 + ((i * 0.377) % 1) * 1.05, ROOM.z0 + 0.012));
    }

    // Wardrobe (avatar)
    const wd = new THREE.Group();
    wd.add(at(box(1.0, 2.3, 0.6, wood), 0, 1.15, 0));
    wd.add(at(box(1.08, 0.08, 0.66, woodD), 0, 2.34, 0));
    for (const sx of [-1, 1]) {
      wd.add(at(box(0.44, 2.0, 0.03, mat(shade(p.wood, 0.07))), sx * 0.235, 1.2, 0.31));
      wd.add(at(sphere(0.03, brass, 8, 6), sx * 0.06, 1.2, 0.34));
    }
    wd.add(at(box(0.5, 0.26, 0.4, mat('#d9c29a')), 0.1, 2.52, 0));
    wd.position.set(4.35, 0, ROOM.z0 + 0.38);
    interactive(wd, 'wardrobe', 'Wardrobe · your look');
    r.add(wd);

    // Trophy shelf (achievements) on the left wall
    const shelf = new THREE.Group();
    shelf.add(at(box(0.3, 0.05, 1.9, wood), 0.15, 0, 0));
    for (const z of [-0.75, 0.75]) shelf.add(at(box(0.22, 0.2, 0.04, woodD), 0.11, -0.12, z));
    shelf.add(this.trophyG);
    shelf.position.set(ROOM.x0, 2.35, 2.55);
    interactive(shelf, 'achievements', 'Trophy shelf · achievements');
    r.add(shelf);

  }

  setInfo(info: RoomInfo) {
    const prev = this.info;
    this.info = info;
    this.radioDial.emissiveIntensity = info.audioOn ? 1.6 : 0.15;

    if (!prev || prev.trophies !== info.trophies) {
      this.trophyG.clear();
      const gold = mat('#e2b45f', { metalness: 0.7, roughness: 0.3 });
      const n = Math.min(8, info.trophies);
      for (let i = 0; i < n; i++) {
        const t = new THREE.Group();
        t.add(at(cyl(0.05, 0.06, 0.03, mat('#3b3550'), 10), 0, 0.04, 0));
        t.add(at(cyl(0.015, 0.02, 0.07, gold, 8), 0, 0.09, 0));
        if (i % 3 === 0) t.add(at(dome(0.065, gold, Math.PI / 2).rotateX(Math.PI), 0, 0.2, 0));
        else if (i % 3 === 1) t.add(at(sphere(0.055, gold, 10, 8), 0, 0.17, 0));
        else t.add(at(cone(0.055, 0.12, gold, 4), 0, 0.18, 0));
        t.position.set(0.15, 0.01, -0.8 + i * 0.23);
        this.trophyG.add(t);
      }
    }

    if (!prev || prev.capsules !== info.capsules || prev.capsuleReady !== info.capsuleReady) {
      this.jarG.clear();
      const glass = mat('#dff3f5', { opacity: 0.3, roughness: 0.08 });
      const jar = cyl(0.14, 0.14, 0.3, glass, 16);
      jar.castShadow = false;
      this.jarG.add(at(jar, 0, 0.15, 0));
      this.jarG.add(at(cyl(0.11, 0.11, 0.05, mat('#b08a55'), 14), 0, 0.325, 0));
      const n = Math.min(6, info.capsules);
      for (let i = 0; i < n; i++) {
        const a = (i / 6) * Math.PI * 2;
        const m = info.capsuleReady && i === 0 ? this.jarGlow : mat('#f6efe0');
        this.jarG.add(at(rot(cyl(0.022, 0.022, 0.17, m, 8), 0.25 * Math.cos(a), 0, 0.25 * Math.sin(a)), Math.cos(a) * 0.06, 0.1 + (i % 2) * 0.02, Math.sin(a) * 0.06));
      }
      this.jarGlow.emissiveIntensity = info.capsuleReady ? 1.8 : 0;
    }

    if (!prev || prev.candlesToday !== info.candlesToday) {
      this.candleG.clear();
      this.candleFlames = [];
      const lit = Math.min(8, info.candlesToday);
      for (let i = 0; i < 8; i++) {
        const c = buildWickCandle(i < lit);
        c.root.position.set(i * 0.12, 0, (i % 2) * 0.08);
        c.root.scale.setScalar(0.9 + ((i * 37) % 5) * 0.06);
        if (c.flame) this.candleFlames.push(c.flame);
        this.candleG.add(c.root);
      }
    }

    const dk = info.date.toDateString();
    if (dk !== this.calendarDay) {
      this.calendarDay = dk;
      this.calendarMat.map?.dispose();
      this.calendarMat.map = canvasTexture(248, 312, (c) => {
        c.fillStyle = '#f6efe0';
        c.fillRect(0, 0, 248, 312);
        c.fillStyle = '#c8553d';
        c.fillRect(0, 0, 248, 74);
        c.fillStyle = '#fff6e6';
        c.font = '600 40px sans-serif';
        c.textAlign = 'center';
        c.fillText(info.date.toLocaleString('en', { month: 'short' }).toUpperCase(), 124, 52);
        c.fillStyle = '#3a2f45';
        c.font = '700 150px sans-serif';
        c.fillText(String(info.date.getDate()), 124, 228);
        c.font = '500 34px sans-serif';
        c.fillStyle = '#7d7289';
        c.fillText(info.date.toLocaleString('en', { weekday: 'long' }), 124, 284);
      });
      this.calendarMat.needsUpdate = true;
    }
  }

  /** Session progress shown as a ring around the clock; null hides it. */
  setClock(progress: number | null) {
    const p = progress === null ? -1 : Math.round(Math.min(1, Math.max(0, progress)) * 200) / 200;
    if (p === this.ringProgress) return;
    this.ringProgress = p;
    if (this.ring) {
      this.clockG.remove(this.ring);
      this.ring.geometry.dispose();
      this.ring = null;
    }
    if (p < 0) return;
    const g = new THREE.RingGeometry(0.44, 0.5, 48, 1, Math.PI / 2, -Math.max(0.002, p) * Math.PI * 2);
    this.ring = new THREE.Mesh(g, mat('#f5a94e', { emissive: '#f5a94e', emissiveIntensity: 1.6, side: THREE.DoubleSide }));
    this.ring.position.z = 0.05;
    this.clockG.add(this.ring);
  }

  // ---------------------------------------------------------------- library

  private buildLibrary() {
    const r = this.root;
    const p = this.pal;
    const wood = mat(shade(p.wood, -0.04));
    const woodD = mat(shade(p.wood, -0.14));

    // The great bookshelf on the left wall — it fills with one book per session.
    const shelf = new THREE.Group();
    const SH = 3.5;
    const SL = 4.6;
    shelf.add(at(box(0.06, SH, SL, woodD), 0.03, SH / 2, 0));
    shelf.add(at(box(0.5, 0.12, SL, woodD), 0.25, 0.06, 0));
    shelf.add(at(box(0.56, 0.1, SL + 0.1, wood), 0.28, SH + 0.05, 0));
    for (let i = 0; i <= 5; i++) shelf.add(at(box(0.5, 0.05, SL - 0.1, wood), 0.29, 0.12 + i * 0.66, 0));
    for (const z of [-SL / 2 + 0.04, 0, SL / 2 - 0.04]) shelf.add(at(box(0.52, SH, 0.07, wood), 0.28, SH / 2, z));
    shelf.position.set(ROOM.x0, 0, -1.55);
    interactive(shelf, 'use:bookshelf', 'Bookshelf');
    r.add(shelf);
    const geo = new THREE.BoxGeometry(0.3, 0.46, 0.07);
    const m = new THREE.MeshStandardMaterial({ roughness: 0.8 });
    this.growthMesh = new THREE.InstancedMesh(geo, m, 250);
    this.growthMesh.count = 0;
    this.growthMesh.castShadow = false;
    this.growthMesh.position.copy(shelf.position);
    this.growthMesh.userData.action = 'use:bookshelf';
    this.growthMesh.userData.label = 'Bookshelf';
    this.own.push(this.growthMesh);
    r.add(this.growthMesh);

    // One book that does not quite belong. Not a hotspot; found only by looking.
    const odd = new THREE.Group();
    odd.add(at(box(0.34, 0.5, 0.075, mat('#8a2f3a')), 0, 0.25, 0));
    odd.add(at(box(0.345, 0.05, 0.08, mat('#e2b45f', { metalness: 0.6, roughness: 0.35 })), 0, 0.4, 0));
    odd.add(at(box(0.345, 0.05, 0.08, mat('#e2b45f', { metalness: 0.6, roughness: 0.35 })), 0, 0.1, 0));
    odd.position.set(ROOM.x0 + 0.36, 0.145 + 0.66, 0.66);
    odd.rotation.x = -0.08;
    interactive(odd, 'secret:book', 'A book that sticks out a little');
    r.add(odd);

    // Rolling ladder
    const ladder = new THREE.Group();
    for (const dz of [-0.22, 0.22]) ladder.add(at(cyl(0.025, 0.025, 3.5, mat('#b08a55'), 6), 0, 1.72, dz));
    for (let i = 0; i < 9; i++) ladder.add(at(rot(cyl(0.018, 0.018, 0.44, mat('#b08a55'), 6), Math.PI / 2, 0, 0), 0, 0.3 + i * 0.36, 0));
    ladder.position.set(ROOM.x0 + 0.95, 0, 0.35);
    ladder.rotation.z = 0.2;
    r.add(ladder);

    // Wall sconces
    for (const x of [1.2, 4.55]) {
      const s = new THREE.Group();
      s.add(at(box(0.08, 0.22, 0.06, mat('#caa45d', { metalness: 0.6, roughness: 0.4 })), 0, 0, 0.03));
      const gl = at(scl(sphere(0.1, ownMat('#ffe6b8', { emissive: '#ffc878', emissiveIntensity: 1.6 }), 12, 10), 1, 1.3, 1), 0, 0.14, 0.12);
      gl.castShadow = false;
      s.add(gl);
      s.position.set(x, 3.45, ROOM.z0);
      r.add(s);
      this.addWarm('#ffc27a', 1.2, 6, x, 3.5, ROOM.z0 + 0.5);
    }
    this.addWarm('#ffb86b', 2.2, 8, -3.3, 2.7, -0.6);

    // Reading armchair in the front-left corner
    const chair = new THREE.Group();
    const vel = mat('#7c4a55');
    chair.add(at(box(0.95, 0.3, 0.9, vel), 0, 0.33, 0));
    chair.add(at(box(0.95, 0.75, 0.22, vel), 0, 0.82, -0.36));
    for (const sx of [-1, 1]) chair.add(at(box(0.2, 0.5, 0.9, mat('#6e3f4a')), sx * 0.52, 0.48, 0));
    chair.add(at(rot(scl(sphere(0.26, mat('#f2cc8f')), 1, 0.5, 0.8), 0.9, 0, 0.5), -0.24, 0.72, -0.2));
    for (const [x, z] of [[-0.42, -0.36], [0.42, -0.36], [-0.42, 0.36], [0.42, 0.36]] as const) chair.add(at(cyl(0.04, 0.03, 0.18, mat('#3a271e'), 8), x, 0.09, z));
    chair.position.set(-3.75, 0, 3.0);
    chair.rotation.y = 0.75;
    interactive(chair, 'use:armchair', 'Reading armchair');
    r.add(chair);

    // Outside: wet garden, lamppost, dark trees and far windows
    const out = new THREE.Group();
    for (let i = 0; i < 7; i++) {
      const x = -6.6 + i * 2.15 + (i % 2) * 0.4;
      const h = 2.2 + ((i * 7) % 5) * 0.5;
      out.add(at(box(1.5, h, 0.4, mat('#2b3352')), x, h / 2, -7.9));
      for (let k = 0; k < 5; k++) {
        if ((i * 3 + k * 5) % 4 === 0) continue;
        const wm = mat('#ffd79a', { emissive: '#ffc56e', emissiveIntensity: (i + k) % 3 ? 1.1 : 0.25 });
        out.add(at(box(0.2, 0.26, 0.02, wm), x - 0.42 + (k % 3) * 0.42, 0.8 + Math.floor(k / 3) * 0.7 + (i % 2) * 0.25, -7.68));
      }
    }
    for (const [x, z, s] of [[-4.6, -5.6, 1.2], [-0.2, -6.4, 0.95], [2.9, -5.5, 1.3], [5.6, -6.5, 1.0]] as const) {
      const tr = new THREE.Group();
      tr.add(at(cyl(0.09, 0.13, 1.3, mat('#2a2330'), 7), 0, 0.65, 0));
      tr.add(at(sphere(0.75, mat('#24382f', { flat: true }), 7, 5), 0, 1.75, 0));
      tr.add(at(sphere(0.55, mat('#2b4337', { flat: true }), 7, 5), 0.3, 2.25, 0.1));
      tr.scale.setScalar(s);
      tr.position.set(x, 0, z);
      out.add(tr);
    }
    const post = new THREE.Group();
    post.add(at(cyl(0.05, 0.07, 2.6, mat('#1f1c28'), 8), 0, 1.3, 0));
    const bulb = at(sphere(0.16, ownMat('#fff1c9', { emissive: '#ffd27a', emissiveIntensity: 2 }), 12, 10), 0, 2.72, 0);
    bulb.castShadow = false;
    post.add(bulb, at(cone(0.24, 0.16, mat('#1f1c28'), 8), 0, 2.94, 0));
    post.position.set(-1.6, 0, -5.4);
    out.add(post);
    const pl = new THREE.PointLight('#ffd27a', 1.4, 6, 1.6);
    pl.position.set(-1.6, 2.7, -5.3);
    out.add(pl);
    noShadow(out);
    out.traverse((o) => void ((o as THREE.PointLight).isLight && (o.userData.dyn = true)));
    this.own.push(...mergeStatic(out));
    r.add(out);

    this.addRain(-7, 9.5, -7.6, -4.5);

    // Nell's nook, at the east end.
    this.nook = buildNook(p, ROOM.h, (c, i, d, x, y, z) => void this.addWarm(c, i, d, x, y, z));
    r.add(this.nook.root);
    this.own.push(...this.nook.own);
    r.add(at(box(3.6, 0.5, 4.2, mat('#26352f')), 9.3, -0.27, -6.55));
  }

  /** The state of the librarian's corner: how far the atlas has come, and whether she is out. */
  setNook(stage: number, out: boolean) {
    this.nook?.set(stage, out);
  }

  /** Once the wall's secret is known, the stars never quite go back under the paint. */
  setRemembered(on: boolean) {
    this.remembered = on;
    this.applyLamp();
  }

  private addRain(x0: number, x1: number, z0: number, z1: number) {
    const n = Math.round(420 * this.particleScale);
    const pos = new Float32Array(n * 6);
    const vel = new Float32Array(n);
    const reset = (i: number, y?: number) => {
      const x = x0 + Math.random() * (x1 - x0);
      const z = z0 + Math.random() * (z1 - z0);
      const yy = y ?? 8.5;
      pos.set([x, yy, z, x - 0.03, yy - 0.34, z], i * 6);
      vel[i] = 9 + Math.random() * 4;
    };
    for (let i = 0; i < n; i++) reset(i, Math.random() * 8.5);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const lines = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: '#a9bde8', transparent: true, opacity: 0.42 }));
    lines.frustumCulled = false;
    this.particles.push(lines);
    this.own.push(lines);
    this.root.add(lines);
    this.updaters.push((_t, dt, reduced) => {
      if (reduced) return;
      const d = Math.min(dt, 0.05);
      for (let i = 0; i < n; i++) {
        const dy = vel[i] * d;
        pos[i * 6 + 1] -= dy;
        pos[i * 6 + 4] -= dy;
        if (pos[i * 6 + 4] < 0) reset(i);
      }
      g.attributes.position.needsUpdate = true;
    });
  }

  // ---------------------------------------------------------------- cabin

  private buildCabin() {
    const r = this.root;
    const stone = mat('#8f8a92', { flat: true });
    const stoneD = mat('#77727c', { flat: true });

    // Log-wall bands
    for (let i = 0; i < 9; i++) {
      r.add(at(box(0.04, 0.03, 8, mat('#6f4a30')), ROOM.x0 + 0.075, 1.25 + i * 0.36, 0));
      r.add(at(box(1.7, 0.03, 0.04, mat('#6f4a30')), 4.15, 1.25 + i * 0.36, ROOM.z0 + 0.075));
    }

    // Fireplace on the left wall
    const fp = new THREE.Group();
    fp.add(at(box(0.9, 2.3, 2.6, stone), 0.45, 1.15, 0));
    fp.add(at(box(0.75, 2.0, 1.5, stone), 0.38, 3.2, 0));
    fp.add(at(box(1.05, 0.14, 2.9, mat('#5e3d27')), 0.5, 2.36, 0));
    fp.add(at(box(0.5, 1.25, 1.5, mat('#1c1820')), 0.71, 0.72, 0));
    fp.add(at(box(1.2, 0.12, 3.0, stoneD), 0.6, 0.06, 0));
    for (let i = 0; i < 12; i++) fp.add(at(box(0.06, 0.3 + (i % 3) * 0.08, 0.4 + (i % 2) * 0.15, stoneD), 0.91, 0.35 + ((i * 0.37) % 1.9), -1.05 + ((i * 0.53) % 2.1)));
    // logs in the grate
    for (let i = 0; i < 3; i++) fp.add(at(rot(cyl(0.09, 0.09, 0.95, mat('#5a3a26'), 8), Math.PI / 2, 0, 0.2 * (i - 1)), 0.75, 0.24 + (i === 1 ? 0.14 : 0), (i - 1) * 0.2));
    const flames: THREE.Mesh[] = [];
    for (let i = 0; i < 6; i++) {
      const fm = ownMat(i % 2 ? '#ffd27a' : '#ff9a4a', { emissive: i % 2 ? '#ffc04a' : '#ff7a2a', emissiveIntensity: 2.4, opacity: 0.92 });
      const f = cone(0.14 - (i % 3) * 0.025, 0.5, fm, 6);
      f.castShadow = false;
      f.position.set(0.78, 0.55, -0.42 + i * 0.17);
      flames.push(f);
      fp.add(f);
    }
    // mantel: framed photo + two candles
    const photo = new THREE.Group();
    photo.add(at(box(0.04, 0.4, 0.5, mat('#caa45d')), 0.7, 2.66, -0.7));
    photo.add(at(box(0.02, 0.3, 0.4, mat('#9db7c9')), 0.725, 2.66, -0.7));
    interactive(photo, 'secret:photo', 'An old photograph');
    fp.add(photo);
    fp.position.set(ROOM.x0, 0, -1.4);
    interactive(fp, 'history', 'Hearth · one log per session');
    r.add(fp);
    this.fireLight = this.addWarm('#ff9a4a', 3.2, 11, ROOM.x0 + 1.4, 1.0, -1.4);
    this.updaters.push((t, _dt, reduced) => {
      const k = reduced ? 0.15 : 1;
      flames.forEach((f, i) => {
        const s = 1 + (Math.sin(t * (7 + i * 1.3) + i) * 0.22 + Math.sin(t * 17.3 + i * 2) * 0.1) * k;
        f.scale.set(1, s, 1);
        f.position.y = 0.42 + 0.25 * s;
        f.rotation.z = Math.sin(t * 5 + i) * 0.12 * k;
      });
      if (this.fireLight) {
        const base = this.warmLights.find((w) => w.light === this.fireLight)!.base * (0.45 + 0.55 * this.warmScale);
        this.fireLight.intensity = base * (1 + (Math.sin(t * 9) * 0.1 + Math.sin(t * 23) * 0.06) * k);
      }
    });

    // Log pile (grows with sessions)
    const geo = new THREE.CylinderGeometry(0.1, 0.1, 0.62, 8);
    geo.rotateZ(Math.PI / 2);
    this.growthMesh = new THREE.InstancedMesh(geo, new THREE.MeshStandardMaterial({ roughness: 0.9 }), 90);
    this.growthMesh.count = 0;
    this.growthMesh.castShadow = true;
    this.growthMesh.position.set(ROOM.x0 + 0.5, 0, 0.55);
    this.growthMesh.userData.action = 'history';
    this.growthMesh.userData.label = 'Woodpile · one log per session';
    this.own.push(this.growthMesh);
    r.add(this.growthMesh);
    r.add(at(box(0.8, 0.05, 2.5, mat('#5e3d27')), ROOM.x0 + 0.5, 0.025, 1.65));

    // Bear-less fur rug by the fire, and a hanging lantern
    r.add(at(rot(scl(disc(1.1, mat('#e8dccb')), 1.5, 1, 1), -Math.PI / 2, 0, 0.3), -2.6, 0.013, -1.3));
    this.addWarm('#ffc27a', 1.1, 6, 3.4, 3.5, -3.3);
    const lan = new THREE.Group();
    lan.add(at(box(0.2, 0.3, 0.2, ownMat('#ffe6b8', { emissive: '#ffc878', emissiveIntensity: 1.5 })), 0, 0, 0));
    lan.add(at(cone(0.2, 0.14, mat('#3a271e'), 4), 0, 0.22, 0), at(box(0.26, 0.04, 0.26, mat('#3a271e')), 0, -0.17, 0));
    lan.position.set(4.6, 3.3, ROOM.z0 + 0.3);
    noShadow(lan);
    r.add(lan);

    // Outside: snowy ridge and pines
    const out = new THREE.Group();
    const snow = mat('#eef3f8', { flat: true });
    const rock = mat('#7f8aa6', { flat: true });
    for (const [x, h, w] of [[-5.5, 5.2, 3.4], [-1.8, 6.4, 3.8], [2.2, 5.0, 3.2], [5.6, 5.8, 3.4]] as const) {
      out.add(at(cone(w, h, rock, 5), x, h / 2, -7.4));
      out.add(at(cone(w * 0.42, h * 0.42, snow, 5), x, h * 0.795, -7.4));
    }
    for (let i = 0; i < 9; i++) {
      const x = -6.6 + i * 1.6 + ((i * 37) % 10) * 0.05;
      const z = -5.2 - ((i * 53) % 10) * 0.12;
      const s = 0.8 + ((i * 29) % 10) * 0.05;
      const tr = new THREE.Group();
      tr.add(at(cyl(0.07, 0.09, 0.5, mat('#4a3528'), 6), 0, 0.25, 0));
      for (let k = 0; k < 3; k++) {
        tr.add(at(cone(0.62 - k * 0.15, 0.8, mat('#2f5a48', { flat: true }), 7), 0, 0.75 + k * 0.5, 0));
        tr.add(at(cone(0.5 - k * 0.13, 0.3, snow, 7), 0, 1.02 + k * 0.5, 0));
      }
      tr.scale.setScalar(s);
      tr.position.set(x, 0, z);
      out.add(tr);
    }
    for (let i = 0; i < 6; i++) out.add(at(scl(sphere(0.7, snow, 8, 6), 1.6, 0.35, 1), -6 + i * 2.4, 0.02, -5.0 - (i % 2) * 0.9));
    noShadow(out);
    r.add(out);

    // Snowfall
    const n = Math.round(380 * this.particleScale);
    const pos = new Float32Array(n * 3);
    const seed = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      pos.set([-7 + Math.random() * 14, Math.random() * 8.5, -7.6 + Math.random() * 3.1], i * 3);
      seed[i] = Math.random() * 10;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const pts = new THREE.Points(g, new THREE.PointsMaterial({ color: '#ffffff', size: 0.085, transparent: true, opacity: 0.9, depthWrite: false }));
    pts.frustumCulled = false;
    this.particles.push(pts);
    this.own.push(pts);
    r.add(pts);
    this.updaters.push((t, dt, reduced) => {
      if (reduced) return;
      const d = Math.min(dt, 0.05);
      for (let i = 0; i < n; i++) {
        pos[i * 3 + 1] -= (0.55 + (seed[i] % 1) * 0.5) * d;
        pos[i * 3] += Math.sin(t * 0.7 + seed[i]) * 0.25 * d;
        if (pos[i * 3 + 1] < 0) pos[i * 3 + 1] = 8.5;
      }
      g.attributes.position.needsUpdate = true;
    });
  }

  // ---------------------------------------------------------------- observatory

  private buildObservatory() {
    const r = this.root;
    const brass = mat('#caa45d', { metalness: 0.7, roughness: 0.35 });

    // Great telescope on a stepped dais by the left wall
    const tel = new THREE.Group();
    tel.add(at(cyl(1.25, 1.35, 0.18, mat('#3c416e'), 24), 0, 0.09, 0));
    tel.add(at(cyl(0.95, 1.05, 0.16, mat('#4a4f82'), 24), 0, 0.26, 0));
    tel.add(at(cyl(0.16, 0.24, 1.3, brass, 12), 0, 0.98, 0));
    tel.add(at(sphere(0.24, brass, 14, 10), 0, 1.68, 0));
    const tube = new THREE.Group();
    tube.add(rot(cyl(0.3, 0.22, 2.5, mat('#f1ead9'), 18), Math.PI / 2, 0, 0));
    tube.add(at(rot(cyl(0.33, 0.33, 0.2, brass, 18), Math.PI / 2, 0, 0), 0, 0, -1.25));
    tube.add(at(rot(cyl(0.24, 0.24, 0.16, brass, 18), Math.PI / 2, 0, 0), 0, 0, 0.6));
    tube.add(at(rot(cyl(0.1, 0.1, 0.4, brass, 10), Math.PI / 2, 0, 0), 0, 0, 1.4));
    tube.add(at(rot(cyl(0.06, 0.06, 0.8, brass, 8), Math.PI / 2, 0, 0), 0.3, 0.2, 0.3));
    tube.position.y = 1.78;
    tube.rotation.set(0.75, 0.55, 0);
    tel.add(tube);
    tel.position.set(-3.4, 0, -2.2);
    interactive(tel, 'sky', 'Telescope · your constellation');
    r.add(tel);

    // Orrery lamp
    const orr = new THREE.Group();
    orr.add(at(cyl(0.2, 0.26, 0.08, brass, 16), 0, 0.04, 0), at(cyl(0.02, 0.02, 0.9, brass, 6), 0, 0.5, 0));
    const sun = at(sphere(0.14, ownMat('#ffe2a0', { emissive: '#ffc04a', emissiveIntensity: 2 }), 14, 10), 0, 1.0, 0);
    sun.castShadow = false;
    orr.add(sun);
    const arms: THREE.Group[] = [];
    [['#9fc5c9', 0.34, 0.05], ['#e07a5f', 0.5, 0.065], ['#8d6fb0', 0.68, 0.045]].forEach(([c, rad, sz], i) => {
      const arm = new THREE.Group();
      arm.add(at(rot(torus(rad as number, 0.006, brass), Math.PI / 2, 0, 0), 0, 0, 0));
      arm.add(at(sphere(sz as number, mat(c as string), 10, 8), rad as number, 0, 0));
      arm.position.y = 1.0;
      arm.rotation.z = 0.08 * (i - 1);
      arms.push(arm);
      orr.add(arm);
    });
    orr.position.set(-4.2, 0, 2.9);
    r.add(orr);
    this.addWarm('#ffcf8a', 1.5, 6, -4.2, 1.3, 2.9);
    this.addWarm('#b9a6ff', 1.2, 9, 3.6, 3.6, -3.2);
    this.updaters.push((_t, dt, reduced) => {
      if (reduced) return;
      arms.forEach((a, i) => (a.rotation.y += dt * (0.5 - i * 0.13)));
    });

    // Star-dot inlay on the walls
    for (let i = 0; i < 40; i++) {
      const s = sphere(0.022, mat('#f5d08a', { emissive: '#f5d08a', emissiveIntensity: 1.2 }), 6, 5);
      s.castShadow = false;
      r.add(at(s, ROOM.x0 + 0.02, 1.3 + ((i * 0.618) % 1) * 2.7, -3.7 + ((i * 0.377) % 1) * 7.4));
    }

    // The sky: background stars all around, a moon, and clouds drifting below
    const n = Math.round(900 * this.particleScale);
    const pos = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      const u = Math.random() * Math.PI * 2;
      const v = Math.acos(Math.random() * 1.6 - 0.6);
      const R = 46 + Math.random() * 10;
      pos.set([Math.sin(v) * Math.cos(u) * R, Math.cos(v) * R, Math.sin(v) * Math.sin(u) * R], i * 3);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const stars = new THREE.Points(g, new THREE.PointsMaterial({ color: '#dfe6ff', size: 0.2, transparent: true, opacity: 0.85, depthWrite: false, sizeAttenuation: true }));
    stars.frustumCulled = false;
    this.own.push(stars);
    r.add(stars);

    const moon = sphere(2.2, new THREE.MeshBasicMaterial({ color: '#fff3d6' }), 24, 18);
    moon.castShadow = false;
    moon.position.set(-10, 12, -30);
    this.own.push(moon);
    r.add(moon);

    const clouds: THREE.Group[] = [];
    const cm = mat('#b9bfe6', { flat: true, emissive: '#3a3f7a', emissiveIntensity: 0.5 });
    for (let i = 0; i < 16; i++) {
      const c = new THREE.Group();
      for (let k = 0; k < 4; k++) c.add(at(scl(sphere(1.1 + (k % 2) * 0.5, cm, 8, 6), 1.5, 0.55, 1), k * 1.3 - 2, (k % 2) * 0.3, (k % 3) * 0.5));
      const a = (i / 16) * Math.PI * 2;
      const R = 13 + (i % 3) * 5;
      c.position.set(Math.cos(a) * R, -2.6 - (i % 4) * 0.9, Math.sin(a) * R);
      c.scale.setScalar(1 + (i % 3) * 0.4);
      noShadow(c);
      clouds.push(c);
      r.add(c);
    }
    this.updaters.push((_t, dt, reduced) => {
      if (reduced) return;
      for (const c of clouds) {
        c.position.x += dt * 0.25;
        if (c.position.x > 26) c.position.x = -26;
      }
      stars.rotation.y += dt * 0.004;
    });

    // Session stars: larger, golden, grouped above the back wall
    const sg = new THREE.BufferGeometry();
    sg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(400 * 3), 3));
    sg.setAttribute('color', new THREE.BufferAttribute(new Float32Array(400 * 3), 3));
    sg.setDrawRange(0, 0);
    this.growthPoints = new THREE.Points(sg, new THREE.PointsMaterial({ size: 0.62, vertexColors: true, transparent: true, opacity: 1, depthWrite: false, map: starSprite(), alphaTest: 0.01 }));
    this.growthPoints.frustumCulled = false;
    this.own.push(this.growthPoints);
    r.add(this.growthPoints);
    this.updaters.push((t) => {
      if (this.growthPoints) (this.growthPoints.material as THREE.PointsMaterial).size = 0.6 + Math.sin(t * 1.3) * 0.05;
    });
  }

  // ---------------------------------------------------------------- growth

  /** Reflect completed sessions in the room. Oldest first. */
  setGrowth(items: GrowthItem[]) {
    const dummy = new THREE.Object3D();
    const col = new THREE.Color();
    if (this.id === 'library' && this.growthMesh) {
      // The shelves start with some old, faded books; each session adds a bright one in the next free place.
      const perShelf = 50;
      const slots = 250;
      const place = (slot: number, i: number, hgt: number, c: THREE.Color) => {
        const row = Math.floor(slot / perShelf);
        const k = slot % perShelf;
        const lean = (slot * 7919) % 23 === 0 ? 0.16 : 0;
        dummy.position.set(0.3, 0.145 + row * 0.66 + (0.46 * hgt) / 2, -2.18 + k * 0.0875 + (k >= 25 ? 0.07 : 0));
        dummy.rotation.set(lean, 0, 0);
        dummy.scale.set(1, hgt, 0.85 + ((slot * 31) % 5) * 0.06);
        dummy.updateMatrix();
        this.growthMesh!.setMatrixAt(i, dummy.matrix);
        this.growthMesh!.setColorAt(i, c);
      };
      const old = ['#5d4a3c', '#4c5a50', '#6a5546', '#4a4f63', '#70604a', '#5a4450'];
      const free: number[] = [];
      let n = 0;
      for (let slot = 0; slot < slots; slot++) {
        if ((slot * 2654435761) % 100 < 34) place(slot, n++, 0.7 + ((slot * 17) % 9) * 0.04, col.set(old[slot % old.length]));
        else free.push(slot);
      }
      // Fill from the middle shelves outwards so the first books land at eye level.
      const order = [2, 1, 3, 0, 4];
      free.sort((x, y) => order.indexOf(Math.floor(x / perShelf)) - order.indexOf(Math.floor(y / perShelf)) || x - y);
      const shown = items.slice(-free.length);
      shown.forEach((it, i) => {
        place(free[i], n++, 0.78 + Math.min(1, it.minutes / 60) * 0.36, col.set(it.color).offsetHSL(0, 0.05, ((i * 13) % 7) * 0.012));
      });
      this.growthMesh.count = n;
    } else if (this.id === 'cabin' && this.growthMesh) {
      const shown = items.slice(-90);
      const perRow = 10;
      shown.forEach((_it, i) => {
        let row = 0;
        let left = i;
        let cap = perRow;
        while (left >= cap && cap > 1) {
          left -= cap;
          row++;
          cap = perRow - (row % 2);
        }
        dummy.position.set(((i * 17) % 5) * 0.012, 0.15 + row * 0.175, 0.05 + left * 0.215 + (row % 2) * 0.1);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        this.growthMesh!.setMatrixAt(i, dummy.matrix);
        this.growthMesh!.setColorAt(i, col.set('#8a5a3c').offsetHSL(0, 0, ((i * 13) % 7) * 0.02 - 0.06));
      });
      this.growthMesh.count = shown.length;
    } else if (this.growthPoints) {
      const shown = items.slice(-400);
      const pos = this.growthPoints.geometry.attributes.position as THREE.BufferAttribute;
      const cols = this.growthPoints.geometry.attributes.color as THREE.BufferAttribute;
      shown.forEach((it, i) => {
        // A slow golden-angle spiral rising behind the back wall.
        const a = i * 2.399963;
        const rad = 1.2 + Math.sqrt(i + 1) * 0.72;
        pos.setXYZ(i, -1.2 + Math.cos(a) * rad * 1.25, 9.2 + Math.sin(a) * rad * 0.62, -19 - (i % 5) * 0.4);
        col.set(it.color).lerp(new THREE.Color('#ffe6a8'), 0.55);
        cols.setXYZ(i, col.r, col.g, col.b);
      });
      pos.needsUpdate = true;
      cols.needsUpdate = true;
      this.growthPoints.geometry.setDrawRange(0, shown.length);
    }
    if (this.growthMesh) {
      this.growthMesh.instanceMatrix.needsUpdate = true;
      if (this.growthMesh.instanceColor) this.growthMesh.instanceColor.needsUpdate = true;
    }
  }

  // ---------------------------------------------------------------- frame

  update(t: number, dt: number, reduced: boolean) {
    const now = new Date();
    const m = now.getMinutes() + now.getSeconds() / 60;
    this.minHand.rotation.z = -(m / 60) * Math.PI * 2;
    this.hourHand.rotation.z = -(((now.getHours() % 12) + m / 60) / 12) * Math.PI * 2;
    for (let i = 0; i < this.candleFlames.length; i++) {
      const f = this.candleFlames[i];
      f.scale.y = 1.9 * (1 + (reduced ? 0 : Math.sin(t * 10 + i * 1.7) * 0.1));
    }
    if (this.info?.capsuleReady) this.jarGlow.emissiveIntensity = 1.4 + Math.sin(t * 2.2) * 0.6;
    for (const u of this.updaters) u(t, dt, reduced);
    this.nook?.update(t);
  }

  dispose() {
    this.skyTex?.dispose();
    for (const o of this.own) {
      const me = o as THREE.Mesh;
      me.geometry?.dispose();
      const mm = me.material as THREE.Material | THREE.Material[] | undefined;
      const arr = Array.isArray(mm) ? mm : mm ? [mm] : [];
      for (const x of arr) {
        (x as THREE.MeshStandardMaterial).map?.dispose();
        x.dispose();
      }
    }
    if (this.ring) this.ring.geometry.dispose();
    this.root.clear();
  }
}

let _star: THREE.Texture | null = null;
function starSprite(): THREE.Texture {
  if (_star) return _star;
  _star = canvasTexture(64, 64, (c) => {
    const g = c.createRadialGradient(32, 32, 0, 32, 32, 32);
    g.addColorStop(0, 'rgba(255,255,255,1)');
    g.addColorStop(0.18, 'rgba(255,240,200,0.95)');
    g.addColorStop(0.45, 'rgba(255,210,130,0.25)');
    g.addColorStop(1, 'rgba(255,210,130,0)');
    c.fillStyle = g;
    c.fillRect(0, 0, 64, 64);
  });
  return _star;
}

export { group, plane };
