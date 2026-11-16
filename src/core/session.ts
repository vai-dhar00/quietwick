// Runtime controller for focus sessions. It owns no time state of its own: it
// reads the persisted session, asks the pure engine what is true *now*, and
// writes the result back. Any open tab can run it; settlement is idempotent.

import { applyEarned, levelFromXp, sessionRewards, wallet } from './economy';
import * as E from './engine';
import { getStore, type Store } from './store';
import type { ActiveSession, Grant, Outcome, SessionRecord } from './types';
import { MIN, dayKey, sanitizeText } from './util';

export type SessionEvent =
  | { type: 'started'; session: ActiveSession }
  | { type: 'completed'; record: SessionRecord; grants: Grant[]; leveledTo?: number }
  | { type: 'ended'; record: SessionRecord; grants: Grant[]; leveledTo?: number }
  | { type: 'breakStarted' }
  | { type: 'breakOver' }
  | { type: 'halfway' }
  | { type: 'rolling' }
  | { type: 'grants'; grants: Grant[]; leveledTo?: number }
  | { type: 'review' };

type Listener = (e: SessionEvent) => void;

export class SessionController {
  private listeners = new Set<Listener>();
  private timer: ReturnType<typeof setInterval> | null = null;
  private worker: Worker | null = null;

  constructor(
    private store: Store,
    private clock: () => number = () => Date.now(),
  ) {}

  on(fn: Listener) {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }
  private emit(e: SessionEvent) {
    this.listeners.forEach((l) => {
      try {
        l(e);
      } catch (err) {
        console.error('[Quietwick] listener error', err);
      }
    });
  }

  /** Begin ticking in a browser. Safe to call once per tab. */
  attach() {
    if (this.timer) return;
    const tick = () => this.tick();
    this.timer = setInterval(tick, 1000);
    // A worker timer is throttled far less than a background tab's own timers,
    // so completion is noticed promptly while you work in another tab.
    try {
      const src = 'setInterval(function(){postMessage(0)},1000)';
      this.worker = new Worker(URL.createObjectURL(new Blob([src], { type: 'text/javascript' })));
      this.worker.onmessage = tick;
    } catch {
      this.worker = null;
    }
    document.addEventListener('visibilitychange', tick);
    window.addEventListener('pageshow', tick);
    window.addEventListener('focus', tick);
    window.addEventListener('online', tick);
    this.tick();
    this.sweepGrants();
  }

  get active(): ActiveSession | null {
    return this.store.get('active').session;
  }

  // ------------------------------------------------------------ commands

  start(opts: Omit<E.StartOptions, 'envId'> & { envId?: E.StartOptions['envId'] }): ActiveSession | null {
    const now = this.clock();
    const main = this.store.get('main');
    let created: ActiveSession | null = null;
    this.store.update('active', (a) => {
      // Another tab (or this one) already has a session: there is only ever one.
      if (a.session) return a;
      created = E.startSession(
        {
          ...opts,
          intention: opts.intention ? sanitizeText(opts.intention, 140) : undefined,
          envId: opts.envId ?? main.prefs.env,
        },
        main.timer,
        now,
      );
      return { session: created, summaryId: null };
    });
    if (created) {
      const c = created as ActiveSession;
      // Remember this setup so "start again" is one click next time. Just Start is a way in, not a routine.
      if (c.mode !== 'juststart') {
        this.store.update('main', (m) => ({
          ...m,
          lastSetup: { mode: c.mode, minutes: c.plannedMs ? Math.round(c.plannedMs / MIN) : undefined, kind: c.kind, taskId: c.taskId, projectId: c.projectId, at: now },
        }));
      } else if (c.taskId) {
        this.store.update('main', (m) => (m.lastSetup ? { ...m, lastSetup: { ...m.lastSetup, taskId: c.taskId, projectId: c.projectId, at: now } } : m));
      }
      this.emit({ type: 'started', session: c });
    }
    return created;
  }

  pause() {
    const now = this.clock();
    this.store.update('active', (a) => (a.session ? { ...a, session: E.pause(a.session, now) } : a));
  }

  resume() {
    const now = this.clock();
    this.store.update('active', (a) => (a.session ? { ...a, session: E.resume(a.session, now) } : a));
  }

  toggle() {
    const s = this.active;
    if (!s) return;
    if (s.status === 'running') this.pause();
    else if (s.status === 'paused') this.resume();
  }

