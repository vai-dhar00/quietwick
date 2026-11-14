// The "wick-folk": Quietwick's original round-headed characters, plus companions.
// Everything is built from primitives; there are no imported models.

import * as THREE from 'three';
import type { AvatarConfig, WorkKind } from '../core/types';
import { at, box, capsule, cone, cyl, dome, group, mat, ownMat, rot, scl, shade, sphere, torus } from './kit';

export type Pose = 'idle' | 'focus' | 'break' | 'paused' | 'rest';

const SEAT_Y = 0.56;

export class Avatar {
  root = new THREE.Group();
  private body = new THREE.Group();
  private head = new THREE.Group();
  private armL = new THREE.Group();
  private armR = new THREE.Group();
  private eyes: THREE.Mesh[] = [];
  private prop = new THREE.Group();
  private pose: Pose = 'idle';
  private kind: WorkKind = 'study';
  private celebrateUntil = 0;
  private waveUntil = 0;
  private blinkAt = 2;
  private seed = Math.random() * 10;
  private ghost: boolean;

  constructor(cfg: AvatarConfig, opts: { ghost?: boolean } = {}) {
    this.ghost = !!opts.ghost;
    this.root.add(this.body);
    this.build(cfg);
  }

  setConfig(cfg: AvatarConfig) {
    this.body.clear();
    this.head = new THREE.Group();
    this.armL = new THREE.Group();
    this.armR = new THREE.Group();
    this.eyes = [];
    this.build(cfg);
  }

  setPose(p: Pose) {
    this.pose = p;
  }

  setKind(k: WorkKind) {
    if (k === this.kind) return;
    this.kind = k;
    this.buildProp();
  }

  celebrate(now: number) {
    this.celebrateUntil = now + 2.6;
  }

  wave(now: number) {
    this.waveUntil = now + 1.8;
  }

  private m(color: string) {
    return this.ghost ? mat(shade(color, 0.25), { opacity: 0.42, emissive: '#bfd8ff', emissiveIntensity: 0.25 }) : mat(color);
  }

