import { useMemo, useRef, useState } from 'react';
import { setBookmark } from '../core/actions';
import { PROJECT_COLORS, addProject, addSubtask, addTask, deleteTask, removeSubtask, reorderTask, resolveThought, restoreTask, setQuest, setTimer, toggleSubtask, toggleTask, updateProject, updateTask } from '../core/actions';
import { dayFacts, questsFor } from '../core/economy';
import { getController } from '../core/session';
import { taskActualMs } from '../core/stats';
import type { Slices } from '../core/store';
import type { Priority, Task } from '../core/types';
import { MIN, addDays, dayKey, fmtDuration } from '../core/util';
import { Empty, Icon, Meter, Sheet, Tabs, ui, useUi } from './common';
import { makePostcard } from './postcard';

function dueLabel(due: string, today: string): { text: string; tone: string } {
  if (due < today) return { text: 'Overdue', tone: 'warn' };
  if (due === today) return { text: 'Today', tone: 'amber' };
  if (due === addDays(today, 1)) return { text: 'Tomorrow', tone: 'amber' };
  const d = new Date(due + 'T00:00:00');
  return { text: d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' }), tone: '' };
}

function TaskRow({ t, s, actual, onStart }: { t: Task; s: Slices; actual: number; onStart: (id: string) => void }) {
  const [open, setOpen] = useState(false);
  const [sub, setSub] = useState('');
  const today = dayKey();
  const proj = s.main.projects.find((p) => p.id === t.projectId);
  const due = t.due ? dueLabel(t.due, today) : null;
  const subDone = t.subtasks.filter((x) => x.done).length;
  const over = t.estimateMin && actual > t.estimateMin * MIN;

  return (
    <li
      className={`task${t.done ? ' done' : ''}${open ? ' open' : ''}`}
      draggable={!open}
      data-testid="task-row"
      onDragStart={(e) => {
        e.dataTransfer.setData('text/quietwick-task', t.id);
        e.dataTransfer.effectAllowed = 'move';
      }}
      onDragOver={(e) => {
        if (e.dataTransfer.types.includes('text/quietwick-task')) {
          e.preventDefault();
          e.currentTarget.classList.add('drop');
        }
      }}
      onDragLeave={(e) => e.currentTarget.classList.remove('drop')}
      onDrop={(e) => {
        e.currentTarget.classList.remove('drop');
        const id = e.dataTransfer.getData('text/quietwick-task');
        if (id) reorderTask(id, t.id);
      }}
    >
      <div className="task-line">
        <button className={`check${t.done ? ' on' : ''}`} role="checkbox" aria-checked={t.done} aria-label={t.done ? 'Mark as not done' : 'Mark as done'} onClick={() => toggleTask(t.id)} data-testid="task-check">
          {t.done && <Icon name="check" size={14} />}
        </button>
        <button className="task-title" onClick={() => setOpen(!open)} aria-expanded={open}>
          <span className={`prio ${t.priority}`} title={`${t.priority} priority`} aria-label={`${t.priority} priority`} />
          <span className="tt">{t.title}</span>
        </button>
        {!t.done && (
          <button className="icon-btn small" onClick={() => onStart(t.id)} aria-label={`Focus on ${t.title}`} title="Focus on this">
            <Icon name="play" size={15} fill />
          </button>
        )}
      </div>
      <div className="task-meta">
        {proj && (
          <span className="tag" style={{ ['--c' as string]: proj.color }}>
            {proj.name}
          </span>
        )}
        {due && !t.done && <span className={`tag ${due.tone}`}>{due.text}</span>}
        {(t.estimateMin || actual > 0) && (
          <span className={`tag${over ? ' warn' : ''}`} title="Focused time against your estimate">
            {fmtDuration(actual)}
            {t.estimateMin ? ` / ${fmtDuration(t.estimateMin * MIN)}` : ''}
          </span>
        )}
        {t.subtasks.length > 0 && (
          <span className="tag">
            {subDone}/{t.subtasks.length} steps
          </span>
        )}
        {t.repeat && <span className="tag">↻ {t.repeat}</span>}
        {t.next && !t.done && <span className="tag moss" title="Your bookmark for next time">Next: {t.next.length > 34 ? t.next.slice(0, 33) + '…' : t.next}</span>}
        {t.questDay === today && !t.done && <span className="tag amber">On today’s board</span>}
      </div>
      {open && (
        <div className="task-edit">
          <label className="field compact">
            <span>Title</span>
            <input defaultValue={t.title} maxLength={120} onBlur={(e) => updateTask(t.id, { title: e.target.value })} />
          </label>
          <label className="field compact">
            <span>Next time, begin with…</span>
            <input defaultValue={t.next ?? ''} maxLength={160} placeholder="Where to pick this up" onBlur={(e) => setBookmark(t.id, e.target.value)} data-testid="task-next" />
          </label>
          <label className="field compact">
            <span>Notes</span>
            <textarea defaultValue={t.notes ?? ''} maxLength={600} rows={2} onBlur={(e) => updateTask(t.id, { notes: e.target.value })} />
          </label>
          <div className="grid2">
            <label className="field compact">
              <span>Subject</span>
              <select value={t.projectId ?? ''} onChange={(e) => updateTask(t.id, { projectId: e.target.value })}>
                <option value="">None</option>
                {s.main.projects.filter((p) => !p.archived).map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="field compact">
              <span>Priority</span>
              <select value={t.priority} onChange={(e) => updateTask(t.id, { priority: e.target.value as Priority })}>
                <option value="high">High</option>
                <option value="med">Medium</option>
                <option value="low">Low</option>
              </select>
            </label>
            <label className="field compact">
              <span>Due</span>
              <input type="date" value={t.due ?? ''} onChange={(e) => updateTask(t.id, { due: e.target.value })} />
            </label>
            <label className="field compact">
              <span>Estimate (min)</span>
              <input type="number" min={1} defaultValue={t.estimateMin ?? ''} onBlur={(e) => updateTask(t.id, { estimateMin: Number(e.target.value) })} />
            </label>
            <label className="field compact">
              <span>Repeats</span>
              <select value={t.repeat ?? ''} onChange={(e) => updateTask(t.id, { repeat: (e.target.value || undefined) as Task['repeat'] })}>
                <option value="">Never</option>
                <option value="daily">Daily</option>
                <option value="weekly">Weekly</option>
              </select>
            </label>
          </div>
          <div className="subtasks">
            {t.subtasks.map((st) => (
              <div key={st.id} className="subtask">
                <button className={`check small${st.done ? ' on' : ''}`} role="checkbox" aria-checked={st.done} aria-label={st.title} onClick={() => toggleSubtask(t.id, st.id)}>
                  {st.done && <Icon name="check" size={11} />}
                </button>
                <span className={st.done ? 'struck' : ''}>{st.title}</span>
                <button className="icon-btn small ghost" onClick={() => removeSubtask(t.id, st.id)} aria-label={`Remove step ${st.title}`}>
                  <Icon name="x" size={13} />
                </button>
              </div>
            ))}
            <form
              className="row"
              onSubmit={(e) => {
                e.preventDefault();
                addSubtask(t.id, sub);
                setSub('');
              }}
            >
              <input value={sub} maxLength={100} placeholder="Add a step…" onChange={(e) => setSub(e.target.value)} aria-label="New step" />
              <button className="btn small" type="submit" disabled={!sub.trim()}>
                Add
              </button>
            </form>
          </div>
          <div className="row between">
            <button className="btn small" onClick={() => setQuest(t.id, t.questDay !== today)}>
              {t.questDay === today ? 'Remove from today’s board' : 'Add to today’s board'}
            </button>
            <button
              className="btn small ghost danger"
              data-testid="task-delete"
              onClick={() => {
                const removed = deleteTask(t.id);
                if (removed) ui.toast(`Deleted “${removed.title}”.`, { action: { label: 'Undo', run: () => restoreTask(removed) } });
              }}
            >
              <Icon name="trash" size={15} /> Delete
            </button>
          </div>
        </div>
      )}
    </li>
  );
}

function QuickAdd({ s, questToday }: { s: Slices; questToday?: boolean }) {
  const [title, setTitle] = useState('');
  const [projectId, setProjectId] = useState('');
  const [est, setEst] = useState('');
  const ref = useRef<HTMLInputElement>(null);
  return (
    <form
      className="quick-add"
      onSubmit={(e) => {
        e.preventDefault();
        const t = addTask({ title, projectId, estimateMin: est ? Number(est) : undefined, questDay: questToday ? dayKey() : undefined });
        if (t) {
          setTitle('');
          setEst('');
          ref.current?.focus();
        }
      }}
    >
      <input ref={ref} data-testid="task-input" data-autofocus value={title} maxLength={120} placeholder={questToday ? 'Add a quest for today…' : 'Add a task…'} onChange={(e) => setTitle(e.target.value)} aria-label="New task title" />
      <select value={projectId} onChange={(e) => setProjectId(e.target.value)} aria-label="Subject">
        <option value="">No subject</option>
        {s.main.projects.filter((p) => !p.archived).map((p) => (
          <option key={p.id} value={p.id}>
            {p.name}
          </option>
        ))}
      </select>
      <input className="est" type="number" min={1} value={est} placeholder="min" onChange={(e) => setEst(e.target.value)} aria-label="Estimated minutes" />
      <button className="btn primary small" type="submit" disabled={!title.trim()} data-testid="task-add">
        <Icon name="plus" size={16} /> Add
      </button>
    </form>
  );
}

export function TasksPanel({ s, onStart }: { s: Slices; onStart: (taskId: string) => void }) {
  const { tab } = useUi();
  const cur = tab || 'today';
  const today = dayKey();
  const [filter, setFilter] = useState<'open' | 'done' | 'all'>('open');
  const [proj, setProj] = useState('');
  const [newProj, setNewProj] = useState('');
  const actual = useMemo(() => taskActualMs(s.history), [s.history]);
  const quests = useMemo(() => questsFor(s.main, s.history, today), [s.main, s.history, today]);
  const facts = useMemo(() => dayFacts(s.main, s.history, today), [s.main, s.history, today]);
  const sorted = useMemo(() => [...s.main.tasks].sort((a, b) => a.order - b.order), [s.main.tasks]);
  const board = sorted.filter((t) => t.questDay === today);
  const upcoming = sorted.filter((t) => !t.done && t.due && t.due <= addDays(today, 7) && t.questDay !== today).sort((a, b) => a.due!.localeCompare(b.due!));
  const list = sorted.filter((t) => (filter === 'all' ? true : filter === 'done' ? t.done : !t.done) && (!proj || t.projectId === proj));
  const openThoughts = s.main.thoughts;
  const plannedMin = board.filter((t) => !t.done).reduce((a, t) => a + (t.estimateMin ?? 0), 0);
  const goal = s.main.timer.dailyGoalMin;

  return (
    <Sheet title="Planner" kicker="The red notebook" onClose={ui.close}>
      <Tabs
        tabs={[
          { id: 'today', label: 'Today' },
          { id: 'tasks', label: 'Tasks', badge: s.main.tasks.filter((t) => !t.done).length },
          { id: 'subjects', label: 'Subjects' },
          { id: 'parked', label: 'Parked thoughts', badge: openThoughts.length },
        ]}
        value={cur}
        onChange={ui.setTab}
      />

      {cur === 'today' && (
        <>
          <section className="card glow">
            <div className="row between">
              <div>
                <div className="kicker">{new Date().toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' })}</div>
                <h3>{fmtDuration(facts.focusMs)} focused today</h3>
              </div>
              <label className="field compact inline" title="Daily focus goal in minutes">
                <span>Goal</span>
                <input type="number" value={goal} onChange={(e) => setTimer({ dailyGoalMin: Number(e.target.value) })} aria-label="Daily goal in minutes" />
              </label>
            </div>
            <Meter value={facts.focusMs} max={goal * MIN} />
            <span className="hint">
              {facts.sessions.length} session{facts.sessions.length === 1 ? '' : 's'} · {facts.tasksDone} task{facts.tasksDone === 1 ? '' : 's'} done
              {plannedMin > 0 ? ` · ${fmtDuration(plannedMin * MIN)} still planned on the board` : ''}
            </span>
          </section>

          <h4 className="sect">Daily quests</h4>
          <ul className="quests">
            {quests.map((q) => (
              <li key={q.id} className={q.done ? 'done' : ''}>
                <span className="q-mark" aria-hidden="true">
                  {q.done ? '✓' : '◇'}
                </span>
                <div>
                  <strong>{q.title}</strong>
                  <span className="hint">{q.detail}</span>
                  {!q.done && q.goal > 1 && <Meter value={q.progress} max={q.goal} tone="moss" />}
                </div>
                <span className="q-reward">
                  <Icon name="coin" size={14} /> {q.coins}
                </span>
              </li>
            ))}
          </ul>
          <span className="hint">Quests refresh at midnight. Skipping a day costs nothing.</span>

          <h4 className="sect">Your quest board</h4>
          <QuickAdd s={s} questToday />
          {board.length === 0 ? (
            <Empty glyph="📌" title="Nothing pinned for today">
              Add the one to three things that would make today feel finished.
            </Empty>
          ) : (
            <ul className="tasks">
              {board.map((t) => (
                <TaskRow key={t.id} t={t} s={s} actual={actual.get(t.id) ?? 0} onStart={onStart} />
              ))}
            </ul>
          )}

          {upcoming.length > 0 && (
            <>
              <h4 className="sect">Coming up this week</h4>
              <ul className="tasks">
                {upcoming.slice(0, 6).map((t) => (
                  <TaskRow key={t.id} t={t} s={s} actual={actual.get(t.id) ?? 0} onStart={onStart} />
                ))}
              </ul>
            </>
          )}

          <h4 className="sect">End-of-day recap</h4>
          {facts.sessions.length === 0 ? (
            <p className="hint">Your recap appears here after your first session of the day.</p>
          ) : (
            <section className="card recap">
              <ul className="recap-list">
                {facts.sessions.map((r) => {
                  const task = s.main.tasks.find((t) => t.id === r.taskId);
                  return (
                    <li key={r.id}>
                      <span className="recap-time">{new Date(r.startedAt).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })}</span>
                      <span>
                        <b>{fmtDuration(r.focusMs)}</b> {r.intention || task?.title || 'quiet focus'}
                        {r.outcome ? <em> · {r.outcome}</em> : null}
                      </span>
                    </li>
                  );
                })}
              </ul>
              <button
                className="btn small"
                onClick={() =>
                  makePostcard({
                    title: 'A day at the desk',
                    big: fmtDuration(facts.focusMs),
                    lines: [`${facts.sessions.length} focus session${facts.sessions.length === 1 ? '' : 's'}`, `${facts.tasksDone} task${facts.tasksDone === 1 ? '' : 's'} finished`],
                    date: new Date(),
                    env: s.main.prefs.env,
                  })
                }
              >
                <Icon name="camera" size={16} /> Save as postcard
              </button>
              <span className="hint">The postcard holds totals only — no task names or notes.</span>
            </section>
          )}
        </>
      )}

      {cur === 'tasks' && (
        <>
          <QuickAdd s={s} />
          <div className="row wrap filters">
            {(['open', 'done', 'all'] as const).map((f) => (
              <button key={f} className={`chip${filter === f ? ' on' : ''}`} aria-pressed={filter === f} onClick={() => setFilter(f)}>
                {f === 'open' ? 'To do' : f === 'done' ? 'Done' : 'All'}
              </button>
            ))}
            <select value={proj} onChange={(e) => setProj(e.target.value)} aria-label="Filter by subject">
              <option value="">All subjects</option>
              {s.main.projects.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </div>
          {list.length === 0 ? (
            <Empty glyph="📝" title={filter === 'done' ? 'Nothing finished yet' : 'No tasks here'}>
              {filter === 'open' ? 'Add one above — a title is enough. Estimates and due dates are optional.' : 'Finished tasks will collect here.'}
            </Empty>
          ) : (
            <ul
              className="tasks"
              onDragOver={(e) => e.dataTransfer.types.includes('text/quietwick-task') && e.preventDefault()}
              onDrop={(e) => {
                if (e.target === e.currentTarget) {
                  const id = e.dataTransfer.getData('text/quietwick-task');
                  if (id) reorderTask(id, null);
                }
              }}
            >
              {list.map((t) => (
                <TaskRow key={t.id} t={t} s={s} actual={actual.get(t.id) ?? 0} onStart={onStart} />
              ))}
            </ul>
          )}
          {list.length > 1 && <span className="hint">Drag a task onto another to reorder.</span>}
        </>
      )}

      {cur === 'subjects' && (
        <>
          <form
            className="quick-add"
            onSubmit={(e) => {
              e.preventDefault();
              if (addProject(newProj)) setNewProj('');
            }}
          >
            <input value={newProj} maxLength={40} placeholder="New subject or project…" onChange={(e) => setNewProj(e.target.value)} aria-label="New subject name" />
            <button className="btn primary small" type="submit" disabled={!newProj.trim()}>
              <Icon name="plus" size={16} /> Add
            </button>
          </form>
          <ul className="projects">
            {s.main.projects.map((p) => {
              const ms = s.history.sessions.filter((r) => r.projectId === p.id && r.status !== 'abandoned').reduce((a, r) => a + r.focusMs, 0);
              const openN = s.main.tasks.filter((t) => t.projectId === p.id && !t.done).length;
              return (
                <li key={p.id} className={p.archived ? 'archived' : ''}>
                  <span className="swatch" style={{ background: p.color }} />
                  <input defaultValue={p.name} maxLength={40} onBlur={(e) => updateProject(p.id, { name: e.target.value })} aria-label="Subject name" />
                  <span className="hint">
                    {fmtDuration(ms)} · {openN} open
                  </span>
                  <span className="row">
                    {PROJECT_COLORS.map((c) => (
                      <button key={c} className={`swatch-btn${p.color === c ? ' on' : ''}`} style={{ background: c }} aria-label={`Use colour ${c}`} onClick={() => updateProject(p.id, { color: c })} />
                    ))}
                  </span>
                  <button className="btn small ghost" onClick={() => updateProject(p.id, { archived: !p.archived })}>
                    {p.archived ? 'Restore' : 'Archive'}
                  </button>
                </li>
              );
            })}
          </ul>
          <span className="hint">A subject’s colour is the colour of its books, stars and logs in your rooms. Archiving keeps its history.</span>
        </>
      )}

      {cur === 'parked' && (
        <>
          <p className="hint">Thoughts you set aside while focusing — use the “Park a thought” button on the timer, or press P. Each one can become a task with one click, or be let go.</p>
          {openThoughts.length === 0 ? (
            <Empty glyph="🅿" title="The lot is empty">
              When something unrelated pops up mid-session, park it here in two seconds instead of chasing it.
            </Empty>
          ) : (
            <ul className="thoughts">
              {openThoughts.map((t) => (
                <li key={t.id}>
                  <div>
                    <span>{t.text}</span>
                    <span className="hint">{new Date(t.at).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })}</span>
                  </div>
                  <button className="btn small" onClick={() => { resolveThought(t.id, 'task'); getController().sweepGrants(); ui.toast('Added to your tasks.', { tone: 'good' }); }}>
                    Make task
                  </button>
                  <button className="btn small ghost" onClick={() => resolveThought(t.id, 'discard')}>
                    Let go
                  </button>
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </Sheet>
  );
}
