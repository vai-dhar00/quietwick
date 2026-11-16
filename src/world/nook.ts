// The librarian's nook: a small working corner at the east end of the library.
// It is built low and open so it never hides the main room from the camera.

import * as THREE from 'three';
import { NOOK } from '../core/roomplan';
import { at, box, cone, cyl, disc, interactive, mat, mergeStatic, ownMat, rot, scl, shade, sphere, torus } from './kit';

export interface NookPalette {
  wall: string;
  wainscot: string;
  trim: string;
  floorA: string;
  wood: string;
}

export interface Nook {
  root: THREE.Group;
  /** Geometries made for this nook, to be disposed with the room. */
  own: THREE.Mesh[];
  /** How far the atlas has come (0–5) and whether she has stepped out. */
  set(stage: number, out: boolean): void;
  update(t: number): void;
}

const BOOK_COLORS = ['#7c4a55', '#4f6b5a', '#c9a36a', '#5b7fa6', '#8d6fb0', '#a3643a', '#3d405b', '#b9805a', '#6a9c78', '#d9c29a'];

export function buildNook(p: NookPalette, H: number, addWarm: (color: string, intensity: number, dist: number, x: number, y: number, z: number) => void): Nook {
  const g = new THREE.Group();
  const wood = mat(shade(p.wood, -0.04));
  const woodD = mat(shade(p.wood, -0.14));
  const woodL = mat(shade(p.wood, 0.1));
  const brass = mat('#caa45d', { metalness: 0.65, roughness: 0.38 });
  const paper = mat('#f1e7d0');
  const W = NOOK.x1 - NOOK.x0;
  const D = NOOK.z1 - NOOK.z0;
  const cx = (NOOK.x0 + NOOK.x1) / 2;
  const cz = (NOOK.z0 + NOOK.z1) / 2;
  const T = 0.3;

  // Floor: a step of darker boards and a worn runner
  g.add(at(box(W, 0.5, D + 0.4, mat(shade(p.wood, -0.12))), cx, -0.27, cz - 0.15));
  const floor = at(box(W, 0.04, D, mat(shade(p.floorA, -0.1), { roughness: 0.85 })), cx, -0.018, cz);
  floor.receiveShadow = true;
  floor.castShadow = false;
  floor.userData.floor = true;
  g.add(floor);
  for (let i = 1; i < 7; i++) g.add(at(box(W, 0.004, 0.02, mat(shade(p.floorA, -0.22))), cx, 0.004, NOOK.z0 + (D / 7) * i));
  const rug = at(box(1.5, 0.02, 2.6, mat('#7a4a4f')), 6.35, 0.012, -1.15);
  rug.userData.floor = true;
  rug.castShadow = false;
  g.add(rug, at(box(1.3, 0.022, 2.4, mat('#93605f')), 6.35, 0.013, -1.15));
  g.children[g.children.length - 1].userData.floor = true;
  g.add(at(box(0.12, 0.03, D, woodD), NOOK.x0, 0.012, cz)); // threshold

  // Back wall, wainscot and a slim frame that marks the nook off from the room
  const zc = NOOK.z0 - T / 2;
  g.add(at(box(W, H, T, mat(p.wall)), cx, H / 2, zc));
  g.add(at(box(W, 0.12, T + 0.1, mat(p.trim)), cx, H + 0.06, zc));
  g.add(at(box(W, 1.05, 0.06, mat(p.wainscot)), cx, 0.525, NOOK.z0 + 0.03));
  g.add(at(box(W, 0.07, 0.09, mat(p.trim)), cx, 1.08, NOOK.z0 + 0.045));
  g.add(at(box(0.16, 3.3, 0.16, woodD), NOOK.x0, 1.65, NOOK.z0 + 0.1));
  g.add(at(box(0.16, 3.3, 0.16, woodD), NOOK.x0, 1.65, NOOK.z1 - 0.1));
  g.add(at(box(0.14, 0.18, D, woodD), NOOK.x0, 3.36, cz));
  for (const z of [NOOK.z0 + 0.45, NOOK.z1 - 0.45]) g.add(at(rot(box(0.1, 0.62, 0.1, woodD), z < cz ? -0.78 : 0.78, 0, 0), NOOK.x0, 3.08, z));

  // Tall shelves along the back wall, full but not tidy
  const S = NOOK.shelves;
  const sh = new THREE.Group();
  const SW = 2.2;
  const SH = 3.05;
  sh.add(at(box(SW, SH, 0.05, woodD), 0, SH / 2, -0.2));
  for (const x of [-SW / 2, SW / 2]) sh.add(at(box(0.07, SH, 0.46, wood), x, SH / 2, 0));
  for (let i = 0; i <= 5; i++) sh.add(at(box(SW, 0.05, 0.46, wood), 0, 0.06 + i * 0.59, 0));
  sh.add(at(box(SW + 0.12, 0.09, 0.52, woodL), 0, SH + 0.04, 0));
  sh.position.set(S.x, 0, S.z);
  g.add(sh);
  const bookGeo = new THREE.BoxGeometry(0.07, 0.42, 0.3);
  const books = new THREE.InstancedMesh(bookGeo, new THREE.MeshStandardMaterial({ roughness: 0.8 }), 140);
  const dummy = new THREE.Object3D();
  const col = new THREE.Color();
  let n = 0;
  for (let row = 0; row < 5; row++) {
    let x = -SW / 2 + 0.1;
    let k = 0;
    while (x < SW / 2 - 0.12 && n < 140) {
      const r = (Math.sin(row * 12.9898 + k * 78.233) * 43758.5453) % 1;
      const u = Math.abs(r);
      k++;
      if (u > 0.9) {
        x += 0.16; // a gap where something is out on loan
        continue;
      }
      const hgt = 0.72 + u * 0.3;
      const wdt = 0.8 + ((u * 7) % 1) * 0.7;
      dummy.position.set(S.x + x, 0.085 + row * 0.59 + (0.42 * hgt) / 2, S.z + 0.02);
      dummy.scale.set(wdt, hgt, 1);
      dummy.rotation.set(0, 0, u > 0.82 ? 0.22 : 0);
      dummy.updateMatrix();
      books.setMatrixAt(n, dummy.matrix);
      books.setColorAt(n, col.set(BOOK_COLORS[Math.floor(u * 97) % BOOK_COLORS.length]));
      n++;
      x += 0.07 * wdt + 0.012;
    }
  }
  books.count = n;
  books.castShadow = false;
  g.add(books);

  // Her desk: the atlas, a press, brushes, the tin, a green lamp
  const dk = new THREE.Group();
  dk.add(at(box(1.55, 0.06, 0.82, woodL), 0, 0.84, 0));
  dk.add(at(box(1.45, 0.12, 0.72, woodD), 0, 0.76, 0));
  for (const [x, z] of [[-0.68, -0.32], [0.68, -0.32], [-0.68, 0.32], [0.68, 0.32]] as const) dk.add(at(box(0.08, 0.7, 0.08, wood), x, 0.35, z));
  dk.add(at(box(0.5, 0.36, 0.66, woodD), 0.45, 0.5, 0));
  // the atlas, open, under a sheet of blotting paper until the pages are dry
  const atlas = new THREE.Group();
  atlas.add(at(box(0.62, 0.035, 0.42, mat('#26335a')), 0, 0.018, 0));
  for (const sx of [-1, 1]) atlas.add(at(rot(box(0.29, 0.02, 0.38, paper), 0, 0, sx * -0.06), sx * 0.15, 0.05, 0));
  const blotter = at(box(0.3, 0.008, 0.4, mat('#d7c7e0')), 0.15, 0.068, 0);
  atlas.add(blotter);
  const plateM = ownMat('#f1e7d0');
  const plate = at(box(0.26, 0.004, 0.34, plateM), -0.15, 0.064, 0);
  atlas.add(plate);
  const dots = new THREE.Group();
  atlas.add(dots);
  atlas.position.set(-0.2, 0.87, -0.05);
  atlas.rotation.y = 0.12;
  dk.add(atlas);
  // book press
  const press = new THREE.Group();
  press.add(at(box(0.34, 0.04, 0.26, wood), 0, 0.02, 0), at(box(0.34, 0.04, 0.26, wood), 0, 0.2, 0));
  for (const sx of [-1, 1]) press.add(at(cyl(0.015, 0.015, 0.3, brass, 8), sx * 0.13, 0.15, 0));
  press.add(at(box(0.26, 0.1, 0.2, mat('#7c4a55')), 0, 0.09, 0), at(rot(cyl(0.012, 0.012, 0.18, brass, 6), 0, 0, Math.PI / 2), 0, 0.3, 0));
  press.position.set(0.48, 0.87, -0.18);
  dk.add(press);
  // brush jar, the tin, a cup
  dk.add(at(cyl(0.05, 0.045, 0.11, mat('#9fc5c9', { opacity: 0.8 }), 12), -0.62, 0.925, -0.26));
  for (let i = 0; i < 3; i++) dk.add(at(rot(cyl(0.008, 0.008, 0.24, mat(['#e2b45f', '#8a5a3c', '#3b3550'][i]), 6), 0.12 * (i - 1), 0, 0.1 * (i - 1)), -0.62 + (i - 1) * 0.02, 1.02, -0.26));
  const tin = new THREE.Group();
  tin.add(at(cyl(0.11, 0.11, 0.07, mat('#a63f3a', { metalness: 0.3, roughness: 0.5 }), 20), 0, 0.035, 0), at(cyl(0.115, 0.115, 0.015, mat('#c8553d', { metalness: 0.3, roughness: 0.5 }), 20), 0, 0.078, 0));
  tin.position.set(0.5, 0.87, 0.24);
  dk.add(tin);
  dk.add(at(cyl(0.045, 0.035, 0.07, mat('#f4f1de'), 12), -0.5, 0.905, 0.22));
  // green banker's lamp
  const lampM = ownMat('#3f7a5c', { emissive: '#7fd6a2', emissiveIntensity: 0.55 });
  dk.add(at(cyl(0.08, 0.1, 0.03, brass, 14), -0.05, 0.885, -0.3), at(cyl(0.012, 0.012, 0.26, brass, 8), -0.05, 1.02, -0.3));
  const shadeMesh = at(rot(scl(cyl(0.07, 0.11, 0.3, lampM, 14), 1, 1, 1), 0, 0, Math.PI / 2), -0.05, 1.17, -0.26);
  shadeMesh.castShadow = false;
  dk.add(shadeMesh);
  // the card she leaves when she steps out
  const card = new THREE.Group();
  card.add(at(rot(box(0.16, 0.11, 0.004, mat('#fbf6ea')), -0.35, 0, 0), 0, 0.055, 0));
  card.position.set(0.05, 0.87, 0.26);
  dk.add(card);
  dk.position.set(NOOK.desk.x, 0, NOOK.desk.z);
  interactive(dk, 'use:nell-desk', 'Nell’s desk');
  g.add(dk);
  addWarm('#ffd9a0', 1.25, 7, NOOK.desk.x - 0.7, 1.6, NOOK.desk.z + 0.7);

  // Stool
  const stool = new THREE.Group();
  stool.add(at(cyl(0.2, 0.2, 0.06, woodL, 16), 0, 0.53, 0));
  for (let i = 0; i < 3; i++) stool.add(at(rot(cyl(0.022, 0.028, 0.54, wood, 8), 0.12 * Math.cos(i * 2.09), 0, 0.12 * Math.sin(i * 2.09)), 0.13 * Math.sin(i * 2.09), 0.26, 0.13 * Math.cos(i * 2.09)));
  stool.position.set(NOOK.stool.x, 0, NOOK.stool.z);
  g.add(stool);

  // Returns cart
  const cart = new THREE.Group();
  for (const y of [0.22, 0.52, 0.82]) cart.add(at(box(0.46, 0.03, 0.72, wood), 0, y, 0));
  for (const [x, z] of [[-0.21, -0.33], [0.21, -0.33], [-0.21, 0.33], [0.21, 0.33]] as const) {
    cart.add(at(cyl(0.015, 0.015, 0.74, brass, 6), x, 0.46, z));
    cart.add(at(rot(cyl(0.05, 0.05, 0.03, mat('#2a2330'), 10), 0, 0, Math.PI / 2), x, 0.05, z));
  }
  for (let i = 0; i < 7; i++) cart.add(at(box(0.3, 0.36 - (i % 3) * 0.05, 0.06, mat(BOOK_COLORS[(i * 3) % BOOK_COLORS.length])), -0.03, 0.72 - (i % 3) * 0.025, -0.28 + i * 0.07));
  for (let i = 0; i < 5; i++) cart.add(at(box(0.3, 0.05, 0.22, mat(BOOK_COLORS[(i * 7 + 2) % BOOK_COLORS.length])), 0, 0.26 + i * 0.05, 0.12));
  cart.position.set(NOOK.cart.x, 0, NOOK.cart.z);
  cart.rotation.y = 0.12;
  g.add(cart);

  // Her chair and the tea table
  const ch = new THREE.Group();
  const cloth = mat('#8a7a3f');
  const clothD = mat('#75672f');
  ch.add(at(box(0.9, 0.3, 0.86, cloth), 0, 0.33, 0));
  ch.add(at(box(0.9, 0.95, 0.2, cloth), 0, 0.92, -0.36));
  for (const sx of [-1, 1]) {
    ch.add(at(box(0.18, 0.46, 0.86, clothD), sx * 0.5, 0.46, 0));
    ch.add(at(box(0.16, 0.5, 0.26, clothD), sx * 0.46, 1.12, -0.26));
  }
  for (const [x, z] of [[-0.4, -0.34], [0.4, -0.34], [-0.4, 0.34], [0.4, 0.34]] as const) ch.add(at(cyl(0.04, 0.03, 0.18, woodD, 8), x, 0.09, z));
  ch.add(at(rot(box(0.5, 0.02, 0.4, mat('#c8553d')), 0.2, 0, 0.5), 0.36, 0.72, -0.1)); // a blanket over the arm
  ch.position.set(NOOK.chair.x, 0, NOOK.chair.z);
  ch.rotation.y = NOOK.chair.yaw;
  g.add(ch);
  const tb = new THREE.Group();
  tb.add(at(cyl(0.26, 0.26, 0.04, woodL, 18), 0, 0.6, 0), at(cyl(0.035, 0.05, 0.58, wood, 8), 0, 0.3, 0), at(cyl(0.18, 0.2, 0.03, woodD, 14), 0, 0.015, 0));
  const pot = new THREE.Group();
  pot.add(at(scl(sphere(0.09, mat('#5b7fa6')), 1, 0.85, 1), 0, 0.08, 0), at(cyl(0.03, 0.04, 0.02, mat('#5b7fa6'), 10), 0, 0.16, 0), at(rot(cone(0.025, 0.1, mat('#5b7fa6'), 8), 0, 0, -1.1), 0.11, 0.1, 0), at(rot(torus(0.045, 0.012, mat('#5b7fa6'), Math.PI), 0, 0, Math.PI / 2), -0.1, 0.08, 0));
  pot.position.set(-0.04, 0.62, -0.03);
  tb.add(pot, at(cyl(0.04, 0.03, 0.055, mat('#f4f1de'), 12), 0.13, 0.648, 0.1));
  tb.position.set(NOOK.table.x, 0, NOOK.table.z);
  g.add(tb);

  // On the wall: an oval portrait nobody has labelled, and the hook where the stand's key hangs
  const frame = new THREE.Group();
  frame.add(scl(disc(0.2, mat('#3a271e'), 24), 0.8, 1, 1), at(scl(disc(0.17, mat('#cdbb98'), 24), 0.8, 1, 1), 0, 0, 0.004), at(scl(disc(0.07, mat('#8a7f86'), 16), 1, 1.15, 1), 0, 0.03, 0.008), at(scl(disc(0.11, mat('#4f6b5a'), 16), 1, 0.6, 1), 0, -0.1, 0.007));
  const frameHolder = new THREE.Group();
  frameHolder.add(frame);
  frameHolder.position.set(5.4, 2.25, NOOK.z0 + 0.02);
  g.add(frameHolder);

  // The stand where the finished atlas goes
  const stand = new THREE.Group();
  stand.add(at(cyl(0.2, 0.24, 0.04, woodD, 14), 0, 0.02, 0), at(cyl(0.04, 0.05, 1.0, wood, 8), 0, 0.52, 0));
  const lect = new THREE.Group();
  lect.add(box(0.66, 0.04, 0.46, woodL), at(box(0.62, 0.03, 0.42, mat('#26335a')), 0, 0.035, 0));
  for (const sx of [-1, 1]) lect.add(at(box(0.29, 0.02, 0.38, paper), sx * 0.15, 0.06, 0));
  const standDots = new THREE.Group();
  lect.add(standDots);
  lect.position.set(0, 1.06, 0.02);
  lect.rotation.x = 0.5;
  stand.add(lect);
  stand.position.set(8.0, 0, -0.55);
  stand.rotation.y = -0.5;
  interactive(stand, 'use:atlas', 'The atlas, plate XIV');
  g.add(stand);
  // Only the big pieces throw shadows; the small things on them would cost more than they show.
  for (const big of [sh, dk, ch, cart]) {
    big.traverse((o) => {
      const me = o as THREE.Mesh;
      if (me.isMesh) {
        const bb = me.geometry.boundingBox ?? (me.geometry.computeBoundingBox(), me.geometry.boundingBox!);
        me.castShadow = bb.getSize(new THREE.Vector3()).length() > 0.5;
      }
    });
  }
  for (const d of [atlas, card, lect, shadeMesh]) d.userData.dyn = true;
  const own: THREE.Mesh[] = [];
  const shell = new THREE.Group();
  for (const c of g.children.slice()) if ((c as THREE.Mesh).isMesh && !c.userData.floor && c !== books) shell.add(c);
  g.add(shell);
  for (const part of [shell, sh, dk, stool, cart, ch, tb, frameHolder, stand]) own.push(...mergeStatic(part));

  const starM = mat('#3d405b');
  const drawFlame = (into: THREE.Group, count: number, sc: number, ox: number) => {
    into.clear();
    const pts: [number, number][] = [[0, 0.62], [0.13, 0.42], [0.2, 0.2], [0.14, 0], [0, -0.1], [-0.14, 0], [-0.2, 0.2], [-0.13, 0.42], [0, -0.28], [0, -0.46], [-0.16, -0.46], [0.16, -0.46], [-0.16, -0.72], [0.16, -0.72]];
    for (let i = 0; i < Math.min(count, pts.length); i++) into.add(at(cyl(0.008, 0.008, 0.004, starM, 6), ox + pts[i][0] * sc, 0.068, -pts[i][1] * sc - 0.01));
  };

  let lastKey = '';
  return {
    root: g,
    own,
    set(stage, out) {
      const key = stage + ':' + out;
      if (key === lastKey) return;
      lastKey = key;
      card.visible = out;
      blotter.visible = stage === 0;
      stand.visible = stage >= 5;
      atlas.visible = stage < 5;
      plate.visible = stage >= 4;
      drawFlame(dots, stage === 4 ? 11 : 0, 0.2, -0.15);
      drawFlame(standDots, stage >= 5 ? 14 : 0, 0.2, -0.15);
    },
    update(t) {
      lampM.emissiveIntensity = 0.5 + Math.sin(t * 0.7) * 0.04;
    },
  };
}