  private build(cfg: AvatarConfig) {
    const skin = this.m(cfg.skin);
    const cloth = this.m(cfg.outfitColor);
    const clothDark = this.m(shade(cfg.outfitColor, -0.14));
    const pants = this.m('#3b3550');
    const hairM = this.m(cfg.hairColor);
    const b = this.body;

    // Legs: thighs forward on the seat, shins down.
    for (const sx of [-1, 1]) {
      b.add(at(rot(capsule(0.1, 0.26, pants), Math.PI / 2, 0, 0), sx * 0.13, SEAT_Y + 0.1, 0.2));
      b.add(at(capsule(0.09, 0.26, pants), sx * 0.13, SEAT_Y - 0.14, 0.4));
      b.add(at(scl(sphere(0.11, this.m('#f1e7d6')), 1, 0.7, 1.35), sx * 0.13, SEAT_Y - 0.36, 0.45));
    }

    // Torso
    const torso = at(cyl(0.24, 0.3, 0.52, cloth, 18), 0, SEAT_Y + 0.36, 0);
    b.add(torso);
    b.add(at(scl(sphere(0.25, cloth), 1, 0.6, 1), 0, SEAT_Y + 0.61, 0));

    const sleeveSkin = cfg.outfit === 'outfit-tee' || cfg.outfit === 'outfit-overalls';
    switch (cfg.outfit) {
      case 'outfit-sweater':
        b.add(at(rot(torus(0.15, 0.05, clothDark), Math.PI / 2, 0, 0), 0, SEAT_Y + 0.66, 0));
        b.add(at(cyl(0.305, 0.31, 0.07, clothDark, 18), 0, SEAT_Y + 0.13, 0));
        break;
      case 'outfit-hoodie':
        b.add(at(scl(sphere(0.2, clothDark), 1.1, 0.75, 0.8), 0, SEAT_Y + 0.66, -0.17));
        b.add(at(box(0.26, 0.12, 0.04, clothDark), 0, SEAT_Y + 0.26, 0.275));
        for (const sx of [-1, 1]) b.add(at(cyl(0.012, 0.012, 0.16, this.m('#f4f1de'), 6), sx * 0.06, SEAT_Y + 0.52, 0.25));
        break;
      case 'outfit-overalls': {
        const denim = this.m('#4f6d94');
        b.add(at(box(0.3, 0.26, 0.05, denim), 0, SEAT_Y + 0.36, 0.25));
        for (const sx of [-1, 1]) b.add(at(rot(box(0.06, 0.34, 0.04, denim), -0.2, 0, 0), sx * 0.12, SEAT_Y + 0.56, 0.2));
        b.add(at(cyl(0.305, 0.31, 0.2, denim, 18), 0, SEAT_Y + 0.16, 0));
        break;
      }
      case 'outfit-cardigan':
        b.add(at(box(0.09, 0.46, 0.03, this.m('#f4f1de')), 0, SEAT_Y + 0.38, 0.262));
        for (let i = 0; i < 3; i++) b.add(at(sphere(0.02, this.m('#3b3550'), 8, 6), 0.07, SEAT_Y + 0.5 - i * 0.13, 0.275));
        b.add(at(rot(torus(0.16, 0.04, clothDark, Math.PI), Math.PI / 2, 0, Math.PI), 0, SEAT_Y + 0.66, 0.02));
        break;
      case 'outfit-scarf': {
        const sc = this.m('#c8553d');
        b.add(at(rot(torus(0.17, 0.07, sc), Math.PI / 2, 0, 0), 0, SEAT_Y + 0.67, 0.01));
        b.add(at(rot(box(0.11, 0.3, 0.05, sc), 0.12, 0, 0.1), 0.1, SEAT_Y + 0.5, 0.25));
        b.add(at(cyl(0.31, 0.33, 0.12, clothDark, 18), 0, SEAT_Y + 0.14, 0));
        break;
      }
      case 'outfit-tee':
      default:
        b.add(at(rot(torus(0.13, 0.03, clothDark), Math.PI / 2, 0, 0), 0, SEAT_Y + 0.67, 0));
        break;
    }

    // Arms: pivot at the shoulder so poses are simple rotations.
    const mkArm = (g: THREE.Group, sx: number) => {
      g.position.set(sx * 0.29, SEAT_Y + 0.56, 0.02);
      g.add(at(capsule(0.075, 0.2, cloth), 0, -0.14, 0));
      g.add(at(capsule(0.068, 0.16, sleeveSkin ? skin : cloth), 0, -0.36, 0));
      g.add(at(sphere(0.085, skin, 12, 10), 0, -0.5, 0));
      b.add(g);
    };
    mkArm(this.armL, -1);
    mkArm(this.armR, 1);

    // Head
    const h = this.head;
    h.position.set(0, SEAT_Y + 1.02, 0.02);
    h.add(scl(sphere(0.36, skin, 26, 20), 1, 0.94, 0.95));
    for (const sx of [-1, 1]) h.add(at(scl(sphere(0.07, skin, 10, 8), 0.6, 1, 1), sx * 0.355, -0.02, 0));
    const eyeM = this.ghost ? mat('#3a4a66', { opacity: 0.6 }) : mat('#2a2130', { roughness: 0.3 });
    for (const sx of [-1, 1]) {
      const e = at(scl(sphere(0.048, eyeM, 12, 10), 1, 1.25, 0.6), sx * 0.135, 0.0, 0.318);
      this.eyes.push(e);
      h.add(e);
      if (!this.ghost) {
        h.add(at(sphere(0.014, mat('#ffffff', { emissive: '#ffffff', emissiveIntensity: 0.6 }), 6, 6), sx * 0.135 + 0.016, 0.022, 0.345));
        h.add(at(scl(sphere(0.06, mat('#f29a8e', { opacity: 0.55 }), 10, 8), 1, 0.6, 0.3), sx * 0.215, -0.085, 0.265));
      }
    }
    h.add(at(scl(sphere(0.03, mat('#8a4b45'), 8, 6), 1.3, 0.55, 0.5), 0, -0.115, 0.325));
    this.buildHair(h, cfg, hairM);
    this.buildHat(h, cfg);
    this.buildGlasses(h, cfg);
    b.add(h);

    b.add(this.prop);
    this.buildProp();
    b.traverse((o) => {
      const me = o as THREE.Mesh;
      if (me.isMesh) me.castShadow = !this.ghost;
    });
  }

