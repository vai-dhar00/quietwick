// Local-first persistence.
//
// State lives in three localStorage slices so that the small, frequently
// written "active session" record never forces the whole history to be
// re-serialised. Every write first re-reads the slice from storage, so two tabs
// never overwrite each other's changes with a stale copy, and the `storage`
// event keeps every open tab in sync.

import { useSyncExternalStore } from 'react';
import type { ActiveState, HistoryState, MainState } from './types';

export interface KV {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export const KEYS = { main: 'quietwick:v1:main', active: 'quietwick:v1:active', history: 'quietwick:v1:history' } as const;
export type SliceName = keyof typeof KEYS;

export interface Slices {
  main: MainState;
  active: ActiveState;
  history: HistoryState;
}

export const SCHEMA_VERSION = 3;

export function defaultMain(now = Date.now()): MainState {
  return {
    version: SCHEMA_VERSION,
    createdAt: now,
    onboarded: false,
    avatar: {
      skin: '#eebf9d',
      hair: 'hair-soft',
      hairColor: '#5a3a2a',
      outfit: 'outfit-sweater',
      outfitColor: '#e07a5f',
      hat: 'hat-none',
      glasses: 'glasses-none',
    },
    prefs: {
      quality: 'balanced',
      reducedMotion: false,
      timeOfDay: 'auto',
      env: 'library',
      camera: {},
      zen: false,
      companion: 'comp-cat',
      companionAcc: 'acc-none',
      showAmbient: false,
      shareProgress: true,
      displayName: '',
      askReflection: true,
      notifyAsked: false,
      lampOn: true,
      envSound: false,
      calmVisuals: false,
      textLarge: false,
      highContrast: false,
      timerView: 'countdown',
      hints: [],
      backupReminders: true,
      floorLampOn: true,
    },
    timer: {
      pomodoroMin: 25,
      shortBreakMin: 5,
      longBreakMin: 15,
      longEvery: 4,
      deepMin: 50,
      deepBreakMin: 10,
      sprintMin: 40,
      sprintBreakMin: 8,
      customMin: 30,
      flexibleMin: 20,
      autoBreak: false,
      autoNext: false,
      halfwayCue: false,
      notify: true,
      dailyGoalMin: 120,
      weeklyGoalMin: 600,
      justStartRoll: true,
    },
    audio: {
      master: 0.5,
      muted: false,
      layers: { rain: 0.35, music: 0.2 },
      cues: true,
      customPresets: [],
    },
    projects: [
      { id: 'p_course', name: 'Coursework', color: '#e07a5f' },
      { id: 'p_code', name: 'Programming', color: '#5b9aa6' },
      { id: 'p_read', name: 'Reading', color: '#81b29a' },
    ],
    tasks: [],
    thoughts: [],
    capsules: [],
    grants: [],
    purchases: [],
    layout: { slots: { deskL: 'decor-succulent', rug: 'decor-rug-moss' }, theme: 'theme-classic' },
    savedLayouts: [],
    achievements: {},
    recallSeen: {},
    secrets: [],
    visited: ['library'],
    residents: {},
    pet: { v: 1, spots: {}, known: [], pats: 0 },
    lore: { v: 1, clues: {}, hints: 0 },
    backup: { sessionsAt: 0, changesAt: 0 },
  };
}

export function defaultSlices(now = Date.now()): Slices {
  return { main: defaultMain(now), active: { session: null, summaryId: null }, history: { sessions: [] } };
}

/**
 * Versioned, additive migrations. They only ever fill in or adjust fields in memory;
 * the stored copy is rewritten on the next ordinary save, and unknown fields are kept.
 */
export function migrateMain(m: MainState, from: number): MainState {
  let out = m;
  if (from < 2) {
    // v2: rooms no longer swap your sound mix unless you ask them to.
    out = { ...out, prefs: { ...out.prefs, envSound: false }, visited: Array.from(new Set([...(out.visited ?? []), out.prefs.env])) };
  }
  for (const k of ['tasks', 'projects', 'thoughts', 'capsules', 'grants', 'purchases', 'savedLayouts', 'secrets', 'visited'] as const) {
    if (!Array.isArray(out[k])) out = { ...out, [k]: [] };
  }
  if (!Array.isArray(out.prefs.hints)) out = { ...out, prefs: { ...out.prefs, hints: [] } };
  // v3: residents, the companion's habits, lore and backup marks. All additive; a damaged block is rebuilt empty.
  const d = defaultMain(out.createdAt);
  const obj = (v: unknown) => !!v && typeof v === 'object' && !Array.isArray(v);
  if (!obj(out.residents)) out = { ...out, residents: {} };
  if (!obj(out.pet) || !obj(out.pet.spots) || !Array.isArray(out.pet.known)) out = { ...out, pet: d.pet };
  if (!obj(out.lore) || !obj(out.lore.clues)) out = { ...out, lore: d.lore };
  if (!obj(out.backup)) out = { ...out, backup: d.backup };
  return { ...out, version: SCHEMA_VERSION };
}

/** Merge a stored slice over defaults so newly added fields always exist. */
function hydrate<K extends SliceName>(name: K, raw: string | null, fallback: Slices[K]): Slices[K] {
  if (!raw) return fallback;
  try {
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return fallback;
    if (name === 'main') {
      const d = fallback as MainState;
      const p = parsed as Partial<MainState>;
      const merged: MainState = {
        ...d,
        ...p,
        avatar: { ...d.avatar, ...(p.avatar ?? {}) },
        prefs: { ...d.prefs, ...(p.prefs ?? {}) },
        timer: { ...d.timer, ...(p.timer ?? {}) },
        // A saved profile keeps its own sound levels; the quieter defaults are for new profiles only.
        audio: p.audio ? { ...d.audio, ...p.audio } : d.audio,
        layout: { ...d.layout, ...(p.layout ?? {}) },
      };
      return migrateMain(merged, typeof p.version === 'number' ? p.version : 1) as Slices[K];
    }
    if (name === 'history') {
      const sessions = Array.isArray((parsed as HistoryState).sessions) ? (parsed as HistoryState).sessions : [];
      return { sessions } as Slices[K];
    }
    return { ...(fallback as object), ...parsed } as Slices[K];
  } catch {
    return fallback;
  }
}

export class Store {
  private kv: KV;
  private cache: Slices;
  private raw: Record<SliceName, string | null> = { main: null, active: null, history: null };
  private listeners = new Set<() => void>();
  private snap: Slices;
  /** False when the browser refuses storage (private mode, quota). The app still runs in memory. */
  persistent = true;

