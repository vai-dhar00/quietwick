import { describe, expect, it } from 'vitest';
import { wallet } from '../src/core/economy';
import * as E from '../src/core/engine';
import { SessionController, type SessionEvent } from '../src/core/session';
import { insights, sessionsCsv, summarize, taskActualMs } from '../src/core/stats';
import { KEYS, Store, defaultMain, memoryKV } from '../src/core/store';
import type { SessionRecord } from '../src/core/types';
import { MIN, dayKey, weekStart } from '../src/core/util';
import { T0, rec } from './helpers';

describe('store', () => {
  it('persists and rehydrates, filling in fields added later', () => {
    const kv = memoryKV();
    const a = new Store(kv, T0);
    a.update('main', (m) => ({ ...m, onboarded: true, prefs: { ...m.prefs, env: 'cabin' } }));
    const raw = JSON.parse(kv.getItem(KEYS.main)!);
    delete raw.prefs.lampOn; // simulate an older save that lacks newer fields
    delete raw.secrets;
    kv.setItem(KEYS.main, JSON.stringify(raw));
    const b = new Store(kv, T0);
    expect(b.get('main').onboarded).toBe(true);
    expect(b.get('main').prefs.env).toBe('cabin');
    expect(b.get('main').prefs.lampOn).toBe(true);
    expect(b.get('main').secrets).toEqual([]);
  });

  it('two tabs never clobber each other', () => {
    const kv = memoryKV();
    const tabA = new Store(kv, T0);
    const tabB = new Store(kv, T0);
    tabA.update('main', (m) => ({ ...m, tasks: [...m.tasks, { id: 't1', title: 'A', priority: 'med', done: false, createdAt: T0, order: 0, subtasks: [] }] }));
    // tab B has a stale in-memory copy, but update() re-reads first
    tabB.update('main', (m) => ({ ...m, tasks: [...m.tasks, { id: 't2', title: 'B', priority: 'med', done: false, createdAt: T0, order: 1, subtasks: [] }] }));
    expect(tabB.get('main').tasks.map((t) => t.id)).toEqual(['t1', 't2']);
    tabA.externalChange(KEYS.main);
    expect(tabA.get('main').tasks.map((t) => t.id)).toEqual(['t1', 't2']);
  });

  it('survives corrupted storage', () => {
    const kv = memoryKV();
    kv.setItem(KEYS.main, '{not json');
    kv.setItem(KEYS.history, '"nope"');
    const s = new Store(kv, T0);
    expect(s.get('main').version).toBe(1);
    expect(s.get('history').sessions).toEqual([]);
  });

  it('import merges by id and cannot double-count', () => {
    const kv = memoryKV();
    const s = new Store(kv, T0);
    s.update('history', () => ({ sessions: [rec({ id: 'x1', endedAt: T0, focusMs: 25 * MIN })] }));
    const backup = JSON.parse(JSON.stringify(s.exportAll()));
    backup.history.sessions.push(rec({ id: 'x2', endedAt: T0 + MIN, focusMs: 25 * MIN }));
    expect(s.importAll(backup).ok).toBe(true);
    expect(s.importAll(backup).ok).toBe(true);
    expect(s.get('history').sessions.map((r) => r.id)).toEqual(['x1', 'x2']);
    expect(s.importAll({ hello: 1 }).ok).toBe(false);
  });
});

