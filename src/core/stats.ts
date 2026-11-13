// Aggregations and plain-language insights. Nothing here invents numbers:
// every insight states how much data it rests on and stays silent below a threshold.

import { streaks } from './economy';
import type { HistoryState, MainState, SessionRecord, Task } from './types';
import { MIN, addDays, dayKey, median, weekStart } from './util';

export function validSessions(history: HistoryState): SessionRecord[] {
  return history.sessions.filter((s) => s.status !== 'abandoned');
}

export interface Summary {
  totalMs: number;
  todayMs: number;
  weekMs: number;
  monthMs: number;
  count: number;
  completedCount: number;
  avgMs: number;
  longestMs: number;
  current: number;
  longest: number;
  last7: number;
  bestDay: { day: string; ms: number } | null;
}

export function summarize(history: HistoryState, now: number): Summary {
  const today = dayKey(now);
  const ws = weekStart(today);
  const month = today.slice(0, 7);
  const v = validSessions(history);
  let totalMs = 0;
  let todayMs = 0;
  let weekMs = 0;
  let monthMs = 0;
  let longestMs = 0;
  const perDay = new Map<string, number>();
  for (const s of v) {
    const d = dayKey(s.endedAt);
    totalMs += s.focusMs;
    if (d === today) todayMs += s.focusMs;
    if (weekStart(d) === ws) weekMs += s.focusMs;
    if (d.slice(0, 7) === month) monthMs += s.focusMs;
    longestMs = Math.max(longestMs, s.focusMs);
    perDay.set(d, (perDay.get(d) ?? 0) + s.focusMs);
  }
  let bestDay: Summary['bestDay'] = null;
  for (const [day, ms] of perDay) if (!bestDay || ms > bestDay.ms) bestDay = { day, ms };
  const st = streaks(history, today);
  return {
    totalMs,
    todayMs,
    weekMs,
    monthMs,
    count: v.length,
    completedCount: v.filter((s) => s.status === 'completed').length,
    avgMs: v.length ? totalMs / v.length : 0,
    longestMs,
    current: st.current,
    longest: st.longest,
    last7: st.last7,
    bestDay,
  };
}

export function perDay(history: HistoryState, days: number, now: number): { day: string; ms: number }[] {
  const today = dayKey(now);
  const map = new Map<string, number>();
  for (const s of validSessions(history)) {
    const d = dayKey(s.endedAt);
    map.set(d, (map.get(d) ?? 0) + s.focusMs);
  }
  const out: { day: string; ms: number }[] = [];
  for (let i = days - 1; i >= 0; i--) {
    const d = addDays(today, -i);
    out.push({ day: d, ms: map.get(d) ?? 0 });
  }
  return out;
}

export function perWeek(history: HistoryState, weeks: number, now: number): { week: string; ms: number }[] {
  const thisWeek = weekStart(dayKey(now));
  const map = new Map<string, number>();
  for (const s of validSessions(history)) {
    const w = weekStart(dayKey(s.endedAt));
    map.set(w, (map.get(w) ?? 0) + s.focusMs);
  }
  const out: { week: string; ms: number }[] = [];
  for (let i = weeks - 1; i >= 0; i--) {
    const w = addDays(thisWeek, -7 * i);
    out.push({ week: w, ms: map.get(w) ?? 0 });
  }
  return out;
}

export function byProject(main: MainState, history: HistoryState): { id: string; name: string; color: string; ms: number }[] {
  const map = new Map<string, number>();
  for (const s of validSessions(history)) {
    const k = s.projectId ?? '';
    map.set(k, (map.get(k) ?? 0) + s.focusMs);
  }
  const rows = [...map.entries()].map(([id, ms]) => {
    const p = main.projects.find((x) => x.id === id);
    return { id, name: p?.name ?? (id ? 'Removed subject' : 'No subject'), color: p?.color ?? '#7d7289', ms };
  });
  return rows.sort((a, b) => b.ms - a.ms);
}

