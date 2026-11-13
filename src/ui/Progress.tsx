import { useMemo, useRef, useState } from 'react';
import { ACHIEVEMENTS, achievementCtx, levelFromXp, wallet } from '../core/economy';
import { byHour, byProject, insights, perDay, perWeek, sessionsCsv, summarize, taskActualMs, validSessions } from '../core/stats';
import { getStore, type Slices } from '../core/store';
import { MIN, dayKey, fmtDuration, parseDayKey, weekStart } from '../core/util';
import { Empty, Icon, Meter, Sheet, Tabs, download, ui, useUi } from './common';
import { makePostcard } from './postcard';

function Bars({ data, label, fmt }: { data: { key: string; ms: number; tip: string }[]; label: string; fmt: (k: string, i: number) => string }) {
  const max = Math.max(1, ...data.map((d) => d.ms));
  return (
    <figure className="bars" aria-label={label}>
      <div className="bars-plot">
        {data.map((d, i) => (
          <div key={d.key} className="bar-col" title={d.tip}>
            <div className="bar" style={{ height: `${Math.max(d.ms > 0 ? 4 : 0, (d.ms / max) * 100)}%` }} />
            <span>{fmt(d.key, i)}</span>
          </div>
        ))}
      </div>
      <figcaption className="hint">
        {label} · tallest bar {fmtDuration(max === 1 ? 0 : max)}
      </figcaption>
    </figure>
  );
}

function Heatmap({ s, now }: { s: Slices; now: number }) {
  const weeks = 18;
  const days = useMemo(() => perDay(s.history, weeks * 7 + 7, now), [s.history, now]);
  const today = dayKey(now);
  const start = weekStart(days[0].day);
  const cells = days.filter((d) => d.day >= start);
  const max = Math.max(1, ...cells.map((c) => c.ms));
  const level = (ms: number) => (ms === 0 ? 0 : ms < max * 0.25 ? 1 : ms < max * 0.5 ? 2 : ms < max * 0.75 ? 3 : 4);
  const cols: typeof cells[] = [];
  for (let i = 0; i < cells.length; i += 7) cols.push(cells.slice(i, i + 7));
  return (
    <figure className="heat" aria-label="Focus calendar for the last 18 weeks">
      <div className="heat-grid">
        {cols.map((col, i) => (
          <div key={i} className="heat-col">
            {col.map((c) => (
              <i key={c.day} className={`l${level(c.ms)}${c.day === today ? ' today' : ''}`} title={`${parseDayKey(c.day).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}: ${c.ms ? fmtDuration(c.ms) : 'rest day'}`} />
            ))}
          </div>
        ))}
      </div>
      <figcaption className="hint">
        Less <i className="l1" /> <i className="l2" /> <i className="l3" /> <i className="l4" /> More · empty squares are rest days, not failures
      </figcaption>
    </figure>
  );
}

