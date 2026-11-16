// How a companion decides what to do next.
//
// Every choice is scored from a few plain things — how much energy it has, how
// fond it has grown of each spot, whether there is new furniture to inspect,
// whether you are busy — plus a little chance. It naps more than it does
// anything else, never asks for anything, and never comes to fetch you while
// you are focusing.

import type { PetSpot } from './roomplan';
import type { PetMemory } from './types';

export type PetAction = 'nap' | 'sit' | 'groom' | 'watch' | 'wander' | 'investigate' | 'visit' | 'zoom';

export interface PetPlan {
  action: PetAction;
  /** Spot to be at; undefined means "where I am" (or beside the player, for a visit). */
  spot?: string;
  seconds: number;
}

export interface PetCtx {
  spots: PetSpot[];
  /** Spot it is at now, or ''. */
  here: string;
  /** 0 = exhausted, 1 = full of beans. */
  energy: number;
  mem: PetMemory;
  hour: number;
  /** You are focusing: quiet choices only, and nowhere near the desk. */
  locked: boolean;
  /** Calm visuals or reduced motion: it simply sleeps. */
  calm: boolean;
  /** Furniture you are sitting on is yours for now. */
  taken: string | null;
  rand: () => number;
}

export function mulberry(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Perches it has not yet looked over. */
export function unknownSpots(spots: PetSpot[], mem: PetMemory): PetSpot[] {
  return spots.filter((s) => s.of && s.of.startsWith('slot:') && !mem.known.includes(spotKey(s)));
}

/** Furniture is remembered by what it is, so a new purchase in an old place is new again. */
export function spotKey(s: PetSpot): string {
  return s.id + '|' + s.label;
}

const fond = (mem: PetMemory, id: string) => mem.spots[id] ?? 0;

export function choosePet(c: PetCtx): PetPlan {
  const free = c.spots.filter((s) => !(c.taken && s.of === c.taken));
  const span = (lo: number, hi: number) => lo + c.rand() * (hi - lo);
  if (c.calm) {
    const best = free.slice().sort((a, b) => fond(c.mem, b.id) - fond(c.mem, a.id))[0];
    return { action: 'nap', spot: c.here || best?.id, seconds: 600 };
  }
  const night = c.hour >= 23 || c.hour < 6;
  const tired = 1 - c.energy;
  const options: { plan: PetPlan; score: number }[] = [];
  const add = (plan: PetPlan, score: number) => options.push({ plan, score: score + c.rand() * 0.35 });

  for (const s of free) {
    const f = fond(c.mem, s.id);
    const cosy = s.kind === 'perch' || s.kind === 'warm' ? 0.3 : 0;
    const stay = s.id === c.here ? 0.15 : 0;
    add({ action: 'nap', spot: s.id, seconds: span(90, 240) }, tired * 1.2 + f * 0.8 + cosy + stay + (night ? 0.2 : 0) + (c.locked ? 0.45 : 0));
    if (s.kind === 'window') add({ action: 'watch', spot: s.id, seconds: span(40, 90) }, 0.4 + f * 0.5 + c.energy * 0.2);
    else add({ action: 'sit', spot: s.id, seconds: span(30, 70) }, 0.25 + f * 0.4 + stay + (s.kind === 'perch' ? 0.1 : 0));
  }
  add({ action: 'groom', seconds: span(12, 20) }, 0.3);
  if (!c.locked) {
    for (const s of unknownSpots(free, c.mem)) add({ action: 'investigate', spot: s.id, seconds: span(9, 14) }, 1.4);
    const floor = free.filter((s) => s.kind !== 'perch' && s.id !== c.here);
    if (floor.length) add({ action: 'wander', spot: floor[Math.floor(c.rand() * floor.length)].id, seconds: span(8, 15) }, c.energy * 0.6 + 0.1);
    add({ action: 'visit', seconds: span(20, 40) }, c.energy * 0.5 + 0.2);
    if (c.energy > 0.75) add({ action: 'zoom', seconds: 6 }, (c.energy - 0.6) * 1.5);
  }
  options.sort((a, b) => b.score - a.score);
  return options[0]?.plan ?? { action: 'nap', spot: c.here, seconds: 120 };
}

/** What an action does to its energy, per second. */
export function energyRate(a: PetAction): number {
  switch (a) {
    case 'nap':
      return 1 / 260;
    case 'sit':
    case 'watch':
    case 'groom':
      return -1 / 900;
    case 'zoom':
      return -1 / 30;
    default:
      return -1 / 240;
  }
}

/** Settling somewhere makes it a little more of a favourite; everything else fades very slowly. */
export function settle(mem: PetMemory, spot: string, amount = 0.06): PetMemory {
  const spots: Record<string, number> = {};
  for (const [k, v] of Object.entries(mem.spots)) {
    const nv = k === spot ? v : v * 0.985;
    if (nv > 0.02) spots[k] = Math.round(nv * 1000) / 1000;
  }
  spots[spot] = Math.min(1, Math.round(((mem.spots[spot] ?? 0) + amount) * 1000) / 1000);
  return { ...mem, spots };
}

export function favourite(mem: PetMemory, spots: PetSpot[]): PetSpot | null {
  let best: PetSpot | null = null;
  for (const s of spots) if (fond(mem, s.id) >= 0.18 && (!best || fond(mem, s.id) > fond(mem, best.id))) best = s;
  return best;
}

export type PatReply = 'purr' | 'ignore' | 'sleepy';

/** It is a cat. Sometimes it wants the attention, sometimes it is busy, sometimes it is asleep. */
export function patReply(action: PetAction, energy: number, rand: () => number): PatReply {
  if (action === 'nap') return 'sleepy';
  if (action === 'visit') return 'purr';
  if (action === 'groom' || action === 'watch' || action === 'investigate') return rand() < 0.65 ? 'ignore' : 'purr';
  return rand() < 0.25 + (1 - energy) * 0.15 ? 'ignore' : 'purr';
}
