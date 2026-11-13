import { useEffect, useMemo, useRef, useState } from 'react';
import { audio } from '../audio/engine';
import { markRecallSeen, parkThought, setPrefs, setTimer, toggleTask } from '../core/actions';
import { levelFromXp, wallet } from '../core/economy';
import * as E from '../core/engine';
import { getController } from '../core/session';
import { suggestion, validSessions } from '../core/stats';
import type { Slices } from '../core/store';
import type { ActiveSession, Mode, Outcome, SessionRecord, WorkKind } from '../core/types';
import { MIN, fmtClock, fmtDuration } from '../core/util';
import { Icon, Sheet, Toggle, ui, useUi } from './common';

const MODES: { id: Mode; name: string; blurb: string; glyph: string }[] = [
  { id: 'juststart', name: 'Just Start', blurb: 'Five minutes. If it goes well, it simply keeps going.', glyph: '🌱' },
  { id: 'pomodoro', name: 'Pomodoro', blurb: 'Focus, short break, repeat. A long break every few rounds.', glyph: '🍅' },
  { id: 'deep', name: 'Deep Work', blurb: 'One long uninterrupted block.', glyph: '🌊' },
  { id: 'flexible', name: 'Flexible', blurb: 'Pick a target; add time whenever you like.', glyph: '🪢' },
  { id: 'sprint', name: 'Exam Sprint', blurb: 'Brisk revision blocks with brief rests.', glyph: '🏃' },
  { id: 'custom', name: 'Custom', blurb: 'Any length from 1 to 180 minutes.', glyph: '🎛' },
  { id: 'stopwatch', name: 'Stopwatch', blurb: 'Counts up until you stop it.', glyph: '⏱' },
];

const KINDS: { id: WorkKind; name: string; glyph: string }[] = [
  { id: 'study', name: 'Study', glyph: '📓' },
  { id: 'code', name: 'Code', glyph: '💻' },
  { id: 'read', name: 'Read', glyph: '📖' },
  { id: 'write', name: 'Write', glyph: '✍️' },
];

function modeMinutes(mode: Mode, s: Slices, custom: number): number | null {
  const t = s.main.timer;
  switch (mode) {
    case 'pomodoro':
    case 'quick':
      return t.pomodoroMin;
    case 'deep':
      return t.deepMin;
    case 'sprint':
      return t.sprintMin;
    case 'juststart':
      return 5;
    case 'stopwatch':
      return null;
    default:
      return custom;
  }
}

