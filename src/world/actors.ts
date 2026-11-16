// Things that move about the room. A Mover follows a path over the nav grid;
// the PlayerCtl decides where your avatar goes and what it is sitting on.

import type { NavGrid, P } from '../core/nav';
import type { Interactable } from '../core/roomplan';
import type { Act, Avatar } from './avatar';

const TAU = Math.PI * 2;
export function turnToward(cur: number, target: number, maxStep: number): number {
  let d = (target - cur) % TAU;
  if (d > Math.PI) d -= TAU;
  if (d < -Math.PI) d += TAU;
  return Math.abs(d) <= maxStep ? target : cur + Math.sign(d) * maxStep;
}

export class Mover {
  x = 0;
  z = 0;
  yaw = 0;
  speed = 1.55;
  moving = false;
  private path: P[] = [];
  private done: (() => void) | null = null;
  private faceAfter: number | null = null;
  private glideT: { fx: number; fz: number; fy: number; tx: number; tz: number; ty: number; t: number; dur: number } | null = null;

  set(x: number, z: number, yaw: number) {
    this.x = x;
    this.z = z;
    this.yaw = yaw;
    this.stop();
  }

  get busy() {
    return this.moving || !!this.glideT;
  }

  walk(path: P[], done?: () => void, face?: number) {
    this.glideT = null;
    this.path = path.slice();
    this.done = done ?? null;
    this.faceAfter = face ?? null;
    this.moving = this.path.length > 0;
    if (!this.moving) this.finish();
  }

  /** A short straight move that ignores the grid: onto a seat, or off it. */
  glide(to: { x: number; z: number; yaw: number }, dur: number, done?: () => void) {
    this.path = [];
    this.moving = false;
    this.done = done ?? null;
    this.faceAfter = null;
    if (dur <= 0) {
      this.x = to.x;
      this.z = to.z;
      this.yaw = to.yaw;
      return this.finish();
    }
    this.glideT = { fx: this.x, fz: this.z, fy: this.yaw, tx: to.x, tz: to.z, ty: to.yaw, t: 0, dur };
  }

  stop() {
    this.path = [];
    this.moving = false;
    this.glideT = null;
    this.done = null;
    this.faceAfter = null;
  }

  private finish() {
    const d = this.done;
    this.done = null;
    if (this.faceAfter !== null) this.yaw = this.faceAfter;
    this.faceAfter = null;
    d?.();
  }

  update(dt: number) {
    const g = this.glideT;
    if (g) {
      g.t = Math.min(1, g.t + dt / g.dur);
      const e = g.t * g.t * (3 - 2 * g.t);
      this.x = g.fx + (g.tx - g.fx) * e;
      this.z = g.fz + (g.tz - g.fz) * e;
      this.yaw = turnToward(g.fy, g.ty, Math.abs(e) * TAU);
      if (g.t >= 1) {
        this.yaw = g.ty;
        this.glideT = null;
        this.finish();
      }
      return;
    }
    if (!this.moving) return;
    let step = this.speed * dt;
    while (step > 0 && this.path.length) {
      const p = this.path[0];
      const dx = p.x - this.x;
      const dz = p.z - this.z;
      const d = Math.hypot(dx, dz);
      if (d > 1e-4) this.yaw = turnToward(this.yaw, Math.atan2(dx, dz), dt * 9);
      if (d <= step) {
        this.x = p.x;
        this.z = p.z;
        step -= d;
        this.path.shift();
      } else {
        this.x += (dx / d) * step;
        this.z += (dz / d) * step;
        step = 0;
      }
    }
    if (!this.path.length) {
      this.moving = false;
      this.finish();
    }
  }
}

/** Your avatar: seated somewhere, standing, or on its way. */
export class PlayerCtl {
  m = new Mover();
  seat: Interactable | null = null;
  private avatar: Avatar | null = null;
  private nav: NavGrid | null = null;
  private things: Interactable[] = [];
  private keys = { x: 0, z: 0 };
  private act: Act = 'none';
  private actUntil = 0;
  private t = 0;
  /** True while something was asked of the avatar and it has not got there yet. */
  private errand = false;

  constructor(private onArrive: (id: string, action: string) => void) {}

  attach(avatar: Avatar) {
    this.avatar = avatar;
    if (this.seat) avatar.setStance('sit', { oy: this.seat.seat!.y, lounge: this.seat.seat!.lounge, desk: this.seat.id === 'deskchair' }, true);
    else avatar.setStance('stand', {}, true);
  }

  plan(nav: NavGrid, things: Interactable[]) {
    const first = !this.nav;
    this.nav = nav;
    this.things = things;
    const still = this.seat && things.find((t) => t.id === this.seat!.id && t.itemId === this.seat!.itemId);
    if (first || (this.seat && !still)) this.snapHome();
    else if (!this.seat && !nav.walkable(this.m.x, this.m.z)) {
      const p = nav.nearest(this.m.x, this.m.z);
      this.m.set(p.x, p.z, this.m.yaw);
    }
  }

  private get desk(): Interactable {
    return this.things.find((t) => t.id === 'deskchair')!;
  }

  get atDesk() {
    return this.seat?.id === 'deskchair';
  }

  get busy() {
    return this.m.busy || this.errand;
  }

  /** Be at the desk right now, without walking there. */
  snapHome() {
    const d = this.desk;
    if (!d?.seat) return;
    this.errand = false;
    this.setAct('none');
    this.seat = d;
    this.m.set(d.seat.x, d.seat.z, d.seat.yaw);
    this.avatar?.setStance('sit', { oy: d.seat.y, lounge: d.seat.lounge, desk: true }, true);
  }