describe('session controller', () => {
  function setup() {
    const kv = memoryKV();
    let now = T0;
    const clock = () => now;
    const store = new Store(kv, T0);
    const ctl = new SessionController(store, clock);
    const events: SessionEvent[] = [];
    ctl.on((e) => events.push(e));
    return { kv, store, ctl, events, clock, set: (t: number) => (now = t), adv: (ms: number) => (now += ms) };
  }

  it('runs a full pomodoro: start → complete → rewards → history', () => {
    const { store, ctl, events, adv } = setup();
    expect(ctl.start({ mode: 'pomodoro', intention: 'Read chapter 4' })).toBeTruthy();
    for (let i = 0; i < 25 * 60; i += 30) {
      adv(30_000);
      ctl.tick();
    }
    expect(store.get('active').session).toBeNull();
    const h = store.get('history').sessions;
    expect(h.length).toBe(1);
    expect(h[0].status).toBe('completed');
    expect(h[0].focusMs).toBe(25 * MIN);
    expect(h[0].coins).toBe(30);
    expect(store.get('active').summaryId).toBe(h[0].id);
    expect(events.find((e) => e.type === 'completed')).toBeTruthy();
    // first session: achievement + quests were granted on top
    expect(wallet(store.get('main'), store.get('history')).coins).toBeGreaterThan(30);
    expect(store.get('main').achievements['first-light']).toBeTruthy();
  });

  it('completes correctly when the tab was throttled through the end', () => {
    const { store, ctl, adv } = setup();
    ctl.start({ mode: 'pomodoro' });
    adv(8 * MIN);
    ctl.tick();
    adv(9 * MIN);
    ctl.tick();
    adv(9 * MIN); // 26 minutes in: past the end
    ctl.tick();
    const h = store.get('history').sessions;
    expect(h.length).toBe(1);
    expect(h[0].focusMs).toBe(25 * MIN);
    expect(h[0].endedAt).toBe(T0 + 25 * MIN);
  });

  it('survives a reload: a new controller on the same storage resumes the session', () => {
    const { kv, ctl, clock, adv } = setup();
    ctl.start({ mode: 'custom', minutes: 30 });
    adv(10 * MIN);
    ctl.tick();
    const store2 = new Store(kv, clock()); // "reload"
    const ctl2 = new SessionController(store2, clock);
    expect(store2.get('active').session).toBeTruthy();
    expect(E.elapsedMs(store2.get('active').session!, clock())).toBe(10 * MIN);
    adv(5 * MIN);
    ctl2.tick();
    expect(E.remainingMs(store2.get('active').session!, clock())).toBe(15 * MIN);
  });

  it('two tabs finishing the same session award it once', () => {
    const { kv, store, ctl, clock, adv } = setup();
    const storeB = new Store(kv, clock());
    const ctlB = new SessionController(storeB, clock);
    ctl.start({ mode: 'pomodoro' });
    expect(ctlB.start({ mode: 'deep' })).toBeNull(); // tab B cannot start a second one
    for (let i = 0; i < 5; i++) {
      adv(5 * MIN);
      ctl.tick();
      ctlB.tick();
    }
    adv(1000);
    ctl.tick();
    ctlB.tick();
    ctl.tick();
    ctlB.tick();
    store.externalChange(null);
    storeB.externalChange(null);
    expect(store.get('history').sessions.length).toBe(1);
    expect(storeB.get('history').sessions.length).toBe(1);
    expect(wallet(store.get('main'), store.get('history')).coins).toBe(wallet(storeB.get('main'), storeB.get('history')).coins);
    expect(store.get('main').grants.filter((g) => g.key === 'ach:first-light').length).toBe(1);
  });

  it('a closed tab for hours puts the session in review, and "none" trims it', () => {
    const { kv, ctl, clock, adv } = setup();
    ctl.start({ mode: 'deep' });
    adv(6 * MIN);
    ctl.tick();
    adv(6 * MIN);
    ctl.tick();
    adv(3 * 60 * MIN); // laptop lid closed
    const store2 = new Store(kv, clock());
    const ctl2 = new SessionController(store2, clock);
    const ev: SessionEvent[] = [];
    ctl2.on((e) => ev.push(e));
    ctl2.tick();
    expect(store2.get('active').session!.status).toBe('review');
    expect(store2.get('history').sessions.length).toBe(0); // nothing awarded yet
    expect(ev.some((e) => e.type === 'review')).toBe(true);
    ctl2.resolveGap('none');
    expect(store2.get('active').session!.status).toBe('running');
    expect(E.elapsedMs(store2.get('active').session!, clock())).toBe(12 * MIN);
    ctl2.finishNow();
    const h = store2.get('history').sessions;
    expect(h[0].focusMs).toBe(12 * MIN);
    expect(h[0].status).toBe('ended-early');
  });

  it('review + "all" credits the plan at most and completes', () => {
    const { store, ctl, adv } = setup();
    ctl.start({ mode: 'pomodoro' });
    adv(5 * MIN);
    ctl.tick();
    adv(2 * 60 * MIN);
    ctl.tick();
    expect(store.get('active').session!.status).toBe('review');
    ctl.resolveGap('all');
    const h = store.get('history').sessions;
    expect(h.length).toBe(1);
    expect(h[0].focusMs).toBe(25 * MIN);
    expect(h[0].status).toBe('completed');
  });

  it('pause, resume, extend and end early', () => {
    const { store, ctl, adv } = setup();
    ctl.start({ mode: 'flexible', minutes: 20 });
    adv(6 * MIN);
    ctl.pause();
    adv(30 * MIN); // a long pause is not focus time and is not a suspicious gap
    ctl.tick();
    expect(store.get('active').session!.status).toBe('paused');
    ctl.resume();
    ctl.extend(10);
    expect(store.get('active').session!.plannedMs).toBe(30 * MIN);
    adv(4 * MIN);
    ctl.finishNow();
    const r = store.get('history').sessions[0];
    expect(r.focusMs).toBe(10 * MIN);
    expect(r.status).toBe('ended-early');
    expect(r.coins).toBe(10);
    expect(r.pauses).toBe(1);
  });

  it('very short sessions are recorded as abandoned and earn nothing', () => {
    const { store, ctl, adv, events } = setup();
    ctl.start({ mode: 'pomodoro' });
    adv(60_000);
    ctl.finishNow();
    const r = store.get('history').sessions[0];
    expect(r.status).toBe('abandoned');
    expect(r.coins).toBe(0);
    expect(store.get('active').summaryId).toBeNull();
    expect(events.some((e) => e.type === 'completed' || e.type === 'ended')).toBe(false);
    expect(wallet(store.get('main'), store.get('history')).coins).toBe(0);
  });

  it('discard leaves no record', () => {
    const { store, ctl, adv } = setup();
    ctl.start({ mode: 'pomodoro' });
    adv(10 * MIN);
    ctl.discard();
    expect(store.get('active').session).toBeNull();
    expect(store.get('history').sessions.length).toBe(0);
  });

  it('just-start rolls past five minutes and counts as completed', () => {
    const { store, ctl, adv, events } = setup();
    ctl.start({ mode: 'juststart' });
    for (let i = 0; i < 14; i++) {
      adv(MIN);
      ctl.tick();
    }
    expect(store.get('active').session).toBeTruthy();
    expect(events.filter((e) => e.type === 'rolling').length).toBe(1);
    ctl.finishNow();
    const r = store.get('history').sessions[0];
    expect(r.focusMs).toBe(14 * MIN);
    expect(r.status).toBe('completed');
    expect(store.get('main').achievements['just-started']).toBeTruthy();
  });

  it('break flow: break is timed, recorded on the session, then ends', () => {
    const { store, ctl, adv, events } = setup();
    ctl.start({ mode: 'pomodoro' });
    adv(9 * MIN);
    ctl.tick();
    adv(9 * MIN);
    ctl.tick();
    adv(7 * MIN);
    ctl.tick();
    ctl.startBreak();
    const b = store.get('active').session!;
    expect(b.phase).toBe('break');
    expect(b.plannedMs).toBe(5 * MIN);
    adv(5 * MIN);
    ctl.tick();
    expect(store.get('active').session).toBeNull();
    expect(events.some((e) => e.type === 'breakOver')).toBe(true);
    expect(store.get('history').sessions[0].breakTakenMs).toBe(5 * MIN);
    expect(store.get('history').sessions.length).toBe(1); // a break is not a session
  });

  it('auto-break and auto-next chain without double records', () => {
    const { store, ctl, adv } = setup();
    store.update('main', (m) => ({ ...m, timer: { ...m.timer, autoBreak: true, autoNext: true } }));
    ctl.start({ mode: 'pomodoro' });
    for (let i = 0; i < 5; i++) {
      adv(5 * MIN);
      ctl.tick();
    }
    expect(store.get('active').session!.phase).toBe('break');
    adv(5 * MIN);
    ctl.tick();
    expect(store.get('active').session!.phase).toBe('focus');
    for (let i = 0; i < 5; i++) {
      adv(5 * MIN);
      ctl.tick();
    }
    expect(store.get('history').sessions.length).toBe(2);
  });

  it('stopwatch counts up and settles with real time', () => {
    const { store, ctl, adv } = setup();
    ctl.start({ mode: 'stopwatch' });
    adv(4 * MIN);
    ctl.tick();
    adv(4 * MIN);
    ctl.tick();
    adv(4 * MIN);
    ctl.finishNow();
    const r = store.get('history').sessions[0];
    expect(r.focusMs).toBe(12 * MIN);
    expect(r.status).toBe('completed');
  });

  it('sessions that cross midnight belong to the day they ended', () => {
    const { store, ctl, set, adv } = setup();
    set(new Date(2026, 10, 13, 23, 50).getTime());
    ctl.start({ mode: 'pomodoro' });
    adv(8 * MIN);
    ctl.tick();
    adv(8 * MIN);
    ctl.tick();
    adv(9 * MIN);
    ctl.tick();
    const r = store.get('history').sessions[0];
    expect(dayKey(r.endedAt)).toBe('2026-11-14');
    expect(summarize(store.get('history'), r.endedAt).todayMs).toBe(25 * MIN);
  });

  it('links focus time to a task and reflection notes to the record', () => {
    const { store, ctl, adv } = setup();
    store.update('main', (m) => ({ ...m, tasks: [{ id: 't1', title: 'Essay', priority: 'high', done: false, createdAt: T0, order: 0, subtasks: [], estimateMin: 20, projectId: 'p_course' }] }));
    ctl.start({ mode: 'pomodoro', taskId: 't1', projectId: 'p_course' });
    for (let i = 0; i < 5; i++) {
      adv(5 * MIN);
      ctl.tick();
    }
    const id = store.get('history').sessions[0].id;
    ctl.annotate(id, { outcome: 'partial', rating: 9, learned: ['  thesis first  ', '', 'x'.repeat(500)] });
    const r = store.get('history').sessions[0];
    expect(taskActualMs(store.get('history')).get('t1')).toBe(25 * MIN);
    expect(r.outcome).toBe('partial');
    expect(r.rating).toBe(5);
    expect(r.learned!.length).toBe(2);
    expect(r.learned![1].length).toBe(200);
  });
});

