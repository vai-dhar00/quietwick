// The focus engine: a pure, timestamp-driven state machine.
//
// Nothing here counts seconds. Elapsed time is always derived from persisted
// wall-clock timestamps, so a session survives tab switches, throttled
// background timers, reloads and crashes. Every function takes `now`
// explicitly, which is what makes the edge cases unit-testable.

import type { ActiveSession, EnvId, Mode, SessionRecord, TimerPrefs, WorkKind } from './types';
import { MIN, clamp, uid } from './util';

/** A gap this long without any tab observing the session asks the user to confirm it. */
export const GAP_LIMIT_MS = 10 * MIN;
/** Hard caps so a forgotten timer or a clock jump cannot mint unlimited time. */
export const MAX_PLANNED_MS = 180 * MIN;
export const MAX_OPEN_MS = 240 * MIN;
export const MIN_PLANNED_MS = 1 * MIN;
/** Sessions shorter than this are recorded but earn nothing. */
export const MIN_REWARD_MS = 3 * MIN;

export interface StartOptions {
  mode: Mode;
  minutes?: number;
  taskId?: string;
  projectId?: string;
  intention?: string;
  kind?: WorkKind;
  envId: EnvId;
  cycle?: number;
  /** Just Start: roll on past five minutes (default) or stop there. */
  roll?: boolean;
}

export function plannedFor(mode: Mode, t: TimerPrefs, minutes?: number): { focusMs: number; breakMs: number } {
  const m = (n: number) => n * MIN;
  switch (mode) {
    case 'pomodoro':
    case 'quick':
      return { focusMs: m(t.pomodoroMin), breakMs: m(t.shortBreakMin) };
    case 'deep':
      return { focusMs: m(t.deepMin), breakMs: m(t.deepBreakMin) };
    case 'sprint':
      return { focusMs: m(t.sprintMin), breakMs: m(t.sprintBreakMin) };
    case 'flexible':
      return { focusMs: m(minutes ?? t.flexibleMin), breakMs: m(t.shortBreakMin) };
    case 'juststart':
      return { focusMs: m(5), breakMs: m(t.shortBreakMin) };
    case 'stopwatch':
      return { focusMs: 0, breakMs: m(t.shortBreakMin) };
    case 'custom':
    default:
      return { focusMs: m(minutes ?? t.customMin), breakMs: m(t.shortBreakMin) };
  }
}

/** Validate a user-entered duration in minutes. Returns null when unusable. */
export function validMinutes(input: unknown): number | null {
  const n = typeof input === 'number' ? input : Number(String(input).trim());
  if (!Number.isFinite(n)) return null;
  const r = Math.round(n);
  if (r < MIN_PLANNED_MS / MIN || r > MAX_PLANNED_MS / MIN) return null;
  return r;
}

export function startSession(opts: StartOptions, t: TimerPrefs, now: number): ActiveSession {
  const { focusMs, breakMs } = plannedFor(opts.mode, t, opts.minutes);
  const cycle = opts.cycle ?? 1;
  const isLong = opts.mode === 'pomodoro' && t.longEvery > 0 && cycle % t.longEvery === 0;
  return {
    id: uid('s_'),
    mode: opts.mode,
    phase: 'focus',
    status: 'running',
    plannedMs: focusMs === 0 ? 0 : clamp(focusMs, MIN_PLANNED_MS, MAX_PLANNED_MS),
    bankedMs: 0,
    segmentStart: now,
    startedAt: now,
    lastBeat: now,
    pauses: 0,
    taskId: opts.taskId,
    projectId: opts.projectId,
    intention: opts.intention,
    kind: opts.kind ?? 'study',
    envId: opts.envId,
    cycle,
    breakMs: isLong ? t.longBreakMin * MIN : breakMs,
    roll: opts.mode === 'juststart' ? opts.roll !== false : undefined,
  };
}

export function startBreak(after: SessionRecord, breakMs: number, cycle: number, now: number): ActiveSession {
  return {
    id: uid('b_'),
    mode: after.mode,
    phase: 'break',
    status: 'running',
    plannedMs: clamp(breakMs, MIN, 60 * MIN),
    bankedMs: 0,
    segmentStart: now,
    startedAt: now,
    lastBeat: now,
    pauses: 0,
    kind: after.kind,
    envId: after.envId,
    cycle,
    breakMs: 0,
    afterSessionId: after.id,
    taskId: after.taskId,
    projectId: after.projectId,
  };
}

function cap(s: ActiveSession): number {
  return s.plannedMs > 0 ? s.plannedMs : MAX_OPEN_MS;
}

/** Raw elapsed time in this phase (not capped), never negative. */
export function rawElapsedMs(s: ActiveSession, now: number): number {
  const live = s.status === 'running' ? Math.max(0, now - s.segmentStart) : 0;
  return s.bankedMs + live;
}

/** Elapsed time creditable to this phase: capped at the plan (or the open-ended cap). */
export function elapsedMs(s: ActiveSession, now: number): number {
  return Math.min(rawElapsedMs(s, now), cap(s));
}

