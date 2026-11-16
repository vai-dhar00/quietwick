// Small always-available helpers: the notebook, the end-of-break notice and the backup offer.

import { useEffect, useRef, useState } from 'react';
import { audio } from '../audio/engine';
import { noteExport, parkThought, setPrefs, snoozeBackup } from '../core/actions';
import { sinceBackup } from '../core/backup';
import { getController } from '../core/session';
import { getStore, type Slices } from '../core/store';
import type { Mode } from '../core/types';
import { dayKey } from '../core/util';
import { Icon, download, noteDraft, ui } from './common';

export function exportBackup() {
  download(`quietwick-backup-${dayKey()}.json`, JSON.stringify(getStore().exportAll(), null, 2));
  noteExport();
}

/** Start studying again with the setup that was used last. Returns false if another tab holds a session. */
export function resumeStudy(s: Slices, override?: Mode): boolean {
  const ctl = getController();
  const t = s.main.timer;
  const last = s.main.lastSetup;
  const task = last?.taskId ? s.main.tasks.find((x) => x.id === last.taskId && !x.done) : undefined;
  const mode = override ?? last?.mode ?? 'pomodoro';
  const custom = mode === 'custom' || mode === 'flexible' ? last?.minutes : undefined;
  audio.unlock();
  const ok = !!ctl.start({ mode, minutes: custom, taskId: task?.id, projectId: task?.projectId ?? last?.projectId, kind: last?.kind, cycle: ctl.cycleToday() + 1, roll: t.justStartRoll });
  if (!ok) ui.toast('A session is already running in another tab.', { tone: 'warn' });
  return ok;
}

/** Quick capture, from anywhere. Closing it never throws the words away. */
export function Notebook({ s, sessionId, focusing }: { s: Slices; sessionId?: string; focusing: boolean }) {
  const [text, setText] = useState(() => noteDraft.get());
  const kept = useRef(text.length > 0);
  const ref = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.focus();
    el.setSelectionRange(el.value.length, el.value.length);
  }, []);
  const change = (v: string) => {
    setText(v);
    noteDraft.set(v);
  };
  const save = () => {
    if (!parkThought(text, sessionId)) return;
    change('');
    ui.park(false);
    ui.toast(focusing ? 'Parked. It will be waiting after the session.' : 'Parked in your notebook.', { glyph: '🅿', ms: focusing ? 2200 : 4200, action: focusing ? undefined : { label: 'Open notebook', run: () => ui.open('tasks', 'parked') } });
  };
  const n = s.main.thoughts.length;
  return (
    <form
      className="notebook"
      data-testid="notebook"
      aria-label="Notebook: park a thought"
      onSubmit={(e) => {
        e.preventDefault();
        save();
      }}
    >
      <div className="row between">
        <span className="kicker">Notebook</span>
        <span className="hint">{kept.current && text ? 'Your draft was kept.' : n > 0 ? `${n} parked` : 'Enter to park · Esc to close'}</span>
      </div>
      <textarea
        ref={ref}
        data-testid="park-input"
        value={text}
        maxLength={240}
        rows={2}
        placeholder={focusing ? 'Park a stray thought and get back to it later…' : 'A thought, a to-do, something to look up later…'}
        onChange={(e) => change(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && !e.shiftKey) {
            e.preventDefault();
            save();
          }
        }}
        aria-label="Park a thought"
      />
      <div className="row between">
        {!focusing && n > 0 ? (
          <button type="button" className="btn small ghost" onClick={() => ui.open('tasks', 'parked')} data-testid="notebook-all">
            See all {n}
          </button>
        ) : (
          <span />
        )}
        <span className="row">
          <button type="button" className="btn small ghost" onClick={() => ui.park(false)} data-testid="notebook-close">
            Close
          </button>
          <button className="btn small primary" type="submit" disabled={!text.trim()} data-testid="notebook-save">
            Park it
          </button>
        </span>
      </div>
    </form>
  );
}

/** The break ran out. Nothing closes, nothing moves, nothing starts by itself. */
export function BreakOverCard({ s }: { s: Slices }) {
  const ctl = getController();
  return (
    <div className="notice" role="status" data-testid="break-over">
      <div className="notice-text">
        <strong>Break’s over</strong>
        <span className="hint">Ready when you are. Whatever you were doing can wait or carry on.</span>
      </div>
      <button
        className="btn small primary"
        data-testid="break-back"
        onClick={() => {
          ui.breakOver(false);
          if (resumeStudy(s)) ui.close();
        }}
      >
        Back to work
      </button>
      <button
        className="btn small"
        data-testid="break-more"
        onClick={() => {
          ui.breakOver(false);
          ctl.startBreak(2);
        }}
      >
        2 more minutes
      </button>
      <button className="icon-btn" onClick={() => ui.breakOver(false)} aria-label="Dismiss" title="Dismiss" data-testid="break-dismiss">
        <Icon name="x" size={16} />
      </button>
    </div>
  );
}