export function ProgressPanel({ s, now }: { s: Slices; now: number }) {
  const { tab } = useUi();
  const cur = tab || 'overview';
  const day = dayKey(now);
  const sum = useMemo(() => summarize(s.history, now), [s.history, day]);
  const w = useMemo(() => wallet(s.main, s.history), [s.main, s.history]);
  const lv = levelFromXp(w.xp);
  const d14 = useMemo(() => perDay(s.history, 14, now), [s.history, day]);
  const w12 = useMemo(() => perWeek(s.history, 12, now), [s.history, day]);
  const proj = useMemo(() => byProject(s.main, s.history), [s.main.projects, s.history]);
  const hours = useMemo(() => byHour(s.history), [s.history]);
  const ins = useMemo(() => insights(s.main, s.history, now), [s.main, s.history, day]);
  const ctx = useMemo(() => achievementCtx(s.main, s.history, day), [s.main, s.history, day]);
  const actual = useMemo(() => taskActualMs(s.history), [s.history]);
  const valid = useMemo(() => validSessions(s.history), [s.history]);
  const [limit, setLimit] = useState(30);
  const fileRef = useRef<HTMLInputElement>(null);
  const projTotal = proj.reduce((a, p) => a + p.ms, 0);
  const weekGoal = s.main.timer.weeklyGoalMin * MIN;
  const topTasks = [...actual.entries()].map(([id, ms]) => ({ t: s.main.tasks.find((x) => x.id === id), ms })).filter((x) => x.t).sort((a, b) => b.ms - a.ms).slice(0, 5);
  const hourMax = Math.max(1, ...hours.map((h) => h.ms));

  return (
    <Sheet title="Progress" kicker="Everything here is yours, and free" onClose={ui.close} wide>
      <Tabs
        tabs={[
          { id: 'overview', label: 'Overview' },
          { id: 'insights', label: 'Insights' },
          { id: 'history', label: 'History' },
          { id: 'achievements', label: 'Achievements', badge: Object.keys(s.main.achievements).length },
          { id: 'data', label: 'Your data' },
        ]}
        value={cur}
        onChange={ui.setTab}
      />

      {cur === 'overview' && (
        <>
          {sum.count === 0 && (
            <Empty glyph="🕯" title="Your first session lights this page">
              Totals, charts and patterns appear here as soon as there is something real to show.
            </Empty>
          )}
          <div className="stat-grid">
            <div className="stat"><span>Today</span><b>{fmtDuration(sum.todayMs)}</b></div>
            <div className="stat"><span>This week</span><b>{fmtDuration(sum.weekMs)}</b></div>
            <div className="stat"><span>This month</span><b>{fmtDuration(sum.monthMs)}</b></div>
            <div className="stat"><span>All time</span><b>{fmtDuration(sum.totalMs)}</b></div>
            <div className="stat"><span>Sessions</span><b>{sum.count}</b></div>
            <div className="stat"><span>Average length</span><b>{fmtDuration(sum.avgMs)}</b></div>
            <div className="stat"><span>Active days, last 7</span><b>{sum.last7}/7</b></div>
            <div className="stat"><span>Longest run of days</span><b>{sum.longest}</b></div>
          </div>

          <section className="card">
            <div className="row between">
              <h3>Level {lv.level}</h3>
              <span className="hint">{lv.into} / {lv.span} XP to level {lv.level + 1}</span>
            </div>
            <Meter value={lv.into} max={lv.span} />
            <div className="row between">
              <span className="hint">Weekly goal · {fmtDuration(sum.weekMs)} of {fmtDuration(weekGoal)}</span>
              <span className="hint">{w.earnedCoins} coins earned · {w.spentCoins} spent</span>
            </div>
            <Meter value={sum.weekMs} max={weekGoal} tone="moss" />
          </section>

          <h4 className="sect">Last 14 days</h4>
          <Bars label="Focus time per day" data={d14.map((d) => ({ key: d.day, ms: d.ms, tip: `${parseDayKey(d.day).toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' })}: ${fmtDuration(d.ms)}` }))} fmt={(k) => parseDayKey(k).toLocaleDateString(undefined, { weekday: 'narrow' })} />

          <h4 className="sect">Focus calendar</h4>
          <Heatmap s={s} now={now} />

          <h4 className="sect">Last 12 weeks</h4>
          <Bars label="Focus time per week" data={w12.map((d) => ({ key: d.week, ms: d.ms, tip: `Week of ${parseDayKey(d.week).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}: ${fmtDuration(d.ms)}` }))} fmt={(k, i) => (i % 3 === 0 ? parseDayKey(k).toLocaleDateString(undefined, { month: 'short', day: 'numeric' }) : '')} />

          <h4 className="sect">By subject</h4>
          {proj.length === 0 ? (
            <p className="hint">No sessions yet.</p>
          ) : (
            <>
              <div className="stack-bar" role="img" aria-label="Share of focus time by subject">
                {proj.map((p) => (
                  <i key={p.id || 'none'} style={{ width: `${(p.ms / projTotal) * 100}%`, background: p.color }} title={`${p.name}: ${fmtDuration(p.ms)}`} />
                ))}
              </div>
              <ul className="legend">
                {proj.map((p) => (
                  <li key={p.id || 'none'}>
                    <span className="swatch" style={{ background: p.color }} />
                    <span>{p.name}</span>
                    <b>{fmtDuration(p.ms)}</b>
                    <span className="hint">{Math.round((p.ms / projTotal) * 100)}%</span>
                  </li>
                ))}
              </ul>
            </>
          )}

          {topTasks.length > 0 && (
            <>
              <h4 className="sect">Most-focused tasks</h4>
              <ul className="legend">
                {topTasks.map(({ t, ms }) => (
                  <li key={t!.id}>
                    <span>{t!.title}</span>
                    <b>{fmtDuration(ms)}</b>
                    <span className="hint">{t!.estimateMin ? `est. ${fmtDuration(t!.estimateMin * MIN)}` : 'no estimate'}</span>
                  </li>
                ))}
              </ul>
            </>
          )}

          <h4 className="sect">Personal bests</h4>
          <ul className="legend">
            <li><span>Longest session</span><b>{fmtDuration(sum.longestMs)}</b></li>
            <li><span>Biggest day</span><b>{sum.bestDay ? fmtDuration(sum.bestDay.ms) : '—'}</b><span className="hint">{sum.bestDay ? parseDayKey(sum.bestDay.day).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' }) : ''}</span></li>
            <li><span>Completed as planned</span><b>{sum.count ? Math.round((sum.completedCount / sum.count) * 100) : 0}%</b><span className="hint">{sum.completedCount} of {sum.count}</span></li>
          </ul>
        </>
      )}

      {cur === 'insights' && (
        <>
          <p className="hint">Plain observations from your own history. They describe patterns; they do not prove causes, and each one says what it is based on.</p>
          {ins.length === 0 ? (
            <Empty glyph="🔭" title="Not enough data yet">
              Insights need at least five sessions. You have {valid.length}. Nothing is estimated or invented in the meantime.
            </Empty>
          ) : (
            <ul className="insights">
              {ins.map((i) => (
                <li key={i.title} className="card">
                  <strong>{i.title}</strong>
                  <p>{i.body}</p>
                  <span className="hint">Based on {i.basis}.</span>
                </li>
              ))}
            </ul>
          )}
          <h4 className="sect">When you start sessions</h4>
          <div className="hours" role="img" aria-label="Focus time by hour of day">
            {hours.map((h) => (
              <div key={h.hour} title={`${h.hour}:00 — ${fmtDuration(h.ms)} across ${h.count} session${h.count === 1 ? '' : 's'}`}>
                <i style={{ height: `${(h.ms / hourMax) * 100}%` }} />
                <span>{h.hour % 6 === 0 ? h.hour : ''}</span>
              </div>
            ))}
          </div>
          <span className="hint">Hour of day (0–23), by total focus time started in that hour.</span>
        </>
      )}

      {cur === 'history' && (
        <>
          {valid.length === 0 ? (
            <Empty glyph="📚" title="No sessions yet">
              Each one you finish becomes a book, a log or a star in your rooms, and a line here.
            </Empty>
          ) : (
            <ul className="history">
              {[...s.history.sessions].reverse().slice(0, limit).map((r) => {
                const task = s.main.tasks.find((t) => t.id === r.taskId);
                const p = s.main.projects.find((x) => x.id === r.projectId);
                return (
                  <li key={r.id} className={r.status}>
                    <span className="swatch" style={{ background: p?.color ?? '#7d7289' }} />
                    <div>
                      <strong>
                        {fmtDuration(r.focusMs)} <span className="hint">{r.mode}</span>
                      </strong>
                      <span className="hint">
                        {new Date(r.startedAt).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })}
                        {task ? ` · ${task.title}` : r.intention ? ` · ${r.intention}` : ''}
                        {r.status === 'ended-early' ? ' · ended early' : r.status === 'abandoned' ? ' · under 3 min, not counted' : ''}
                      </span>
                      {r.learned && r.learned.length > 0 && <span className="hint">Learned: {r.learned.join(' · ')}</span>}
                    </div>
                    <span className="q-reward">{r.coins > 0 && <><Icon name="coin" size={14} /> {r.coins}</>}</span>
                  </li>
                );
              })}
            </ul>
          )}
          {s.history.sessions.length > limit && (
            <button className="btn small" onClick={() => setLimit(limit + 60)}>
              Show more
            </button>
          )}
        </>
      )}

      {cur === 'achievements' && (
        <>
          <p className="hint">Each one unlocks from something that really happened, pays out once, and puts a trophy on the shelf by your desk.</p>
          <ul className="achievements">
            {ACHIEVEMENTS.map((a) => {
              const at = s.main.achievements[a.id];
              const prog = !at && a.progress ? a.progress(ctx) : null;
              return (
                <li key={a.id} className={at ? 'got' : ''}>
                  <span className="ach-glyph" aria-hidden="true">{a.glyph}</span>
                  <div>
                    <strong>{a.name}</strong>
                    <span className="hint">{a.detail}</span>
                    {prog && <Meter value={prog[0]} max={prog[1]} tone="moss" />}
                    {at && <span className="hint">Unlocked {new Date(at).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })}</span>}
                  </div>
                  <span className="q-reward"><Icon name="coin" size={14} /> {a.coins}</span>
                  {at && (
                    <button className="icon-btn small" aria-label={`Save a postcard for ${a.name}`} title="Save as postcard" onClick={() => makePostcard({ title: 'Achievement unlocked', big: a.name, lines: [a.detail, `${fmtDuration(sum.totalMs)} of focus so far`], date: new Date(at), env: s.main.prefs.env })}>
                      <Icon name="camera" size={15} />
                    </button>
                  )}
                </li>
              );
            })}
          </ul>
        </>
      )}

      {cur === 'data' && (
        <>
          <section className="card">
            <h3>Export</h3>
            <p className="hint">Your records live in this browser’s storage. Take them with you any time.</p>
            <div className="row wrap">
              <button className="btn" data-testid="export-json" onClick={() => download(`quietwick-backup-${dayKey()}.json`, JSON.stringify(getStore().exportAll(), null, 2))}>
                <Icon name="download" size={16} /> Full backup (JSON)
              </button>
              <button className="btn" data-testid="export-csv" onClick={() => download(`quietwick-sessions-${dayKey()}.csv`, sessionsCsv(s.main, s.history), 'text/csv')}>
                <Icon name="download" size={16} /> Sessions (CSV)
              </button>
            </div>
          </section>
          <section className="card">
            <h3>Restore</h3>
            <p className="hint">Import a Quietwick JSON backup. Sessions are merged by id, so importing the same file twice never doubles anything. Settings, tasks and purchases are replaced by the backup’s.</p>
            <input
              ref={fileRef}
              type="file"
              accept="application/json,.json"
              hidden
              onChange={async (e) => {
                const f = e.target.files?.[0];
                e.target.value = '';
                if (!f) return;
                try {
                  const res = getStore().importAll(JSON.parse(await f.text()));
                  ui.toast(res.message, { tone: res.ok ? 'good' : 'warn' });
                } catch {
                  ui.toast('That file could not be read as JSON.', { tone: 'warn' });
                }
              }}
            />
            <button className="btn" onClick={() => fileRef.current?.click()}>
              Choose a backup file…
            </button>
          </section>
          <section className="card">
            <h3>Where things are kept</h3>
            <p className="hint">
              {getStore().persistent
                ? 'Saved on this device, in this browser. Nothing is sent to a server. Clearing site data or using a different browser starts fresh — a backup file moves everything across.'
                : 'This browser is blocking storage (private mode?), so progress will last only until this tab closes. Export a backup before you leave.'}
            </p>
            <span className="hint">{s.history.sessions.length} session records · {s.main.tasks.length} tasks · {s.main.purchases.length} purchases</span>
          </section>
        </>
      )}
    </Sheet>
  );
}
