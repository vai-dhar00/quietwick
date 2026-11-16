// A small framework for people who live in Quietwick.
//
// A resident has a routine that follows the clock (not the player), a memory
// of what you have said to each other, and authored dialogue that reads that
// memory. Nothing here is generated: every line was written by hand, and the
// conversation offers choices rather than pretending to understand free text.

import type { ResidentMemory } from './types';
import { DAY, MIN } from './util';

export interface TalkCtx {
  mem: ResidentMemory;
  now: number;
  hour: number;
  /** What she is doing right now. */
  activity: string;
  /** Completed focus sessions, ever. */
  sessions: number;
  /** A session ended within the last quarter of an hour. */
  justFinished: boolean;
  onBreak: boolean;
  /** Whole days since you last spoke. */
  daysAway: number;
  clues: Record<string, boolean>;
  solved: boolean;
  solvedAt?: number;
  pet: { name: string; kind: string; fav?: string } | null;
  player: string;
}

export interface TalkOption {
  id: string;
  label: string;
}

export interface TalkNode {
  id: string;
  /** Lines starting with "~" are narration, not speech. */
  lines: string[];
  options: TalkOption[];
}

export interface OptDef extends TalkOption {
  /** Node to go to, or null to end the conversation. */
  to: string | null;
  set?: Record<string, string>;
}

export interface NodeDef {
  lines: (c: TalkCtx) => string[];
  options: (c: TalkCtx) => OptDef[];
  /** Things the world should know happened: a clue shared, a mystery solved. */
  effects?: (c: TalkCtx) => string[];
}

export interface Greeting {
  id: string;
  /** Higher is chosen first when it applies. */
  prio: number;
  when: (c: TalkCtx) => boolean;
  text: (c: TalkCtx) => string;
}

export interface ActivityDef {
  /** Where she is, for the 3D room. */
  station: string;
  describe: (c: { stage: number }) => string;
  /** She can be spoken to while doing this. */
  open: boolean;
}

export interface ResidentDef {
  id: string;
  name: string;
  activityAt: (now: number) => string;
  activities: Record<string, ActivityDef>;
  greetings: Greeting[];
  nodes: Record<string, NodeDef>;
  /** First node of a conversation, given what she remembers. */
  entry: (c: TalkCtx) => string;
}

export function emptyMemory(): ResidentMemory {
  return { v: 1, talks: 0, fam: 0, facts: {}, seen: {}, recent: [] };
}

/** Repair anything missing so old or damaged saves still open. */
export function normMemory(m: Partial<ResidentMemory> | undefined): ResidentMemory {
  const e = emptyMemory();
  if (!m || typeof m !== 'object') return e;
  return {
    v: 1,
    met: typeof m.met === 'number' ? m.met : undefined,
    talks: typeof m.talks === 'number' ? m.talks : 0,
    lastTalk: typeof m.lastTalk === 'number' ? m.lastTalk : undefined,
    fam: typeof m.fam === 'number' ? m.fam : 0,
    famAt: typeof m.famAt === 'number' ? m.famAt : undefined,
    famSessions: typeof m.famSessions === 'number' ? m.famSessions : undefined,
    facts: m.facts && typeof m.facts === 'object' ? { ...m.facts } : {},
    seen: m.seen && typeof m.seen === 'object' ? { ...m.seen } : {},
    recent: Array.isArray(m.recent) ? m.recent.slice(-6) : [],
  };
}

export const FAM_MAX = 12;
/** Familiarity grows with ordinary visits: once per stretch of time, or once per session finished in between. */
export const FAM_GAP = 20 * MIN;

export function daysAway(mem: ResidentMemory, now: number): number {
  return mem.lastTalk ? Math.floor((now - mem.lastTalk) / DAY) : 0;
}

/** Pick the n-th variant as a topic is revisited; the last one repeats. */
export function byVisit<T>(variants: T[], seen: number): T {
  return variants[Math.min(variants.length - 1, Math.max(0, seen))];
}

