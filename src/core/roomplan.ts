// The floor plan of each room in plain numbers: where one can walk, what can be
// used and how. The 3D world, the companion, the residents and the text-only
// view all read the same plan, so an object is only "usable" if it is listed here.

import type { NavSpec, P, Rect } from './nav';
import type { EnvId } from './types';

/** What an object lets you do. One object may have several. */
export type Capability = 'seat' | 'shelf' | 'window' | 'light' | 'music' | 'perch' | 'scope' | 'resident';

export interface SeatSpec {
  x: number;
  y: number;
  z: number;
  yaw: number;
  /** 0 = upright chair, 1 = legs stretched out on something low. */
  lounge: number;
}

export interface Interactable {
  id: string;
  label: string;
  caps: Capability[];
  /** Where to stand to use it, and which way to face. */
  approach: P;
  face: number;
  seat?: SeatSpec;
  /** Where a companion settles on it. */
  perch?: { x: number; y: number; z: number };
  /** Slot it sits in, for purchased furniture. */
  slot?: string;
  itemId?: string;
}

export const SLOT_POS: Record<string, { x: number; z: number; yaw: number }> = {
  floorL: { x: -3.5, z: 1.3, yaw: 0.6 },
  floorR: { x: 3.5, z: -2.2, yaw: -0.5 },
};

export const DESK_SEAT: SeatSpec = { x: 0.4, y: 0, z: -0.5, yaw: 0, lounge: 0 };
const DESK_APPROACH: P = { x: 1.3, z: -0.75 };

interface ItemUse {
  label: string;
  caps: Capability[];
  seat?: { y: number; lounge: number; dz?: number };
  perch?: { y: number; dx?: number; dz?: number };
  /** Half-width of its footprint; 0 = can be walked over. */
  foot: number;
}

/** What purchased furniture can do. Anything not listed here is decoration only. */
export const ITEM_USE: Record<string, ItemUse> = {
  'decor-beanbag': { label: 'Beanbag', caps: ['seat', 'perch'], seat: { y: -0.2, lounge: 1, dz: 0.05 }, perch: { y: 0.58, dz: 0.1 }, foot: 0.5 },
  'decor-cushion': { label: 'Floor cushion', caps: ['seat', 'perch'], seat: { y: -0.4, lounge: 1 }, perch: { y: 0.16 }, foot: 0.3 },
  'decor-catbasket': { label: 'Wicker basket', caps: ['perch'], perch: { y: 0.1 }, foot: 0.35 },
  'decor-cattree': { label: 'Climbing perch', caps: ['perch'], perch: { y: 1.21, dx: -0.15 }, foot: 0.4 },
  'decor-floorlamp': { label: 'Paper floor lamp', caps: ['light'], foot: 0.25 },
  'decor-recordplayer': { label: 'Record player', caps: ['music'], foot: 0.4 },
  'decor-telescope': { label: 'Brass telescope', caps: ['scope'], foot: 0.45 },
  'decor-monstera': { label: 'Monstera', caps: [], foot: 0.35 },
  'decor-fern': { label: 'Hanging fern stand', caps: [], foot: 0.3 },
};

const rot = (dx: number, dz: number, yaw: number): P => ({ x: dx * Math.cos(yaw) + dz * Math.sin(yaw), z: -dx * Math.sin(yaw) + dz * Math.cos(yaw) });
const sq = (x: number, z: number, h: number): Rect => ({ x0: x - h, z0: z - h, x1: x + h, z1: z + h });

/** The librarian's nook, east of the library. */
export const NOOK = {
  x0: 5,
  x1: 8.4,
  z0: -4,
  z1: 0.9,
  stool: { x: 7.3, y: 0, z: -2.3, yaw: 0, lounge: 0 } as SeatSpec,
  chair: { x: 5.8, y: -0.08, z: 0.2, yaw: 0.3, lounge: 0.25 } as SeatSpec,
  desk: { x: 7.3, z: -1.6 },
  cart: { x: 5.45, z: -2.6 },
  shelves: { x: 6.7, z: -3.75 },
  table: { x: 6.75, z: 0.3 },
};

