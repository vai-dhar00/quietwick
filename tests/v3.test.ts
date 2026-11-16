import { describe, expect, it } from 'vitest';
import { afterExport, afterSnooze, backupDue, sinceBackup } from '../src/core/backup';
import { ITEMS, ITEM_BY_ID } from '../src/core/catalog';
import { SKY_AFTER_SESSIONS, clues, hint, threads, FLAME } from '../src/core/lore';
import { NavGrid, pathLength } from '../src/core/nav';
import { NELL, nellStage } from '../src/core/nell';
import { choosePet, favourite, mulberry, patReply, settle, spotKey, unknownSpots } from '../src/core/pet';
import { choose, emptyMemory, startTalk, FAM_GAP, type TalkCtx, type TalkStep } from '../src/core/resident';
import { DESK_SEAT, ITEM_USE, NOOK, interactables, navSpec, petSpots } from '../src/core/roomplan';
import { SessionController } from '../src/core/session';
import { KEYS, SCHEMA_VERSION, Store, defaultMain, memoryKV } from '../src/core/store';
import type { MainState, PetMemory, ResidentMemory } from '../src/core/types';
import { DAY, HOUR, MIN } from '../src/core/util';
import { T0, rec } from './helpers';

/** A realistic profile exactly as Quietwick v2 wrote it: no residents, no companion habits, no lore, no backup marks. */
function v2Profile() {
  const d = defaultMain(T0 - 9 * DAY) as unknown as Record<string, unknown>;
  for (const k of ['residents', 'pet', 'lore', 'backup']) delete d[k];
  const prefs = { ...(d.prefs as Record<string, unknown>), env: 'library', displayName: 'Vai', lampOn: false, timerView: 'elapsed', hints: ['shop'] };
  delete (prefs as Record<string, unknown>).backupReminders;
  delete (prefs as Record<string, unknown>).floorLampOn;
  const main = {
    ...d,
    version: 2,
    onboarded: true,
    prefs,
    audio: { master: 0.7, muted: false, layers: { patter: 0.4 }, favorite: { patter: 0.4 }, cues: true, customPresets: [] },
    tasks: [{ id: 't1', title: 'Problem set 4', priority: 'med', done: false, createdAt: T0, order: 0, subtasks: [], next: 'Start at question 3' }],
    thoughts: [{ id: 'th1', text: 'Renew library card', at: T0 }],
    purchases: [{ itemId: 'decor-beanbag', price: 120, at: T0 }, { itemId: 'decor-mug', price: 30, at: T0 }],
    layout: { slots: { deskL: 'decor-succulent', deskR: 'decor-mug', rug: 'decor-rug-moss', floorR: 'decor-beanbag' }, theme: 'theme-classic' },
    achievements: { 'first-light': T0 },
    secrets: ['wall-stars', 'book'],
    corner: { env: 'library', timeOfDay: 'night', lampOn: false, layers: { patter: 0.4 }, savedAt: T0 },
    bookmark: { text: 'Chapter 7, section 2', at: T0 },
    lastSetup: { mode: 'pomodoro', kind: 'study', taskId: 't1', at: T0 },
    visited: ['library', 'cabin'],
  };
  const history = { sessions: Array.from({ length: 8 }, (_, i) => rec({ id: 'v2s' + i, endedAt: T0 - (8 - i) * DAY, focusMs: 25 * MIN })) };
  return { main, history };
}

function storeFrom(p: { main: unknown; history: unknown }) {
  const kv = memoryKV();
  kv.setItem(KEYS.main, JSON.stringify(p.main));
  kv.setItem(KEYS.history, JSON.stringify(p.history));
  return { kv, s: new Store(kv, T0) };
}