  private buildHair(h: THREE.Group, cfg: AvatarConfig, hm: THREE.Material) {
    const cap = (len = 0.56) => {
      const c = dome(0.385, hm, Math.PI * len);
      c.rotation.x = -0.42;
      c.position.y = 0.01;
      return c;
    };
    switch (cfg.hair) {
      case 'hair-short':
        h.add(cap(0.5));
        h.add(at(scl(sphere(0.12, hm), 1.6, 0.6, 0.8), 0.1, 0.27, 0.22));
        break;
      case 'hair-bun':
        h.add(cap(0.55));
        h.add(at(sphere(0.16, hm), 0, 0.42, -0.1));
        h.add(at(rot(torus(0.09, 0.02, mat('#f2cc8f')), Math.PI / 2, 0, 0), 0, 0.32, -0.09));
        break;
      case 'hair-spiky':
        h.add(cap(0.52));
        for (let i = 0; i < 9; i++) {
          const a = (i / 9) * Math.PI * 2;
          const r = 0.2 + (i % 2) * 0.06;
          const sp = cone(0.11, 0.3, hm, 6);
          sp.position.set(Math.cos(a) * r, 0.3 + (i % 3) * 0.03, Math.sin(a) * r - 0.06);
          sp.rotation.set(Math.sin(a) * 0.7 - 0.3, 0, -Math.cos(a) * 0.7);
          h.add(sp);
        }
        h.add(at(rot(cone(0.1, 0.26, hm, 6), 0.9, 0, 0.3), -0.08, 0.24, 0.27));
        break;
      case 'hair-long':
        h.add(cap(0.58));
        h.add(at(scl(sphere(0.3, hm), 1.12, 1.5, 0.6), 0, -0.25, -0.2));
        for (const sx of [-1, 1]) h.add(at(scl(sphere(0.12, hm), 0.7, 1.9, 0.9), sx * 0.33, -0.2, 0.02));
        break;
      case 'hair-puffs':
        h.add(cap(0.5));
        for (const sx of [-1, 1]) h.add(at(sphere(0.19, hm), sx * 0.36, 0.26, -0.04));
        break;
      case 'hair-curly':
        h.add(cap(0.5));
        for (let i = 0; i < 14; i++) {
          const a = (i / 14) * Math.PI * 2;
          const ring = i % 2;
          h.add(at(sphere(0.13, hm, 10, 8), Math.cos(a) * (0.3 - ring * 0.1), 0.2 + ring * 0.16, Math.sin(a) * (0.3 - ring * 0.1) - 0.05));
        }
        h.add(at(sphere(0.14, hm, 10, 8), 0, 0.4, -0.02));
        break;
      case 'hair-soft':
      default:
        h.add(cap(0.6));
        for (const sx of [-1, 1]) h.add(at(scl(sphere(0.13, hm), 0.8, 1.5, 1), sx * 0.33, -0.08, 0.04));
        h.add(at(scl(sphere(0.14, hm), 1.5, 0.55, 0.7), -0.06, 0.25, 0.25));
        break;
    }
  }