const MAIN_AREA: Rect = { x0: -4.65, z0: -3.6, x1: 4.7, z1: 3.65 };
const NOOK_AREA: Rect = { x0: 4.4, z0: -3.3, x1: 8.05, z1: 0.6 };

const COMMON_BLOCKS: Rect[] = [
  { x0: -0.98, z0: -0.16, x1: 1.78, z1: 1.0 }, // desk
  sq(0.4, -0.5, 0.3), // desk chair
  { x0: -3.15, z0: -3.95, x1: 0.15, z1: -3.3 }, // cabinet under the window
  { x0: 3.85, z0: -3.92, x1: 4.85, z1: -3.32 }, // wardrobe
];

const ENV_BLOCKS: Record<EnvId, Rect[]> = {
  library: [
    { x0: -5, z0: -3.9, x1: -4.42, z1: 0.8 }, // great bookshelf
    { x0: -4.3, z0: 0.1, x1: -3.85, z1: 0.6 }, // ladder
    { x0: -4.35, z0: 2.45, x1: -3.15, z1: 3.6 }, // armchair
    { x0: 5.55, z0: -4, x1: 7.85, z1: -3.5 }, // nook shelves
    { x0: 6.55, z0: -2.0, x1: 8.05, z1: -1.2 }, // nook desk
    sq(NOOK.stool.x, NOOK.stool.z, 0.22),
    { x0: 5.2, z0: -2.95, x1: 5.7, z1: -2.25 }, // returns cart
    { x0: 5.3, z0: -0.25, x1: 6.3, z1: 0.75 }, // her chair
    sq(NOOK.table.x, NOOK.table.z, 0.22),
  ],
  cabin: [
    { x0: -5, z0: -2.6, x1: -4.05, z1: -0.2 }, // hearth
    { x0: -4.9, z0: 0.15, x1: -4.05, z1: 1.2 }, // woodpile
  ],
  observatory: [
    { x0: -4.75, z0: -3.55, x1: -2.05, z1: -0.85 }, // telescope dais
    { x0: -5, z0: 2.1, x1: -3.4, z1: 3.7 }, // orrery
  ],
};

export function navSpec(env: EnvId, slots: Record<string, string>, guestSeats: P[] = []): NavSpec {
  const blocks = [...COMMON_BLOCKS, ...ENV_BLOCKS[env]];
  for (const [slot, pos] of Object.entries(SLOT_POS)) {
    const use = ITEM_USE[slots[slot] ?? ''];
    const foot = slots[slot] ? (use ? use.foot : 0.35) : 0;
    if (foot > 0) blocks.push(sq(pos.x, pos.z, foot));
  }
  for (const g of guestSeats) blocks.push({ x0: g.x - 0.55, z0: g.z - 0.4, x1: g.x + 0.55, z1: g.z + 1.1 });
  return { areas: env === 'library' ? [MAIN_AREA, NOOK_AREA] : [MAIN_AREA], blocks };
}