describe('v2 → v3 migration', () => {
  it('opens a v2 profile with everything intact and the new state defaulted', () => {
    const p = v2Profile();
    const { kv, s } = storeFrom(p);
    const before = kv.getItem(KEYS.main);
    const m = s.get('main');
    expect(m.version).toBe(SCHEMA_VERSION);
    expect(m.tasks).toEqual(p.main.tasks);
    expect(m.thoughts).toEqual(p.main.thoughts);
    expect(m.purchases).toEqual(p.main.purchases);
    expect(m.layout).toEqual(p.main.layout);
    expect(m.audio).toMatchObject(p.main.audio);
    expect(m.corner).toEqual(p.main.corner);
    expect(m.bookmark).toEqual(p.main.bookmark);
    expect(m.secrets).toEqual(['wall-stars', 'book']);
    expect(m.achievements).toEqual(p.main.achievements);
    expect(m.visited).toEqual(['library', 'cabin']);
    expect(m.prefs.timerView).toBe('elapsed');
    expect(s.get('history').sessions.length).toBe(8);
    // new in v3
    expect(m.residents).toEqual({});
    expect(m.pet).toEqual({ v: 1, spots: {}, known: [], pats: 0 });
    expect(m.lore).toEqual({ v: 1, clues: {}, hints: 0 });
    expect(m.backup).toEqual({ sessionsAt: 0, changesAt: 0 });
    expect(m.prefs.backupReminders).toBe(true);
    expect(m.prefs.floorLampOn).toBe(true);
    // loading alone rewrites nothing
    expect(kv.getItem(KEYS.main)).toBe(before);
  });

  it('rebuilds damaged v3 blocks without touching the rest', () => {
    const p = v2Profile();
    const { s } = storeFrom({ main: { ...p.main, version: 3, residents: 'oops', pet: { spots: 3 }, lore: null, backup: [] }, history: p.history });
    const m = s.get('main');
    expect(m.residents).toEqual({});
    expect(m.pet.known).toEqual([]);
    expect(m.lore.clues).toEqual({});
    expect(m.backup.sessionsAt).toBe(0);
    expect(m.tasks.length).toBe(1);
  });

  it('a backup carries residents, companion habits and lore, and restores them elsewhere', () => {
    const { s } = storeFrom(v2Profile());
    const mem: ResidentMemory = { ...emptyMemory(), met: T0, talks: 3, fam: 2, facts: { study: 'code', keepsake: 'violet' }, seen: { work: 2 }, recent: ['g.rain'] };
    s.update('main', (m) => ({ ...m, residents: { nell: mem }, pet: { v: 1, spots: { 'slot:floorR': 0.4 }, known: ['slot:floorR|on the beanbag'], pats: 7 }, lore: { v: 1, clues: { sky: T0, plate: T0 }, hints: 1, solvedAt: T0 + 5 } }));
    const file = JSON.parse(JSON.stringify(s.exportAll()));
    const other = new Store(memoryKV(), T0);
    expect(other.importAll(file).ok).toBe(true);
    const m = other.get('main');
    expect(m.residents.nell).toEqual(mem);
    expect(m.pet.spots['slot:floorR']).toBe(0.4);
    expect(m.pet.pats).toBe(7);
    expect(m.lore.solvedAt).toBe(T0 + 5);
    expect(m.lore.clues.plate).toBe(T0);
    expect(other.get('history').sessions.length).toBe(8);
    // a v2 backup (none of the new blocks) still imports
    const older = new Store(memoryKV(), T0);
    const v2 = v2Profile();
    expect(older.importAll({ app: 'quietwick', exportedAt: T0, main: v2.main, history: v2.history }).ok).toBe(true);
    expect(older.get('main').residents).toEqual({});
    expect(older.get('main').bookmark?.text).toBe('Chapter 7, section 2');
  });
});

