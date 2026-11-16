// Decorations you can earn. Each builder returns a group with its base at the origin.

import * as THREE from 'three';
import { at, box, canvasTexture, capsule, cone, cyl, disc, dome, group, mat, ownMat, plane, rot, scl, sphere, torus } from './kit';

export interface DecorObj {
  root: THREE.Group;
  /** For things that can be switched on and off. */
  setOn?: (on: boolean) => void;
  setPlaying?: (on: boolean) => void;
  update?: (t: number, dt: number, ctx: { progress: number }) => void;
  light?: THREE.PointLight;
}

const pot = (r = 0.09, h = 0.1, c = '#c9795a') => group(at(cyl(r, r * 0.78, h, mat(c), 14), 0, h / 2, 0), at(cyl(r * 0.9, r * 0.9, 0.01, mat('#4a3a30'), 14), 0, h - 0.004, 0));

function leafFan(count: number, len: number, color: string, y: number, spread = 0.9): THREE.Group {
  const g = new THREE.Group();
  for (let i = 0; i < count; i++) {
    const a = (i / count) * Math.PI * 2 + (i % 2) * 0.3;
    const leaf = scl(sphere(len / 2, mat(color), 8, 6), 0.34, 0.08, 1);
    const stem = new THREE.Group();
    leaf.position.z = len / 2;
    stem.add(leaf);
    stem.rotation.set(-spread + (i % 3) * 0.18, a, 0);
    stem.position.y = y;
    g.add(stem);
  }
  return g;
}

function framed(w: number, h: number, tex: THREE.Texture, frame = '#6b4a3a'): THREE.Group {
  const g = new THREE.Group();
  g.add(at(box(w + 0.1, h + 0.1, 0.05, mat(frame)), 0, 0, 0.025));
  const m = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.9 });
  const p = new THREE.Mesh(new THREE.PlaneGeometry(w, h), m);
  p.position.z = 0.052;
  g.add(p);
  return g;
}