export function FocusPanel({ s, presetTask }: { s: Slices; presetTask?: string }) {
  const ctl = getController();
  const sug = useMemo(() => suggestion(s.main, s.history, Date.now()), [s.main, s.history]);
  const [mode, setMode] = useState<Mode>(validSessions(s.history).length === 0 ? 'juststart' : 'pomodoro');
  const [minutes, setMinutes] = useState(String(mode === 'flexible' ? s.main.timer.flexibleMin : s.main.timer.customMin));
  const [taskId, setTaskId] = useState(presetTask ?? sug.task?.id ?? '');
  const [intention, setIntention] = useState('');
  const [kind, setKind] = useState<WorkKind>('study');
  const [showRecall, setShowRecall] = useState(false);
  const open = s.main.tasks.filter((t) => !t.done).sort((a, b) => a.order - b.order);
  const task = open.find((t) => t.id === taskId);
  const needsMinutes = mode === 'custom' || mode === 'flexible';
  const valid = !needsMinutes || E.validMinutes(minutes) !== null;
  const eff = modeMinutes(mode, s, E.validMinutes(minutes) ?? 0);
  const perm = typeof Notification !== 'undefined' ? Notification.permission : 'unsupported';

  // Recall: one earlier "what I learned" note, preferring the same subject, not shown in the last day.
  const recall = useMemo(() => {
    const now = Date.now();
    const pool = validSessions(s.history).filter((r) => r.learned?.length && now - r.endedAt > 20 * 3_600_000 && now - (s.main.recallSeen[r.id] ?? 0) > 20 * 3_600_000);
    const same = pool.filter((r) => task?.projectId && r.projectId === task.projectId);
    const pick = (same.length ? same : pool).sort((a, b) => (s.main.recallSeen[a.id] ?? 0) - (s.main.recallSeen[b.id] ?? 0))[0];
    return pick ?? null;
  }, [s.history, s.main.recallSeen, task?.projectId]);

  const begin = (m: Mode = mode, mins?: number) => {
    audio.unlock();
    const started = ctl.start({
      mode: m,
      minutes: mins ?? (needsMinutes ? E.validMinutes(minutes) ?? undefined : undefined),
      taskId: task?.id,
      projectId: task?.projectId,
      intention: intention || undefined,
      kind,
      cycle: ctl.cycleToday() + 1,
    });
    if (!started) ui.toast('A session is already running in another tab.', { tone: 'warn' });
    else ui.close();
  };

  return (
    <Sheet
      title="Start a focus session"
      kicker="The clock"
      onClose={ui.close}
      footer={
        <button className="btn primary big" disabled={!valid} onClick={() => begin()} data-testid="start-session">
          <Icon name="play" fill /> {mode === 'stopwatch' ? 'Start counting' : `Start ${eff} min`}
        </button>
      }
    >
      <div className="suggest">
        <span aria-hidden="true">💡</span>
        <div>
          <strong>
            Suggested: {sug.minutes} min{sug.task ? ` on “${sug.task.title}”` : ''}
          </strong>
          <span className="hint">{sug.why} A simple rule of thumb, not a prediction.</span>
        </div>
        <button
          className="btn small"
          onClick={() => {
            setMode('flexible');
            setMinutes(String(sug.minutes));
            if (sug.task) setTaskId(sug.task.id);
          }}
        >
          Use
        </button>
      </div>

      <div className="mode-grid" role="radiogroup" aria-label="Timer mode">
        {MODES.map((m) => (
          <button key={m.id} role="radio" aria-checked={mode === m.id} className={`mode${mode === m.id ? ' on' : ''}`} onClick={() => setMode(m.id)} data-testid={`mode-${m.id}`}>
            <span className="mode-glyph" aria-hidden="true">
              {m.glyph}
            </span>
            <strong>{m.name}</strong>
            <span className="hint">{m.blurb}</span>
          </button>
        ))}
      </div>

      {needsMinutes && (
        <label className="field">
          <span>Minutes</span>
          <div className="row">
            <input data-testid="minutes" type="number" inputMode="numeric" min={1} max={180} value={minutes} onChange={(e) => setMinutes(e.target.value)} aria-invalid={!valid} />
            {[15, 30, 45, 60, 90].map((n) => (
              <button key={n} className={`chip${minutes === String(n) ? ' on' : ''}`} onClick={() => setMinutes(String(n))}>
                {n}
              </button>
            ))}
          </div>
          {!valid && <span className="error">Enter a whole number between 1 and 180.</span>}
        </label>
      )}

      <label className="field">
        <span>Working on</span>
        <select value={taskId} onChange={(e) => setTaskId(e.target.value)} data-testid="task-select">
          <option value="">No task — just focus</option>
          {open.map((t) => (
            <option key={t.id} value={t.id}>
              {t.title}
            </option>
          ))}
        </select>
      </label>

      <label className="field">
        <span>
          One concrete outcome <em>(optional)</em>
        </span>
        <input data-testid="intention" value={intention} maxLength={140} placeholder="e.g. Finish five calculus problems" onChange={(e) => setIntention(e.target.value)} />
      </label>

      <div className="field">
        <span>Kind of work</span>
        <div className="row">
          {KINDS.map((k) => (
            <button key={k.id} className={`chip${kind === k.id ? ' on' : ''}`} aria-pressed={kind === k.id} onClick={() => setKind(k.id)}>
              <span aria-hidden="true">{k.glyph}</span> {k.name}
            </button>
          ))}
        </div>
      </div>

      {recall && (
        <div className="recall">
          <div className="kicker">Before you begin — can you recall?</div>
          <p>
            On {new Date(recall.endedAt).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })} you noted {recall.learned!.length} thing{recall.learned!.length > 1 ? 's' : ''} you learned
            {recall.intention ? ` while working on “${recall.intention}”` : ''}. Try to say them first.
          </p>
          {showRecall ? (
            <ul>
              {recall.learned!.map((l, i) => (
                <li key={i}>{l}</li>
              ))}
            </ul>
          ) : (
            <button
              className="btn small"
              onClick={() => {
                setShowRecall(true);
                markRecallSeen(recall.id);
              }}
            >
              <Icon name="eye" size={16} /> Reveal
            </button>
          )}
        </div>
      )}

      <details className="more">
        <summary>Timer options</summary>
        <div className="grid2">
          {(
            [
              ['pomodoroMin', 'Pomodoro'],
              ['shortBreakMin', 'Short break'],
              ['longBreakMin', 'Long break'],
              ['longEvery', 'Long break every'],
              ['deepMin', 'Deep work'],
              ['deepBreakMin', 'Deep break'],
              ['sprintMin', 'Exam sprint'],
              ['sprintBreakMin', 'Sprint break'],
            ] as const
          ).map(([k, label]) => (
            <label key={k} className="field compact">
              <span>{label}</span>
              <input type="number" value={s.main.timer[k]} onChange={(e) => setTimer({ [k]: Number(e.target.value) })} />
            </label>
          ))}
        </div>
        <Toggle checked={s.main.timer.autoBreak} onChange={(v) => setTimer({ autoBreak: v })} label="Start breaks automatically" />
        <Toggle checked={s.main.timer.autoNext} onChange={(v) => setTimer({ autoNext: v })} label="Start the next session after a break" />
        <Toggle checked={s.main.timer.halfwayCue} onChange={(v) => setTimer({ halfwayCue: v })} label="Gentle halfway chime" />
        <Toggle checked={s.main.prefs.askReflection} onChange={(v) => setPrefs({ askReflection: v })} label="Offer a quick reflection afterwards" hint="Always optional, never blocks the next session." />
        <div className="notice">
          <strong>Completion notifications</strong>
          {perm === 'granted' && <span className="hint">On. You will get a browser notification if a session ends while this tab is in the background.</span>}
          {perm === 'denied' && <span className="hint">Blocked in your browser settings for this site. The tab title and chime still tell you.</span>}
          {perm === 'unsupported' && <span className="hint">This browser has no notification support. The tab title and chime still tell you.</span>}
          {perm === 'default' && (
            <>
              <span className="hint">Off. Quietwick only asks when you press this button.</span>
              <button
                className="btn small"
                onClick={async () => {
                  const r = await Notification.requestPermission();
                  setPrefs({ notifyAsked: true });
                  ui.toast(r === 'granted' ? 'Notifications are on.' : 'No problem — the tab title and chime will still tell you.', { tone: r === 'granted' ? 'good' : 'info' });
                }}
              >
                Allow notifications
              </button>
            </>
          )}
        </div>
      </details>
    </Sheet>
  );
}