describe('backup reminder', () => {
  const base = () => ({ main: defaultMain(T0), history: { sessions: [] as ReturnType<typeof rec>[] } });
  it('follows progress, not the calendar', () => {
    const { main, history } = base();
    expect(backupDue(main, history, T0 + 400 * DAY)).toBe(false);
    for (let i = 0; i < 5; i++) history.sessions.push(rec({ endedAt: T0 + i * HOUR, focusMs: 25 * MIN }));
    expect(backupDue(main, history, T0)).toBe(false);
    history.sessions.push(rec({ endedAt: T0 + 6 * HOUR, focusMs: 25 * MIN }));
    expect(backupDue(main, history, T0)).toBe(true);
    expect(sinceBackup(main, history).sessions).toBe(6);
  });
  it('exporting or choosing "later" quiets it until there is new progress', () => {
    const { main, history } = base();
    for (let i = 0; i < 7; i++) history.sessions.push(rec({ endedAt: T0 + i * HOUR, focusMs: 25 * MIN }));
    const exported = afterExport(main, history, T0);
    expect(backupDue(exported, history, T0 + DAY)).toBe(false);
    expect(exported.backup.lastExportAt).toBe(T0);
    const later = afterSnooze(main, history, T0);
    for (let i = 0; i < 7; i++) history.sessions.push(rec({ endedAt: T0 + DAY + i * HOUR, focusMs: 25 * MIN }));
    expect(backupDue(later, history, T0 + DAY)).toBe(false); // still inside the three quiet days
    expect(backupDue(later, history, T0 + 4 * DAY)).toBe(true);
    expect(backupDue(exported, history, T0 + DAY)).toBe(true);
    expect(backupDue({ ...exported, prefs: { ...exported.prefs, backupReminders: false } }, history, T0 + DAY)).toBe(false);
  });
});

describe('breaks', () => {
  it('a short extension after a break adds to the break taken, and nothing restarts by itself', () => {
    let now = T0;
    const store = new Store(memoryKV(), T0);
    const ctl = new SessionController(store, () => now);
    ctl.start({ mode: 'pomodoro', cycle: 1 });
    for (let i = 0; i < 6; i++) {
      now += 5 * MIN;
      ctl.tick();
    }
    expect(store.get('history').sessions.length).toBe(1);
    ctl.startBreak();
    for (let i = 0; i < 2; i++) {
      now += 3 * MIN;
      ctl.tick();
    }
    expect(store.get('active').session).toBeNull(); // break over; no new focus session began
    const first = store.get('history').sessions[0].breakTakenMs!;
    expect(first).toBeGreaterThanOrEqual(5 * MIN);
    ctl.startBreak(2);
    expect(store.get('active').session?.phase).toBe('break');
    expect(store.get('active').session?.plannedMs).toBe(2 * MIN);
    now += 2 * MIN + 1000;
    ctl.tick();
    expect(store.get('active').session).toBeNull();
    expect(store.get('history').sessions[0].breakTakenMs!).toBeGreaterThanOrEqual(first + 2 * MIN);
    expect(store.get('history').sessions.length).toBe(1);
  });
});