  extend(minutes: number) {
    this.store.update('active', (a) => (a.session ? { ...a, session: E.extend(a.session, minutes * MIN) } : a));
  }

  setTask(taskId: string | undefined, projectId: string | undefined) {
    this.store.update('active', (a) => (a.session ? { ...a, session: { ...a.session, taskId, projectId } } : a));
  }

  resolveGap(choice: 'all' | 'none') {
    const now = this.clock();
    this.store.update('active', (a) => (a.session ? { ...a, session: E.resolveGap(a.session, choice, now) } : a));
    this.tick();
  }

  /** End the focus phase now, keeping credit for the time actually focused. */
  finishNow() {
    const s = this.store.fresh('active').session;
    if (!s) return;
    if (s.phase === 'break') return this.endBreak(false);
    this.settle(s.id, this.clock(), false);
  }

  /** Throw the current session away without a record of focus time. */
  discard() {
    this.store.update('active', (a) => (a.session ? { session: null, summaryId: null } : a));
  }

  dismissSummary() {
    this.store.update('active', (a) => (a.summaryId ? { ...a, summaryId: null } : a));
  }

  startBreak(minutes?: number) {
    const now = this.clock();
    const act = this.store.fresh('active');
    if (act.session) return;
    const hist = this.store.get('history').sessions;
    const last = act.summaryId ? hist.find((s) => s.id === act.summaryId) : hist[hist.length - 1];
    if (!last) return;
    const t = this.store.get('main').timer;
    const cycle = this.cycleToday();
    const isLong = last.mode === 'pomodoro' && t.longEvery > 0 && cycle > 0 && cycle % t.longEvery === 0;
    const planned = minutes ? minutes * MIN : isLong ? t.longBreakMin * MIN : E.plannedFor(last.mode, t).breakMs;
    this.store.update('active', (a) => (a.session ? a : { session: E.startBreak(last, planned, cycle, now), summaryId: null }));
    this.emit({ type: 'breakStarted' });
  }

  endBreak(natural: boolean) {
    const now = this.clock();
    const s = this.store.fresh('active').session;
    if (!s || s.phase !== 'break') return;
    const taken = Math.round(E.elapsedMs(s, now));
    const afterId = s.afterSessionId;
    this.store.update('active', (a) => (a.session && a.session.id === s.id ? { session: null, summaryId: null } : a));
    if (afterId) {
      this.store.update('history', (h) => ({
        sessions: h.sessions.map((r) => (r.id === afterId ? { ...r, breakTakenMs: (r.breakTakenMs ?? 0) + taken } : r)),
      }));
    }
    this.sweepGrants();
    if (natural) this.emit({ type: 'breakOver' });
    const main = this.store.get('main');
    if (natural && main.timer.autoNext) {
      const prev = this.store.get('history').sessions.find((r) => r.id === afterId);
      if (prev) {
        this.start({
          mode: prev.mode,
          minutes: Math.round(prev.plannedMs / MIN) || undefined,
          taskId: prev.taskId,
          projectId: prev.projectId,
          kind: prev.kind,
          cycle: this.cycleToday() + 1,
        });
      }
    }
  }

  /** Number of pomodoro-style focus sessions finished today. */
  cycleToday(): number {
    const today = dayKey(this.clock());
    return this.store.get('history').sessions.filter((s) => s.status === 'completed' && dayKey(s.endedAt) === today).length;
  }

  /** Attach reflection details to a finished record. */
  annotate(id: string, patch: { outcome?: Outcome; rating?: number; note?: string; learned?: string[] }) {
    const clean: Partial<SessionRecord> = {};
    if (patch.outcome) clean.outcome = patch.outcome;
    if (patch.rating) clean.rating = Math.max(1, Math.min(5, Math.round(patch.rating)));
    if (patch.note !== undefined) clean.note = sanitizeText(patch.note, 400);
    if (patch.learned) clean.learned = patch.learned.map((l) => sanitizeText(l, 200)).filter(Boolean).slice(0, 3);
    this.store.update('history', (h) => ({ sessions: h.sessions.map((r) => (r.id === id ? { ...r, ...clean } : r)) }));
    this.sweepGrants();
  }

  // ------------------------------------------------------------ the loop