describe('stats', () => {
  it('summarises and stays silent without enough data', () => {
    const main = defaultMain(T0);
    const few = { sessions: [rec({ endedAt: T0, focusMs: 25 * MIN })] };
    expect(insights(main, few, T0)).toEqual([]);
    const s = summarize(few, T0);
    expect(s.todayMs).toBe(25 * MIN);
    expect(s.count).toBe(1);
    expect(s.avgMs).toBe(25 * MIN);
  });

  it('week boundaries start on Monday', () => {
    expect(weekStart('2026-11-13')).toBe('2026-11-09');
    expect(weekStart('2026-11-09')).toBe('2026-11-09');
    expect(weekStart('2026-11-15')).toBe('2026-11-09');
    expect(weekStart('2026-11-16')).toBe('2026-11-16');
  });

  it('produces insights with their basis once there is data', () => {
    const main = defaultMain(T0);
    const sessions: SessionRecord[] = [];
    for (let i = 0; i < 6; i++) sessions.push(rec({ endedAt: new Date(2026, 10, 1 + i, 9, 50).getTime(), focusMs: 50 * MIN, projectId: 'p_course' }));
    for (let i = 0; i < 6; i++) sessions.push(rec({ endedAt: new Date(2026, 10, 1 + i, 20, 20).getTime(), focusMs: 20 * MIN, projectId: 'p_code' }));
    const out = insights(main, { sessions }, T0);
    expect(out.length).toBeGreaterThanOrEqual(2);
    expect(out[0].title).toContain('morning');
    for (const i of out) expect(i.basis.length).toBeGreaterThan(0);
  });

  it('CSV export escapes commas, quotes and formulas', () => {
    const main = defaultMain(T0);
    const csv = sessionsCsv(main, { sessions: [rec({ id: 'a', endedAt: T0, focusMs: 25 * MIN, intention: '=HYPERLINK("x"), then "rest"' })] });
    const lines = csv.split('\n');
    expect(lines.length).toBe(2);
    expect(lines[1]).toContain(`"'=HYPERLINK(""x""), then ""rest"""`);
  });
});
