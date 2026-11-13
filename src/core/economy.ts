// Rewards, levels, quests and achievements. All derived from real recorded events.
//
// The wallet is never stored as a number. It is recomputed from the session
// history, one-time grants and purchases, so a reload, a crash mid-settlement
// or a second tab cannot credit the same session twice.

import { ITEM_BY_ID, STARTER_ITEMS } from './catalog';
import { MAX_OPEN_MS, MIN_REWARD_MS } from './engine';
import type { Grant, HistoryState, MainState, SessionRecord, Wallet } from './types';
import { MIN, addDays, dayKey, hashStr, rng, weekStart } from './util';

export function sessionRewards(focusMs: number, status: SessionRecord['status']): { coins: number; xp: number } {
  const ms = Math.min(Math.max(0, focusMs), MAX_OPEN_MS);
  if (ms < MIN_REWARD_MS || status === 'abandoned') return { coins: 0, xp: 0 };
  const minutes = Math.floor(ms / MIN);
  let coins = minutes; // 1 coin per focused minute
  if (minutes >= 25) coins += 5;
  if (minutes >= 50) coins += 10;
  if (minutes >= 90) coins += 15;
  let xp = minutes * 2;
  if (status === 'completed') xp += 10;
  return { coins, xp };
}

export function xpForLevel(level: number): number {
  // Total XP required to *reach* `level`. Level 1 = 0 XP.
  if (level <= 1) return 0;
  return Math.round(120 * Math.pow(level - 1, 1.6));
}

export function levelFromXp(xp: number): { level: number; into: number; span: number } {
  let level = 1;
  while (xpForLevel(level + 1) <= xp && level < 99) level++;
  const base = xpForLevel(level);
  const next = xpForLevel(level + 1);
  return { level, into: xp - base, span: next - base };
}

export function wallet(main: MainState, history: HistoryState): Wallet {
  let earned = 0;
  let xp = 0;
  for (const s of history.sessions) {
    earned += s.coins;
    xp += s.xp;
  }
  for (const g of main.grants) {
    earned += g.coins;
    xp += g.xp;
  }
  let spent = 0;
  for (const p of main.purchases) spent += p.price;
  return { coins: Math.max(0, earned - spent), xp, earnedCoins: earned, spentCoins: spent };
}

export function ownedItems(main: MainState): Set<string> {
  const set = new Set<string>(STARTER_ITEMS);
  for (const p of main.purchases) set.add(p.itemId);
  return set;
}

export type PurchaseResult =
  | { ok: true; main: MainState }
  | { ok: false; reason: 'unknown' | 'owned' | 'funds' | 'level' };

/** Validated purchase. Returns a new MainState or the reason it was refused. */
export function purchase(main: MainState, history: HistoryState, itemId: string, now: number): PurchaseResult {
  const item = ITEM_BY_ID[itemId];
  if (!item) return { ok: false, reason: 'unknown' };
  if (ownedItems(main).has(itemId)) return { ok: false, reason: 'owned' };
  const w = wallet(main, history);
  if (item.minLevel && levelFromXp(w.xp).level < item.minLevel) return { ok: false, reason: 'level' };
  if (w.coins < item.price) return { ok: false, reason: 'funds' };
  return { ok: true, main: { ...main, purchases: [...main.purchases, { itemId, price: item.price, at: now }] } };
}

/** Add a one-time grant. A key can only ever be granted once. */
export function addGrant(main: MainState, grant: Grant): MainState {
  if (main.grants.some((g) => g.key === grant.key)) return main;
  return { ...main, grants: [...main.grants, grant] };
}

// ---------------------------------------------------------------- day facts

export interface DayFacts {
  day: string;
  sessions: SessionRecord[];
  focusMs: number;
  completed: number;
  tasksDone: number;
  withIntention: number;
  breaksTaken: number;
  thoughtsResolved: number;
}