// ---------------------------------------------------------------- HUD

const BREAK_IDEAS = ['Stand up and look at something far away.', 'Drink some water.', 'Roll your shoulders, unclench your jaw.', 'Open a window for a minute.', 'Stretch your hands and wrists.', 'Walk to another room and back.'];

export function FocusHud({ s, session, now }: { s: Slices; session: ActiveSession; now: number }) {
  const ctl = getController();
  const { park } = useUi();
  const [confirmEnd, setConfirmEnd] = useState(false);
  const [thought, setThought] = useState('');
  const parkRef = useRef<HTMLInputElement>(null);
  const task = s.main.tasks.find((t) => t.id === session.taskId);
  const elapsed = E.elapsedMs(session, now);
  const open = session.plannedMs === 0;
  const rolling = session.mode === 'juststart' && session.plannedMs > 5 * MIN;
  const showMs = open || rolling ? elapsed : E.remainingMs(session, now);
  const isBreak = session.phase === 'break';
  const paused = session.status === 'paused';
  const idea = BREAK_IDEAS[(session.startedAt >> 4) % BREAK_IDEAS.length];

  useEffect(() => {
    if (park) parkRef.current?.focus();
  }, [park]);
  useEffect(() => {
    if (!confirmEnd) return;
    const id = setTimeout(() => setConfirmEnd(false), 5000);
    return () => clearTimeout(id);
  }, [confirmEnd]);

  const savePark = () => {
    if (parkThought(thought, session.id)) {
      setThought('');
      ui.park(false);
      ui.toast('Parked. It will be waiting after the session.', { glyph: '🅿', ms: 2200 });
    }
  };

  return (
    <div className={`hud${isBreak ? ' break' : ''}${paused ? ' paused' : ''}`} data-testid="hud">
      {park && !isBreak && (
        <form
          className="park"
          onSubmit={(e) => {
            e.preventDefault();
            savePark();
          }}
        >
          <input ref={parkRef} data-testid="park-input" value={thought} maxLength={240} placeholder="Park a stray thought and get back to it later…" onChange={(e) => setThought(e.target.value)} onKeyDown={(e) => e.key === 'Escape' && ui.park(false)} aria-label="Park a thought" />
          <button className="btn small primary" type="submit">
            Park it
          </button>
        </form>
      )}
      <div className="hud-main">
        <div className="hud-time" role="timer" aria-live="off" data-testid="hud-time">
          {fmtClock(showMs)}
        </div>
        <div className="hud-meta">
          <div className="hud-phase">
            {isBreak ? 'Break' : paused ? 'Paused' : rolling ? 'Rolling — stop whenever you like' : open ? 'Stopwatch' : 'Focusing'}
            {!isBreak && session.mode === 'pomodoro' && <span> · round {session.cycle}</span>}
          </div>
          <div className="hud-task" title={task?.title ?? session.intention ?? ''}>
            {isBreak ? idea : (session.intention || task?.title || 'Quiet focus')}
          </div>
        </div>
        <div className="hud-actions">
          {isBreak ? (
            <>
              <button className="btn small" onClick={() => ctl.extend(5)}>
                +5
              </button>
              <button className="btn small primary" onClick={() => ctl.endBreak(false)} data-testid="skip-break">
                End break
              </button>
            </>
          ) : (
            <>
              <button className="icon-btn" onClick={() => ctl.toggle()} aria-label={paused ? 'Resume' : 'Pause'} title={paused ? 'Resume (Space)' : 'Pause (Space)'} data-testid="pause">
                <Icon name={paused ? 'play' : 'pause'} fill />
              </button>
              {!open && (
                <button className="btn small" onClick={() => ctl.extend(5)} title="Add five minutes" data-testid="extend">
                  +5
                </button>
              )}
              <button className={`icon-btn${park ? ' on' : ''}`} onClick={() => ui.park(!park)} aria-label="Park a thought" title="Park a thought (P)" data-testid="park">
                <Icon name="park" />
              </button>
              <button className={`icon-btn${s.main.prefs.zen ? ' on' : ''}`} onClick={() => setPrefs({ zen: !s.main.prefs.zen })} aria-label="Quiet view" aria-pressed={s.main.prefs.zen} title="Quiet view (Z)">
                <Icon name="zen" />
              </button>
              {confirmEnd ? (
                <span className="confirm">
                  <button
                    className="btn small warn"
                    data-testid="end-confirm"
                    onClick={() => {
                      setConfirmEnd(false);
                      ctl.finishNow();
                    }}
                  >
                    {elapsed >= E.MIN_REWARD_MS ? `End, keep ${fmtDuration(elapsed)}` : 'End (under 3 min, no reward)'}
                  </button>
                  <button
                    className="btn small ghost"
                    onClick={() => {
                      setConfirmEnd(false);
                      ctl.discard();
                    }}
                  >
                    Discard
                  </button>
                </span>
              ) : (
                <button className="icon-btn" onClick={() => setConfirmEnd(true)} aria-label="End session" title="End session" data-testid="end">
                  <Icon name="stop" fill />
                </button>
              )}
            </>
          )}
        </div>
      </div>
      {!open && !rolling && <div className="hud-bar" aria-hidden="true"><i style={{ width: `${Math.min(100, (E.rawElapsedMs(session, now) / session.plannedMs) * 100)}%` }} /></div>}
    </div>
  );
}

