import { describe, expect, it } from 'vitest';
import { ACHIEVEMENTS, applyEarned, levelFromXp, ownedItems, purchase, questsFor, sessionRewards, streaks, wallet, xpForLevel } from '../src/core/economy';
import * as E from '../src/core/engine';
import { defaultMain } from '../src/core/store';
import { MIN, addDays } from '../src/core/util';
import { T0, rec } from './helpers';

const timer = defaultMain(T0).timer;

describe('engine: time is derived from timestamps', () => {
  it('counts elapsed time from the start timestamp, not from ticks', () => {
    const s = E.startSession({ mode: 'pomodoro', envId: 'library' }, timer, T0);
    expect(s.plannedMs).toBe(25 * MIN);
    // No ticks happened at all (tab was in the background) — time still moved.
    expect(E.elapsedMs(s, T0 + 7 * MIN)).toBe(7 * MIN);
    expect(E.remainingMs(s, T0 + 7 * MIN)).toBe(18 * MIN);
    expect(E.isDue(s, T0 + 25 * MIN - 1)).toBe(false);
    expect(E.isDue(s, T0 + 25 * MIN)).toBe(true);
  });

  it('pause and resume bank time and exclude the paused stretch', () => {
    let s = E.startSession({ mode: 'custom', minutes: 30, envId: 'library' }, timer, T0);
    s = E.pause(s, T0 + 10 * MIN);
    expect(s.status).toBe('paused');
    expect(E.elapsedMs(s, T0 + 20 * MIN)).toBe(10 * MIN);
    s = E.resume(s, T0 + 20 * MIN);
    expect(E.elapsedMs(s, T0 + 25 * MIN)).toBe(15 * MIN);
    expect(s.pauses).toBe(1);
    expect(E.dueAt(s)).toBe(T0 + 40 * MIN);
    expect(E.resume(s, T0 + 26 * MIN)).toBe(s); // resuming a running session is a no-op
  });

  it('extends a countdown and respects the hard cap', () => {
    let s = E.startSession({ mode: 'flexible', minutes: 20, envId: 'library' }, timer, T0);
    s = E.extend(s, 10 * MIN);
    expect(s.plannedMs).toBe(30 * MIN);
    s = E.extend(s, 1000 * MIN);
    expect(s.plannedMs).toBe(E.MAX_PLANNED_MS);
    const sw = E.startSession({ mode: 'stopwatch', envId: 'library' }, timer, T0);
    expect(E.extend(sw, 10 * MIN)).toBe(sw);
  });

  it('never credits more than the plan, however late completion is noticed', () => {
    const s = E.startSession({ mode: 'pomodoro', envId: 'library' }, timer, T0);
    const info = E.finishInfo(s, T0 + 9 * 60 * MIN);
    expect(info.focusMs).toBe(25 * MIN);
    expect(info.status).toBe('completed');
    expect(info.endedAt).toBe(T0 + 25 * MIN); // the true end, not when the tab woke up
  });

  it('stopwatch sessions are capped', () => {
    const s = E.startSession({ mode: 'stopwatch', envId: 'library' }, timer, T0);
    expect(E.elapsedMs(s, T0 + 100 * 60 * MIN)).toBe(E.MAX_OPEN_MS);
    expect(E.isDue(s, T0 + E.MAX_OPEN_MS)).toBe(true);
  });

  it('a clock moved backwards never produces negative or lost time', () => {
    let s = E.startSession({ mode: 'pomodoro', envId: 'library' }, timer, T0);
    s = E.beat(s, T0 + 10 * MIN).session;
    const back = T0 - 3 * 60 * MIN; // clock set back three hours
    expect(E.elapsedMs(s, back)).toBe(0); // raw read is clamped at zero
    const b = E.beat(s, back);
    expect(b.changed).toBe(true);
    expect(E.elapsedMs(b.session, back)).toBe(10 * MIN); // earned time kept
    expect(E.elapsedMs(b.session, back + 5 * MIN)).toBe(15 * MIN); // and keeps counting
  });

  it('a long unobserved gap (sleep / frozen tab / clock jump) asks instead of assuming', () => {
    let s = E.startSession({ mode: 'deep', envId: 'library' }, timer, T0);
    s = E.beat(s, T0 + 6 * MIN).session;
    s = E.beat(s, T0 + 12 * MIN).session;
    const wake = T0 + 12 * MIN + 30 * MIN;
    const b = E.beat(s, wake);
    expect(b.session.status).toBe('review');
    expect(b.session.gap).toEqual({ from: T0 + 12 * MIN, to: wake });
    expect(E.elapsedMs(b.session, wake)).toBe(12 * MIN);
    const none = E.resolveGap(b.session, 'none', wake);
    expect(none.status).toBe('running');
    expect(E.elapsedMs(none, wake)).toBe(12 * MIN);
    const all = E.resolveGap(b.session, 'all', wake);
    expect(E.elapsedMs(all, wake)).toBe(42 * MIN);
    // a gap that overshoots the plan is still capped by the plan
    const far = E.beat(s, T0 + 5 * 60 * MIN).session;
    expect(E.elapsedMs(E.resolveGap(far, 'all', T0 + 5 * 60 * MIN), T0 + 5 * 60 * MIN)).toBe(50 * MIN);
  });

  it('a short background gap is not treated as suspicious', () => {
    let s = E.startSession({ mode: 'pomodoro', envId: 'library' }, timer, T0);
    s = E.beat(s, T0 + 9 * MIN).session; // throttled background tab: one beat in nine minutes
    expect(s.status).toBe('running');
    expect(E.elapsedMs(s, T0 + 9 * MIN)).toBe(9 * MIN);
  });

  it('classifies short and early endings', () => {
    const s = E.startSession({ mode: 'pomodoro', envId: 'library' }, timer, T0);
    expect(E.finishInfo(s, T0 + 2 * MIN).status).toBe('abandoned');
    expect(E.finishInfo(s, T0 + 12 * MIN).status).toBe('ended-early');
    expect(E.finishInfo(s, T0 + 25 * MIN).status).toBe('completed');
  });

  it('validates durations', () => {
    expect(E.validMinutes('25')).toBe(25);
    expect(E.validMinutes(' 90 ')).toBe(90);
    expect(E.validMinutes('0')).toBeNull();
    expect(E.validMinutes('-5')).toBeNull();
    expect(E.validMinutes('abc')).toBeNull();
    expect(E.validMinutes('99999')).toBeNull();
    expect(E.validMinutes(NaN)).toBeNull();
    expect(E.validMinutes('12.4')).toBe(12);
  });

  it('gives a long break every fourth pomodoro', () => {
    expect(E.startSession({ mode: 'pomodoro', envId: 'library', cycle: 3 }, timer, T0).breakMs).toBe(5 * MIN);
    expect(E.startSession({ mode: 'pomodoro', envId: 'library', cycle: 4 }, timer, T0).breakMs).toBe(15 * MIN);
  });
});

