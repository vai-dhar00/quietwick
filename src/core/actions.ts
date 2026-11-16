// User-initiated mutations of the main slice. Inputs are validated here so the
// UI can stay simple and storage never holds malformed records.

import { ITEM_BY_ID, type SlotId } from './catalog';
import { ENV_BY_ID } from './catalog';
import { afterExport, afterSnooze } from './backup';
import { addGrant, levelFromXp, ownedItems, purchase, wallet, type PurchaseResult } from './economy';
import { getController } from './session';
import { getStore } from './store';
import type { AudioPrefs, AvatarConfig, Capsule, EnvId, MainState, PetMemory, Prefs, Priority, Project, ResidentMemory, Task, TimerPrefs } from './types';
import { addDays, clamp, dayKey, sanitizeText, uid } from './util';

const store = () => getStore();
const upd = (fn: (m: MainState) => MainState) => store().update('main', fn);
const sweep = () => getController().sweepGrants();

// ---------------------------------------------------------------- tasks

export interface TaskInput {
  title: string;
  notes?: string;
  projectId?: string;
  priority?: Priority;
  due?: string;
  estimateMin?: number;
  repeat?: Task['repeat'];
  questDay?: string;
}

function cleanTask(input: Partial<TaskInput>): Partial<Task> {
  const out: Partial<Task> = {};
  if (input.title !== undefined) out.title = sanitizeText(input.title, 120);
  if (input.notes !== undefined) out.notes = sanitizeText(input.notes, 600) || undefined;
  if (input.projectId !== undefined) out.projectId = input.projectId || undefined;
  if (input.priority !== undefined) out.priority = (['low', 'med', 'high'] as const).includes(input.priority) ? input.priority : 'med';
  if (input.due !== undefined) out.due = /^\d{4}-\d{2}-\d{2}$/.test(input.due) ? input.due : undefined;
  if (input.estimateMin !== undefined) {
    const n = Number(input.estimateMin);
    out.estimateMin = Number.isFinite(n) && n > 0 ? clamp(Math.round(n), 1, 6000) : undefined;
  }
  if (input.repeat !== undefined) out.repeat = input.repeat === 'daily' || input.repeat === 'weekly' ? input.repeat : undefined;
  if (input.questDay !== undefined) out.questDay = input.questDay || undefined;
  return out;
}

export function addTask(input: TaskInput): Task | null {
  const c = cleanTask(input);
  if (!c.title) return null;
  const now = Date.now();
  let created: Task | null = null;
  upd((m) => {
    const order = m.tasks.reduce((a, t) => Math.min(a, t.order), 0) - 1;
    created = { id: uid('t_'), title: c.title!, priority: 'med', done: false, createdAt: now, order, subtasks: [], ...c } as Task;
    return { ...m, tasks: [created, ...m.tasks] };
  });
  return created;
}

export function updateTask(id: string, patch: Partial<TaskInput>) {
  const c = cleanTask(patch);
  if (c.title !== undefined && !c.title) delete c.title;
  upd((m) => ({ ...m, tasks: m.tasks.map((t) => (t.id === id ? { ...t, ...c } : t)) }));
}

export function toggleTask(id: string) {
  const now = Date.now();
  upd((m) => {
    const t = m.tasks.find((x) => x.id === id);
    if (!t) return m;
    const done = !t.done;
    let tasks = m.tasks.map((x) => (x.id === id ? { ...x, done, doneAt: done ? now : undefined } : x));
    // A repeating task leaves a fresh copy for its next occurrence.
    if (done && t.repeat) {
      const step = t.repeat === 'daily' ? 1 : 7;
      const base = t.due && t.due >= dayKey(now) ? t.due : dayKey(now);
      const next: Task = { ...t, id: uid('t_'), done: false, doneAt: undefined, createdAt: now, due: addDays(base, step), questDay: undefined, subtasks: t.subtasks.map((s) => ({ ...s, id: uid('st_'), done: false })) };
      tasks = [next, ...tasks];
    }
    return { ...m, tasks };
  });
  sweep();
}

/** Remove a task and return it so the UI can offer an undo. */
export function deleteTask(id: string): Task | null {
  let removed: Task | null = null;
  upd((m) => {
    removed = m.tasks.find((t) => t.id === id) ?? null;
    return removed ? { ...m, tasks: m.tasks.filter((t) => t.id !== id) } : m;
  });
  return removed;
}