  private buildHat(h: THREE.Group, cfg: AvatarConfig) {
    switch (cfg.hat) {
      case 'hat-beanie': {
        const c = mat('#e07a5f');
        const d = dome(0.4, c, Math.PI * 0.42);
        d.rotation.x = -0.25;
        h.add(at(d, 0, 0.03, 0));
        h.add(at(rot(torus(0.375, 0.05, mat('#f2cc8f')), Math.PI / 2 - 0.25, 0, 0), 0, 0.14, 0.02));
        h.add(at(sphere(0.09, mat('#f4f1de')), 0, 0.44, -0.1));
        break;
      }
      case 'hat-headphones': {
        const c = mat('#f4f1de');
        h.add(rot(torus(0.39, 0.03, c, Math.PI), 0, 0, 0));
        for (const sx of [-1, 1]) {
          h.add(at(rot(cyl(0.12, 0.12, 0.09, mat('#3b3550'), 14), 0, 0, Math.PI / 2), sx * 0.39, -0.02, 0));
          h.add(at(rot(cyl(0.085, 0.085, 0.1, mat('#f5a94e', { emissive: '#f5a94e', emissiveIntensity: 0.3 }), 14), 0, 0, Math.PI / 2), sx * 0.4, -0.02, 0));
        }
        break;
      }
      case 'hat-beret': {
        const c = mat('#8d6fb0');
        h.add(at(rot(scl(sphere(0.34, c), 1.1, 0.35, 1.05), 0.1, 0, -0.28), 0.07, 0.33, -0.02));
        h.add(at(cyl(0.015, 0.015, 0.07, c, 6), 0.09, 0.46, -0.02));
        break;
      }
      case 'hat-wizard': {
        const c = mat('#3d405b');
        h.add(at(rot(cyl(0.52, 0.52, 0.03, c, 22), -0.18, 0, 0), 0, 0.24, -0.03));
        h.add(at(rot(cone(0.3, 0.62, c, 16), -0.3, 0, 0.12), 0.02, 0.54, -0.13));
        h.add(at(sphere(0.045, mat('#f5d08a', { emissive: '#f5d08a', emissiveIntensity: 1.4 }), 8, 6), 0.02, 0.5, 0.13));
        h.add(at(rot(torus(0.3, 0.025, mat('#caa45d')), Math.PI / 2 - 0.18, 0, 0), 0, 0.27, -0.03));
        break;
      }
      case 'hat-flower': {
        const cols = ['#d98fa6', '#f2cc8f', '#f4f1de', '#e07a5f'];
        for (let i = 0; i < 10; i++) {
          const a = (i / 10) * Math.PI * 2;
          h.add(at(sphere(0.06, mat(cols[i % cols.length]), 8, 6), Math.cos(a) * 0.34, 0.2 + Math.sin(a) * 0.05, Math.sin(a) * 0.33 - 0.03));
        }
        break;
      }
    }
  }

  private buildGlasses(h: THREE.Group, cfg: AvatarConfig) {
    if (cfg.glasses === 'glasses-none') return;
    const round = cfg.glasses === 'glasses-round';
    const c = mat(round ? '#caa45d' : '#2b2230', { metalness: round ? 0.6 : 0, roughness: 0.4 });
    for (const sx of [-1, 1]) {
      const ring = round ? torus(0.085, 0.012, c) : torus(0.092, 0.016, c, Math.PI * 2, 4);
      if (!round) ring.rotation.z = Math.PI / 4;
      h.add(at(ring, sx * 0.135, 0.0, 0.335));
    }
    h.add(at(box(0.09, 0.014, 0.014, c), 0, 0.01, 0.345));
  }

  private buildProp() {
    this.prop.clear();
    const p = this.prop;
    p.position.set(0, 0.87, 0.55);
    const paper = mat('#f6efe0');
    switch (this.kind) {
      case 'code': {
        p.add(at(box(0.5, 0.025, 0.34, mat('#c9c5d3', { metalness: 0.4, roughness: 0.5 })), 0, 0.012, 0.02));
        const scr = at(rot(box(0.5, 0.32, 0.02, mat('#2a2438')), 0.28, 0, 0), 0, 0.17, 0.22);
        p.add(scr);
        p.add(at(rot(box(0.44, 0.26, 0.005, mat('#a8d8e8', { emissive: '#8ecbe0', emissiveIntensity: 0.9 })), 0.28, 0, 0), 0, 0.172, 0.207));
        break;
      }
      case 'read': {
        for (const sx of [-1, 1]) p.add(at(rot(box(0.22, 0.02, 0.3, paper), 0, 0, sx * -0.22), sx * 0.11, 0.05, 0));
        p.add(at(box(0.46, 0.015, 0.31, mat('#7c5a8a')), 0, 0.012, 0));
        break;
      }
      case 'write': {
        p.add(at(rot(box(0.3, 0.008, 0.4, paper), 0, 0.15, 0), 0, 0.006, 0));
        p.add(at(rot(box(0.3, 0.008, 0.4, paper), 0, -0.2, 0), 0.26, 0.004, 0.05));
        break;
      }
      case 'study':
      default: {
        p.add(at(box(0.46, 0.02, 0.32, mat('#5b7fa6')), 0, 0.01, 0));
        for (const sx of [-1, 1]) p.add(at(box(0.21, 0.012, 0.29, paper), sx * 0.11, 0.026, 0));
        for (let i = 0; i < 4; i++) p.add(at(box(0.15, 0.002, 0.008, mat('#b9b2a3')), 0.11, 0.034, -0.09 + i * 0.05));
        break;
      }
    }
  }