  constructor(kv: KV, now = Date.now()) {
    this.kv = kv;
    this.cache = defaultSlices(now);
    this.snap = this.cache;
    (Object.keys(KEYS) as SliceName[]).forEach((n) => this.reload(n));
    this.snap = { ...this.cache };
  }

  private read(name: SliceName): string | null {
    try {
      return this.kv.getItem(KEYS[name]);
    } catch {
      this.persistent = false;
      return this.raw[name];
    }
  }

  /** Re-read one slice from storage if another tab changed it. Returns true when it changed. */
  private reload(name: SliceName): boolean {
    const raw = this.read(name);
    if (raw === this.raw[name]) return false;
    this.raw[name] = raw;
    (this.cache as any)[name] = hydrate(name, raw, defaultSlices()[name]);
    return true;
  }

  get<K extends SliceName>(name: K): Slices[K] {
    return this.cache[name];
  }

  /** Force a fresh read of a slice (used before decisions that must see other tabs' writes). */
  fresh<K extends SliceName>(name: K): Slices[K] {
    if (this.reload(name)) this.emit();
    return this.cache[name];
  }

  /** Read-latest, apply, write. `fn` may return the same object to skip the write. */
  update<K extends SliceName>(name: K, fn: (cur: Slices[K]) => Slices[K]): Slices[K] {
    this.reload(name);
    const cur = this.cache[name];
    const next = fn(cur);
    if (next === cur) return cur;
    this.cache[name] = next;
    const raw = JSON.stringify(next);
    this.raw[name] = raw;
    try {
      this.kv.setItem(KEYS[name], raw);
    } catch {
      this.persistent = false;
    }
    this.emit();
    return next;
  }

