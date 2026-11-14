import { beforeEach, describe, expect, it } from 'vitest';
import { addTask, deleteTask, forgetCorner, goTo, noteDiscovery, restoreCorner, saveCorner, setAudio, setBookmark, setLayer, setPrefs, takeHint } from '../src/core/actions';
import { wallet } from '../src/core/economy';
import { SessionController, getController, type SessionEvent } from '../src/core/session';
import { KEYS, SCHEMA_VERSION, Store, getStore, memoryKV, migrateMain, defaultMain } from '../src/core/store';
import { MIN } from '../src/core/util';
import { T0, rec } from './helpers';

/** A realistic profile exactly as Quietwick v1 wrote it (no v2 fields anywhere). */
function v1Profile() {
  const main = {
    version: 1, createdAt: T0 - 5 * 86_400_000, onboarded: true,
    avatar: { skin: '#d9a37c', hair: 'hair-bun', hairColor: '#3f7f8c', outfit: 'outfit-sweater', outfitColor: '#81b29a', hat: 'hat-none', glasses: 'glasses-none' },
    prefs: { quality: 'high', reducedMotion: false, timeOfDay: 'night', env: 'cabin', camera: { cabin: { pos: [5, 4, 6], target: [0, 1, 0] } }, zen: true, companion: 'comp-cat', companionAcc: 'acc-none', showAmbient: false, shareProgress: true, displayName: 'Vai', askReflection: true, notifyAsked: false, lampOn: false, envSound: true },
    timer: { pomodoroMin: 30, shortBreakMin: 5, longBreakMin: 15, longEvery: 4, deepMin: 50, deepBreakMin: 10, sprintMin: 40, sprintBreakMin: 8, customMin: 30, flexibleMin: 20, autoBreak: false, autoNext: false, halfwayCue: false, notify: true, dailyGoalMin: 90, weeklyGoalMin: 600 },
    audio: { master: 0.8, muted: true, layers: { rain: 0.6, fire: 0.3 }, cues: true, customPresets: [{ name: 'Mine', layers: { rain: 0.5 } }] },
    projects: [{ id: 'p_course', name: 'Coursework', color: '#e07a5f' }],
    tasks: [{ id: 't1', title: 'Review chapter 6', priority: 'high', done: false, createdAt: T0, order: 0, subtasks: [], projectId: 'p_course' }],
    thoughts: [{ id: 'th1', text: 'Call the bank', at: T0 }],
    capsules: [], grants: [{ key: 'ach:first-light', coins: 20, xp: 20, at: T0, label: 'Achievement · First Light' }],
    purchases: [{ itemId: 'decor-mug', price: 30, at: T0 }],
    layout: { slots: { deskL: 'decor-succulent', deskR: 'decor-mug', rug: 'decor-rug-moss' }, theme: 'theme-classic' },
    savedLayouts: [], achievements: { 'first-light': T0 }, recallSeen: {}, secrets: ['companion-pats'],
    somethingFromTheFuture: { keep: 'me' },
  };
  const history = { sessions: [rec({ id: 'old1', endedAt: T0 - 86_400_000, focusMs: 50 * MIN, projectId: 'p_course', envId: 'cabin' })] };
  return { main, history };
}