describe('room plan and navigation', () => {
  const slots = { floorR: 'decor-beanbag', floorL: 'decor-monstera', rug: 'decor-rug-moss' };
  it('only lists things that can really be used', () => {
    const things = interactables('library', slots);
    const ids = things.map((t) => t.id);
    expect(ids).toEqual(expect.arrayContaining(['deskchair', 'window', 'bookshelf', 'armchair', 'slot:floorR']));
    expect(ids).not.toContain('slot:floorL'); // a monstera is only a plant
    expect(things.find((t) => t.id === 'slot:floorR')!.seat).toBeTruthy();
    expect(interactables('library', {}).some((t) => t.id.startsWith('slot:'))).toBe(false);
    expect(interactables('cabin', slots).some((t) => t.id === 'bookshelf')).toBe(false);
    // every usable item in the plan is a real shop item in a floor slot
    for (const id of Object.keys(ITEM_USE)) expect(['floorL', 'floorR']).toContain(ITEM_BY_ID[id]?.slot);
    // the shop has cheap decorations and usable furniture
    expect(ITEMS.filter((i) => i.cat === 'decor' && i.price > 0 && i.price <= 30).length).toBeGreaterThanOrEqual(4);
    expect(ITEMS.filter((i) => ITEM_USE[i.id]?.caps.length).length).toBeGreaterThanOrEqual(6);
  });

  it('finds a way round the furniture to every seat, and never through it', () => {
    const spec = navSpec('library', slots);
    const nav = new NavGrid(spec);
    const start = nav.nearest(1.3, -0.75);
    for (const it of interactables('library', slots)) {
      const path = nav.path(start, it.approach);
      expect(path, it.id).not.toBeNull();
      let a = start;
      for (const p of path!) {
        expect(nav.clear(a, p), `${it.id} leg`).toBe(true);
        for (const b of spec.blocks) expect(p.x > b.x0 && p.x < b.x1 && p.z > b.z0 && p.z < b.z1, `${it.id} inside a block`).toBe(false);
        a = p;
      }
    }
    // straight across the desk is not allowed; the walk goes round
    const round = nav.path({ x: 0.4, z: -1.2 }, { x: 0.4, z: 1.6 })!;
    expect(pathLength({ x: 0.4, z: -1.2 }, round)).toBeGreaterThan(3.2);
    expect(nav.walkable(0.4, 0.4)).toBe(false);
    expect(nav.walkable(DESK_SEAT.x, DESK_SEAT.z)).toBe(false);
  });

  it('the nook is part of the library and reachable; other rooms end at the east wall', () => {
    const lib = new NavGrid(navSpec('library', {}));
    expect(lib.path({ x: 1.3, z: -0.75 }, { x: 6.4, z: -1.0 })).not.toBeNull();
    expect(lib.walkable(NOOK.desk.x, NOOK.desk.z)).toBe(false);
    const cabin = new NavGrid(navSpec('cabin', {}));
    expect(cabin.walkable(6.4, -1.0)).toBe(false);
    const p = cabin.nearest(6.4, -1.0);
    expect(p.x).toBeLessThanOrEqual(4.75);
  });
});

// ---------------------------------------------------------------- Nell

function ctx(mem: ResidentMemory, over: Partial<TalkCtx> = {}): TalkCtx {
  return { mem, now: T0, hour: 10, activity: 'restore', sessions: 0, justFinished: false, onBreak: false, daysAway: 0, clues: { sky: false, wall: false, book: false, plate: false }, solved: false, pet: { name: 'Pip', kind: 'cat' }, player: 'Vai', ...over };
}
/** Walk a conversation: start, then take the given options in order. */
function talk(mem: ResidentMemory, over: Partial<TalkCtx>, picks: string[]): { steps: TalkStep[]; mem: ResidentMemory; effects: string[] } {
  const steps = [startTalk(NELL, ctx(mem, over))];
  const effects = [...steps[0].effects];
  for (const p of picks) {
    const last = steps[steps.length - 1];
    if (!last.node) throw new Error('conversation already over before ' + p);
    if (!last.node.options.some((o) => o.id === p)) throw new Error(`option ${p} not offered at ${last.node.id}: ${last.node.options.map((o) => o.id).join(',')}`);
    const st = choose(NELL, ctx(last.mem, over), last.node.id, p);
    steps.push(st);
    effects.push(...st.effects);
  }
  return { steps, mem: steps[steps.length - 1].mem, effects };
}
const said = (st: TalkStep) => st.node?.lines.join(' ') ?? '';