export function restoreTask(task: Task) {
  upd((m) => (m.tasks.some((t) => t.id === task.id) ? m : { ...m, tasks: [task, ...m.tasks] }));
}

/** Move `id` so that it sits immediately before `beforeId` (or last when null). */
export function reorderTask(id: string, beforeId: string | null) {
  upd((m) => {
    const sorted = [...m.tasks].sort((a, b) => a.order - b.order);
    const moving = sorted.find((t) => t.id === id);
    if (!moving || id === beforeId) return m;
    const rest = sorted.filter((t) => t.id !== id);
    const idx = beforeId ? rest.findIndex((t) => t.id === beforeId) : -1;
    if (idx < 0) rest.push(moving);
    else rest.splice(idx, 0, moving);
    const order = new Map(rest.map((t, i) => [t.id, i]));
    return { ...m, tasks: m.tasks.map((t) => ({ ...t, order: order.get(t.id) ?? t.order })) };
  });
}

export function addSubtask(taskId: string, title: string) {
  const clean = sanitizeText(title, 100);
  if (!clean) return;
  upd((m) => ({ ...m, tasks: m.tasks.map((t) => (t.id === taskId ? { ...t, subtasks: [...t.subtasks, { id: uid('st_'), title: clean, done: false }] } : t)) }));
}

export function toggleSubtask(taskId: string, subId: string) {
  upd((m) => ({ ...m, tasks: m.tasks.map((t) => (t.id === taskId ? { ...t, subtasks: t.subtasks.map((s) => (s.id === subId ? { ...s, done: !s.done } : s)) } : t)) }));
}

export function removeSubtask(taskId: string, subId: string) {
  upd((m) => ({ ...m, tasks: m.tasks.map((t) => (t.id === taskId ? { ...t, subtasks: t.subtasks.filter((s) => s.id !== subId) } : t)) }));
}

export function setQuest(taskId: string, on: boolean) {
  const today = dayKey();
  upd((m) => ({ ...m, tasks: m.tasks.map((t) => (t.id === taskId ? { ...t, questDay: on ? today : undefined } : t)) }));
}

// ---------------------------------------------------------------- projects

export const PROJECT_COLORS = ['#e07a5f', '#5b9aa6', '#81b29a', '#f2cc8f', '#8d6fb0', '#d98fa6', '#6f8fc9', '#c9a36a'];

export function addProject(name: string, color?: string): Project | null {
  const clean = sanitizeText(name, 40);
  if (!clean) return null;
  let created: Project | null = null;
  upd((m) => {
    created = { id: uid('p_'), name: clean, color: color && PROJECT_COLORS.includes(color) ? color : PROJECT_COLORS[m.projects.length % PROJECT_COLORS.length] };
    return { ...m, projects: [...m.projects, created] };
  });
  return created;
}

export function updateProject(id: string, patch: { name?: string; color?: string; archived?: boolean }) {
  upd((m) => ({
    ...m,
    projects: m.projects.map((p) => {
      if (p.id !== id) return p;
      const next = { ...p };
      if (patch.name !== undefined && sanitizeText(patch.name, 40)) next.name = sanitizeText(patch.name, 40);
      if (patch.color && PROJECT_COLORS.includes(patch.color)) next.color = patch.color;
      if (patch.archived !== undefined) next.archived = patch.archived;
      return next;
    }),
  }));
}

// ---------------------------------------------------------------- thoughts & capsules

export function parkThought(text: string, sessionId?: string) {
  const clean = sanitizeText(text, 240);
  if (!clean) return false;
  upd((m) => ({ ...m, thoughts: [{ id: uid('th_'), text: clean, at: Date.now(), sessionId }, ...m.thoughts].slice(0, 300) }));
  sweep();
  return true;
}

export function resolveThought(id: string, how: 'task' | 'discard') {
  let text = '';
  upd((m) => {
    const th = m.thoughts.find((t) => t.id === id);
    if (!th) return m;
    text = th.text;
    return { ...m, thoughts: m.thoughts.filter((t) => t.id !== id) };
  });
  if (how === 'task' && text) addTask({ title: text });
}