/** Alternate between a few variants forever. */
export function cycle<T>(variants: T[], seen: number): T {
  return variants[((seen % variants.length) + variants.length) % variants.length];
}

export function pickGreeting(def: ResidentDef, c: TalkCtx): Greeting {
  const ok = def.greetings.filter((g) => g.when(c));
  const fresh = ok.filter((g) => !c.mem.recent.includes(g.id));
  const pool = fresh.length ? fresh : ok;
  // Most specific first; among equals, the one heard least; then the order they were written in.
  return pool.slice().sort((a, b) => b.prio - a.prio || (c.mem.seen[a.id] ?? 0) - (c.mem.seen[b.id] ?? 0))[0] ?? def.greetings[0];
}

export interface TalkStep {
  node: TalkNode | null;
  mem: ResidentMemory;
  effects: string[];
}

function build(def: ResidentDef, id: string, c: TalkCtx, lead: string[] = []): TalkStep {
  const nd = def.nodes[id];
  if (!nd) return { node: null, mem: c.mem, effects: [] };
  const lines = [...lead, ...nd.lines(c)];
  const options = nd.options(c).map(({ id: oid, label }) => ({ id: oid, label }));
  const seen = { ...c.mem.seen, [id]: (c.mem.seen[id] ?? 0) + 1 };
  const effects: string[] = [];
  for (const e of nd.effects?.(c) ?? []) {
    // "seen:x" is bookkeeping for the conversation itself; everything else is for the world.
    if (e.startsWith('seen:')) seen[e.slice(5)] = (seen[e.slice(5)] ?? 0) + 1;
    else effects.push(e);
  }
  return { node: { id, lines, options }, mem: { ...c.mem, seen }, effects };
}

/** Begin a conversation. Records the meeting, the visit and (sometimes) a little more familiarity. */
export function startTalk(def: ResidentDef, c0: TalkCtx): TalkStep {
  let mem = normMemory(c0.mem);
  const first = !mem.met;
  const earned = !mem.famAt || c0.now - mem.famAt >= FAM_GAP || c0.sessions > (mem.famSessions ?? 0);
  const c = { ...c0, mem, daysAway: daysAway(mem, c0.now) };
  let lead: string[] = [];
  if (!first) {
    const g = pickGreeting(def, c);
    lead = [g.text(c)];
    mem = { ...mem, recent: [...mem.recent, g.id].slice(-5), seen: { ...mem.seen, [g.id]: (mem.seen[g.id] ?? 0) + 1 } };
  }
  mem = {
    ...mem,
    met: mem.met ?? c0.now,
    talks: mem.talks + 1,
    lastTalk: c0.now,
    fam: earned ? Math.min(FAM_MAX, mem.fam + 1) : mem.fam,
    famAt: earned ? c0.now : mem.famAt,
    famSessions: earned ? c0.sessions : mem.famSessions,
  };
  const c2 = { ...c, mem };
  return build(def, def.entry(c2), c2, lead);
}

/** Take one of the options of the node you are on. */
export function choose(def: ResidentDef, c: TalkCtx, nodeId: string, optionId: string): TalkStep {
  const nd = def.nodes[nodeId];
  // Read the options as they were when the node was shown (before its own visit was counted).
  const shown = { ...c, mem: { ...c.mem, seen: { ...c.mem.seen, [nodeId]: Math.max(0, (c.mem.seen[nodeId] ?? 1) - 1) } } };
  const opt = nd?.options(shown).find((o) => o.id === optionId);
  if (!opt) return { node: null, mem: c.mem, effects: [] };
  let mem = c.mem;
  if (opt.set) mem = { ...mem, facts: { ...mem.facts, ...opt.set } };
  if (opt.to === null) return { node: null, mem, effects: [] };
  return build(def, opt.to, { ...c, mem });
}