  /** Called from the `storage` event. */
  externalChange(key: string | null) {
    let changed = false;
    (Object.keys(KEYS) as SliceName[]).forEach((n) => {
      if (key === null || key === KEYS[n]) changed = this.reload(n) || changed;
    });
    if (changed) this.emit();
  }

  subscribe = (fn: () => void) => {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  };

  snapshot = () => this.snap;

  private emit() {
    this.snap = { ...this.cache };
    this.listeners.forEach((l) => l());
  }

  exportAll(): { app: 'quietwick'; exportedAt: number; main: MainState; history: HistoryState } {
    return { app: 'quietwick', exportedAt: Date.now(), main: this.cache.main, history: this.cache.history };
  }

  /** Restore a backup. Sessions are merged by id, so importing twice cannot double anything. */
  importAll(data: unknown): { ok: boolean; message: string } {
    const d = data as { app?: string; main?: MainState; history?: HistoryState };
    if (!d || d.app !== 'quietwick' || !d.main || !d.history || !Array.isArray(d.history.sessions)) {
      return { ok: false, message: 'That file is not a Quietwick backup.' };
    }
    const incoming = d.history.sessions.filter((s) => s && typeof s.id === 'string' && typeof s.focusMs === 'number');
    this.update('history', (h) => {
      const seen = new Set(h.sessions.map((s) => s.id));
      const merged = [...h.sessions];
      for (const s of incoming) if (!seen.has(s.id)) merged.push(s);
      merged.sort((a, b) => a.endedAt - b.endedAt);
      return { sessions: merged };
    });
    this.update('main', () => hydrate('main', JSON.stringify(d.main), defaultMain()));
    return { ok: true, message: `Restored ${incoming.length} sessions and your settings.` };
  }

  resetAll() {
    (Object.keys(KEYS) as SliceName[]).forEach((n) => {
      try {
        this.kv.removeItem(KEYS[n]);
      } catch {
        /* ignore */
      }
      this.raw[n] = null;
    });
    this.cache = defaultSlices();
    this.emit();
  }
}

class MemoryKV implements KV {
  private m = new Map<string, string>();
  getItem(k: string) {
    return this.m.has(k) ? this.m.get(k)! : null;
  }
  setItem(k: string, v: string) {
    this.m.set(k, v);
  }
  removeItem(k: string) {
    this.m.delete(k);
  }
}

export function memoryKV(): KV {
  return new MemoryKV();
}

function browserKV(): { kv: KV; persistent: boolean } {
  try {
    const ls = window.localStorage;
    const probe = '__qw_probe__';
    ls.setItem(probe, '1');
    ls.removeItem(probe);
    return { kv: ls, persistent: true };
  } catch {
    return { kv: new MemoryKV(), persistent: false };
  }
}

let _store: Store | null = null;

export function getStore(): Store {
  if (!_store) {
    const { kv, persistent } = typeof window !== 'undefined' ? browserKV() : { kv: new MemoryKV(), persistent: false };
    _store = new Store(kv);
    _store.persistent = persistent;
    if (typeof window !== 'undefined') {
      window.addEventListener('storage', (e) => {
        if (e.storageArea === window.localStorage) _store!.externalChange(e.key);
      });
    }
  }
  return _store;
}

export function useSlices(): Slices {
  const s = getStore();
  return useSyncExternalStore(s.subscribe, s.snapshot, s.snapshot);
}

export function useMain(): MainState {
  return useSlices().main;
}