describe('v1 → v2 migration', () => {
  it('loads a v1 profile with everything intact and new fields defaulted', () => {
    const kv = memoryKV();
    const { main, history } = v1Profile();
    kv.setItem(KEYS.main, JSON.stringify(main));
    kv.setItem(KEYS.history, JSON.stringify(history));
    const before = kv.getItem(KEYS.main);
    const s = new Store(kv, T0);
    const m = s.get('main');
    expect(m.version).toBe(SCHEMA_VERSION);
    // nothing the user had is lost or altered
    expect(m.tasks).toEqual(main.tasks);
    expect(m.thoughts).toEqual(main.thoughts);
    expect(m.purchases).toEqual(main.purchases);
    expect(m.layout).toEqual(main.layout);
    expect(m.avatar).toEqual(main.avatar);
    expect(m.achievements).toEqual(main.achievements);
    expect(m.secrets).toEqual(['companion-pats']);
    expect(m.timer.pomodoroMin).toBe(30);
    expect(m.prefs.env).toBe('cabin');
    expect(m.prefs.zen).toBe(true);
    expect(m.prefs.lampOn).toBe(false);
    expect(m.prefs.camera.cabin.pos).toEqual([5, 4, 6]);
    // sound: their own levels and mute are kept, not replaced by the quieter new defaults
    expect(m.audio).toMatchObject({ master: 0.8, muted: true, layers: { rain: 0.6, fire: 0.3 } });
    expect(m.audio.customPresets.length).toBe(1);
    // unknown fields survive
    expect((m as unknown as { somethingFromTheFuture: unknown }).somethingFromTheFuture).toEqual({ keep: 'me' });
    // new fields have safe defaults
    expect(m.prefs.timerView).toBe('countdown');
    expect(m.prefs.calmVisuals).toBe(false);
    expect(m.prefs.hints).toEqual([]);
    expect(m.timer.justStartRoll).toBe(true);
    expect(m.visited).toContain('cabin');
    expect(m.prefs.envSound).toBe(false);
    // history and wallet are exactly what they were
    expect(s.get('history').sessions).toEqual(history.sessions);
    expect(wallet(m, s.get('history')).coins).toBe(65 + 20 - 30);
    // loading alone never rewrites storage, so a failed or abandoned upgrade cannot damage the source
    expect(kv.getItem(KEYS.main)).toBe(before);
    // and the migration is idempotent
    expect(migrateMain(m, 2)).toEqual(m);
  });

  it('repairs malformed collections instead of crashing', () => {
    const bad = { ...defaultMain(T0), tasks: 'oops', secrets: null, visited: undefined, prefs: { ...defaultMain(T0).prefs, hints: 7 } } as never;
    const m = migrateMain(bad, 1);
    expect(m.tasks).toEqual([]);
    expect(m.secrets).toEqual([]);
    expect(m.visited).toEqual(['library']);
    expect(m.prefs.hints).toEqual([]);
  });

  it('a v1 backup restores into a fresh v2 profile', () => {
    const { main, history } = v1Profile();
    const s = new Store(memoryKV(), T0);
    const res = s.importAll({ app: 'quietwick', exportedAt: T0, main, history });
    expect(res.ok).toBe(true);
    expect(s.get('main').version).toBe(SCHEMA_VERSION);
    expect(s.get('main').tasks[0].title).toBe('Review chapter 6');
    expect(s.get('history').sessions.length).toBe(1);
    expect(s.importAll('{broken').ok).toBe(false);
    expect(s.get('history').sessions.length).toBe(1); // a bad file changes nothing
  });
});

describe('Just Start: the choice shown is the behaviour', () => {
  function setup() {
    let now = T0;
    const store = new Store(memoryKV(), T0);
    const ctl = new SessionController(store, () => now);
    const events: SessionEvent[] = [];
    ctl.on((e) => events.push(e));
    return { store, ctl, events, adv: (ms: number) => (now += ms) };
  }

  it('"stop at five" ends at five minutes as a complete, rewarded session', () => {
    const { store, ctl, events, adv } = setup();
    ctl.start({ mode: 'juststart', roll: false });
    for (let i = 0; i < 6; i++) {
      adv(MIN);
      ctl.tick();
    }
    expect(store.get('active').session).toBeNull();
    const r = store.get('history').sessions[0];
    expect(r.focusMs).toBe(5 * MIN);
    expect(r.status).toBe('completed');
    expect(r.coins).toBe(5);
    expect(events.some((e) => e.type === 'rolling')).toBe(false);
  });

  it('"keep going" rolls on, and stopping at any point keeps what was earned', () => {
    const { store, ctl, adv } = setup();
    ctl.start({ mode: 'juststart', roll: true });
    for (let i = 0; i < 8; i++) {
      adv(MIN);
      ctl.tick();
    }
    expect(store.get('active').session).toBeTruthy();
    ctl.finishNow();
    expect(store.get('history').sessions[0]).toMatchObject({ focusMs: 8 * MIN, status: 'completed', coins: 8 });
  });

  it('remembers the last real setup, and Just Start does not overwrite it', () => {
    const { store, ctl, adv } = setup();
    ctl.start({ mode: 'deep', taskId: 't9', projectId: 'p_code', kind: 'code' });
    expect(store.get('main').lastSetup).toMatchObject({ mode: 'deep', minutes: 50, taskId: 't9', kind: 'code' });
    adv(MIN);
    ctl.discard();
    ctl.start({ mode: 'juststart' });
    expect(store.get('main').lastSetup!.mode).toBe('deep');
  });
});