export function ReviewDialog({ session }: { session: ActiveSession }) {
  const ctl = getController();
  const gap = session.gap ? session.gap.to - session.gap.from : 0;
  return (
    <div className="modal-wrap" role="alertdialog" aria-label="Welcome back">
      <div className="modal" data-testid="review">
        <div className="kicker">Welcome back</div>
        <h2>I lost sight of the clock for {fmtDuration(gap)}</h2>
        <p>
          This tab was asleep, closed or frozen by the browser, so Quietwick could not see whether you were still working. You had {fmtDuration(session.bankedMs)} on the clock before that. How should the gap count?
        </p>
        <div className="modal-actions">
          <button className="btn primary" onClick={() => ctl.resolveGap('all')} data-testid="gap-all">
            I was focusing — count it
          </button>
          <button className="btn" onClick={() => ctl.resolveGap('none')} data-testid="gap-none">
            Only count up to when I left
          </button>
          <button className="btn ghost" onClick={() => ctl.discard()}>
            Discard this session
          </button>
        </div>
        <span className="hint">Either way, a session never counts for more than its planned length.</span>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- summary

export function SummaryCard({ s, record }: { s: Slices; record: SessionRecord }) {
  const ctl = getController();
  const w = wallet(s.main, s.history);
  const lv = levelFromXp(w.xp);
  const task = s.main.tasks.find((t) => t.id === record.taskId);
  const [learned, setLearned] = useState<string[]>(record.learned ?? ['']);
  const [open, setOpen] = useState(false);
  const grants = s.main.grants.filter((g) => Math.abs(g.at - record.endedAt) < 120_000 || g.at >= record.endedAt);
  const recent = grants.filter((g) => g.at >= record.endedAt - 2000).slice(-4);
  const breakMin = Math.round(E.plannedFor(record.mode, s.main.timer).breakMs / MIN);
  const dayGoal = s.main.timer.dailyGoalMin * MIN;
  const todayMs = validSessions(s.history).filter((r) => new Date(r.endedAt).toDateString() === new Date(record.endedAt).toDateString()).reduce((a, r) => a + r.focusMs, 0);

  const saveLearned = () => ctl.annotate(record.id, { learned: learned.filter((l) => l.trim()) });
  const close = () => {
    if (open) saveLearned();
    ctl.dismissSummary();
  };

  return (
    <div className="summary" role="dialog" aria-label="Session summary" data-testid="summary">
      <button className="icon-btn corner" onClick={close} aria-label="Dismiss summary" data-testid="summary-close">
        <Icon name="x" />
      </button>
      <div className="kicker">{record.status === 'completed' ? 'Session complete' : 'Session ended early — still counts'}</div>
      <h2>
        {fmtDuration(record.focusMs)} of focus{task ? ` on ${task.title}` : ''}
      </h2>
      <div className="reward-row">
        <span className="reward coin" data-testid="summary-coins">
          <Icon name="coin" size={18} /> +{record.coins}
        </span>
        <span className="reward xp">✦ +{record.xp} XP</span>
        <span className="reward lvl">Level {lv.level}</span>
      </div>
      {recent.length > 0 && (
        <ul className="grant-list">
          {recent.map((g) => (
            <li key={g.key}>
              <span>{g.label}</span>
              <b>+{g.coins}</b>
            </li>
          ))}
        </ul>
      )}
      <div className="goal-line">
        <span>Today {fmtDuration(todayMs)} of {fmtDuration(dayGoal)}</span>
        <div className="meter amber"><i style={{ width: `${Math.min(100, (todayMs / dayGoal) * 100)}%` }} /></div>
      </div>

      {s.main.prefs.askReflection && (
        <div className="reflect">
          {(record.intention || task) && (
            <div className="row wrap">
              <span className="hint">{record.intention ? `“${record.intention}”` : 'The task'} —</span>
              {(['done', 'partial', 'blocked'] as Outcome[]).map((o) => (
                <button
                  key={o}
                  className={`chip${record.outcome === o ? ' on' : ''}`}
                  aria-pressed={record.outcome === o}
                  onClick={() => {
                    ctl.annotate(record.id, { outcome: o });
                    if (o === 'done' && task && !task.done) toggleTask(task.id);
                  }}
                >
                  {o === 'done' ? 'Done' : o === 'partial' ? 'Partly' : 'Blocked'}
                </button>
              ))}
            </div>
          )}
          <div className="row wrap">
            <span className="hint">How focused did it feel?</span>
            {[1, 2, 3, 4, 5].map((n) => (
              <button key={n} className={`dot${(record.rating ?? 0) >= n ? ' on' : ''}`} aria-label={`${n} out of 5`} aria-pressed={record.rating === n} onClick={() => ctl.annotate(record.id, { rating: n })} />
            ))}
          </div>
          {open ? (
            <div className="learned">
              <span className="hint">Up to three things you learned or finished. They come back later as recall prompts.</span>
              {learned.map((l, i) => (
                <input
                  key={i}
                  value={l}
                  maxLength={200}
                  placeholder={`Thing ${i + 1}`}
                  data-autofocus={i === 0 ? '' : undefined}
                  autoFocus={i === 0}
                  onChange={(e) => {
                    const next = [...learned];
                    next[i] = e.target.value;
                    if (i === next.length - 1 && e.target.value && next.length < 3) next.push('');
                    setLearned(next);
                  }}
                  onBlur={saveLearned}
                />
              ))}
            </div>
          ) : (
            <button className="btn small ghost" onClick={() => setOpen(true)}>
              ✎ Note what you learned
            </button>
          )}
        </div>
      )}

      <div className="summary-actions">
        <button
          className="btn primary"
          data-testid="start-break"
          onClick={() => {
            if (open) saveLearned();
            ctl.startBreak();
          }}
        >
          Take a {breakMin}-minute break
        </button>
        <button
          className="btn"
          onClick={() => {
            close();
            ui.open('focus');
          }}
        >
          Another session
        </button>
      </div>
    </div>
  );
}