  update(t: number, dt: number, reduced = false) {
    const k = reduced ? 0.25 : 1;
    const s = this.seed;
    const breathe = Math.sin(t * 1.6 + s) * 0.012 * k;
    this.body.position.y = breathe;
    let headX = 0;
    let headY = 0;
    let headZ = 0;
    let lean = 0;
    let lx = -1.02;
    let rx = -1.02;
    let lz = 0.22;
    let rz = -0.22;

    switch (this.pose) {
      case 'focus':
        lean = 0.1;
        headX = 0.3 + Math.sin(t * 0.5 + s) * 0.03 * k;
        headY = Math.sin(t * 0.23 + s) * 0.06 * k;
        // writing / typing hand
        if (this.kind === 'code') {
          lx = -1.0 + Math.sin(t * 9 + s) * 0.03 * k;
          rx = -1.0 + Math.cos(t * 8 + s) * 0.03 * k;
        } else if (this.kind === 'read') {
          lx = -0.95;
          rx = -0.95;
          lz = 0.32;
          rz = -0.32;
        } else {
          rx = -1.0 + Math.sin(t * 6 + s) * 0.035 * k;
          rz = -0.3 + Math.sin(t * 3.1 + s) * 0.08 * k;
        }
        break;
      case 'break': {
        const st = (Math.sin(t * 0.35 + s) + 1) / 2;
        const up = Math.max(0, st - 0.7) / 0.3;
        lean = -0.16;
        headX = -0.2 - up * 0.15;
        headY = Math.sin(t * 0.3) * 0.25 * k;
        lx = -0.7 - up * 2.2;
        rx = -0.7 - up * 2.2;
        lz = 0.3 + up * 0.25;
        rz = -0.3 - up * 0.25;
        break;
      }
      case 'rest':
        // Done for the day: leaning back, hands in the lap, looking at nothing in particular.
        lean = -0.2;
        headX = -0.14 + Math.sin(t * 0.25 + s) * 0.02 * k;
        headZ = 0.1;
        headY = -0.3;
        lx = -0.5;
        rx = -0.5;
        lz = 0.1;
        rz = -0.1;
        break;
      case 'paused':
        headZ = 0.14;
        headY = 0.5;
        headX = -0.05;
        break;
      case 'idle':
      default:
        headY = Math.sin(t * 0.4 + s) * 0.35 * k;
        headX = Math.sin(t * 0.27 + s) * 0.06 * k;
        headZ = Math.sin(t * 0.33 + s) * 0.04 * k;
        break;
    }

    if (t < this.celebrateUntil) {
      const p = 1 - (this.celebrateUntil - t) / 2.6;
      const bounce = Math.abs(Math.sin(p * Math.PI * 5)) * 0.1 * (1 - p);
      this.body.position.y += bounce;
      lx = -2.9;
      rx = -2.9;
      lz = 0.45 + Math.sin(t * 14) * 0.15;
      rz = -0.45 - Math.sin(t * 14) * 0.15;
      headX = -0.25;
      lean = -0.05;
    } else if (t < this.waveUntil) {
      rx = -2.7;
      rz = -0.5 + Math.sin(t * 12) * 0.35;
      headZ = -0.1;
    }

    const a = Math.min(1, dt * 6);
    this.body.rotation.x += (lean - this.body.rotation.x) * a;
    this.head.rotation.x += (headX - this.head.rotation.x) * a;
    this.head.rotation.y += (headY - this.head.rotation.y) * a;
    this.head.rotation.z += (headZ - this.head.rotation.z) * a;
    this.armL.rotation.x += (lx - this.armL.rotation.x) * a;
    this.armR.rotation.x += (rx - this.armR.rotation.x) * a;
    this.armL.rotation.z += (lz - this.armL.rotation.z) * a;
    this.armR.rotation.z += (rz - this.armR.rotation.z) * a;

    // Blink
    if (t > this.blinkAt) {
      const ph = (t - this.blinkAt) / 0.14;
      const sy = ph < 1 ? Math.max(0.1, Math.abs(1 - ph * 2)) * 1.25 : 1.25;
      for (const e of this.eyes) e.scale.y = sy;
      if (ph >= 1) this.blinkAt = t + 2.5 + Math.random() * 3.5;
    }
  }
}