describe('Nell: memory and conversation', () => {
  it('introduces herself once, and remembers having met you', () => {
    const a = talk(emptyMemory(), {}, ['hi', 'bye']);
    expect(a.steps[0].node!.id).toBe('meet');
    expect(said(a.steps[0])).toContain('I’m Nell');
    expect(a.mem.met).toBe(T0);
    expect(a.mem.talks).toBe(1);
    expect(a.mem.fam).toBe(1);
    const b = talk(a.mem, { now: T0 + HOUR }, []);
    expect(b.steps[0].node!.id).not.toBe('meet');
    expect(said(b.steps[0])).not.toContain('I’m Nell');
  });

  it('asks a question on a later visit, remembers the answer, and refers back to it', () => {
    const first = talk(emptyMemory(), {}, ['hi', 'bye']).mem;
    const second = talk(first, { now: T0 + HOUR }, ['code']);
    expect(second.steps[0].node!.id).toBe('q.study');
    expect(second.mem.facts.study).toBe('code');
    expect(said(second.steps[1])).toContain('Latin with consequences');
    // some visits later she brings it up herself
    let mem = second.mem;
    const heard: string[] = [];
    for (let i = 0; i < 8; i++) {
      const t = talk(mem, { now: T0 + (i + 2) * DAY, activity: 'tea' }, []);
      heard.push(t.steps[0].node!.lines[0]);
      mem = t.mem;
    }
    expect(heard.some((l) => l.includes('what you told it'))).toBe(true);
  });

  it('does not repeat the same greeting on consecutive visits', () => {
    let mem = talk(emptyMemory(), {}, ['hi', 'bye']).mem;
    mem = { ...mem, facts: { study: 'words', drink: 'tea', margins: 'clean', hours: 'any' } };
    const lines: string[] = [];
    for (let i = 0; i < 10; i++) {
      const t = talk(mem, { now: T0 + (i + 1) * 3 * HOUR, activity: 'shelve' }, []);
      lines.push(t.steps[0].node!.lines[0]);
      mem = t.mem;
    }
    for (let i = 1; i < lines.length; i++) expect(lines[i]).not.toBe(lines[i - 1]);
    expect(new Set(lines).size).toBeGreaterThanOrEqual(6);
  });

  it('never scolds after a long absence, and familiarity cannot be farmed', () => {
    const met = talk(emptyMemory(), {}, ['hi', 'bye']).mem;
    const back = talk(met, { now: T0 + 30 * DAY }, []);
    const line = back.steps[0].node!.lines[0];
    expect(line).toContain('Nothing’s on fire');
    expect(line).not.toMatch(/where have you|missed|finally|long time/i);
    expect(back.mem.fam).toBe(2);
    // five quick visits in a row: one step of familiarity at most
    let mem = met;
    for (let i = 0; i < 5; i++) mem = talk(mem, { now: T0 + (i + 1) * 60_000 }, []).mem;
    expect(mem.fam).toBe(1);
    expect(talk(mem, { now: T0 + 5 * 60_000 + FAM_GAP }, []).mem.fam).toBe(2);
    expect(talk(mem, { now: T0 + 6 * 60_000, sessions: 1 }, []).mem.fam).toBe(2);
  });

  it('her project moves on with time and visits, without waiting on the player for most of it', () => {
    const m = { ...emptyMemory(), met: T0, talks: 1 };
    expect(nellStage(emptyMemory(), T0)).toBe(0);
    expect(nellStage(m, T0)).toBe(0);
    expect(nellStage(m, T0 + 2 * DAY)).toBe(1);
    expect(nellStage({ ...m, talks: 4 }, T0)).toBe(2);
    expect(nellStage(m, T0 + 40 * DAY)).toBe(3); // the missing plate is the only part that waits
    expect(nellStage({ ...m, talks: 9, facts: { solvedTalks: '9' } }, T0 + DAY, T0 + DAY - HOUR)).toBe(4);
    expect(nellStage({ ...m, talks: 11, facts: { solvedTalks: '9' } }, T0 + DAY, T0 + DAY - HOUR)).toBe(5);
    expect(nellStage({ ...m, talks: 9, facts: { solvedTalks: '9' } }, T0 + 3 * DAY, T0 + DAY)).toBe(5);
  });

  it('keeps a routine by the clock, and is sometimes simply not available', () => {
    const at = (h: number, min = 0) => NELL.activityAt(new Date(2026, 10, 16, h, min).getTime());
    expect(at(3)).toBe('doze');
    expect(at(12, 40)).toBe('out');
    expect(NELL.activities.doze.open).toBe(false);
    expect(NELL.activities.out.open).toBe(false);
    expect(at(10, 5)).toBe(at(10, 25)); // steady within a half hour
    const day = new Set<string>();
    for (let h = 0; h < 24; h++) for (const m of [0, 30]) day.add(at(h, m));
    for (const a of day) expect(NELL.activities[a], a).toBeTruthy();
    expect(day.size).toBeGreaterThanOrEqual(5);
  });
});

