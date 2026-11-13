// Builds a localStorage seed with realistic history for visual checks.
export function seed({ env = 'library', sessions = 40, tod = 'night', onboarded = true, extra = {} } = {}) {
  const now = Date.now();
  const projs = ['p_course', 'p_code', 'p_read'];
  const hist = [];
  for (let i = 0; i < sessions; i++) {
    const end = now - (sessions - i) * 9 * 3600e3 - (i % 3) * 3600e3;
    const min = [25, 50, 25, 40, 15, 90, 25][i % 7];
    hist.push({ id: 's' + i, mode: 'pomodoro', kind: 'study', startedAt: end - min * 60000, endedAt: end, focusMs: min * 60000, plannedMs: min * 60000, status: 'completed', envId: ['library', 'cabin', 'observatory'][i % 3], coins: min + 5, xp: min * 2 + 10, pauses: 0, projectId: projs[i % 3], learned: i % 4 === 0 ? ['Spaced recall beats rereading'] : undefined });
  }
  const main = { onboarded, prefs: { env, timeOfDay: tod, displayName: 'Vai', ...(extra.prefs || {}) }, ...(extra.main || {}) };
  return `localStorage.setItem('quietwick:v1:main', ${JSON.stringify(JSON.stringify(main))}); localStorage.setItem('quietwick:v1:history', ${JSON.stringify(JSON.stringify({ sessions: hist }))}); location.reload()`;
}
if (process.argv[1].endsWith('seed.mjs')) console.log(seed(JSON.parse(process.argv[2] || '{}')));