export function dayFacts(main: MainState, history: HistoryState, day: string): DayFacts {
  const sessions = history.sessions.filter((s) => dayKey(s.endedAt) === day && s.status !== 'abandoned');
  return {
    day,
    sessions,
    focusMs: sessions.reduce((a, s) => a + s.focusMs, 0),
    completed: sessions.filter((s) => s.status === 'completed').length,
    tasksDone: main.tasks.filter((t) => t.done && t.doneAt && dayKey(t.doneAt) === day).length,
    withIntention: sessions.filter((s) => !!s.intention).length,
    breaksTaken: sessions.filter((s) => (s.breakTakenMs ?? 0) >= MIN).length,
    thoughtsResolved: main.thoughts.filter((t) => t.resolved && dayKey(t.at) === day).length,
  };
}

// ---------------------------------------------------------------- daily quests

export interface Quest {
  id: string;
  title: string;
  detail: string;
  coins: number;
  progress: number;
  goal: number;
  done: boolean;
}

interface QuestDef {
  id: string;
  title: string;
  detail: string;
  coins: number;
  goal: number;
  measure: (f: DayFacts) => number;
}

const QUEST_POOL: QuestDef[] = [
  { id: 'spark', title: 'First spark', detail: 'Finish one focus session today.', coins: 8, goal: 1, measure: (f) => f.sessions.length },
  { id: 'steady45', title: 'Steady flame', detail: 'Focus for 45 minutes in total today.', coins: 14, goal: 45, measure: (f) => Math.floor(f.focusMs / MIN) },
  { id: 'steady90', title: 'Long burn', detail: 'Focus for 90 minutes in total today.', coins: 22, goal: 90, measure: (f) => Math.floor(f.focusMs / MIN) },
  { id: 'loop', title: 'Close a loop', detail: 'Complete one task.', coins: 10, goal: 1, measure: (f) => f.tasksDone },
  { id: 'name', title: 'Name it', detail: 'Start a session with a written intention.', coins: 6, goal: 1, measure: (f) => f.withIntention },
  { id: 'breathe', title: 'Breathe out', detail: 'Take a real break after a session.', coins: 6, goal: 1, measure: (f) => f.breaksTaken },
  { id: 'pair', title: 'Second wind', detail: 'Finish two sessions today.', coins: 12, goal: 2, measure: (f) => f.sessions.length },
];

/** Three quests per day, chosen deterministically from the date so every tab agrees. */
export function questsFor(main: MainState, history: HistoryState, day: string): Quest[] {
  const r = rng(hashStr('quests:' + day));
  const pool = [...QUEST_POOL];
  const picked: QuestDef[] = [pool.shift()!]; // 'spark' is always there: an easy first win
  // Never offer both total-minute quests on the same day.
  while (picked.length < 3 && pool.length) {
    const i = Math.floor(r() * pool.length);
    const q = pool.splice(i, 1)[0];
    if (q.id.startsWith('steady') && picked.some((p) => p.id.startsWith('steady'))) continue;
    picked.push(q);
  }
  const f = dayFacts(main, history, day);
  return picked.map((q) => {
    const progress = Math.min(q.goal, q.measure(f));
    return { id: q.id, title: q.title, detail: q.detail, coins: q.coins, progress, goal: q.goal, done: progress >= q.goal };
  });
}

// ---------------------------------------------------------------- streaks

export function activeDays(history: HistoryState): Set<string> {
  const set = new Set<string>();
  for (const s of history.sessions) if (s.status !== 'abandoned') set.add(dayKey(s.endedAt));
  return set;
}

/**
 * Current run of consecutive active days. A run stays alive through today even
 * if today has no session yet, so the number never drops while you are asleep.
 */