export function BackupCard({ s }: { s: Slices }) {
  const d = sinceBackup(s.main, s.history);
  const never = !s.main.backup.lastExportAt;
  return (
    <div className="notice tall" role="status" data-testid="backup-card">
      <div className="notice-text">
        <strong>{never ? 'Worth keeping a copy?' : 'Time for a fresh backup?'}</strong>
        <span className="hint">
          {d.sessions > 0 ? `${d.sessions} session${d.sessions === 1 ? '' : 's'}` : 'A fair few changes'} since {never ? 'you started' : 'your last backup'}. Everything lives only in this browser; a backup file is the only copy outside it.
        </span>
      </div>
      <div className="row wrap">
        <button className="btn small primary" onClick={exportBackup} data-testid="backup-now">
          <Icon name="download" size={15} /> Save a backup file
        </button>
        <button className="btn small" onClick={snoozeBackup} data-testid="backup-later">
          Later
        </button>
        <button
          className="btn small ghost"
          data-testid="backup-never"
          onClick={() => {
            setPrefs({ backupReminders: false });
            ui.toast('No more backup reminders. You can still export from Progress › Your data.', { ms: 6000 });
          }}
        >
          Don’t remind me
        </button>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- coins, landing

interface Burst {
  id: number;
  coins: number;
  label?: string;
  from: { x: number; y: number };
  to: { x: number; y: number };
}

/**
 * A short celebration when coins are really earned. It listens for an event
 * that only the moment of earning sends, so reloads, other tabs catching up
 * and restored backups never replay it. The balance itself is not touched here.
 */
export function RewardFx({ reduced }: { reduced: boolean }) {
  const [bursts, setBursts] = useState<Burst[]>([]);
  const seq = useRef(1);
  useEffect(() => {
    const on = (e: Event) => {
      const d = (e as CustomEvent<{ coins: number; label?: string }>).detail;
      if (!d || !(d.coins > 0)) return;
      const pill = document.querySelector<HTMLElement>('[data-testid=coins]');
      const r = pill?.getBoundingClientRect();
      const to = r ? { x: r.left + r.width / 2, y: r.top + r.height / 2 } : { x: window.innerWidth - 120, y: 30 };
      const from = { x: window.innerWidth / 2, y: window.innerHeight * 0.56 };
      const b: Burst = { id: seq.current++, coins: d.coins, label: d.label, from, to };
      setBursts((cur) => [...cur.slice(-2), b]);
      pill?.classList.remove('bump');
      // let the coins land before the balance glows
      setTimeout(() => pill?.classList.add('bump'), reduced ? 0 : 900);
      setTimeout(() => pill?.classList.remove('bump'), reduced ? 1200 : 2100);
      setTimeout(() => setBursts((cur) => cur.filter((x) => x.id !== b.id)), reduced ? 2200 : 2600);
    };
    window.addEventListener('qw-reward', on);
    return () => window.removeEventListener('qw-reward', on);
  }, [reduced]);
  return (
    <div className="reward-layer" aria-hidden="true">
      {bursts.map((b) => {
        const n = reduced ? 0 : Math.min(9, 3 + Math.floor(b.coins / 8));
        return (
          <div key={b.id} data-testid="reward-fx" data-coins={b.coins}>
            {Array.from({ length: n }, (_, i) => (
              <i key={i} className="fly-x" style={{ left: b.from.x + (i - n / 2) * 9, top: b.from.y, ['--dx' as string]: `${b.to.x - b.from.x - (i - n / 2) * 9}px`, animationDelay: `${i * 70}ms` }}>
                <b className="fly-y" style={{ ['--dy' as string]: `${b.to.y - b.from.y}px`, animationDelay: `${i * 70}ms` }} />
              </i>
            ))}
            <span className={`reward-amount${reduced ? ' still' : ''}`} style={reduced ? { left: b.to.x, top: b.to.y + 34 } : { left: b.from.x, top: b.from.y - 34 }}>
              +{b.coins}
              {b.label ? <em> {b.label}</em> : null}
            </span>
          </div>
        );
      })}
    </div>
  );
}