describe('the Small Flame', () => {
  /** Met, known a little, atlas far enough along to mention the missing plate. */
  const known = (): ResidentMemory => ({ ...emptyMemory(), met: T0 - 4 * DAY, talks: 4, fam: 3, famAt: T0 - DAY, facts: { study: 'code', drink: 'tea', margins: 'clean', hours: 'any' } });

  it('the plate is only mentioned once she knows you a little', () => {
    const stranger = { ...emptyMemory(), met: T0 - 4 * DAY, talks: 4, fam: 1, famAt: T0 - 60_000, facts: known().facts };
    const a = talk(stranger, { now: T0 }, ['work']);
    expect(a.steps[1].node!.options.some((o) => o.id === 'plate')).toBe(false);
    const b = talk(known(), { now: T0 }, ['work', 'plate']);
    expect(b.effects).toContain('clue:plate');
    expect(said(b.steps[2])).toContain('fourteen stars');
  });

  it('one clue alone gets a nudge towards the other, not the answer', () => {
    const sky = talk(known(), { clues: { sky: true, wall: false, book: false, plate: true } }, ['m.sky']);
    expect(said(sky.steps[1])).toContain('Kept where the lamp can’t find it');
    expect(sky.effects).toContain('clue:riddle');
    expect(sky.effects).not.toContain('solve');
    const wall = talk(known(), { clues: { sky: false, wall: true, book: false, plate: true } }, ['m.wall']);
    expect(said(wall.steps[1])).toContain('keep working under it');
    expect(wall.steps[0].node!.options.some((o) => o.id === 'm.both')).toBe(false);
    // without the plate she has nothing to connect it to
    const none = talk(known(), { clues: { sky: true, wall: true, book: false, plate: false } }, []);
    expect(none.steps[0].node!.options.some((o) => o.id.startsWith('m.'))).toBe(false);
  });

  it('with all three, a wrong count is forgiven and the right one tells the story', () => {
    const all = { clues: { sky: true, wall: true, book: true, plate: true } };
    const wrong = talk(known(), all, ['m.both', 'n12']);
    expect(wrong.steps[2].node!.id).toBe('m.wrong');
    expect(wrong.effects).not.toContain('solve');
    const again = talk(wrong.mem, all, ['m.both', 'n14', 'wait', 'who', 'and']);
    expect(again.effects).toEqual(expect.arrayContaining(['lamp:off', 'go:wall', 'solve']));
    expect(again.steps.map(said).join(' ')).toContain('I painted that wall');
    expect(again.mem.facts.solvedTalks).toBeTruthy();
    const end = choose(NELL, ctx(again.mem, all), 'm.s4', 'why');
    expect(said(end)).toContain('never once answered a letter');
    // afterwards the offer is gone and there is something new to ask
    const after = talk(again.mem, { ...all, solved: true, solvedAt: T0, now: T0 + HOUR }, []);
    const ids = after.steps[0].node!.options.map((o) => o.id);
    expect(ids).toContain('v');
    expect(ids.some((o) => o.startsWith('m.'))).toBe(false);
  });

  it('opens with real study, and offers plainer hints only when asked', () => {
    const main: MainState = defaultMain(T0);
    expect(clues(main, SKY_AFTER_SESSIONS - 1).skyOpen).toBe(false);
    expect(clues(main, SKY_AFTER_SESSIONS).skyOpen).toBe(true);
    expect(FLAME.length).toBe(14);
    expect(threads(main, 5)).toEqual([]);
    expect(hint(main, 0, false)).toContain('not the only one');
    const plain = { ...main, lore: { ...main.lore, hints: 1 } };
    expect(hint(plain, 0, false)).toContain('nook');
    const withPlate = { ...plain, lore: { ...plain.lore, clues: { plate: T0, sky: T0 } } };
    expect(hint(withPlate, 5, true)).toContain('lamp');
    const allThree = { ...withPlate, secrets: ['wall-stars'] };
    expect(threads(allThree, 5).length).toBe(3);
    expect(hint(allThree, 5, true)).toContain('Nell');
  });
});