  tick() {
    const now = this.clock();
    const s0 = this.store.fresh('active').session;
    if (!s0) return;
    const { session: s, changed } = E.beat(s0, now);
    if (changed) {
      // Persist the beat only every few seconds to keep storage writes cheap.
      const significant = s.status !== s0.status || s.bankedMs !== s0.bankedMs || now - s0.lastBeat >= 4000;
      if (significant) {
        this.store.update('active', (a) => (a.session && a.session.id === s.id ? { ...a, session: E.beat(a.session, now).session } : a));
        if (s.status === 'review' && s0.status !== 'review') this.emit({ type: 'review' });
      }
    }
    const cur = this.store.get('active').session;
    if (!cur || cur.status !== 'running') return;

    if (cur.phase === 'focus' && cur.plannedMs > 0 && !cur.halfCued && E.rawElapsedMs(cur, now) >= cur.plannedMs / 2) {
      this.store.update('active', (a) => (a.session && a.session.id === cur.id ? { ...a, session: { ...a.session, halfCued: true } } : a));
      if (this.store.get('main').timer.halfwayCue && cur.plannedMs >= 10 * MIN) this.emit({ type: 'halfway' });
    }

    if (!E.isDue(cur, now)) return;
    if (cur.phase === 'break') return this.endBreak(true);

    // "Just Start": the first five minutes roll on quietly instead of stopping you.
    if (cur.mode === 'juststart' && cur.roll !== false && cur.plannedMs < 60 * MIN) {
      this.store.update('active', (a) => (a.session && a.session.id === cur.id ? { ...a, session: E.extend(a.session, 10 * MIN) } : a));
      if (cur.plannedMs === 5 * MIN) this.emit({ type: 'rolling' });
      return;
    }
    this.settle(cur.id, now, true);
  }

  // ------------------------------------------------------------ settlement

  /**
   * Turn the active focus session into exactly one history record.
   * Idempotent: the record id is the session id, and appending an id that
   * already exists is a no-op, so two tabs (or a crash and a reload) cannot
   * credit a session twice.
   */
  private settle(sessionId: string, now: number, natural: boolean) {
    const s = this.store.fresh('active').session;
    if (!s || s.id !== sessionId || s.phase !== 'focus') return;
    const info = E.finishInfo(s, now);
    let status = info.status;
    if (s.mode === 'juststart' && info.focusMs >= 5 * MIN) status = 'completed';
    const { coins, xp } = sessionRewards(info.focusMs, status);
    const record: SessionRecord = {
      id: s.id,
      mode: s.mode,
      kind: s.kind,
      startedAt: s.startedAt,
      endedAt: info.endedAt,
      focusMs: info.focusMs,
      plannedMs: s.plannedMs,
      status,
      taskId: s.taskId,
      projectId: s.projectId,
      envId: s.envId,
      coins,
      xp,
      pauses: s.pauses,
      intention: s.intention,
    };

    const before = levelFromXp(wallet(this.store.get('main'), this.store.get('history')).xp).level;
    let appended = false;
    this.store.update('history', (h) => {
      if (h.sessions.some((r) => r.id === record.id)) return h;
      appended = true;
      return { sessions: [...h.sessions, record] };
    });
    const main = this.store.get('main');
    const wantBreak = natural && main.timer.autoBreak && status === 'completed';
    this.store.update('active', (a) => {
      if (!a.session || a.session.id !== sessionId) return a;
      return { session: null, summaryId: status === 'abandoned' ? null : record.id };
    });
    if (!appended) return; // another tab already settled it

    const grants = this.sweepGrants(true);
    const after = levelFromXp(wallet(this.store.get('main'), this.store.get('history')).xp).level;
    const leveledTo = after > before ? after : undefined;
    if (status === 'abandoned') return;
    this.emit({ type: natural ? 'completed' : 'ended', record, grants, leveledTo });
    if (wantBreak) this.startBreak();
  }

  /** Grant any quests / achievements the current state has earned. */
  sweepGrants(silent = false): Grant[] {
    const now = this.clock();
    const before = levelFromXp(wallet(this.store.get('main'), this.store.get('history')).xp).level;
    let fresh: Grant[] = [];
    this.store.update('main', (m) => {
      const res = applyEarned(m, this.store.get('history'), now);
      fresh = res.fresh;
      return res.fresh.length ? res.main : m;
    });
    if (fresh.length && !silent) {
      const after = levelFromXp(wallet(this.store.get('main'), this.store.get('history')).xp).level;
      this.emit({ type: 'grants', grants: fresh, leveledTo: after > before ? after : undefined });
    }
    return fresh;
  }
}

let _ctl: SessionController | null = null;
export function getController(): SessionController {
  if (!_ctl) _ctl = new SessionController(getStore());
  return _ctl;
}