export function taskActualMs(history: HistoryState): Map<string, number> {
  const map = new Map<string, number>();
  for (const s of validSessions(history)) if (s.taskId) map.set(s.taskId, (map.get(s.taskId) ?? 0) + s.focusMs);
  return map;
}

export function byHour(history: HistoryState): { hour: number; ms: number; count: number }[] {
  const out = Array.from({ length: 24 }, (_, hour) => ({ hour, ms: 0, count: 0 }));
  for (const s of validSessions(history)) {
    const h = new Date(s.startedAt).getHours();
    out[h].ms += s.focusMs;
    out[h].count++;
  }
  return out;
}

export interface Insight {
  title: string;
  body: string;
  basis: string;
}

const PART = (h: number) => (h < 5 ? 'late night' : h < 12 ? 'morning' : h < 17 ? 'afternoon' : h < 21 ? 'evening' : 'late night');

export function insights(main: MainState, history: HistoryState, now: number): Insight[] {
  const v = validSessions(history);
  const out: Insight[] = [];
  if (v.length < 5) return out;

  // Time of day vs. session length (descriptive only).
  const parts = new Map<string, number[]>();
  for (const s of v) {
    const p = PART(new Date(s.startedAt).getHours());
    if (!parts.has(p)) parts.set(p, []);
    parts.get(p)!.push(s.focusMs);
  }
  const ranked = [...parts.entries()].filter(([, a]) => a.length >= 3).map(([p, a]) => ({ p, med: median(a), n: a.length }));
  if (ranked.length >= 2) {
    ranked.sort((a, b) => b.med - a.med);
    const top = ranked[0];
    const low = ranked[ranked.length - 1];
    if (top.med - low.med >= 5 * MIN) {
      out.push({
        title: `Your ${top.p} sessions run longer`,
        body: `A typical ${top.p} session lasts about ${Math.round(top.med / MIN)} min, against ${Math.round(low.med / MIN)} min in the ${low.p}. That is a pattern in your history, not proof of a cause.`,
        basis: `${top.n} ${top.p} and ${low.n} ${low.p} sessions`,
      });
    }
  }

  // Estimates vs. actuals.
  const actual = taskActualMs(history);
  const est = main.tasks.filter((t) => t.done && t.estimateMin && actual.has(t.id));
  if (est.length >= 3) {
    const ratios = est.map((t) => actual.get(t.id)! / (t.estimateMin! * MIN));
    const med = median(ratios);
    const over = est.filter((t) => actual.get(t.id)! > t.estimateMin! * MIN * 1.2).length;
    if (med > 1.2) {
      out.push({
        title: 'Tasks tend to take longer than planned',
        body: `Finished tasks took about ${med.toFixed(1)}× their estimate. ${over} of ${est.length} ran more than 20% over. Padding new estimates by that factor may make plans feel calmer.`,
        basis: `${est.length} finished tasks with an estimate`,
      });
    } else if (med < 0.8) {
      out.push({
        title: 'You finish faster than you expect',
        body: `Finished tasks took about ${Math.round(med * 100)}% of their estimate.`,
        basis: `${est.length} finished tasks with an estimate`,
      });
    } else {
      out.push({ title: 'Your estimates are close', body: `Finished tasks landed within about ${Math.round(Math.abs(1 - med) * 100)}% of what you planned.`, basis: `${est.length} finished tasks with an estimate` });
    }
  }

  // Breaks, against the user's own setting.
  const last14 = v.filter((s) => now - s.endedAt < 14 * 86_400_000 && s.focusMs >= 20 * MIN);
  if (last14.length >= 5) {
    const withBreak = last14.filter((s) => (s.breakTakenMs ?? 0) >= MIN).length;
    const pct = Math.round((withBreak / last14.length) * 100);
    out.push({
      title: pct >= 50 ? 'You are taking your breaks' : 'Most sessions end without a break',
      body: `${withBreak} of your last ${last14.length} longer sessions were followed by a timed break (${pct}%). Your break length is set to ${main.timer.shortBreakMin} min.`,
      basis: `sessions of 20+ min in the last 14 days`,
    });
  }

  // Consistency.
  const st = streaks(history, dayKey(now));
  const last28 = new Set(v.filter((s) => now - s.endedAt < 28 * 86_400_000).map((s) => dayKey(s.endedAt))).size;
  if (v.length >= 8) {
    out.push({
      title: `You studied on ${last28} of the last 28 days`,
      body: `That includes ${st.last7} of the last 7. Your longest run of consecutive days is ${st.longest}. Rest days are part of the pattern, not a gap in it.`,
      basis: `${v.length} recorded sessions`,
    });
  }

  // Top subject.
  const proj = byProject(main, history).filter((p) => p.id);
  if (proj.length >= 2) {
    const total = proj.reduce((a, p) => a + p.ms, 0);
    out.push({
      title: `${proj[0].name} has had the most of your time`,
      body: `${Math.round((proj[0].ms / total) * 100)}% of subject-tagged focus (${Math.round(proj[0].ms / 3_600_000 * 10) / 10} h), followed by ${proj[1].name}.`,
      basis: `sessions tagged with a subject`,
    });
  }
  return out;
}

