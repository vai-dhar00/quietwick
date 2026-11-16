// The companion in the room: carries out what the brain in core/pet.ts decides.

import type { NavGrid, P } from '../core/nav';
import { choosePet, energyRate, favourite, mulberry, patReply, spotKey, type PatReply, type PetPlan } from '../core/pet';
import type { PetSpot } from '../core/roomplan';
import type { PetMemory } from '../core/types';
import { Mover } from './actors';
import type { Companion } from './avatar';

export interface PetHooks {
  /** It settled somewhere, or finished looking over a new piece of furniture. */
  onSettle: (spotId: string) => void;
  onKnown: (key: string) => void;
}

export interface PetFrame {
  mem: PetMemory;
  hour: number;
  locked: boolean;
  calm: boolean;
  resting: boolean;
  /** Furniture the player is sitting on. */
  taken: string | null;
  player: P;
  focusMinutes: number;
}

export class PetCtl {
  m = new Mover();
  y = 0;
  energy = 0.55;
  here = '';
  private c: Companion | null = null;
  private nav: NavGrid | null = null;
  private spots: PetSpot[] = [];
  private plan: PetPlan | null = null;
  private phase: 'idle' | 'going' | 'doing' = 'idle';
  private until = 0;
  private hop: { fy: number; ty: number; t: number; dur: number } | null = null;
  private rand = mulberry((Date.now() / 1000) | 0);
  private zoomLeft = 0;
  private t = 0;
  private wasLocked = false;
  private placed = false;

  constructor(private hooks: PetHooks) {
    this.m.speed = 0.95;
  }

  attach(c: Companion | null) {
    this.c = c;
    this.placed = false;
    this.plan = null;
    this.phase = 'idle';
  }

  setRoom(nav: NavGrid, spots: PetSpot[], fresh: boolean) {
    this.nav = nav;
    this.spots = spots;
    if (fresh) this.placed = false;
    if (this.here && !spots.some((s) => s.id === this.here)) {
      // Its seat was moved or sold from under it.
      this.here = '';
      const p = nav.nearest(this.m.x, this.m.z);
      this.m.set(p.x, p.z, this.m.yaw);
      this.y = 0;
      this.plan = null;
      this.phase = 'idle';
    }
  }

  private spot(id: string | undefined) {
    return this.spots.find((s) => s.id === id);
  }

  /** On arriving in a room it is already wherever it likes best. */
  private place(f: PetFrame) {
    const s = favourite(f.mem, this.spots.filter((x) => x.of !== f.taken)) ?? this.spot('desk-side') ?? this.spots[0];
    if (!s) return;
    this.m.set(s.x, s.z, s.yaw);
    this.y = s.y;
    this.here = s.id;
    this.placed = true;
    const sleepy = f.hour >= 22 || f.hour < 7 || s.kind === 'perch';
    this.plan = { action: sleepy ? 'nap' : 'sit', spot: s.id, seconds: sleepy ? 120 : 30 };
    this.phase = 'doing';
    this.until = this.t + this.plan.seconds;
  }

  private moveTo(target: P & { y?: number; yaw?: number }, perch: boolean, done: () => void) {
    const nav = this.nav!;
    const start = () => {
      const foot = nav.nearest(target.x, target.z);
      const path = nav.path({ x: this.m.x, z: this.m.z }, foot);
      if (!path) return done();
      this.m.walk(
        path,
        () => {
          if (!perch) {
            if (target.yaw !== undefined) this.m.yaw = target.yaw;
            return done();
          }
          this.hop = { fy: 0, ty: target.y ?? 0, t: 0, dur: 0.5 };
          this.m.glide({ x: target.x, z: target.z, yaw: target.yaw ?? this.m.yaw }, 0.5, done);
        },
        undefined,
      );
    };
    if (this.y > 0.02) {
      // down from wherever it was sitting first
      const foot = nav.nearest(this.m.x, this.m.z);
      this.hop = { fy: this.y, ty: 0, t: 0, dur: 0.45 };
      this.m.glide({ x: foot.x, z: foot.z, yaw: Math.atan2(foot.x - this.m.x, foot.z - this.m.z) }, 0.45, start);
    } else start();
  }

