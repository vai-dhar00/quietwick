import { sessionRewards } from '../src/core/economy';
import type { SessionRecord } from '../src/core/types';

export const T0 = new Date(2026, 10, 13, 10, 0, 0).getTime();

let n = 0;
export function rec(partial: Partial<SessionRecord> & { endedAt: number; focusMs: number }): SessionRecord {
  const r = sessionRewards(partial.focusMs, partial.status ?? 'completed');
  return {
    id: 'r' + ++n,
    mode: 'pomodoro',
    kind: 'study',
    startedAt: partial.endedAt - partial.focusMs,
    plannedMs: partial.focusMs,
    status: 'completed',
    envId: 'library',
    coins: r.coins,
    xp: r.xp,
    pauses: 0,
    ...partial,
  };
}
