import { useEffect, useMemo, useRef, useState } from 'react';
import { audio } from '../audio/engine';
import { markRecallSeen, parkThought, setBookmark, setPrefs, setTimer, toggleTask } from '../core/actions';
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

const MODE_NAME: Record<string, string> = Object.fromEntries(MODES.map((m) => [m.id, m.name]));

export function FocusPanel({ s, presetTask }: { s: Slices; presetTask?: string }) {
  const ctl = getController();
  const sug = useMemo(() => suggestion(s.main, s.history, Date.now()), [s.main, s.history]);
  const open = s.main.tasks.filter((t) => !t.done).sort((a, b) => a.order - b.order);
  const last = s.main.lastSetup;
  const lastTask = last?.taskId ? open.find((t) => t.id === last.taskId) : undefined;
  const [mode, setMode] = useState<Mode>(last?.mode ?? 'pomodoro');
  const [minutes, setMinutes] = useState(String(last?.minutes ?? s.main.timer.customMin));
  const [taskId, setTaskId] = useState(presetTask ?? lastTask?.id ?? sug.task?.id ?? '');
  const [intention, setIntention] = useState('');
  const [kind, setKind] = useState<WorkKind>(last?.kind ?? 'study');
  const [showRecall, setShowRecall] = useState(false);
  const task = open.find((t) => t.id === taskId);
  const needsMinutes = mode === 'custom' || mode === 'flexible';
  const valid = !needsMinutes || E.validMinutes(minutes) !== null;
  const eff = modeMinutes(mode, s, E.validMinutes(minutes) ?? 0);
  const perm = typeof Notification !== 'undefined' ? Notification.permission : 'unsupported';
  const roll = s.main.timer.justStartRoll;

  // The one-click default: the setup used last time, or a plain Pomodoro for a first visit.
  const baseMode: Mode = last?.mode ?? 'pomodoro';
  const baseCustom = baseMode === 'custom' || baseMode === 'flexible' ? last?.minutes : undefined;
  const baseMin = modeMinutes(baseMode, s, baseCustom ?? s.main.timer.customMin);
  const continuing = !!task && !!lastTask && task.id === lastTask.id;
  const bookmark = task ? task.next : s.main.bookmark?.text;

  // Recall: one earlier "what I learned" note, preferring the same subject, not shown in the last day.
  const recall = useMemo(() => {
    const now = Date.now();
    const pool = validSessions(s.history).filter((r) => r.learned?.length && now - r.endedAt > 20 * 3_600_000 && now - (s.main.recallSeen[r.id] ?? 0) > 20 * 3_600_000);
    const same = pool.filter((r) => task?.projectId && r.projectId === task.projectId);
    const pick = (same.length ? same : pool).sort((a, b) => (s.main.recallSeen[a.id] ?? 0) - (s.main.recallSeen[b.id] ?? 0))[0];
    return pick ?? null;
  }, [s.history, s.main.recallSeen, task?.projectId]);

  const begin = (m: Mode, mins?: number, extra: { roll?: boolean } = {}) => {
    audio.unlock();
    const started = ctl.start({ mode: m, minutes: mins, taskId: task?.id, projectId: task?.projectId, intention: intention || undefined, kind, cycle: ctl.cycleToday() + 1, ...extra });
    if (!started) ui.toast('A session is already running in another tab.', { tone: 'warn' });
    else ui.close();
  };

  return (
    <Sheet title={last ? 'Welcome back to your desk' : 'Start studying'} kicker="The clock" onClose={ui.close}>
      <section className="begin">
        {bookmark && (
          <div className="bookmark" data-testid="bookmark-line">
            <span className="kicker">Next</span>
            <span>{bookmark}</span>
            <button className="icon-btn small ghost" aria-label="Clear this bookmark" title="Clear" onClick={() => setBookmark(task?.id, '')}>
              <Icon name="x" size={13} />
            </button>
          </div>
        )}
        <button className="btn primary big" onClick={() => begin(baseMode, baseCustom)} data-testid="resume-start" data-autofocus>
          <Icon name="play" fill />
          <span className="clip">
            {task ? `${continuing ? 'Continue' : 'Start'} “${task.title}”` : 'Start studying'}
            {baseMin ? ` · ${baseMin} min` : ' · stopwatch'}
          </span>
        </button>
        <span className="hint">
          {last
            ? `A new ${MODE_NAME[baseMode] ?? 'focus'} session with the same setup as last time. Nothing starts until you press it.`
            : `A ${baseMin}-minute Pomodoro. Every other timer is under “More options”.`}
        </span>

        <div className="just">
          <button className="btn big" onClick={() => begin('juststart', undefined, { roll })} data-testid="just-start">
            🌱 Just start — 5 minutes
          </button>
          <div className="row wrap" role="radiogroup" aria-label="After five minutes">
            <button role="radio" aria-checked={roll} className={`chip${roll ? ' on' : ''}`} onClick={() => setTimer({ justStartRoll: true })} data-testid="just-roll">
              Keep going after five
            </button>
            <button role="radio" aria-checked={!roll} className={`chip${!roll ? ' on' : ''}`} onClick={() => setTimer({ justStartRoll: false })} data-testid="just-stop">
              Stop at five
            </button>
          </div>
          <span className="hint">
            {roll
              ? 'At five minutes a soft chime plays and the clock simply keeps counting until you stop it. Stopping at five is a complete session — you keep everything you earned.'
              : 'The session ends at five minutes with its reward. You can always start another.'}
          </span>
        </div>
      </section>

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

      <details className="more" data-testid="more-options">
        <summary>More options — every timer mode and setting</summary>
        <div className="mode-grid" role="radiogroup" aria-label="Timer mode">
          {MODES.filter((m) => m.id !== 'juststart').map((m) => (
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

        <div className="field">
          <span>Kind of work</span>
          <div className="row wrap">
            {KINDS.map((k) => (
              <button key={k.id} className={`chip${kind === k.id ? ' on' : ''}`} aria-pressed={kind === k.id} onClick={() => setKind(k.id)}>
                <span aria-hidden="true">{k.glyph}</span> {k.name}
              </button>
            ))}
          </div>
        </div>

        <button className="btn primary big" disabled={!valid} onClick={() => begin(mode, needsMinutes ? E.validMinutes(minutes) ?? undefined : undefined)} data-testid="start-session">
          <Icon name="play" fill /> {mode === 'stopwatch' ? 'Start the stopwatch' : `Start ${MODE_NAME[mode]} · ${eff} min`}
        </button>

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
          {perm === 'denied' && <span className="hint">Blocked in your browser settings for this site. The tab title and the summary card still tell you.</span>}
          {perm === 'unsupported' && <span className="hint">This browser has no notification support. The tab title and the summary card still tell you.</span>}
          {perm === 'default' && (
            <>
              <span className="hint">Off. Quietwick only asks when you press this button.</span>
              <button
                className="btn small"
                onClick={async () => {
                  const r = await Notification.requestPermission();
                  setPrefs({ notifyAsked: true });
                  ui.toast(r === 'granted' ? 'Notifications are on.' : 'No problem — the tab title will still tell you.', { tone: r === 'granted' ? 'good' : 'info' });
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
  const view = s.main.prefs.timerView;
  const countUp = open || rolling || (view === 'elapsed' && session.phase === 'focus');
  const showMs = countUp ? elapsed : E.remainingMs(session, now);
  const hideTime = view === 'hidden' && session.phase === 'focus';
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
        <div className={`hud-time${hideTime ? ' veiled' : ''}`} role="timer" aria-live="off" data-testid="hud-time" aria-label={hideTime ? 'Timer hidden by your settings' : undefined}>
          {hideTime ? '· · ·' : fmtClock(showMs)}
        </div>
        <div className="hud-meta">
          <div className="hud-phase">
            {isBreak ? 'Break' : paused ? 'Paused' : rolling ? 'Rolling — stop whenever you like' : open ? 'Stopwatch' : session.mode === 'juststart' ? (session.roll === false ? 'Just five minutes' : 'Five minutes, then it keeps going') : countUp ? 'Focusing · time so far' : 'Focusing'}
            {!isBreak && session.mode === 'pomodoro' && <span> · round {session.cycle}</span>}
          </div>
          <div className="hud-task" title={task?.title ?? session.intention ?? ''}>
            {isBreak ? idea : (session.intention || task?.title || 'Quiet focus')}
          </div>
        </div>
        <div className="hud-actions">
          {isBreak ? (
            <>
              <button className="icon-btn" onClick={() => ui.toggle('audio')} aria-label="Sound" title="Sound (S)">
                <Icon name={s.main.audio.muted ? 'mute' : 'music'} />
              </button>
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
              <button className={`btn small park-btn${park ? ' on' : ''}`} onClick={() => ui.park(!park)} title="Set a stray thought aside for later (P)" data-testid="park">
                <Icon name="park" size={15} /> <span>Park a thought</span>
              </button>
              <button className="icon-btn" onClick={() => ui.toggle('audio')} aria-label="Sound" title="Sound (S) · mute (M)" data-testid="hud-sound">
                <Icon name={s.main.audio.muted ? 'mute' : 'music'} />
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
  const [next, setNext] = useState(task?.next ?? (!task ? s.main.bookmark?.text ?? '' : ''));
  const parked = s.main.thoughts.filter((t) => t.sessionId === record.id).length;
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

      <label className="field bookmark-field">
        <span>
          Next time, begin with… <em>(optional)</em>
        </span>
        <input data-testid="bookmark-input" value={next} maxLength={160} placeholder="e.g. Open page 47 and finish question 3" onChange={(e) => setNext(e.target.value)} onBlur={() => setBookmark(task?.id, next)} onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()} />
      </label>
      {parked > 0 && (
        <button
          className="btn small ghost"
          data-testid="review-parked"
          onClick={() => {
            close();
            ui.open('tasks', 'parked');
          }}
        >
          🅿 You parked {parked} thought{parked === 1 ? '' : 's'} — look at {parked === 1 ? 'it' : 'them'} now
        </button>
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
      <button
        className="btn ghost"
        data-testid="enough"
        onClick={() => {
          close();
          ui.rest(true);
        }}
      >
        🌙 That’s enough for today
      </button>
    </div>
  );
}