export function sealCapsule(text: string, unlock: Capsule['unlock'], completedSessions: number): boolean {
  const clean = sanitizeText(text, 1200);
  if (!clean) return false;
  if (unlock.type === 'date' && !/^\d{4}-\d{2}-\d{2}$/.test(unlock.date)) return false;
  if (unlock.type === 'sessions' && !(unlock.count >= 1 && unlock.count <= 500)) return false;
  upd((m) => ({ ...m, capsules: [...m.capsules, { id: uid('c_'), text: clean, createdAt: Date.now(), unlock, baseSessions: completedSessions }] }));
  return true;
}

export function capsuleReady(c: Capsule, completedSessions: number, today = dayKey()): boolean {
  if (c.openedAt) return false;
  return c.unlock.type === 'date' ? today >= c.unlock.date : completedSessions - c.baseSessions >= c.unlock.count;
}

export function openCapsule(id: string) {
  upd((m) => ({ ...m, capsules: m.capsules.map((c) => (c.id === id && !c.openedAt ? { ...c, openedAt: Date.now() } : c)) }));
  sweep();
}

export function deleteCapsule(id: string) {
  upd((m) => ({ ...m, capsules: m.capsules.filter((c) => c.id !== id) }));
}

// ---------------------------------------------------------------- prefs

export function setPrefs(patch: Partial<Prefs>) {
  upd((m) => ({ ...m, prefs: { ...m.prefs, ...patch } }));
}

export function setTimer(patch: Partial<TimerPrefs>) {
  const lim: Record<string, [number, number]> = {
    pomodoroMin: [5, 120], shortBreakMin: [1, 30], longBreakMin: [5, 60], longEvery: [2, 8], deepMin: [20, 180], deepBreakMin: [3, 45],
    sprintMin: [10, 120], sprintBreakMin: [2, 30], customMin: [1, 180], flexibleMin: [5, 120], dailyGoalMin: [10, 720], weeklyGoalMin: [30, 4200],
  };
  const clean: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(patch)) {
    if (k in lim) {
      const n = Math.round(Number(v));
      if (!Number.isFinite(n)) continue;
      clean[k] = clamp(n, lim[k][0], lim[k][1]);
    } else clean[k] = !!v;
  }
  upd((m) => ({ ...m, timer: { ...m.timer, ...(clean as Partial<TimerPrefs>) } }));
}

export function setAudio(patch: Partial<AudioPrefs>) {
  upd((m) => ({ ...m, audio: { ...m.audio, ...patch } }));
}

export function setLayer(id: string, v: number) {
  upd((m) => ({ ...m, audio: { ...m.audio, layers: { ...m.audio.layers, [id]: clamp(v, 0, 1) } } }));
}

export function setAvatar(patch: Partial<AvatarConfig>) {
  upd((m) => {
    const owned = ownedItems(m);
    const next = { ...m.avatar };
    for (const [k, v] of Object.entries(patch) as [keyof AvatarConfig, string][]) {
      // Items must be owned; colours are free.
      if (k === 'hair' || k === 'outfit' || k === 'hat' || k === 'glasses') {
        if (owned.has(v)) next[k] = v;
      } else next[k] = v;
    }
    return { ...m, avatar: next };
  });
}

export function buy(itemId: string): PurchaseResult {
  let result: PurchaseResult = { ok: false, reason: 'unknown' };
  upd((m) => {
    result = purchase(m, store().get('history'), itemId, Date.now());
    return result.ok ? result.main : m;
  });
  return result;
}

/** Put an owned item into its slot, or clear the slot with an empty id. */
export function placeDecor(slot: SlotId, itemId: string) {
  upd((m) => {
    if (itemId) {
      const it = ITEM_BY_ID[itemId];
      if (!it || it.slot !== slot || !ownedItems(m).has(itemId)) return m;
    }
    return { ...m, layout: { ...m.layout, slots: { ...m.layout.slots, [slot]: itemId } } };
  });
  sweep();
}

export function setTheme(themeId: string) {
  upd((m) => (ownedItems(m).has(themeId) ? { ...m, layout: { ...m.layout, theme: themeId } } : m));
}