/** Everything in the room that can be used, given what is placed in it. */
export function interactables(env: EnvId, slots: Record<string, string>): Interactable[] {
  const out: Interactable[] = [
    { id: 'deskchair', label: 'Your desk', caps: ['seat'], approach: DESK_APPROACH, face: -1.2, seat: DESK_SEAT },
    { id: 'window', label: 'Window', caps: ['window'], approach: { x: -1.5, z: -2.85 }, face: Math.PI },
  ];
  if (env === 'library') {
    out.push({ id: 'bookshelf', label: 'Bookshelf', caps: ['shelf'], approach: { x: -4.0, z: -1.5 }, face: -Math.PI / 2 });
    out.push({
      id: 'armchair',
      label: 'Reading armchair',
      caps: ['seat', 'perch'],
      approach: { x: -3.0, z: 3.55 },
      face: 0.75 + Math.PI,
      seat: { x: -3.72, y: -0.08, z: 3.03, yaw: 0.75, lounge: 0.25 },
      perch: { x: -3.72, y: 0.48, z: 3.03 },
    });
  }
  for (const [slot, pos] of Object.entries(SLOT_POS)) {
    const itemId = slots[slot];
    const use = itemId ? ITEM_USE[itemId] : undefined;
    if (!use || !use.caps.length) continue;
    // Stand on the side of the object that faces the middle of the room.
    const d = Math.hypot(0.4 - pos.x, 0.3 - pos.z) || 1;
    const reach = use.foot + 0.55;
    const approach = { x: pos.x + ((0.4 - pos.x) / d) * reach, z: pos.z + ((0.3 - pos.z) / d) * reach };
    const it: Interactable = { id: 'slot:' + slot, label: use.label, caps: use.caps, approach, face: Math.atan2(pos.x - approach.x, pos.z - approach.z), slot, itemId };
    if (use.seat) {
      const o = rot(0, use.seat.dz ?? 0, pos.yaw);
      it.seat = { x: pos.x + o.x, y: use.seat.y, z: pos.z + o.z, yaw: pos.yaw, lounge: use.seat.lounge };
    }
    if (use.perch) {
      const o = rot(use.perch.dx ?? 0, use.perch.dz ?? 0, pos.yaw);
      it.perch = { x: pos.x + o.x, y: use.perch.y, z: pos.z + o.z };
    }
    out.push(it);
  }
  return out;
}

export interface PetSpot {
  id: string;
  label: string;
  x: number;
  y: number;
  z: number;
  yaw: number;
  /** What the companion tends to do here. */
  kind: 'floor' | 'perch' | 'window' | 'warm';
  /** Interactable it belongs to, when it is furniture. */
  of?: string;
}

/** Places a companion may choose to be. Furniture you own adds to the list. */
export function petSpots(env: EnvId, slots: Record<string, string>): PetSpot[] {
  const out: PetSpot[] = [
    { id: 'desk-side', label: 'by your desk', x: 1.75, y: 0, z: 1.5, yaw: -0.5, kind: 'floor' },
    { id: 'rug', label: 'on the rug', x: -0.5, y: 0, z: 1.55, yaw: 0.4, kind: 'floor' },
    { id: 'window', label: 'at the window', x: -2.3, y: 0, z: -2.85, yaw: Math.PI, kind: 'window' },
  ];
  if (env === 'library') {
    out.push({ id: 'ladder', label: 'by the ladder', x: -3.55, y: 0, z: 0.95, yaw: -1.2, kind: 'floor' });
    out.push({ id: 'nook-cart', label: 'on the returns cart', x: NOOK.cart.x, y: 0.86, z: NOOK.cart.z, yaw: 0.9, kind: 'perch' });
    out.push({ id: 'nook-rug', label: 'in the nook', x: 6.3, y: 0, z: -1.0, yaw: 0.8, kind: 'floor' });
  }
  if (env === 'cabin') out.push({ id: 'hearth', label: 'by the fire', x: -3.55, y: 0, z: -1.4, yaw: -Math.PI / 2, kind: 'warm' });
  if (env === 'observatory') out.push({ id: 'dais', label: 'under the telescope', x: -1.75, y: 0, z: -1.6, yaw: -1.9, kind: 'floor' });
  for (const it of interactables(env, slots)) {
    if (!it.perch) continue;
    out.push({ id: it.id, label: 'on the ' + it.label.toLowerCase(), x: it.perch.x, y: it.perch.y, z: it.perch.z, yaw: it.seat?.yaw ?? 0.4, kind: 'perch', of: it.id });
  }
  return out;
}