// ---------------------------------------------------------------- the companion

describe('companion behaviour', () => {
  const slots = { floorR: 'decor-beanbag' };
  const spots = petSpots('library', slots);
  const mem: PetMemory = { v: 1, spots: {}, known: [], pats: 0 };
  const base = { spots, here: 'desk-side', energy: 0.6, mem, hour: 15, locked: false, calm: false, taken: null as string | null };

  it('while you focus it only ever does quiet things', () => {
    for (let seed = 1; seed <= 300; seed++) {
      const p = choosePet({ ...base, energy: (seed % 10) / 10, locked: true, rand: mulberry(seed) });
      expect(['nap', 'sit', 'groom', 'watch']).toContain(p.action);
    }
    expect(choosePet({ ...base, calm: true, rand: mulberry(3) }).action).toBe('nap');
  });

  it('varies what it does, and naps more when tired', () => {
    const count = (energy: number) => {
      const seen: Record<string, number> = {};
      for (let seed = 1; seed <= 400; seed++) {
        const a = choosePet({ ...base, energy, mem: { ...mem, known: spots.filter((s) => s.of).map(spotKey) }, rand: mulberry(seed) }).action;
        seen[a] = (seen[a] ?? 0) + 1;
      }
      return seen;
    };
    const lively = count(0.9);
    const tired = count(0.1);
    expect(Object.keys(lively).length).toBeGreaterThanOrEqual(4);
    expect(lively.visit ?? 0).toBeGreaterThan(0);
    expect(tired.nap ?? 0).toBeGreaterThan(lively.nap ?? 0);
    expect(tired.zoom ?? 0).toBe(0);
  });

  it('looks over new furniture once, then counts it among its places', () => {
    expect(unknownSpots(spots, mem).map((s) => s.id)).toEqual(['slot:floorR']);
    const p = choosePet({ ...base, rand: mulberry(7) });
    expect(p.action).toBe('investigate');
    expect(p.spot).toBe('slot:floorR');
    const after = { ...mem, known: [spotKey(spots.find((s) => s.id === 'slot:floorR')!)] };
    expect(unknownSpots(spots, after)).toEqual([]);
    // a different item in the same place is new again
    expect(unknownSpots(petSpots('library', { floorR: 'decor-cattree' }), after).length).toBe(1);
  });

  it('grows fond of where it settles, leaves your seat alone, and is not always in the mood', () => {
    let m = mem;
    for (let i = 0; i < 6; i++) m = settle(m, 'slot:floorR');
    expect(m.spots['slot:floorR']).toBeGreaterThan(0.3);
    expect(favourite(m, spots)?.id).toBe('slot:floorR');
    for (let seed = 1; seed <= 100; seed++) {
      const p = choosePet({ ...base, mem: { ...m, known: spots.map(spotKey) }, taken: 'slot:floorR', rand: mulberry(seed) });
      expect(p.spot).not.toBe('slot:floorR');
    }
    m = settle(m, 'rug');
    expect(m.spots['slot:floorR']).toBeLessThan(0.37);
    const replies = new Set<string>();
    for (let seed = 1; seed <= 60; seed++) replies.add(patReply('sit', 0.5, mulberry(seed)));
    expect(replies).toEqual(new Set(['purr', 'ignore']));
    expect(patReply('nap', 0.5, mulberry(1))).toBe('sleepy');
    expect(patReply('visit', 0.5, mulberry(1))).toBe('purr');
  });
});