export function remainingMs(s: ActiveSession, now: number): number {
  if (s.plannedMs === 0) return Infinity;
  return Math.max(0, s.plannedMs - rawElapsedMs(s, now));
}

export function isDue(s: ActiveSession, now: number): boolean {
  if (s.status !== 'running') return false;
  return rawElapsedMs(s, now) >= cap(s);
}

/** Wall-clock time at which a running countdown will end, or null. */
export function dueAt(s: ActiveSession): number | null {
  if (s.status !== 'running') return null;
  return s.segmentStart + (cap(s) - s.bankedMs);
}

export function pause(s: ActiveSession, now: number): ActiveSession {
  if (s.status !== 'running') return s;
  return {
    ...s,
    status: 'paused',
    bankedMs: Math.min(rawElapsedMs(s, now), cap(s)),
    segmentStart: now,
    lastBeat: now,
    pauses: s.pauses + 1,
  };
}

export function resume(s: ActiveSession, now: number): ActiveSession {
  if (s.status !== 'paused') return s;
  return { ...s, status: 'running', segmentStart: now, lastBeat: now };
}

/** Add time to a countdown. Stopwatch sessions are already open-ended. */
export function extend(s: ActiveSession, addMs: number): ActiveSession {
  if (s.plannedMs === 0 || addMs <= 0) return s;
  const next = clamp(s.plannedMs + addMs, MIN_PLANNED_MS, MAX_PLANNED_MS);
  return { ...s, plannedMs: next, extendedMs: (s.extendedMs ?? 0) + (next - s.plannedMs) };
}

export interface BeatResult {
  session: ActiveSession;
  /** True when the caller should persist the session (beat moved or state changed). */
  changed: boolean;
}

/**
 * Heartbeat. Called by any open tab every few seconds, and on load / visibility
 * change. It handles three things a naive counter gets wrong:
 *
 *  - The clock moved backwards: time already earned is banked and the segment
 *    is re-anchored, so elapsed time never goes negative or shrinks.
 *  - Nothing observed the session for a long while (sleep, frozen or closed
 *    tab, or a forward clock jump — these are indistinguishable): the session
 *    is put into `review` so the user decides how much of the gap counted.
 *  - Normal case: just move the beat forward.
 */
export function beat(s: ActiveSession, now: number): BeatResult {
  if (s.status === 'review') return { session: s, changed: false };

  if (now < s.lastBeat - 2000) {
    // Clock went backwards.
    if (s.status === 'running') {
      const earned = Math.min(s.bankedMs + Math.max(0, s.lastBeat - s.segmentStart), cap(s));
      return { session: { ...s, bankedMs: earned, segmentStart: now, lastBeat: now }, changed: true };
    }
    return { session: { ...s, lastBeat: now, segmentStart: now }, changed: true };
  }

  const gap = now - s.lastBeat;
  if (s.status === 'running' && s.phase === 'focus' && gap > GAP_LIMIT_MS) {
    const seenMs = Math.min(s.bankedMs + Math.max(0, s.lastBeat - s.segmentStart), cap(s));
    return {
      session: {
        ...s,
        status: 'review',
        bankedMs: seenMs,
        gap: { from: s.lastBeat, to: now },
        segmentStart: now,
        lastBeat: now,
      },
      changed: true,
    };
  }

  if (gap < 1000) return { session: s, changed: false };
  return { session: { ...s, lastBeat: now }, changed: true };
}

/**
 * Resolve a reviewed gap.
 *  - 'all': the whole gap was focus (still capped by the plan).
 *  - 'none': only the time before the gap counts.
 * Either way the session resumes running from `now` unless that completes it.
 */
export function resolveGap(s: ActiveSession, choice: 'all' | 'none', now: number): ActiveSession {
  if (s.status !== 'review' || !s.gap) return s;
  const gapMs = Math.max(0, s.gap.to - s.gap.from);
  const banked = choice === 'all' ? Math.min(s.bankedMs + gapMs, cap(s)) : s.bankedMs;
  return { ...s, status: 'running', bankedMs: banked, gap: undefined, segmentStart: now, lastBeat: now };
}

export interface FinishInfo {
  focusMs: number;
  endedAt: number;
  status: SessionRecord['status'];
}

/** Compute the outcome of ending a focus phase now (by completion or by the user). */
export function finishInfo(s: ActiveSession, now: number): FinishInfo {
  const focusMs = Math.round(elapsedMs(s, now));
  const reachedPlan = s.plannedMs > 0 && focusMs >= s.plannedMs;
  // Stopwatch sessions have no plan: any rewarded length counts as completed.
  const completed = reachedPlan || (s.plannedMs === 0 && focusMs >= MIN_REWARD_MS);
  let status: SessionRecord['status'] = completed ? 'completed' : 'ended-early';
  if (focusMs < MIN_REWARD_MS) status = 'abandoned';
  // If the countdown ended while nobody was watching, the true end is the due time.
  const due = s.status === 'running' ? s.segmentStart + (cap(s) - s.bankedMs) : now;
  const endedAt = reachedPlan && s.status === 'running' ? Math.min(now, due) : now;
  return { focusMs, endedAt, status };
}