/** Heuristic suggestion for the next session. Plain rules, described as such. */
export function suggestion(main: MainState, history: HistoryState, now: number): { minutes: number; why: string; task?: Task } {
  const recent = validSessions(history).slice(-12);
  let minutes = main.timer.pomodoroMin;
  let why = `Your default session length.`;
  if (recent.length >= 4) {
    const med = median(recent.map((s) => s.focusMs)) / MIN;
    minutes = Math.max(10, Math.min(90, Math.round(med / 5) * 5));
    why = `Close to the median of your last ${recent.length} sessions.`;
  }
  const today = dayKey(now);
  const open = main.tasks.filter((t) => !t.done);
  const score = (t: Task) => {
    let sc = 0;
    if (t.questDay === today) sc += 50;
    if (t.due) {
      const days = Math.round((new Date(t.due).getTime() - new Date(today).getTime()) / 86_400_000);
      sc += days <= 0 ? 40 : days <= 2 ? 25 : days <= 7 ? 10 : 0;
    }
    sc += t.priority === 'high' ? 15 : t.priority === 'med' ? 6 : 0;
    return sc - t.order * 0.01;
  };
  const task = open.sort((a, b) => score(b) - score(a))[0];
  return { minutes, why, task };
}

function csvCell(v: unknown): string {
  const s = String(v ?? '');
  // Neutralise spreadsheet formulas in exported free text.
  const safe = /^[=+\-@]/.test(s) ? "'" + s : s;
  return /[",\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}

export function sessionsCsv(main: MainState, history: HistoryState): string {
  const head = ['id', 'started', 'ended', 'focus_minutes', 'planned_minutes', 'mode', 'status', 'subject', 'task', 'environment', 'coins', 'xp', 'pauses', 'intention', 'outcome', 'rating', 'note'];
  const rows = history.sessions.map((s) => [
    s.id,
    new Date(s.startedAt).toISOString(),
    new Date(s.endedAt).toISOString(),
    (s.focusMs / MIN).toFixed(1),
    (s.plannedMs / MIN).toFixed(0),
    s.mode,
    s.status,
    main.projects.find((p) => p.id === s.projectId)?.name ?? '',
    main.tasks.find((t) => t.id === s.taskId)?.title ?? '',
    s.envId,
    s.coins,
    s.xp,
    s.pauses,
    s.intention ?? '',
    s.outcome ?? '',
    s.rating ?? '',
    s.note ?? '',
  ]);
  return [head, ...rows].map((r) => r.map(csvCell).join(',')).join('\n');
}