  /** Do something with the hands, for a while or until told otherwise. */
  perform(a: Act, forSeconds = 0) {
    this.setAct(a, forSeconds);
  }

  /** Appear, standing, at a point (coming in from outside the room). */
  enterAt(p: P, yaw: number) {
    this.errand = false;
    this.seat = null;
    this.avatar?.setStance('stand', {}, true);
    const q = this.nav?.nearest(p.x, p.z) ?? p;
    this.m.set(q.x, q.z, yaw);
  }

  private setAct(a: Act, forSeconds = 0) {
    this.act = a;
    this.actUntil = forSeconds ? this.t + forSeconds : 0;
    this.avatar?.setAct(a);
  }

  /** Get up from whatever you are sitting on, then carry on. */
  private rise(then: () => void) {
    this.setAct('none');
    if (!this.seat || !this.nav) return then();
    const from = this.seat;
    this.seat = null;
    this.avatar?.setStance('stand');
    const out = this.nav.nearest(from.approach.x, from.approach.z);
    this.m.glide({ x: out.x, z: out.z, yaw: Math.atan2(out.x - this.m.x, out.z - this.m.z) }, 0.45, then);
  }

  private go(to: P, then: () => void, face?: number) {
    if (!this.nav) return;
    const path = this.nav.path({ x: this.m.x, z: this.m.z }, to);
    if (!path) {
      this.errand = false;
      return;
    }
    this.m.walk(path, then, face);
  }

  standUp(stretch = false) {
    if (!this.seat) return;
    this.errand = true;
    this.rise(() => {
      this.errand = false;
      if (stretch) this.setAct('stretch', 5);
    });
  }

  sit(it: Interactable, snap = false) {
    if (!it.seat || this.seat?.id === it.id) return;
    const seat = it.seat;
    if (snap) {
      this.m.stop();
      this.errand = false;
      this.setAct('none');
      this.seat = it;
      this.m.set(seat.x, seat.z, seat.yaw);
      this.avatar?.setStance('sit', { oy: seat.y, lounge: seat.lounge, desk: it.id === 'deskchair' }, true);
      this.onArrive(it.id, 'sat');
      return;
    }
    this.errand = true;
    this.rise(() =>
      this.go(
        it.approach,
        () => {
          this.avatar?.setStance('sit', { oy: seat.y, lounge: seat.lounge, desk: it.id === 'deskchair' });
          this.seat = it;
          this.m.glide({ x: seat.x, z: seat.z, yaw: seat.yaw }, 0.5, () => {
            this.errand = false;
            this.onArrive(it.id, 'sat');
          });
        },
        it.face,
      ),
    );
  }

  /** Walk up to something and do `action` there. */
  use(id: string, action: string, snap = false, at?: { approach: P; face: number }, actAs?: Act) {
    const it = this.things.find((t) => t.id === id);
    const where = at ?? it;
    if (!where) return;
    if (action === 'sit' && it) return this.sit(it, snap);
    const act: Act = actAs ?? (action === 'browse' ? 'read' : action === 'look' ? 'look' : action === 'talk' ? 'talk' : 'none');
    const arrive = () => {
      this.errand = false;
      this.m.yaw = where.face;
      this.setAct(act, act === 'none' || actAs ? 0 : action === 'talk' ? 0 : 40);
      this.onArrive(id, action);
    };
    if (snap || !this.nav) {
      if (this.nav) {
        this.seat = null;
        this.avatar?.setStance('stand', {}, true);
        const p = this.nav.nearest(where.approach.x, where.approach.z);
        this.m.set(p.x, p.z, where.face);
      }
      return arrive();
    }
    this.errand = true;
    this.rise(() => this.go(where.approach, arrive, where.face));
  }

  walkTo(p: P) {
    if (!this.nav) return;
    this.errand = true;
    this.rise(() => this.go(p, () => (this.errand = false)));
  }

  /** End whatever the hands are doing (a conversation closing, a card dismissed). */
  relax() {
    if (this.act !== 'none' && this.act !== 'stretch') this.setAct('none');
  }

  setKeys(x: number, z: number) {
    this.keys.x = x;
    this.keys.z = z;
  }

  update(t: number, dt: number, camYaw: number) {
    this.t = t;
    if (this.actUntil && t > this.actUntil) this.setAct('none');
    const k = this.keys;
    if ((k.x || k.z) && this.nav) {
      if (this.seat) {
        if (!this.m.busy) this.standUp();
      } else if (!this.errand || this.m.moving) {
        // Direct movement, relative to where the camera is looking.
        if (this.m.moving) {
          this.m.stop();
          this.errand = false;
        }
        if (this.act !== 'none') this.setAct('none');
        const len = Math.hypot(k.x, k.z);
        const fx = Math.sin(camYaw);
        const fz = Math.cos(camYaw);
        const dx = (k.z * fx - k.x * fz) / len;
        const dz = (k.z * fz + k.x * fx) / len;
        const step = this.m.speed * dt;
        const nx = this.m.x + dx * step;
        const nz = this.m.z + dz * step;
        if (this.nav.walkable(nx, nz)) {
          this.m.x = nx;
          this.m.z = nz;
        } else if (this.nav.walkable(nx, this.m.z)) this.m.x = nx;
        else if (this.nav.walkable(this.m.x, nz)) this.m.z = nz;
        this.m.yaw = turnToward(this.m.yaw, Math.atan2(dx, dz), dt * 10);
        this.avatar?.setWalking(true);
        return;
      }
    }
    this.m.update(dt);
    this.avatar?.setWalking(this.m.moving);
  }

  state() {
    return { x: this.m.x, z: this.m.z, yaw: this.m.yaw, seat: this.seat?.id ?? null, moving: this.m.busy, act: this.act };
  }
}
