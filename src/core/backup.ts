// When to offer a backup. Nothing here is on a calendar: the offer follows
// real progress since the last export, and "later" asks for fresh progress
// before it is made again.

import type { HistoryState, MainState } from './types';
import { DAY } from './util';

export interface Marks {
  sessions: number;
  changes: number;
}

/** What would be lost with this browser's storage: sessions, plus things bought and arranged. */
export function progressMarks(main: MainState, history: HistoryState): Marks {
  const talks = Object.values(main.residents ?? {}).reduce((a, r) => a + (r.talks ?? 0), 0);
  return {
    sessions: history.sessions.filter((r) => r.status !== 'abandoned').length,
    changes: main.purchases.length + main.savedLayouts.length + (main.corner ? 1 : 0) + Math.floor(talks / 3) + main.tasks.filter((t) => t.done).length,
  };
}

export function sinceBackup(main: MainState, history: HistoryState): Marks {
  const m = progressMarks(main, history);
  return { sessions: Math.max(0, m.sessions - main.backup.sessionsAt), changes: Math.max(0, m.changes - main.backup.changesAt) };
}

export function backupDue(main: MainState, history: HistoryState, now: number): boolean {
  if (!main.prefs.backupReminders) return false;
  if (main.backup.snoozeUntil && now < main.backup.snoozeUntil) return false;
  const d = sinceBackup(main, history);
  return d.sessions >= 6 || d.changes >= 5 || (d.sessions >= 3 && d.changes >= 3);
}

export function afterExport(main: MainState, history: HistoryState, now: number): MainState {
  const m = progressMarks(main, history);
  return { ...main, backup: { lastExportAt: now, sessionsAt: m.sessions, changesAt: m.changes } };
}

/** "Later": ask again only after three days and a fresh stretch of progress. */
export function afterSnooze(main: MainState, history: HistoryState, now: number): MainState {
  const m = progressMarks(main, history);
  return { ...main, backup: { ...main.backup, sessionsAt: m.sessions, changesAt: m.changes, snoozeUntil: now + 3 * DAY } };
}