export function buildChair(color = '#8a5a3c'): THREE.Group {
  const g = new THREE.Group();
  const wood = mat(color);
  g.add(at(cyl(0.34, 0.34, 0.07, wood, 20), 0, SEAT_Y - 0.035, 0));
  g.add(at(cyl(0.3, 0.3, 0.05, mat('#d9a99a'), 20), 0, SEAT_Y + 0.02, 0));
  for (const [x, z] of [[-0.24, -0.24], [0.24, -0.24], [-0.24, 0.24], [0.24, 0.24]] as const) {
    g.add(at(cyl(0.035, 0.03, SEAT_Y - 0.06, wood, 8), x, (SEAT_Y - 0.06) / 2, z));
  }
  for (const sx of [-1, 1]) g.add(at(cyl(0.03, 0.03, 0.62, wood, 8), sx * 0.26, SEAT_Y + 0.3, -0.3));
  g.add(at(box(0.6, 0.22, 0.05, wood), 0, SEAT_Y + 0.52, -0.3));
  return g;
}

// ------------------------------------------------------------------ companions

export type CompanionMood = 'awake' | 'asleep';

export class Companion {
  root = new THREE.Group();
  private bodyG = new THREE.Group();
  private headG = new THREE.Group();
  private tail: THREE.Object3D | null = null;
  private eyes: THREE.Mesh[] = [];
  private glow: THREE.MeshStandardMaterial | null = null;
  private mood: CompanionMood = 'awake';
  private hopUntil = 0;
  private sleepAmt = 0;
  private zzz: THREE.Sprite | null = null;
  private kind: string;

  constructor(kind: string, acc: string) {
    this.kind = kind;
    this.root.add(this.bodyG);
    this.build(acc);
  }

  setMood(m: CompanionMood) {
    this.mood = m;
  }

  hop(now: number) {
    this.hopUntil = now + 1.8;
  }

