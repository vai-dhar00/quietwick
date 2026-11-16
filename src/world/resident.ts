// A resident in the room: where she is, what her hands are doing, and how she
// gets from one to the other. Her day is decided elsewhere (by the clock); this
// only carries it out.

import * as THREE from 'three';
import type { NavGrid, P } from '../core/nav';
import { NOOK, type Interactable } from '../core/roomplan';
import type { AvatarConfig } from '../core/types';
import { PlayerCtl } from './actors';
import { Avatar, type Act } from './avatar';

const LOOK: AvatarConfig = { skin: '#e3b796', hair: 'hair-bun', hairColor: '#6f6772', outfit: 'outfit-cardigan', outfitColor: '#4f6b5a', hat: 'hat-none', glasses: 'glasses-round' };

interface Station {
  thing: Interactable;
  act: Act;
}

const stand = (id: string, x: number, z: number, face: number): Interactable => ({ id, label: id, caps: [], approach: { x, z }, face });

const THINGS: Record<string, Interactable> = {
  stool: { id: 'stool', label: 'stool', caps: ['seat'], approach: { x: 6.45, z: -2.35 }, face: Math.PI / 2, seat: NOOK.stool },
  chair: { id: 'chair', label: 'chair', caps: ['seat'], approach: { x: 5.8, z: -0.7 }, face: 0, seat: NOOK.chair },
  shelves: stand('shelves', 6.7, -3.05, Math.PI),
  cart: stand('cart', 6.05, -2.6, -Math.PI / 2),
  rounds: stand('rounds', -4.0, -0.55, -Math.PI / 2),
  wall: stand('wall', 1.75, -2.75, Math.PI),
};

const ACTS: Record<string, [string, Act]> = {
  shelve: ['shelves', 'reach'],
  cart: ['cart', 'sort'],
  restore: ['stool', 'work'],
  tea: ['chair', 'sip'],
  read: ['chair', 'read'],
  doze: ['chair', 'sleep'],
  rounds: ['rounds', 'reach'],
  wall: ['wall', 'look'],
};

export class ResidentCtl {
  root: THREE.Group;
  private avatar: Avatar;
  private body: PlayerCtl;
  private nav: NavGrid | null = null;
  private activity = '';
  private act: Act = 'none';
  private talking = false;

  constructor() {
    this.avatar = new Avatar(LOOK, { look: 'librarian' });
    this.root = this.avatar.root;
    this.root.scale.setScalar(1.05);
    this.root.userData.action = 'use:nell';
    this.root.userData.label = 'Nell';
    this.body = new PlayerCtl((_id, action) => {
      // Arrived: take up whatever she came here to do.
      if (action === 'sat' && !this.talking) this.body.perform(this.act);
    });
    this.body.m.speed = 1.0;
    this.body.attach(this.avatar);
  }

  setNav(nav: NavGrid) {
    this.nav = nav;
    this.body.plan(nav, [...Object.values(THINGS), { id: 'deskchair', label: '', caps: [], approach: { x: 6.45, z: -2.35 }, face: 0, seat: NOOK.stool }]);
  }

  get present() {
    return this.root.visible;
  }

  /** Follow the day's routine. `snap` puts her there at once (first sight, reduced motion). */
  setActivity(activity: string, snap: boolean) {
    if (activity === this.activity) return;
    const first = !this.activity;
    const wasOut = !first && !this.root.visible;
    this.activity = activity;
    const a = ACTS[activity];
    this.root.visible = !!a;
    if (!a) return;
    // Back from an errand: she comes in at the far end of the nook, not out of thin air where she last stood.
    if (wasOut && !snap) this.body.enterAt({ x: 7.9, z: 0.35 }, -2.4);
    const [where, act] = a;
    this.act = act;
    const thing = THINGS[where];
    const now = snap || first;
    if (thing.seat) {
      if (this.body.seat?.id === thing.id) this.body.perform(act);
      else this.body.sit(thing, now);
      if (now) this.body.perform(act);
    } else this.body.use(thing.id, 'stand', now, undefined, act);
  }

  /** Turn to whoever is speaking, or go back to what she was doing. */
  talk(on: boolean, toward?: P) {
    if (on === this.talking) return;
    this.talking = on;
    if (on) {
      this.body.perform('talk');
      if (toward && !this.body.seat && !this.body.busy) this.body.m.yaw = Math.atan2(toward.x - this.body.m.x, toward.z - this.body.m.z);
    } else if (!this.body.busy) this.body.perform(this.act);
  }

  get pos(): P {
    return { x: this.body.m.x, z: this.body.m.z };
  }

  /** A comfortable place to stand and speak with her. */
  approach(): { approach: P; face: number } {
    const p = this.pos;
    let best: P = { x: p.x, z: p.z + 1.2 };
    let score = Infinity;
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      const c = { x: p.x + Math.sin(a) * 1.25, z: p.z + Math.cos(a) * 1.25 };
      if (!this.nav?.walkable(c.x, c.z)) continue;
      // Prefer standing where she is facing, and on the room side of her.
      const facing = Math.cos(a - this.body.m.yaw);
      const s = -facing * 1.2 + Math.hypot(c.x - 5.2, c.z + 0.6) * 0.15;
      if (s < score) {
        score = s;
        best = c;
      }
    }
    return { approach: best, face: Math.atan2(p.x - best.x, p.z - best.z) };
  }

  update(t: number, dt: number, reduced: boolean) {
    if (!this.root.visible) return;
    this.body.update(t, dt, 0);
    this.root.position.set(this.body.m.x, 0, this.body.m.z);
    this.root.rotation.y = this.body.m.yaw;
    this.avatar.update(t, dt, reduced);
  }

  state() {
    return { ...this.body.state(), activity: this.activity, visible: this.root.visible, talking: this.talking };
  }

  dispose() {
    this.root.removeFromParent();
  }
}