export function streaks(history: HistoryState, today: string): { current: number; longest: number; last7: number } {
  const days = activeDays(history);
  let current = 0;
  let cursor = days.has(today) ? today : addDays(today, -1);
  while (days.has(cursor)) {
    current++;
    cursor = addDays(cursor, -1);
  }
  let longest = 0;
  const sorted = [...days].sort();
  let run = 0;
  let prev = '';
  for (const d of sorted) {
    run = prev && addDays(prev, 1) === d ? run + 1 : 1;
    longest = Math.max(longest, run);
    prev = d;
  }
  let last7 = 0;
  for (let i = 0; i < 7; i++) if (days.has(addDays(today, -i))) last7++;
  return { current, longest, last7 };
}

// ---------------------------------------------------------------- achievements

export interface AchievementDef {
  id: string;
  name: string;
  detail: string;
  coins: number;
  glyph: string;
  test: (ctx: AchCtx) => boolean;
  progress?: (ctx: AchCtx) => [number, number];
}

export interface AchCtx {
  main: MainState;
  history: HistoryState;
  valid: SessionRecord[];
  totalMs: number;
  today: string;
}

const hours = (ms: number) => ms / 3_600_000;

export const ACHIEVEMENTS: AchievementDef[] = [
  { id: 'first-light', name: 'First Light', detail: 'Complete your first focus session.', coins: 20, glyph: '🕯', test: (c) => c.valid.length >= 1 },
  { id: 'just-started', name: 'Just Started', detail: 'Begin with five minutes and keep going past them.', coins: 15, glyph: '🌱', test: (c) => c.valid.some((s) => s.mode === 'juststart' && s.focusMs >= 10 * MIN) },
  { id: 'night-owl', name: 'Night Owl', detail: 'Finish a session after 9 pm.', coins: 15, glyph: '🦉', test: (c) => c.valid.some((s) => new Date(s.endedAt).getHours() >= 21 || new Date(s.endedAt).getHours() < 4) },
  { id: 'early-bird', name: 'Early Bird', detail: 'Finish a session before 8 am.', coins: 15, glyph: '🌅', test: (c) => c.valid.some((s) => { const h = new Date(s.endedAt).getHours(); return h >= 4 && h < 8; }) },
  { id: 'deep-diver', name: 'Deep Diver', detail: 'Focus for 50 minutes without pausing.', coins: 30, glyph: '🌊', test: (c) => c.valid.some((s) => s.focusMs >= 50 * MIN && s.pauses === 0) },
  { id: 'marathon', name: 'Slow Marathon', detail: 'Focus for 90 minutes in one session.', coins: 40, glyph: '⛰', test: (c) => c.valid.some((s) => s.focusMs >= 90 * MIN) },
  { id: 'regular-5', name: 'Settling In', detail: 'Reach 5 hours of total focus.', coins: 30, glyph: '📚', test: (c) => hours(c.totalMs) >= 5, progress: (c) => [Math.min(5, Math.floor(hours(c.totalMs))), 5] },
  { id: 'regular-25', name: 'Library Regular', detail: 'Reach 25 hours of total focus.', coins: 80, glyph: '🏛', test: (c) => hours(c.totalMs) >= 25, progress: (c) => [Math.min(25, Math.floor(hours(c.totalMs))), 25] },
  { id: 'regular-100', name: 'Keeper of the Wick', detail: 'Reach 100 hours of total focus.', coins: 250, glyph: '🔥', test: (c) => hours(c.totalMs) >= 100, progress: (c) => [Math.min(100, Math.floor(hours(c.totalMs))), 100] },
  { id: 'momentum', name: 'Quiet Momentum', detail: 'Study on 4 of the last 7 days.', coins: 35, glyph: '🌙', test: (c) => streaks(c.history, c.today).last7 >= 4, progress: (c) => [Math.min(4, streaks(c.history, c.today).last7), 4] },
  { id: 'explorer', name: 'World Explorer', detail: 'Study in every environment.', coins: 40, glyph: '🧭', test: (c) => new Set(c.valid.map((s) => s.envId)).size >= 3, progress: (c) => [new Set(c.valid.map((s) => s.envId)).size, 3] },
  { id: 'builder', name: 'Master Builder', detail: 'Fill five decoration spots in your sanctuary.', coins: 40, glyph: '🪴', test: (c) => Object.values(c.main.layout.slots).filter(Boolean).length >= 5, progress: (c) => [Math.min(5, Object.values(c.main.layout.slots).filter(Boolean).length), 5] },
  { id: 'adventurer', name: 'Exam Adventurer', detail: 'Complete ten tasks.', coins: 40, glyph: '🗺', test: (c) => c.main.tasks.filter((t) => t.done).length >= 10, progress: (c) => [Math.min(10, c.main.tasks.filter((t) => t.done).length), 10] },
  { id: 'cartographer', name: 'Cartographer', detail: 'Light 20 stars in your constellation.', coins: 45, glyph: '✨', test: (c) => c.valid.length >= 20, progress: (c) => [Math.min(20, c.valid.length), 20] },
  { id: 'clear-head', name: 'Clear Head', detail: 'Park five stray thoughts instead of chasing them.', coins: 20, glyph: '🅿', test: (c) => c.main.thoughts.length >= 5, progress: (c) => [Math.min(5, c.main.thoughts.length), 5] },
  { id: 'future-self', name: 'Dear Future Me', detail: 'Open a time capsule you sealed earlier.', coins: 25, glyph: '✉', test: (c) => c.main.capsules.some((x) => x.openedAt) },
  { id: 'recall', name: 'It Stuck', detail: 'Write down what you learned after five sessions.', coins: 30, glyph: '🧠', test: (c) => c.valid.filter((s) => (s.learned?.length ?? 0) > 0).length >= 5, progress: (c) => [Math.min(5, c.valid.filter((s) => (s.learned?.length ?? 0) > 0).length), 5] },
  { id: 'good-week', name: 'A Good Week', detail: 'Meet your weekly focus goal.', coins: 50, glyph: '🏮', test: (c) => { const ws = weekStart(c.today); const ms = c.valid.filter((s) => weekStart(dayKey(s.endedAt)) === ws).reduce((a, s) => a + s.focusMs, 0); return ms >= c.main.timer.weeklyGoalMin * MIN; } },
];