  private build(acc: string) {
    const b = this.bodyG;
    const h = this.headG;
    const eyeM = mat('#2a2130', { roughness: 0.3 });
    const addEyes = (x: number, y: number, z: number, r = 0.03) => {
      for (const sx of [-1, 1]) {
        const e = at(scl(sphere(r, eyeM, 10, 8), 1, 1.2, 0.6), sx * x, y, z);
        this.eyes.push(e);
        h.add(e);
      }
    };
    let neckY = 0.3;
    let headTop = 0.5;

    if (this.kind === 'comp-fox' || this.kind === 'comp-cat') {
      const fox = this.kind === 'comp-fox';
      const fur = mat(fox ? '#e07a45' : '#e9b872');
      const light = mat(fox ? '#fbf1e2' : '#f7e3bd');
      b.add(at(scl(sphere(0.24, fur), 1, 0.95, 1.25), 0, 0.22, -0.05));
      b.add(at(scl(sphere(0.15, light), 1, 1, 0.6), 0, 0.2, 0.2));
      for (const sx of [-1, 1]) b.add(at(scl(sphere(0.07, light, 10, 8), 1, 0.7, 1.3), sx * 0.11, 0.05, 0.22));
      h.position.set(0, 0.47, 0.14);
      h.add(scl(sphere(0.2, fur), 1.08, 0.92, 0.95));
      for (const sx of [-1, 1]) {
        const ear = cone(fox ? 0.085 : 0.075, fox ? 0.2 : 0.14, fur, 4);
        h.add(at(rot(ear, 0, 0.4, sx * -0.25), sx * 0.12, fox ? 0.22 : 0.19, -0.02));
        h.add(at(rot(cone(0.045, 0.1, mat(fox ? '#3b2a2a' : '#f2a7a0'), 4), 0, 0.4, sx * -0.25), sx * 0.12, fox ? 0.21 : 0.18, 0.012));
      }
      if (fox) {
        h.add(at(rot(scl(cone(0.09, 0.16, light, 10), 1, 1, 0.8), Math.PI / 2, 0, 0), 0, -0.04, 0.2));
        h.add(at(sphere(0.026, eyeM, 8, 6), 0, -0.035, 0.285));
      } else {
        h.add(at(scl(sphere(0.07, light, 10, 8), 1.3, 0.8, 0.7), 0, -0.05, 0.16));
        h.add(at(sphere(0.018, mat('#e58f8a'), 6, 6), 0, -0.03, 0.2));
      }
      addEyes(0.075, 0.03, 0.17);
      const tail = new THREE.Group();
      const segs = fox ? 5 : 6;
      for (let i = 0; i < segs; i++) {
        const r = fox ? 0.07 + Math.sin((i / segs) * Math.PI) * 0.06 : 0.045;
        const m = fox && i >= segs - 2 ? light : fur;
        tail.add(at(sphere(r, m, 10, 8), 0, i * 0.075, -i * 0.03));
      }
      tail.position.set(0.05, 0.12, -0.32);
      tail.rotation.x = -0.5;
      this.tail = tail;
      b.add(tail);
      neckY = 0.36;
      headTop = 0.68;
    } else if (this.kind === 'comp-owl') {
      const fe = mat('#b39a7c');
      const light = mat('#efe2c9');
      b.add(at(scl(sphere(0.23, fe), 1, 1.25, 0.95), 0, 0.28, 0));
      b.add(at(scl(sphere(0.17, light), 1, 1.2, 0.5), 0, 0.24, 0.14));
      for (const sx of [-1, 1]) b.add(at(rot(scl(sphere(0.13, mat('#8f7860')), 0.45, 1.3, 0.9), 0, 0, sx * 0.2), sx * 0.21, 0.27, -0.02));
      for (const sx of [-1, 1]) b.add(at(scl(sphere(0.05, mat('#e2a64a'), 8, 6), 1, 0.5, 1.5), sx * 0.08, 0.02, 0.1));
      h.position.set(0, 0.56, 0.02);
      h.add(scl(sphere(0.21, fe), 1.1, 0.9, 0.95));
      for (const sx of [-1, 1]) {
        h.add(at(scl(sphere(0.085, light, 12, 10), 1, 1, 0.4), sx * 0.09, 0.02, 0.165));
        h.add(at(rot(cone(0.05, 0.12, fe, 4), 0, 0, sx * -0.5), sx * 0.15, 0.19, 0));
      }
      h.add(at(rot(cone(0.035, 0.08, mat('#e2a64a'), 6), Math.PI / 2 + 0.5, 0, 0), 0, -0.03, 0.2));
      addEyes(0.09, 0.02, 0.2, 0.04);
      neckY = 0.44;
      headTop = 0.76;
    } else {
      // Tock the robot: a small lantern on legs.
      const shell = mat('#9fc5c9', { metalness: 0.35, roughness: 0.5 });
      const dark = mat('#3b3550');
      b.add(at(cyl(0.2, 0.22, 0.3, shell, 14), 0, 0.26, 0));
      this.glow = ownMat('#ffd9a0', { emissive: '#f5a94e', emissiveIntensity: 1.2 });
      b.add(at(box(0.2, 0.14, 0.02, this.glow), 0, 0.27, 0.205));
      for (const sx of [-1, 1]) {
        b.add(at(cyl(0.04, 0.04, 0.12, dark, 8), sx * 0.1, 0.06, 0));
        b.add(at(scl(sphere(0.06, dark, 8, 6), 1, 0.5, 1.4), sx * 0.1, 0.02, 0.03));
        b.add(at(capsule(0.03, 0.14, dark), sx * 0.25, 0.25, 0));
      }
      h.position.set(0, 0.52, 0);
      h.add(dome(0.2, shell));
      h.add(at(cyl(0.2, 0.2, 0.04, dark, 14), 0, -0.01, 0));
      h.add(at(cyl(0.01, 0.01, 0.14, dark, 6), 0, 0.26, 0));
      h.add(at(sphere(0.035, this.glow, 8, 6), 0, 0.34, 0));
      for (const sx of [-1, 1]) {
        const e = at(scl(sphere(0.035, mat('#fff3d6', { emissive: '#ffe2a8', emissiveIntensity: 1.6 }), 10, 8), 1, 1, 0.5), sx * 0.08, 0.07, 0.17);
        this.eyes.push(e);
        h.add(e);
      }
      neckY = 0.42;
      headTop = 0.72;
    }
    b.add(h);

    if (acc === 'acc-scarf') {
      b.add(at(rot(torus(0.14, 0.045, mat('#c8553d')), Math.PI / 2, 0, 0), 0, neckY, 0.06));
      b.add(at(rot(box(0.07, 0.16, 0.03, mat('#c8553d')), 0.2, 0, 0.15), 0.09, neckY - 0.09, 0.19));
    } else if (acc === 'acc-bow') {
      for (const sx of [-1, 1]) b.add(at(rot(cone(0.05, 0.1, mat('#d98fa6'), 8), 0, 0, sx * Math.PI / 2), sx * 0.05, neckY, 0.22));
      b.add(at(sphere(0.03, mat('#c56f8c'), 8, 6), 0, neckY, 0.23));
    } else if (acc === 'acc-cap') {
      const cap = new THREE.Group();
      cap.add(rot(cone(0.13, 0.26, mat('#5b7fa6'), 12), 0, 0, -0.5));
      cap.add(at(sphere(0.045, mat('#f4f1de'), 8, 6), 0.12, 0.08, 0));
      cap.position.set(0.02, headTop - neckY + 0.02 - (h.position.y - neckY), 0);
      h.add(cap);
    }

    // "z z z" shown only while asleep
    const cv = document.createElement('canvas');
    cv.width = 128;
    cv.height = 128;
    const ctx = cv.getContext('2d')!;
    ctx.fillStyle = 'rgba(255,244,220,0.95)';
    ctx.font = 'bold 44px sans-serif';
    ctx.fillText('z', 20, 110);
    ctx.font = 'bold 34px sans-serif';
    ctx.fillText('z', 58, 72);
    ctx.font = 'bold 24px sans-serif';
    ctx.fillText('z', 88, 40);
    const tex = new THREE.CanvasTexture(cv);
    tex.colorSpace = THREE.SRGBColorSpace;
    this.zzz = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, opacity: 0, depthWrite: false }));
    this.zzz.scale.set(0.42, 0.42, 1);
    this.zzz.position.set(0.25, headTop + 0.18, 0.1);
    this.root.add(this.zzz);

    b.traverse((o) => {
      if ((o as THREE.Mesh).isMesh) o.castShadow = true;
    });
  }

  update(t: number, dt: number, reduced = false) {
    const k = reduced ? 0.2 : 1;
    const target = this.mood === 'asleep' ? 1 : 0;
    this.sleepAmt += (target - this.sleepAmt) * Math.min(1, dt * 1.5);
    const sl = this.sleepAmt;
    const breathe = 1 + Math.sin(t * (1.8 - sl * 0.9)) * 0.025 * k;
    this.bodyG.scale.set(1 + sl * 0.06, breathe * (1 - sl * 0.14), 1 + sl * 0.06);
    this.headG.rotation.x = sl * 0.55 + Math.sin(t * 0.6) * 0.04 * (1 - sl) * k;
    this.headG.rotation.z = sl * 0.25 + Math.sin(t * 0.45) * 0.08 * (1 - sl) * k;
    this.headG.rotation.y = Math.sin(t * 0.31) * 0.3 * (1 - sl) * k;
    const eyeY = sl > 0.5 ? 0.12 : 1.2;
    for (const e of this.eyes) e.scale.y += (eyeY - e.scale.y) * Math.min(1, dt * 8);
    if (this.tail) this.tail.rotation.z = Math.sin(t * (1.6 - sl)) * 0.35 * (1 - sl * 0.7) * k;
    if (this.glow) this.glow.emissiveIntensity = 0.9 + Math.sin(t * 2) * 0.3 - sl * 0.5;
    if (this.zzz) {
      (this.zzz.material as THREE.SpriteMaterial).opacity = sl * (0.6 + Math.sin(t * 1.3) * 0.25);
      this.zzz.position.y += Math.sin(t * 1.3) * 0.0006;
    }
    let y = 0;
    if (t < this.hopUntil) {
      const p = 1 - (this.hopUntil - t) / 1.8;
      y = Math.abs(Math.sin(p * Math.PI * 4)) * 0.22 * (1 - p);
    }
    this.bodyG.position.y = y;
  }
}