  private begin(plan: PetPlan, f: PetFrame) {
    this.plan = plan;
    const s = this.spot(plan.spot);
    const arrive = () => {
      this.phase = 'doing';
      this.until = this.t + plan.seconds;
      if (s) this.here = s.id;
    };
    if (plan.action === 'visit') {
      this.here = '';
      this.phase = 'going';
      return this.moveTo({ x: f.player.x + 0.75, z: f.player.z + 0.55 }, false, () => {
        this.m.yaw = Math.atan2(f.player.x - this.m.x, f.player.z - this.m.z);
        arrive();
      });
    }
    if (plan.action === 'zoom') {
      this.here = '';
      this.zoomLeft = 3;
      this.phase = 'going';
      return this.zoomNext(arrive);
    }
    if (!s || s.id === this.here) return arrive();
    this.here = '';
    this.phase = 'going';
    this.moveTo(s, s.y > 0.02, arrive);
  }

  private zoomNext(done: () => void) {
    const floor = this.spots.filter((s) => s.y < 0.02);
    if (this.zoomLeft-- <= 0 || !floor.length) {
      this.m.speed = 0.95;
      return done();
    }
    this.m.speed = 3.3;
    const s = floor[Math.floor(this.rand() * floor.length)];
    this.moveTo({ x: s.x + (this.rand() - 0.5), z: s.z + (this.rand() - 0.5) }, false, () => this.zoomNext(done));
  }

  private finish() {
    const p = this.plan;
    if (!p) return;
    if (p.spot && (p.action === 'nap' || p.action === 'sit' || p.action === 'watch') && this.here === p.spot) this.hooks.onSettle(p.spot);
    if (p.action === 'investigate') {
      const s = this.spot(p.spot);
      if (s) {
        this.hooks.onKnown(spotKey(s));
        this.hooks.onSettle(s.id);
      }
    }
    this.plan = null;
    this.phase = 'idle';
  }

  pat(): PatReply {
    const r = patReply(this.plan?.action ?? 'sit', this.energy, this.rand);
    if (r === 'purr') this.c?.hop(this.t);
    else if (r === 'ignore') this.c?.lookAway(this.t);
    return r;
  }

  update(t: number, dt: number, f: PetFrame) {
    this.t = t;
    const c = this.c;
    if (!c || !this.nav) return;
    if (!c.walks) {
      // Owls and robots keep their post, as before.
      const s = this.spot('desk-side');
      if (s) this.m.set(s.x, s.z, s.yaw);
      this.y = 0;
      c.setMood(f.resting || (f.locked && f.focusMinutes >= 12) ? 'asleep' : 'awake');
      return;
    }
    if (!this.placed) this.place(f);
    // Focus began: anything lively stops, and it finds somewhere to be quiet.
    if (f.locked && !this.wasLocked && this.plan && ['visit', 'zoom', 'wander', 'investigate'].includes(this.plan.action)) {
      this.m.stop();
      this.m.speed = 0.95;
      this.hop = null;
      if (this.y > 0.02 && !this.here) this.y = 0;
      this.plan = null;
      this.phase = 'idle';
    }
    this.wasLocked = f.locked;

    if (this.phase === 'doing' && this.plan) {
      this.energy = Math.min(1, Math.max(0, this.energy + energyRate(this.plan.action) * dt));
      const evicted = this.here && f.taken && this.spot(this.here)?.of === f.taken;
      if (t >= this.until || evicted || (f.resting && this.plan.action !== 'nap')) this.finish();
    }
    if (this.phase === 'idle') {
      const plan = f.resting ? ({ action: 'nap', spot: this.here || undefined, seconds: 600 } as PetPlan) : choosePet({ spots: this.spots, here: this.here, energy: this.energy, mem: f.mem, hour: f.hour, locked: f.locked, calm: f.calm, taken: f.taken, rand: this.rand });
      this.begin(plan, f);
    }

    this.m.update(dt);
    const h = this.hop;
    if (h) {
      h.t = Math.min(1, h.t + dt / h.dur);
      this.y = h.fy + (h.ty - h.fy) * h.t + Math.sin(h.t * Math.PI) * 0.22;
      if (h.t >= 1) {
        this.y = h.ty;
        this.hop = null;
      }
    }
    const a = this.plan?.action;
    const doing = this.phase === 'doing';
    c.setMood(doing && a === 'nap' ? 'asleep' : 'awake');
    c.setAct(this.m.moving ? 'walk' : doing && a === 'groom' ? 'groom' : doing && a === 'watch' ? 'watch' : doing && a === 'investigate' ? 'sniff' : 'idle');
  }

  state() {
    return { x: this.m.x, y: this.y, z: this.m.z, here: this.here, action: this.plan?.action ?? null, phase: this.phase, energy: this.energy, moving: this.m.busy };
  }
}