export function setCompanion(id: string, acc?: string) {
  upd((m) => {
    const owned = ownedItems(m);
    const prefs = { ...m.prefs };
    if (owned.has(id)) prefs.companion = id;
    if (acc !== undefined && owned.has(acc)) prefs.companionAcc = acc;
    return { ...m, prefs };
  });
}

export function saveLayout(name: string) {
  const clean = sanitizeText(name, 30);
  if (!clean) return;
  upd((m) => ({ ...m, savedLayouts: [...m.savedLayouts.filter((l) => l.name !== clean), { name: clean, layout: JSON.parse(JSON.stringify(m.layout)) }].slice(-8) }));
}

export function loadLayout(name: string) {
  upd((m) => {
    const l = m.savedLayouts.find((x) => x.name === name);
    return l ? { ...m, layout: JSON.parse(JSON.stringify(l.layout)) } : m;
  });
}

export function deleteLayout(name: string) {
  upd((m) => ({ ...m, savedLayouts: m.savedLayouts.filter((l) => l.name !== name) }));
}

export function markRecallSeen(sessionId: string) {
  upd((m) => ({ ...m, recallSeen: { ...m.recallSeen, [sessionId]: Date.now() } }));
}

export function addSecret(id: string): boolean {
  let fresh = false;
  upd((m) => {
    if (m.secrets.includes(id)) return m;
    fresh = true;
    return { ...m, secrets: [...m.secrets, id] };
  });
  return fresh;
}

export function finishOnboarding(name: string) {
  upd((m) => ({ ...m, onboarded: true, prefs: { ...m.prefs, displayName: sanitizeText(name, 20) } }));
}

/** Move to another room. Rooms you have not reached the level for stay closed. */
export function goTo(env: EnvId): boolean {
  let ok = false;
  upd((m) => {
    const info = ENV_BY_ID[env];
    const level = levelFromXp(wallet(m, store().get('history')).xp).level;
    if (!info || level < info.minLevel || m.prefs.env === env) return m;
    ok = true;
    // Each room brings its own soundscape unless you turned that off. Mute and master volume are never touched.
    const audio = m.prefs.envSound ? { ...m.audio, layers: { ...info.sounds } } : m.audio;
    return { ...m, prefs: { ...m.prefs, env }, audio, visited: m.visited.includes(env) ? m.visited : [...m.visited, env] };
  });
  return ok;
}

/** One-time reward for finding a hidden interaction. */
export function awardSecret(id: string, label: string, coins: number): boolean {
  if (!addSecret(id)) return false;
  upd((m) => addGrant(m, { key: 'secret:' + id, coins, xp: 0, at: Date.now(), label }));
  return true;
}

export function rememberRoom(code: string, pass: string) {
  upd((m) => ({ ...m, lastRoom: { code, pass } }));
}

// ---------------------------------------------------------------- V2: bookmark, corner, comfort, notes

/** Set, change or clear (empty text) the next-open bookmark for a task, or the general one. */
export function setBookmark(taskId: string | undefined, text: string) {
  const clean = sanitizeText(text, 160);
  upd((m) => {
    if (taskId && m.tasks.some((t) => t.id === taskId)) {
      return { ...m, tasks: m.tasks.map((t) => (t.id === taskId ? { ...t, next: clean || undefined } : t)) };
    }
    return { ...m, bookmark: clean ? { text: clean, at: Date.now() } : undefined };
  });
}

/** Keep the current room, view, light and sound mix as the favourite corner. Only ever called on request. */
export function saveCorner(camera?: { pos: [number, number, number]; target: [number, number, number] }) {
  upd((m) => ({
    ...m,
    corner: {
      env: m.prefs.env,
      camera: camera ?? m.prefs.camera[m.prefs.env],
      timeOfDay: m.prefs.timeOfDay,
      lampOn: m.prefs.lampOn,
      layers: Object.fromEntries(Object.entries(m.audio.layers).filter(([, v]) => v > 0.001)),
      savedAt: Date.now(),
    },
  }));
}

export function forgetCorner() {
  upd((m) => ({ ...m, corner: undefined }));
}

/**
 * Go back to the favourite corner: room, view, light and sound mix.
 * It never starts a timer and never changes mute or master volume.
 */