export function buildDecor(id: string): DecorObj | null {
  const g = new THREE.Group();
  switch (id) {
    // ------------------------------------------------ desk
    case 'decor-succulent': {
      g.add(pot(0.085, 0.09, '#e8dcc8'));
      for (let ring = 0; ring < 2; ring++) {
        for (let i = 0; i < 6; i++) {
          const a = (i / 6) * Math.PI * 2 + ring * 0.5;
          const r = 0.06 - ring * 0.03;
          g.add(at(rot(scl(sphere(0.045, mat(ring ? '#9cc7a4' : '#7fb08c'), 8, 6), 0.7, 0.5, 1.2), -0.5 - ring * 0.4, -a + Math.PI / 2, 0), Math.cos(a) * r, 0.11 + ring * 0.025, Math.sin(a) * r));
        }
      }
      return { root: g };
    }
    case 'decor-mug': {
      g.add(at(cyl(0.065, 0.055, 0.12, mat('#f4f1de'), 16), 0, 0.06, 0));
      g.add(at(rot(torus(0.04, 0.012, mat('#f4f1de'), Math.PI), 0, 0, -Math.PI / 2), 0.065, 0.06, 0));
      g.add(at(cyl(0.057, 0.057, 0.005, mat('#7a4b34'), 16), 0, 0.117, 0));
      const steam: THREE.Mesh[] = [];
      for (let i = 0; i < 3; i++) {
        const s = sphere(0.022, ownMat('#ffffff', { opacity: 0.35 }), 8, 6);
        s.castShadow = false;
        steam.push(s);
        g.add(s);
      }
      return {
        root: g,
        update: (t) => {
          steam.forEach((s, i) => {
            const p = (t * 0.35 + i / 3) % 1;
            s.position.set(Math.sin(t * 1.3 + i * 2) * 0.02, 0.14 + p * 0.2, Math.cos(t + i) * 0.015);
            (s.material as THREE.MeshStandardMaterial).opacity = 0.38 * (1 - p);
            s.scale.setScalar(0.7 + p * 1.2);
          });
        },
      };
    }
    case 'decor-candle': {
      g.add(at(cyl(0.07, 0.075, 0.015, mat('#caa45d', { metalness: 0.6, roughness: 0.4 }), 16), 0, 0.008, 0));
      g.add(at(cyl(0.04, 0.042, 0.16, mat('#f4e6c4'), 12), 0, 0.095, 0));
      const flameM = ownMat('#ffd98a', { emissive: '#ffb347', emissiveIntensity: 2.2 });
      const flame = at(scl(sphere(0.022, flameM, 8, 8), 1, 1.9, 1), 0, 0.205, 0);
      flame.castShadow = false;
      g.add(flame);
      const light = new THREE.PointLight('#ffb866', 0.9, 3.2, 2);
      light.position.set(0, 0.26, 0);
      g.add(light);
      return {
        root: g,
        light,
        update: (t) => {
          const f = 1 + Math.sin(t * 11) * 0.08 + Math.sin(t * 23.7) * 0.05;
          flame.scale.set(1, 1.9 * f, 1);
          light.intensity = 0.85 * f;
        },
      };
    }
    case 'decor-hourglass': {
      const wood = mat('#8a5a3c');
      g.add(at(cyl(0.075, 0.075, 0.02, wood, 14), 0, 0.01, 0));
      g.add(at(cyl(0.075, 0.075, 0.02, wood, 14), 0, 0.25, 0));
      const glass = mat('#dff3f5', { opacity: 0.35, roughness: 0.1 });
      g.add(at(cone(0.06, 0.11, glass, 14), 0, 0.185, 0).rotateX(Math.PI));
      g.add(at(cone(0.06, 0.11, glass, 14), 0, 0.075, 0));
      const sandM = mat('#e2b45f');
      const top = at(cone(0.05, 0.09, sandM, 12), 0, 0.18, 0);
      top.rotation.x = Math.PI;
      const bot = at(cone(0.05, 0.09, sandM, 12), 0, 0.065, 0);
      g.add(top, bot);
      for (const [x, z] of [[0.06, 0.03], [-0.06, 0.03], [0, -0.065]] as const) g.add(at(cyl(0.008, 0.008, 0.24, wood, 6), x, 0.13, z));
      return {
        root: g,
        update: (_t, _dt, ctx) => {
          const p = Math.min(1, Math.max(0, ctx.progress));
          top.scale.setScalar(Math.max(0.05, 1 - p));
          top.position.y = 0.135 + 0.045 * Math.max(0.05, 1 - p);
          bot.scale.set(1, Math.max(0.08, p), 1);
          bot.position.y = 0.02 + 0.045 * Math.max(0.08, p);
        },
      };
    }
    case 'decor-globe': {
      g.add(at(cyl(0.07, 0.085, 0.025, mat('#6b4a3a'), 14), 0, 0.012, 0));
      g.add(at(cyl(0.012, 0.012, 0.09, mat('#caa45d', { metalness: 0.6, roughness: 0.4 }), 8), 0, 0.065, 0));
      const tex = canvasTexture(256, 128, (c) => {
        c.fillStyle = '#5b8fb0';
        c.fillRect(0, 0, 256, 128);
        c.fillStyle = '#8fbf8f';
        const blobs = [[40, 50, 28, 20], [70, 80, 16, 22], [130, 44, 34, 18], [150, 78, 18, 14], [205, 60, 26, 24], [100, 30, 14, 8], [230, 100, 12, 8]];
        for (const [x, y, rx, ry] of blobs) {
          c.beginPath();
          c.ellipse(x, y, rx, ry, 0.3, 0, Math.PI * 2);
          c.fill();
        }
      });
      const ball = new THREE.Mesh(new THREE.SphereGeometry(0.1, 24, 18), new THREE.MeshStandardMaterial({ map: tex, roughness: 0.7 }));
      ball.position.y = 0.2;
      ball.rotation.z = 0.4;
      ball.castShadow = true;
      g.add(ball);
      g.add(at(rot(torus(0.115, 0.008, mat('#caa45d', { metalness: 0.6, roughness: 0.4 }), Math.PI), 0, 0, -Math.PI / 2 + 0.4), 0, 0.2, 0));
      return { root: g, update: (_t, dt) => void (ball.rotation.y += dt * 0.25) };
    }
    case 'decor-teacup': {
      g.add(at(cyl(0.085, 0.085, 0.012, mat('#e8e3da'), 16), 0, 0.006, 0));
      g.add(at(cyl(0.052, 0.036, 0.062, mat('#f4f1de'), 14), 0, 0.043, 0));
      g.add(at(rot(torus(0.024, 0.007, mat('#f4f1de'), Math.PI), 0, 0, -Math.PI / 2), 0.058, 0.043, 0));
      g.add(at(cyl(0.053, 0.053, 0.004, mat('#5b7fa6'), 14), 0, 0.066, 0));
      return { root: g };
    }
    case 'decor-pebbles': {
      g.add(at(scl(sphere(0.07, mat('#9aa3ad')), 1.2, 0.5, 1), -0.03, 0.035, 0.02));
      g.add(at(scl(sphere(0.055, mat('#7f8791')), 1.1, 0.55, 0.9), 0.07, 0.03, -0.03));
      g.add(at(scl(sphere(0.04, mat('#c4c9cf')), 1, 0.6, 1.1), 0.0, 0.085, 0.0));
      return { root: g };
    }
    case 'decor-pencils': {
      g.add(at(cyl(0.055, 0.05, 0.11, mat('#9fc5c9', { opacity: 0.75 }), 14), 0, 0.055, 0));
      ['#e2b45f', '#e07a5f', '#5b7fa6', '#81b29a', '#e2b45f', '#8d6fb0'].forEach((c, i) => {
        const a = (i / 6) * Math.PI * 2;
        g.add(at(rot(cyl(0.008, 0.008, 0.2, mat(c), 6), Math.cos(a) * 0.14, 0, Math.sin(a) * 0.14), Math.sin(a) * 0.022, 0.13, Math.cos(a) * 0.022));
      });
      return { root: g };
    }
    case 'decor-postcard': {
      const tex = canvasTexture(128, 96, (ctx) => {
        const sky = ctx.createLinearGradient(0, 0, 0, 96);
        sky.addColorStop(0, '#93b4e6');
        sky.addColorStop(1, '#f5d08a');
        ctx.fillStyle = sky;
        ctx.fillRect(0, 0, 128, 96);
        ctx.fillStyle = '#3d405b';
        ctx.beginPath();
        ctx.moveTo(0, 96);
        ctx.lineTo(30, 52);
        ctx.lineTo(58, 78);
        ctx.lineTo(92, 40);
        ctx.lineTo(128, 96);
        ctx.fill();
        ctx.fillStyle = '#fff1c9';
        ctx.beginPath();
        ctx.arc(100, 22, 9, 0, Math.PI * 2);
        ctx.fill();
      });
      const m = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.9 });
      const card = new THREE.Mesh(new THREE.PlaneGeometry(0.34, 0.25), m);
      card.position.z = 0.012;
      card.rotation.z = -0.06;
      g.add(card, at(rot(box(0.36, 0.27, 0.008, mat('#fbf6ea')), 0, 0, -0.06), 0, 0, 0.006), at(sphere(0.014, mat('#c8553d'), 8, 6), 0, 0.105, 0.02));
      return { root: g };
    }
    case 'decor-cushion': {
      g.add(at(scl(sphere(0.34, mat('#8d6fb0')), 1, 0.24, 1), 0, 0.085, 0));
      g.add(at(scl(sphere(0.2, mat('#a48ac4')), 1, 0.2, 1), 0, 0.13, 0));
      g.add(at(sphere(0.03, mat('#f2cc8f'), 8, 6), 0, 0.165, 0));
      return { root: g };
    }
    case 'decor-catbasket': {
      const wicker = mat('#c9a36a');
      g.add(at(cyl(0.36, 0.3, 0.05, wicker, 18), 0, 0.025, 0));
      for (let i = 0; i < 3; i++) g.add(at(rot(torus(0.33 + i * 0.012, 0.03, wicker, Math.PI * 2, 20), Math.PI / 2, 0, 0), 0, 0.07 + i * 0.055, 0));
      g.add(at(scl(sphere(0.29, mat('#f2e3c9')), 1, 0.2, 1), 0, 0.075, 0));
      return { root: g };
    }
    case 'decor-recordplayer': {
      const wood = mat('#7c4a55');
      g.add(at(box(0.62, 0.05, 0.5, mat('#6b4631')), 0, 0.5, 0));
      for (const [x, z] of [[-0.26, -0.2], [0.26, -0.2], [-0.26, 0.2], [0.26, 0.2]] as const) g.add(at(rot(cyl(0.022, 0.016, 0.5, mat('#6b4631'), 8), z * 0.3, 0, -x * 0.3), x, 0.25, z));
      g.add(at(box(0.5, 0.1, 0.4, wood), 0, 0.575, 0));
      const disc2 = at(cyl(0.16, 0.16, 0.012, mat('#1c1820', { roughness: 0.35 }), 28), -0.04, 0.634, 0);
      g.add(disc2, at(cyl(0.05, 0.05, 0.014, mat('#e07a5f'), 16), -0.04, 0.636, 0));
      const arm = new THREE.Group();
      arm.add(at(box(0.2, 0.012, 0.014, mat('#caa45d', { metalness: 0.6, roughness: 0.4 })), -0.1, 0, 0));
      arm.position.set(0.21, 0.66, -0.14);
      arm.rotation.y = -0.9;
      g.add(arm, at(cyl(0.02, 0.02, 0.05, mat('#caa45d', { metalness: 0.6, roughness: 0.4 }), 10), 0.21, 0.645, -0.14));
      // the horn
      g.add(at(rot(cone(0.16, 0.26, mat('#caa45d', { metalness: 0.55, roughness: 0.45 }), 16), -1.0, 0, 0.5), 0.16, 0.86, 0.1));
      let on = false;
      return { root: g, setPlaying: (p: boolean) => void (on = p), update: (_t, dt) => void (on && (disc2.rotation.y += dt * 3.4)) };
    }
    case 'decor-books': {
      const cols = ['#8d6fb0', '#e07a5f', '#81b29a', '#f2cc8f', '#5b7fa6'];
      cols.forEach((c, i) => {
        const b = box(0.26 - i * 0.012, 0.045, 0.19, mat(c));
        g.add(at(rot(b, 0, (i % 2 ? 1 : -1) * 0.12 * i * 0.5, 0), 0, 0.023 + i * 0.046, 0));
        g.add(at(rot(box(0.24 - i * 0.012, 0.033, 0.005, mat('#f6efe0')), 0, (i % 2 ? 1 : -1) * 0.12 * i * 0.5, 0), 0, 0.023 + i * 0.046, 0.094));
      });
      return { root: g };
    }
    case 'decor-lavalamp': {
      g.add(at(cone(0.08, 0.1, mat('#3b3550'), 14), 0, 0.05, 0).rotateX(Math.PI));
      const glassM = ownMat('#f6b6c8', { emissive: '#e86f9a', emissiveIntensity: 0.9, opacity: 0.85 });
      g.add(at(cyl(0.045, 0.07, 0.26, glassM, 14), 0, 0.2, 0));
      g.add(at(cone(0.05, 0.07, mat('#3b3550'), 14), 0, 0.365, 0));
      const blobs = [0, 1, 2].map((i) => {
        const b = sphere(0.025 + i * 0.006, ownMat('#fff0c2', { emissive: '#ffd27a', emissiveIntensity: 1.6 }), 8, 8);
        b.castShadow = false;
        g.add(b);
        return b;
      });
      const light = new THREE.PointLight('#f08fb0', 0.7, 3, 2);
      light.position.set(0, 0.25, 0);
      g.add(light);
      return {
        root: g,
        light,
        update: (t) => {
          blobs.forEach((b, i) => b.position.set(Math.sin(t * 0.4 + i * 2) * 0.012, 0.2 + Math.sin(t * 0.25 + i * 2.1) * 0.09, 0));
          const c = new THREE.Color().setHSL((0.92 + Math.sin(t * 0.05) * 0.08) % 1, 0.7, 0.6);
          glassM.emissive.copy(c);
          light.color.copy(c);
        },
      };
    }
    case 'decor-terrarium': {
      g.add(at(cyl(0.11, 0.11, 0.02, mat('#8a5a3c'), 16), 0, 0.01, 0));
      g.add(at(cyl(0.1, 0.1, 0.05, mat('#4a3a30'), 16), 0, 0.045, 0));
      g.add(at(scl(sphere(0.085, mat('#6a9c78')), 1, 0.5, 1), 0, 0.08, 0));
      g.add(at(sphere(0.03, mat('#9cc7a4'), 8, 6), 0.03, 0.11, 0.02));
      g.add(at(cone(0.02, 0.09, mat('#5e9c76'), 6), -0.03, 0.13, -0.01));
      g.add(at(sphere(0.014, mat('#e07a5f'), 6, 6), -0.01, 0.1, 0.05));
      const glass = dome(0.105, mat('#e8f6f7', { opacity: 0.22, roughness: 0.05 }), Math.PI / 2);
      glass.castShadow = false;
      g.add(at(scl(glass, 1, 1.5, 1), 0, 0.07, 0));
      g.add(at(sphere(0.018, mat('#8a5a3c'), 8, 6), 0, 0.235, 0));
      return { root: g };
    }

    // ------------------------------------------------ floor
    case 'decor-monstera': {
      g.add(pot(0.26, 0.34, '#d9a47a'));
      const leaves = leafFan(9, 0.62, '#4f9068', 0.36, 1.0);
      const leaves2 = leafFan(6, 0.5, '#6cab7e', 0.5, 0.55);
      g.add(leaves, leaves2);
      g.add(at(cyl(0.02, 0.03, 0.5, mat('#4f7f5a'), 6), 0, 0.5, 0));
      return {
        root: g,
        update: (t) => {
          leaves.rotation.z = Math.sin(t * 0.5) * 0.02;
          leaves2.rotation.x = Math.sin(t * 0.43 + 1) * 0.025;
        },
      };
    }
    case 'decor-fern': {
      const wood = mat('#8a5a3c');
      for (const [x, z] of [[0.16, 0.16], [-0.16, 0.16], [0, -0.2]] as const) g.add(at(rot(cyl(0.02, 0.02, 0.95, wood, 6), z * 0.5, 0, -x * 0.5), x * 0.8, 0.46, z * 0.8));
      g.add(at(cyl(0.2, 0.16, 0.2, mat('#e8dcc8'), 14), 0, 0.98, 0));
      const fr = leafFan(12, 0.6, '#79b58a', 1.08, 1.75);
      const fr2 = leafFan(8, 0.42, '#5e9c76', 1.12, 1.1);
      g.add(fr, fr2);
      return { root: g, update: (t) => void (fr.rotation.y = Math.sin(t * 0.4) * 0.05) };
    }
    case 'decor-floorlamp': {
      g.add(at(cyl(0.2, 0.22, 0.04, mat('#3b3550'), 18), 0, 0.02, 0));
      g.add(at(cyl(0.018, 0.018, 1.25, mat('#3b3550'), 8), 0, 0.65, 0));
      const shadeM = ownMat('#ffe9bf', { emissive: '#ffcf85', emissiveIntensity: 1.3, opacity: 0.95 });
      const sh = at(cyl(0.2, 0.24, 0.7, shadeM, 18), 0, 1.55, 0);
      sh.castShadow = false;
      g.add(sh);
      for (let i = 0; i < 4; i++) g.add(at(rot(torus(0.225, 0.006, mat('#b08a55')), Math.PI / 2, 0, 0), 0, 1.3 + i * 0.17, 0));
      const light = new THREE.PointLight('#ffcf8a', 1.6, 7, 1.8);
      light.position.set(0, 1.55, 0);
      g.add(light);
      return {
        root: g,
        light,
        setOn: (on) => {
          light.intensity = on ? 1.6 : 0;
          shadeM.emissiveIntensity = on ? 1.3 : 0.04;
        },
      };
    }
    case 'decor-beanbag': {
      g.add(at(scl(sphere(0.55, mat('#e07a5f')), 1, 0.55, 1), 0, 0.28, 0));
      g.add(at(scl(sphere(0.4, mat('#e58d74')), 1, 0.6, 0.8), 0, 0.5, -0.18));
      g.add(at(scl(sphere(0.18, mat('#f2cc8f')), 1, 0.5, 1), 0.2, 0.55, 0.15));
      return { root: g };
    }
    case 'decor-cattree': {
      const rope = mat('#d9c29a');
      const felt = mat('#b39a7c');
      g.add(at(box(0.7, 0.06, 0.7, felt), 0, 0.03, 0));
      g.add(at(cyl(0.07, 0.07, 1.1, rope, 12), -0.15, 0.6, 0));
      g.add(at(cyl(0.07, 0.07, 0.6, rope, 12), 0.2, 0.35, 0.1));
      g.add(at(box(0.5, 0.05, 0.45, felt), 0.2, 0.67, 0.1));
      g.add(at(cyl(0.3, 0.3, 0.06, felt, 16), -0.15, 1.17, 0));
      g.add(at(torus(0.28, 0.04, mat('#a08868')), -0.15, 1.2, 0).rotateX(Math.PI / 2));
      const toy = at(sphere(0.05, mat('#e07a5f'), 8, 6), 0.42, 0.5, 0.1);
      g.add(toy);
      return { root: g, update: (t) => void (toy.position.x = 0.42 + Math.sin(t * 1.2) * 0.04) };
    }
    case 'decor-telescope': {
      const brass = mat('#caa45d', { metalness: 0.7, roughness: 0.35 });
      const wood = mat('#6b4a3a');
      for (let i = 0; i < 3; i++) {
        const a = (i / 3) * Math.PI * 2;
        g.add(at(rot(cyl(0.025, 0.025, 1.25, wood, 6), Math.cos(a) * 0.32, 0, -Math.sin(a) * 0.32), Math.sin(a) * 0.2, 0.58, Math.cos(a) * 0.2));
      }
      g.add(at(sphere(0.07, brass, 10, 8), 0, 1.18, 0));
      const tube = new THREE.Group();
      tube.add(rot(cyl(0.09, 0.07, 0.9, brass, 14), Math.PI / 2, 0, 0));
      tube.add(at(rot(cyl(0.1, 0.1, 0.08, wood, 14), Math.PI / 2, 0, 0), 0, 0, -0.45));
      tube.add(at(rot(cyl(0.04, 0.04, 0.2, brass, 10), Math.PI / 2, 0, 0), 0, 0, 0.52));
      tube.position.y = 1.28;
      tube.rotation.set(0.7, 0.5, 0);
      g.add(tube);
      return { root: g };
    }

    // ------------------------------------------------ wall
    case 'decor-moonphases': {
      const tex = canvasTexture(512, 160, (c) => {
        c.fillStyle = '#2a2740';
        c.fillRect(0, 0, 512, 160);
        for (let i = 0; i < 7; i++) {
          const x = 46 + i * 70;
          c.fillStyle = '#f1ead9';
          c.beginPath();
          c.arc(x, 80, 26, 0, Math.PI * 2);
          c.fill();
          c.fillStyle = '#2a2740';
          const off = (i - 3) * 17;
          if (i !== 3) {
            c.beginPath();
            c.arc(x + (off > 0 ? -1 : 1) * (52 - Math.abs(off)), 80, 30, 0, Math.PI * 2);
            c.fill();
          }
        }
      });
      g.add(framed(1.5, 0.47, tex, '#caa45d'));
      return { root: g };
    }
    case 'decor-mountains': {
      const tex = canvasTexture(320, 240, (c) => {
        const gr = c.createLinearGradient(0, 0, 0, 240);
        gr.addColorStop(0, '#f6d7b0');
        gr.addColorStop(1, '#e9a58a');
        c.fillStyle = gr;
        c.fillRect(0, 0, 320, 240);
        c.fillStyle = '#fff2cf';
        c.beginPath();
        c.arc(230, 70, 26, 0, Math.PI * 2);
        c.fill();
        const ridges: [string, number[]][] = [['#8aa3c2', [150, 90, 130, 110, 100, 140, 120]], ['#5b7fa6', [190, 150, 120, 170, 140, 185, 160]], ['#3d5a80', [215, 200, 180, 210, 190, 220, 205]]];
        for (const [col, ys] of ridges) {
          c.fillStyle = col;
          c.beginPath();
          c.moveTo(0, 240);
          ys.forEach((y, i) => c.lineTo((i / (ys.length - 1)) * 320, y));
          c.lineTo(320, 240);
          c.fill();
        }
      });
      g.add(framed(1.1, 0.82, tex));
      return { root: g };
    }
    case 'decor-corkboard': {
      const tex = canvasTexture(320, 240, (c) => {
        c.fillStyle = '#c9a36a';
        c.fillRect(0, 0, 320, 240);
        for (let i = 0; i < 500; i++) {
          c.fillStyle = i % 2 ? 'rgba(120,80,40,0.18)' : 'rgba(255,230,180,0.18)';
          c.fillRect((i * 97) % 320, (i * 53) % 240, 3, 2);
        }
        const notes: [number, number, string, number][] = [[40, 40, '#f6efe0', -0.08], [150, 30, '#f2cc8f', 0.06], [230, 70, '#bfe0c8', -0.04], [70, 140, '#f3b8a6', 0.07], [180, 140, '#f6efe0', -0.06]];
        for (const [x, y, col, r] of notes) {
          c.save();
          c.translate(x + 35, y + 30);
          c.rotate(r);
          c.fillStyle = col;
          c.fillRect(-35, -30, 70, 60);
          c.fillStyle = 'rgba(60,50,70,0.5)';
          for (let l = 0; l < 3; l++) c.fillRect(-26, -14 + l * 12, 40 + ((l * 13) % 14), 3);
          c.fillStyle = '#c8553d';
          c.beginPath();
          c.arc(0, -24, 5, 0, Math.PI * 2);
          c.fill();
          c.restore();
        }
        c.strokeStyle = '#c8553d';
        c.lineWidth = 2;
        c.beginPath();
        c.moveTo(75, 46);
        c.lineTo(185, 36);
        c.lineTo(265, 76);
        c.lineTo(215, 146);
        c.stroke();
      });
      g.add(framed(1.1, 0.82, tex, '#8a5a3c'));
      return { root: g };
    }
    case 'decor-starchart': {
      const tex = canvasTexture(320, 320, (c) => {
        c.fillStyle = '#232846';
        c.fillRect(0, 0, 320, 320);
        c.strokeStyle = 'rgba(226,180,95,0.55)';
        c.lineWidth = 1.5;
        for (const r of [60, 110, 150]) {
          c.beginPath();
          c.arc(160, 160, r, 0, Math.PI * 2);
          c.stroke();
        }
        const pts: [number, number][] = [[90, 100], [130, 80], [175, 110], [215, 90], [240, 140], [200, 190], [150, 210], [110, 180]];
        c.beginPath();
        pts.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y)));
        c.stroke();
        c.fillStyle = '#f5d08a';
        for (const [x, y] of pts) {
          c.beginPath();
          c.arc(x, y, 4, 0, Math.PI * 2);
          c.fill();
        }
        for (let i = 0; i < 60; i++) c.fillRect((i * 89) % 320, (i * 151) % 320, 1.5, 1.5);
      });
      g.add(framed(0.95, 0.95, tex, '#caa45d'));
      return { root: g };
    }

    // ------------------------------------------------ rugs
    case 'decor-rug-moss': {
      g.add(at(rot(disc(2.25, mat('#5d8f6b')), -Math.PI / 2, 0, 0), 0, 0.012, 0));
      g.add(at(rot(disc(1.85, mat('#6a9c78')), -Math.PI / 2, 0, 0), 0, 0.016, 0));
      g.add(at(rot(disc(1.1, mat('#7daa87')), -Math.PI / 2, 0, 0), 0, 0.02, 0));
      return { root: g };
    }
    case 'decor-rug-sunset': {
      const cols = ['#e07a5f', '#f2cc8f', '#e9a58a', '#f4f1de', '#d98fa6', '#f2cc8f', '#e07a5f'];
      cols.forEach((c, i) => g.add(at(rot(plane(4.2, 0.46, mat(c)), -Math.PI / 2, 0, 0), 0, 0.014, -1.38 + i * 0.46)));
      for (const sz of [-1, 1]) for (let i = 0; i < 14; i++) g.add(at(box(0.04, 0.01, 0.16, mat('#f4f1de')), -1.95 + i * 0.3, 0.012, sz * 1.69));
      return { root: g };
    }
    case 'decor-rug-star': {
      const tex = canvasTexture(256, 256, (c) => {
        c.fillStyle = '#2f3458';
        c.fillRect(0, 0, 256, 256);
        c.strokeStyle = '#caa45d';
        c.lineWidth = 6;
        c.beginPath();
        c.arc(128, 128, 118, 0, Math.PI * 2);
        c.stroke();
        c.fillStyle = '#f5d08a';
        for (let i = 0; i < 26; i++) {
          const x = 128 + Math.cos(i * 2.4) * (20 + i * 3.6);
          const y = 128 + Math.sin(i * 2.4) * (20 + i * 3.6);
          const r = 2 + (i % 3);
          c.beginPath();
          for (let k = 0; k < 8; k++) {
            const a = (k / 8) * Math.PI * 2;
            const rr = k % 2 ? r : r * 2.4;
            c.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr);
          }
          c.fill();
        }
      });
      const m = new THREE.Mesh(new THREE.CircleGeometry(2.25, 48), new THREE.MeshStandardMaterial({ map: tex, roughness: 0.95 }));
      m.rotation.x = -Math.PI / 2;
      m.position.y = 0.014;
      m.receiveShadow = true;
      g.add(m);
      return { root: g };
    }

    // ------------------------------------------------ overhead (spans x from -4 to 4, hangs from y = 0)
    case 'decor-fairylights': {
      const bulbs: THREE.MeshStandardMaterial[] = [];
      const n = 22;
      for (let i = 0; i < n; i++) {
        const u = i / (n - 1);
        const x = -4.3 + u * 8.6;
        const sag = Math.sin(((u * 3) % 1) * Math.PI) * 0.28;
        const m = ownMat('#fff1c9', { emissive: '#ffcf7a', emissiveIntensity: 1.8 });
        bulbs.push(m);
        const b = at(sphere(0.045, m, 8, 6), x, -sag, 0.06);
        b.castShadow = false;
        g.add(b);
        if (i < n - 1) {
          const u2 = (i + 1) / (n - 1);
          const sag2 = Math.sin(((u2 * 3) % 1) * Math.PI) * 0.28;
          const dx = 8.6 / (n - 1);
          const wire = cyl(0.006, 0.006, Math.hypot(dx, sag2 - sag), mat('#3a2f45'), 4);
          wire.castShadow = false;
          g.add(at(rot(wire, 0, 0, Math.PI / 2 + Math.atan2(-(sag2 - sag), dx)), x + dx / 2, -(sag + sag2) / 2, 0.06));
        }
      }
      const light = new THREE.PointLight('#ffcf8a', 0.9, 9, 1.6);
      light.position.set(0, -0.3, 0.8);
      g.add(light);
      return {
        root: g,
        light,
        update: (t) => bulbs.forEach((m, i) => (m.emissiveIntensity = 1.5 + Math.sin(t * 1.4 + i * 0.9) * 0.5)),
      };
    }
    case 'decor-lanterns': {
      const lamps: THREE.Group[] = [];
      const cols = ['#f5a94e', '#f2cc8f', '#e58d74'];
      [-2.6, 0.4, 3.1].forEach((x, i) => {
        const l = new THREE.Group();
        const m = ownMat(cols[i], { emissive: cols[i], emissiveIntensity: 1.3 });
        const body = scl(sphere(0.3, m, 14, 10), 1, 1.15, 1);
        body.castShadow = false;
        l.add(at(body, 0, -0.75, 0));
        l.add(at(cyl(0.1, 0.1, 0.05, mat('#6b4a3a'), 10), 0, -0.42, 0));
        l.add(at(cyl(0.1, 0.1, 0.05, mat('#6b4a3a'), 10), 0, -1.08, 0));
        l.add(at(cyl(0.006, 0.006, 0.42, mat('#3a2f45'), 4), 0, -0.2, 0));
        l.position.set(x, 0, 0.7 + i * 0.25);
        const pl = new THREE.PointLight(cols[i], 0.8, 5.5, 1.8);
        pl.position.y = -0.75;
        l.add(pl);
        lamps.push(l);
        g.add(l);
      });
      return { root: g, update: (t) => lamps.forEach((l, i) => (l.rotation.z = Math.sin(t * 0.6 + i * 1.7) * 0.05)) };
    }
    case 'decor-hangplants': {
      const hang: THREE.Group[] = [];
      [-3.3, -0.4, 2.7].forEach((x, i) => {
        const p = new THREE.Group();
        p.add(at(cyl(0.006, 0.006, 0.7, mat('#d9c29a'), 4), 0, -0.35, 0));
        p.add(at(cyl(0.17, 0.12, 0.18, mat('#e8dcc8'), 12), 0, -0.78, 0));
        const fan = leafFan(9, 0.55, i % 2 ? '#6cab7e' : '#5e9c76', -0.72, 2.2);
        p.add(fan);
        p.add(leafFan(6, 0.3, '#8fc79c', -0.68, 1.2));
        p.position.set(x, 0, 0.5 + (i % 2) * 0.3);
        hang.push(p);
        g.add(p);
      });
      return { root: g, update: (t) => hang.forEach((p, i) => (p.rotation.z = Math.sin(t * 0.5 + i * 2) * 0.035)) };
    }
  }
  return null;
}

/** A tiny candle used for "today's candles" on the windowsill. */
export function buildWickCandle(lit: boolean): { root: THREE.Group; flame: THREE.Mesh | null } {
  const g = new THREE.Group();
  g.add(at(cyl(0.035, 0.038, 0.11, mat('#f4e6c4'), 10), 0, 0.055, 0));
  g.add(at(cyl(0.004, 0.004, 0.02, mat('#3a2f45'), 4), 0, 0.12, 0));
  let flame: THREE.Mesh | null = null;
  if (lit) {
    flame = at(scl(sphere(0.018, ownMat('#ffe2a0', { emissive: '#ffb347', emissiveIntensity: 2.4 }), 8, 8), 1, 1.9, 1), 0, 0.15, 0);
    flame.castShadow = false;
    g.add(flame);
  }
  return { root: g, flame };
}

export { capsule };