/** Returns ids of achievements that are newly satisfied. */
export function newAchievements(main: MainState, history: HistoryState, today: string): AchievementDef[] {
  const valid = history.sessions.filter((s) => s.status !== 'abandoned');
  const ctx: AchCtx = { main, history, valid, totalMs: valid.reduce((a, s) => a + s.focusMs, 0), today };
  return ACHIEVEMENTS.filter((a) => !main.achievements[a.id] && a.test(ctx));
}

export function achievementCtx(main: MainState, history: HistoryState, today: string): AchCtx {
  const valid = history.sessions.filter((s) => s.status !== 'abandoned');
  return { main, history, valid, totalMs: valid.reduce((a, s) => a + s.focusMs, 0), today };
}

/**
 * Apply everything that the current state has earned but not yet been granted:
 * daily quests for `today` and achievements. Idempotent by grant key.
 */
export function applyEarned(main: MainState, history: HistoryState, now: number): { main: MainState; fresh: Grant[] } {
  const today = dayKey(now);
  let next = main;
  const fresh: Grant[] = [];
  for (const q of questsFor(main, history, today)) {
    if (!q.done) continue;
    const key = `quest:${today}:${q.id}`;
    if (next.grants.some((g) => g.key === key)) continue;
    const g: Grant = { key, coins: q.coins, xp: 5, at: now, label: `Quest · ${q.title}` };
    next = addGrant(next, g);
    fresh.push(g);
  }
  for (const a of newAchievements(next, history, today)) {
    const key = `ach:${a.id}`;
    const g: Grant = { key, coins: a.coins, xp: 20, at: now, label: `Achievement · ${a.name}` };
    next = addGrant({ ...next, achievements: { ...next.achievements, [a.id]: now } }, g);
    fresh.push(g);
  }
  return { main: next, fresh };
}