describe('bookmark, favourite corner, notes (singleton store)', () => {
  beforeEach(() => getStore().resetAll());

  it('bookmarks attach to a task or stand alone, and clear cleanly', () => {
    const t = addTask({ title: 'Biology' })!;
    setBookmark(t.id, '  Open page 47 and finish question 3  ');
    expect(getStore().get('main').tasks[0].next).toBe('Open page 47 and finish question 3');
    setBookmark(undefined, 'Fix the auth function');
    expect(getStore().get('main').bookmark!.text).toBe('Fix the auth function');
    setBookmark(t.id, '');
    expect(getStore().get('main').tasks[0].next).toBeUndefined();
    // a bookmark for a task that no longer exists falls back to the general one instead of vanishing
    deleteTask(t.id);
    setBookmark(t.id, 'Still remembered');
    expect(getStore().get('main').bookmark!.text).toBe('Still remembered');
    setBookmark(undefined, '');
    expect(getStore().get('main').bookmark).toBeUndefined();
  });

  it('a corner is saved only on request and restores room, view, light and mix — never mute, volume or a timer', () => {
    expect(restoreCorner()).toBe(false);
    setPrefs({ timeOfDay: 'dusk', lampOn: true });
    setAudio({ master: 0.4, muted: true });
    setLayer('patter', 0.5);
    setLayer('rain', 0);
    setLayer('music', 0);
    saveCorner({ pos: [1, 2, 3], target: [0, 1, 0] });
    const c = getStore().get('main').corner!;
    expect(c).toMatchObject({ env: 'library', timeOfDay: 'dusk', lampOn: true, layers: { patter: 0.5 } });
    // wander off
    setPrefs({ timeOfDay: 'day', lampOn: false, camera: { library: { pos: [9, 9, 9], target: [0, 0, 0] } } });
    setLayer('patter', 0);
    setLayer('brown', 0.7);
    setAudio({ master: 0.9 });
    expect(restoreCorner()).toBe(true);
    const m = getStore().get('main');
    expect(m.prefs).toMatchObject({ env: 'library', timeOfDay: 'dusk', lampOn: true });
    expect(m.prefs.camera.library.pos).toEqual([1, 2, 3]);
    expect(m.audio.layers).toEqual({ patter: 0.5 });
    expect(m.audio.muted).toBe(true); // still muted
    expect(m.audio.master).toBe(0.9); // volume untouched
    expect(getStore().get('active').session).toBeNull(); // nothing started
    forgetCorner();
    expect(getStore().get('main').corner).toBeUndefined();
  });

  it('moving rooms keeps your sound mix unless you opted in', () => {
    getStore().update('history', () => ({ sessions: Array.from({ length: 12 }, (_, i) => rec({ id: 'h' + i, endedAt: T0 + i, focusMs: 90 * MIN })) }));
    setLayer('patter', 0.4);
    const before = { ...getStore().get('main').audio.layers };
    expect(goTo('cabin')).toBe(true);
    expect(getStore().get('main').audio.layers).toEqual(before);
    expect(getStore().get('main').visited).toEqual(['library', 'cabin']);
    setPrefs({ envSound: true });
    setAudio({ muted: true });
    goTo('observatory');
    expect(getStore().get('main').audio.layers).not.toEqual(before);
    expect(getStore().get('main').audio.muted).toBe(true);
  });

  it('discoveries and hints are recorded once and pay nothing', () => {
    const coins = () => wallet(getStore().get('main'), getStore().get('history')).coins;
    const c0 = coins();
    expect(noteDiscovery('book')).toBe(true);
    expect(noteDiscovery('book')).toBe(false);
    expect(coins()).toBe(c0);
    expect(takeHint('shop')).toBe(true);
    expect(takeHint('shop')).toBe(false);
    expect(getController()).toBeTruthy();
  });
});