export function restoreCorner(): boolean {
  let ok = false;
  upd((m) => {
    const c = m.corner;
    if (!c) return m;
    ok = true;
    const camera = c.camera ? { ...m.prefs.camera, [c.env]: c.camera } : m.prefs.camera;
    return {
      ...m,
      prefs: { ...m.prefs, env: c.env, timeOfDay: c.timeOfDay, lampOn: c.lampOn, camera },
      audio: { ...m.audio, layers: { ...c.layers } },
      visited: m.visited.includes(c.env) ? m.visited : [...m.visited, c.env],
    };
  });
  return ok;
}

export interface ComfortPreset {
  id: string;
  name: string;
  changes: string[];
  apply: () => void;
}

/** Transparent presets: each one only flips the settings it lists, and every one can be undone individually. */
export const COMFORT_PRESETS: ComfortPreset[] = [
  {
    id: 'calm',
    name: 'Calm & still',
    changes: ['Reduce motion: on', 'Still weather (no rain or snow particles): on'],
    apply: () => setPrefs({ reducedMotion: true, calmVisuals: true }),
  },
  {
    id: 'one',
    name: 'One thing at a time',
    changes: ['Quiet view while focusing: on', 'Timer shows: time left'],
    apply: () => setPrefs({ zen: true, timerView: 'countdown' }),
  },
  {
    id: 'time',
    name: 'Time awareness',
    changes: ['Timer shows: time left', 'Gentle halfway chime: on', 'Quiet view while focusing: off'],
    apply: () => {
      setPrefs({ timerView: 'countdown', zen: false });
      setTimer({ halfwayCue: true });
    },
  },
];

export function resetComfort() {
  setPrefs({ reducedMotion: false, calmVisuals: false, textLarge: false, highContrast: false, timerView: 'countdown', zen: false });
  setTimer({ halfwayCue: false });
}

/** Record a discovery for the field notes. No reward: finding it is the point. Returns true the first time. */
export function noteDiscovery(id: string): boolean {
  return addSecret(id);
}

/** Returns true the first time a one-off hint is requested, and remembers it. */
export function takeHint(id: string): boolean {
  let fresh = false;
  upd((m) => {
    if (m.prefs.hints.includes(id)) return m;
    fresh = true;
    return { ...m, prefs: { ...m.prefs, hints: [...m.prefs.hints, id] } };
  });
  return fresh;
}

export function setFavoriteMix() {
  upd((m) => ({ ...m, audio: { ...m.audio, favorite: Object.fromEntries(Object.entries(m.audio.layers).filter(([, v]) => v > 0.001)) } }));
}

// ---------------------------------------------------------------- V3: backups

/** Call after a backup file has actually been handed to the browser. */
export function noteExport() {
  upd((m) => afterExport(m, store().get('history'), Date.now()));
}

export function snoozeBackup() {
  upd((m) => afterSnooze(m, store().get('history'), Date.now()));
}

// ---------------------------------------------------------------- V3: residents, the companion, lore

export function saveResident(id: string, mem: ResidentMemory) {
  upd((m) => ({ ...m, residents: { ...m.residents, [id]: mem } }));
}

export function savePet(patch: (p: PetMemory) => PetMemory) {
  upd((m) => {
    const next = patch(m.pet);
    return next === m.pet ? m : { ...m, pet: next };
  });
}

/** Remember that something was noticed. Returns true the first time. */
export function noteClue(id: string): boolean {
  let fresh = false;
  upd((m) => {
    if (m.lore.clues[id]) return m;
    fresh = true;
    return { ...m, lore: { ...m.lore, clues: { ...m.lore.clues, [id]: Date.now() } } };
  });
  return fresh;
}

export function askHint() {
  upd((m) => ({ ...m, lore: { ...m.lore, hints: m.lore.hints + 1 } }));
}

/** The first mystery, resolved. A one-time thank-you; it cannot be earned twice. */
export function solveSmallFlame(): boolean {
  let fresh = false;
  upd((m) => {
    if (m.lore.solvedAt) return m;
    fresh = true;
    return { ...m, lore: { ...m.lore, solvedAt: Date.now() } };
  });
  if (fresh) awardSecret('small-flame', 'The Small Flame · found', 40);
  return fresh;
}