describe('economy', () => {
  it('rewards scale with minutes and cannot be farmed by restarting', () => {
    expect(sessionRewards(2 * MIN, 'abandoned')).toEqual({ coins: 0, xp: 0 });
    expect(sessionRewards(2.9 * MIN, 'ended-early')).toEqual({ coins: 0, xp: 0 });
    expect(sessionRewards(10 * MIN, 'ended-early')).toEqual({ coins: 10, xp: 20 });
    expect(sessionRewards(25 * MIN, 'completed')).toEqual({ coins: 30, xp: 60 });
    expect(sessionRewards(50 * MIN, 'completed')).toEqual({ coins: 65, xp: 110 });
    expect(sessionRewards(90 * MIN, 'completed').coins).toBe(120);
    // five 5-minute sessions never beat one 25-minute session
    expect(5 * sessionRewards(5 * MIN, 'completed').coins).toBeLessThan(sessionRewards(25 * MIN, 'completed').coins);
    // absurd durations are capped
    expect(sessionRewards(100 * 60 * MIN, 'completed').coins).toBe(sessionRewards(E.MAX_OPEN_MS, 'completed').coins);
  });

  it('levels are monotonic', () => {
    expect(levelFromXp(0).level).toBe(1);
    expect(levelFromXp(xpForLevel(2)).level).toBe(2);
    expect(levelFromXp(xpForLevel(2) - 1).level).toBe(1);
    let prev = 0;
    for (let l = 2; l < 30; l++) {
      expect(xpForLevel(l)).toBeGreaterThan(prev);
      prev = xpForLevel(l);
    }
    const lv = levelFromXp(500);
    expect(lv.into).toBeGreaterThanOrEqual(0);
    expect(lv.into).toBeLessThan(lv.span);
  });

  it('wallet is derived, so purchases and balance always agree', () => {
    let main = defaultMain(T0);
    const history = { sessions: [rec({ endedAt: T0, focusMs: 50 * MIN })] }; // 65 coins
    expect(wallet(main, history).coins).toBe(65);
    expect(purchase(main, history, 'decor-telescope', T0)).toEqual({ ok: false, reason: 'level' });
    expect(purchase(main, history, 'decor-monstera', T0)).toEqual({ ok: false, reason: 'funds' });
    const ok = purchase(main, history, 'decor-mug', T0);
    expect(ok.ok).toBe(true);
    if (ok.ok) main = ok.main;
    expect(wallet(main, history).coins).toBe(35);
    expect(ownedItems(main).has('decor-mug')).toBe(true);
    expect(purchase(main, history, 'decor-mug', T0)).toEqual({ ok: false, reason: 'owned' });
    expect(purchase(main, history, 'nope', T0)).toEqual({ ok: false, reason: 'unknown' });
    expect(purchase(main, history, 'decor-succulent', T0)).toEqual({ ok: false, reason: 'owned' }); // starter item
  });

  it('quests and achievements are granted exactly once', () => {
    const main = defaultMain(T0);
    const history = { sessions: [rec({ endedAt: T0, focusMs: 25 * MIN })] };
    const a = applyEarned(main, history, T0);
    expect(a.fresh.some((g) => g.key === 'ach:first-light')).toBe(true);
    expect(a.fresh.some((g) => g.key.startsWith('quest:2026-11-13:spark'))).toBe(true);
    const b = applyEarned(a.main, history, T0 + 1000);
    expect(b.fresh).toEqual([]);
    expect(b.main).toBe(a.main);
    expect(wallet(b.main, history).coins).toBe(wallet(a.main, history).coins);
  });

  it('daily quests are deterministic per day and always three', () => {
    const main = defaultMain(T0);
    const h = { sessions: [] };
    const q1 = questsFor(main, h, '2026-11-13').map((q) => q.id);
    const q2 = questsFor(main, h, '2026-11-13').map((q) => q.id);
    expect(q1).toEqual(q2);
    expect(q1.length).toBe(3);
    expect(new Set(q1).size).toBe(3);
    for (let i = 0; i < 60; i++) {
      const ids = questsFor(main, h, addDays('2026-01-01', i)).map((q) => q.id);
      expect(ids.length).toBe(3);
      expect(ids.filter((x) => x.startsWith('steady')).length).toBeLessThanOrEqual(1);
    }
  });

  it('streaks survive until the end of the next day and never punish today', () => {
    const d = (n: number) => new Date(2026, 10, n, 12).getTime();
    const history = { sessions: [rec({ endedAt: d(9), focusMs: 20 * MIN }), rec({ endedAt: d(10), focusMs: 20 * MIN }), rec({ endedAt: d(11), focusMs: 20 * MIN })] };
    expect(streaks(history, '2026-11-11').current).toBe(3);
    expect(streaks(history, '2026-11-12').current).toBe(3); // today not studied yet: still alive
    expect(streaks(history, '2026-11-13').current).toBe(0);
    expect(streaks(history, '2026-11-13').longest).toBe(3);
    expect(streaks(history, '2026-11-13').last7).toBe(3);
  });

  it('every achievement has a unique id and a working test', () => {
    const ids = ACHIEVEMENTS.map((a) => a.id);
    expect(new Set(ids).size).toBe(ids.length);
    const main = defaultMain(T0);
    for (const a of ACHIEVEMENTS) {
      expect(() => a.test({ main, history: { sessions: [] }, valid: [], totalMs: 0, today: '2026-11-13' })).not.toThrow();
    }
  });
});
