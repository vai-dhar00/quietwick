import { useEffect, useState, useSyncExternalStore } from 'react';
import { LAYERS, PRESETS, audio } from '../audio/engine';
import { COMFORT_PRESETS, capsuleReady, deleteCapsule, openCapsule, resetComfort, sealCapsule, setAudio, setFavoriteMix, setLayer, setPrefs, setTimer } from '../core/actions';
import { ENV_BY_ID } from '../core/catalog';
import { ownedItems } from '../core/economy';
import { getStore, type Slices } from '../core/store';
import { addDays, dayKey, sanitizeText } from '../core/util';
import { EMOTES, MAX_ROOM, inviteLink, newInvite, parseInvite, studyRoom } from '../social/room';
import type { World } from '../world/World';
import { Empty, Icon, Sheet, Toggle, ui } from './common';

// ---------------------------------------------------------------- audio

const sameMix = (a: Record<string, number>, b: Record<string, number>) => {
  const on = (m: Record<string, number>) => Object.entries(m).filter(([, v]) => v > 0.001).map(([k]) => k).sort().join(',');
  return on(a) === on(b);
};

export function AudioPanel({ s }: { s: Slices }) {
  const a = s.main.audio;
  const [name, setName] = useState('');
  const [, force] = useState(0);
  useEffect(() => {
    const off = audio.onChange(() => force((n) => n + 1));
    return () => void off();
  }, []);
  const applyPreset = (layers: Record<string, number>) => {
    audio.unlock();
    setAudio({ layers: { ...layers } });
  };
  const env = ENV_BY_ID[s.main.prefs.env];
  const activeCount = Object.values(a.layers).filter((v) => v > 0.001).length;
  const others = Object.entries(a.layers).some(([k, v]) => v > 0.001 && k !== 'rain' && k !== 'patter');
  const QUICK: { id: string; label: string; glyph: string; layers: Record<string, number> | null }[] = [
    { id: 'silence', label: 'Silence', glyph: '🤫', layers: {} },
    { id: 'rain', label: 'Rainfall', glyph: '🌧', layers: { rain: 0.4 } },
    { id: 'patter', label: 'Gentle rain', glyph: '💧', layers: { patter: 0.45 } },
    { id: 'favorite', label: 'Favourite mix', glyph: '★', layers: a.favorite ?? null },
  ];
  return (
    <Sheet title="Sound" kicker="The radio" onClose={ui.close}>
      {audio.failed && <div className="notice warn">This browser would not start audio, so the mixer is silent. Everything else works as usual.</div>}
      {!audio.failed && !audio.ready && (
        <div className="notice">
          <span className="hint">Nothing plays until you choose something here. Browsers also require a click before any sound can start.</span>
          <button className="btn small primary" onClick={() => audio.unlock()}>
            Turn the radio on
          </button>
        </div>
      )}

      <div className="quick-sounds" role="group" aria-label="Quick sound choices">
        {QUICK.map((q) => {
          const on = q.layers !== null && (q.id === 'silence' ? activeCount === 0 : activeCount > 0 && sameMix(a.layers, q.layers));
          return (
            <button key={q.id} className={`quick${on ? ' on' : ''}`} aria-pressed={on} disabled={q.layers === null} title={q.layers === null ? 'Save a favourite below first' : undefined} onClick={() => q.layers && applyPreset(q.layers)} data-testid={`quick-${q.id}`}>
              <span aria-hidden="true">{q.glyph}</span>
              {q.label}
            </button>
          );
        })}
      </div>
      <div className="row between">
        <span className="hint">{a.favorite ? 'Favourite mix saved.' : 'No favourite mix yet.'}</span>
        <button className="btn small" disabled={activeCount === 0} onClick={() => { setFavoriteMix(); ui.toast('Saved as your favourite mix.', { tone: 'good' }); }} data-testid="save-favorite">
          ★ Save what is playing as favourite
        </button>
      </div>

      <section className="card">
        <div className="row between">
          <strong>Master volume</strong>
          <button className={`btn small${a.muted ? ' warn' : ''}`} aria-pressed={a.muted} onClick={() => { audio.unlock(); setAudio({ muted: !a.muted }); }} data-testid="mute">
            <Icon name={a.muted ? 'mute' : 'sound'} size={16} /> {a.muted ? 'Muted — tap to unmute' : 'Mute everything'}
          </button>
        </div>
        <input type="range" min={0} max={1} step={0.01} value={a.master} onChange={(e) => { audio.unlock(); setAudio({ master: Number(e.target.value) }); }} aria-label="Master volume" data-testid="master-volume" />
        <span className="hint">Mute and every level are saved. Reloading or changing rooms never turns sound back on, and changes fade in rather than jump.</span>
      </section>

      <details className="more" open={others || undefined} data-testid="more-sounds">
        <summary>More sounds — the full mixer ({LAYERS.length} layers)</summary>
        <ul className="mixer">
          {LAYERS.filter((l) => l.id !== 'vinyl' || ownedItems(s.main).has('decor-recordplayer')).map((l) => {
            const v = a.layers[l.id] ?? 0;
            return (
              <li key={l.id} className={v > 0.001 ? 'on' : ''}>
                <span className="mix-glyph" aria-hidden="true">{l.glyph}</span>
                <div>
                  <label htmlFor={`mix-${l.id}`}>{l.name}</label>
                  <span className="hint">{l.hint}</span>
                </div>
                <input id={`mix-${l.id}`} type="range" min={0} max={1} step={0.01} value={v} onChange={(e) => { audio.unlock(); setLayer(l.id, Number(e.target.value)); }} data-testid={`layer-${l.id}`} />
                <output>{Math.round(v * 100)}%</output>
              </li>
            );
          })}
        </ul>
        <h4 className="sect">Presets</h4>
        <div className="row wrap">
          <button className="chip" onClick={() => applyPreset(env.sounds)}>
            {env.name.replace('The ', '')}
          </button>
          {PRESETS.map((p) => (
            <button key={p.name} className="chip" onClick={() => applyPreset(p.layers)}>
              {p.name}
            </button>
          ))}
          {a.customPresets.map((p) => (
            <span key={p.name} className="chip custom">
              <button onClick={() => applyPreset(p.layers)}>★ {p.name}</button>
              <button aria-label={`Delete preset ${p.name}`} onClick={() => setAudio({ customPresets: a.customPresets.filter((x) => x.name !== p.name) })}>
                <Icon name="x" size={12} />
              </button>
            </span>
          ))}
        </div>
        <form
          className="quick-add"
          onSubmit={(e) => {
            e.preventDefault();
            const clean = sanitizeText(name, 24);
            if (!clean) return;
            const layers = Object.fromEntries(Object.entries(a.layers).filter(([, v]) => v > 0.001));
            setAudio({ customPresets: [...a.customPresets.filter((p) => p.name !== clean), { name: clean, layers }].slice(-8) });
            setName('');
            ui.toast('Preset saved.', { tone: 'good' });
          }}
        >
          <input value={name} maxLength={24} placeholder="Save the current mix as…" onChange={(e) => setName(e.target.value)} aria-label="Preset name" />
          <button className="btn small" type="submit" disabled={!name.trim()}>
            Save mix
          </button>
        </form>
        <Toggle checked={s.main.prefs.envSound} onChange={(v) => setPrefs({ envSound: v })} label="Rooms bring their own sound" hint="Off by default: your mix stays the same wherever you sit. On: moving rooms fades to that room's soundscape. Mute and master volume are never touched either way." />
      </details>

      <Toggle checked={a.cues} onChange={(v) => setAudio({ cues: v })} label="Chimes for session end, break end and rewards" hint="Follows the master volume and mute. Every chime also has a visible signal, so nothing depends on hearing it." />
      <p className="hint comfort-note">
        Keep sound at a level that feels comfortable to you, and switch it off if it ever stops being pleasant. The percentages here are relative to your device’s own volume, not a measure of loudness. Everything is generated in your browser — no audio files, no streaming.
      </p>
    </Sheet>
  );
}

// ---------------------------------------------------------------- time capsules

export function CapsulesPanel({ s }: { s: Slices }) {
  const completed = s.history.sessions.filter((r) => r.status !== 'abandoned').length;
  const [text, setText] = useState('');
  const [kind, setKind] = useState<'sessions' | 'date'>('sessions');
  const [count, setCount] = useState(10);
  const [date, setDate] = useState(addDays(dayKey(), 30));
  const today = dayKey();
  const sealed = s.main.capsules.filter((c) => !c.openedAt);
  const opened = s.main.capsules.filter((c) => c.openedAt).sort((a, b) => b.openedAt! - a.openedAt!);
  const valid = text.trim().length > 0 && (kind === 'sessions' ? count >= 1 && count <= 500 : date > today);
  return (
    <Sheet title="Time capsules" kicker="The jar on the windowsill" onClose={ui.close}>
      <p className="hint">Write to your future self. A capsule stays sealed — even from you — until its day arrives or you have finished enough sessions.</p>
      <section className="card">
        <label className="field">
          <span>Dear future me</span>
          <textarea value={text} maxLength={1200} rows={4} placeholder="What do you hope is true by then? What should you remember about today?" onChange={(e) => setText(e.target.value)} data-testid="capsule-text" />
        </label>
        <div className="row wrap">
          <button className={`chip${kind === 'sessions' ? ' on' : ''}`} aria-pressed={kind === 'sessions'} onClick={() => setKind('sessions')}>
            After more sessions
          </button>
          <button className={`chip${kind === 'date' ? ' on' : ''}`} aria-pressed={kind === 'date'} onClick={() => setKind('date')}>
            On a date
          </button>
          {kind === 'sessions' ? (
            <label className="field compact inline">
              <span>Sessions from now</span>
              <input type="number" min={1} max={500} value={count} onChange={(e) => setCount(Number(e.target.value))} data-testid="capsule-count" />
            </label>
          ) : (
            <label className="field compact inline">
              <span>Opens on</span>
              <input type="date" min={addDays(today, 1)} value={date} onChange={(e) => setDate(e.target.value)} />
            </label>
          )}
        </div>
        <button
          className="btn primary"
          disabled={!valid}
          data-testid="capsule-seal"
          onClick={() => {
            if (sealCapsule(text, kind === 'sessions' ? { type: 'sessions', count } : { type: 'date', date }, completed)) {
              setText('');
              ui.toast('Sealed. It is in the jar.', { tone: 'good', glyph: '✉' });
            }
          }}
        >
          Seal it
        </button>
      </section>

      <h4 className="sect">Sealed ({sealed.length})</h4>
      {sealed.length === 0 ? (
        <Empty glyph="🫙" title="The jar is empty" />
      ) : (
        <ul className="capsules">
          {sealed.map((c) => {
            const ready = capsuleReady(c, completed, today);
            const left = c.unlock.type === 'sessions' ? Math.max(0, c.unlock.count - (completed - c.baseSessions)) : 0;
            return (
              <li key={c.id} className={ready ? 'ready' : ''}>
                <span aria-hidden="true">{ready ? '💌' : '✉'}</span>
                <div>
                  <strong>{ready ? 'Ready to open' : c.unlock.type === 'sessions' ? `${left} more session${left === 1 ? '' : 's'}` : `Opens ${new Date(c.unlock.date + 'T00:00:00').toLocaleDateString(undefined, { month: 'long', day: 'numeric', year: 'numeric' })}`}</strong>
                  <span className="hint">Sealed {new Date(c.createdAt).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })}</span>
                </div>
                {ready ? (
                  <button className="btn small primary" onClick={() => openCapsule(c.id)} data-testid="capsule-open">
                    Open
                  </button>
                ) : (
                  <button className="icon-btn small ghost" aria-label="Throw this capsule away unread" title="Throw away unread" onClick={() => { deleteCapsule(c.id); ui.toast('Capsule removed.'); }}>
                    <Icon name="trash" size={14} />
                  </button>
                )}
              </li>
            );
          })}
        </ul>
      )}

      {opened.length > 0 && (
        <>
          <h4 className="sect">Opened</h4>
          <ul className="capsules opened">
            {opened.map((c) => (
              <li key={c.id}>
                <div>
                  <span className="hint">
                    Written {new Date(c.createdAt).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })} · opened {new Date(c.openedAt!).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })}
                  </span>
                  <p className="letter">{c.text}</p>
                </div>
              </li>
            ))}
          </ul>
        </>
      )}
    </Sheet>
  );
}

// ---------------------------------------------------------------- rooms

export function useRoom() {
  return useSyncExternalStore(studyRoom.subscribe, studyRoom.snapshot, studyRoom.snapshot);
}

export function RoomsPanel({ s, onJoin }: { s: Slices; onJoin: (code: string, key: string) => void }) {
  const room = useRoom();
  const [invite, setInvite] = useState(() => (location.hash.includes('room=') ? location.href : ''));
  const [name, setName] = useState(s.main.prefs.displayName);
  const parsed = parseInvite(invite);
  const link = room.code ? inviteLink(room.code, room.key) : '';
  const copy = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      ui.toast('Invite link copied.', { tone: 'good', glyph: '🔗' });
    } catch {
      ui.toast('Copy failed — select the link and copy it by hand.', { tone: 'warn' });
    }
  };
  const saveName = () => setPrefs({ displayName: sanitizeText(name, 20) });

  return (
    <Sheet title="Study rooms" kicker="Real people, by invitation" onClose={ui.close}>
      <p className="hint">
        Sit in the same room as a few friends. Presence is live and peer-to-peer: there is no public lobby, no user count, and nobody here who was not sent your invite. Up to {MAX_ROOM} people.
      </p>

      <label className="field">
        <span>Your name in rooms</span>
        <input value={name} maxLength={20} placeholder="e.g. Vai" onChange={(e) => setName(e.target.value)} onBlur={saveName} data-testid="room-name" />
      </label>

      {room.status === 'idle' || room.status === 'error' ? (
        <>
          {room.status === 'error' && <div className="notice warn">{room.error}</div>}
          <section className="card">
            <h3>Open a room</h3>
            <p className="hint">Creates a private room and an invite link to send to friends.</p>
            <button
              className="btn primary"
              data-testid="room-create"
              onClick={() => {
                saveName();
                const inv = newInvite();
                onJoin(inv.code, inv.key);
              }}
            >
              <Icon name="users" size={16} /> Create a room
            </button>
            {s.main.lastRoom && (
              <button className="btn" onClick={() => onJoin(s.main.lastRoom!.code, s.main.lastRoom!.pass)}>
                Rejoin {s.main.lastRoom.code}
              </button>
            )}
          </section>
          <section className="card">
            <h3>Join with an invite</h3>
            <label className="field">
              <span>Paste the invite link</span>
              <input value={invite} placeholder="https://…#room=ABC123.key" onChange={(e) => setInvite(e.target.value)} data-testid="room-invite" />
            </label>
            {invite && !parsed && <span className="error">That does not look like a Quietwick invite. It needs both the room code and its key.</span>}
            <button
              className="btn"
              disabled={!parsed}
              data-testid="room-join"
              onClick={() => {
                saveName();
                if (parsed) onJoin(parsed.code, parsed.key);
              }}
            >
              Join room
            </button>
          </section>
        </>
      ) : (
        <>
          <section className="card glow">
            <div className="row between">
              <div>
                <div className="kicker">{room.status === 'connecting' ? 'Connecting…' : 'You are in room'}</div>
                <h3 data-testid="room-code">{room.code}</h3>
              </div>
              <button className="btn small warn" onClick={() => void studyRoom.leave()} data-testid="room-leave">
                Leave
              </button>
            </div>
            <div className="row">
              <input readOnly value={link} aria-label="Invite link" onFocus={(e) => e.currentTarget.select()} data-testid="room-link" />
              <button className="btn small primary" onClick={() => copy(link)}>
                <Icon name="link" size={15} /> Copy
              </button>
            </div>
            <span className="hint">Only people with this full link can join: the part after the dot is the room’s key, and it encrypts the connection handshake.</span>
          </section>

          <h4 className="sect">In this room ({room.peers.length + 1})</h4>
          <ul className="peers">
            <li>
              <span className="st-dot focusing" />
              <strong>{s.main.prefs.displayName || 'You'}</strong>
              <span className="hint">you</span>
            </li>
            {room.peers.map((p) => (
              <li key={p.id} data-testid="peer">
                <span className={`st-dot ${p.card.status}`} />
                <strong>{p.card.name}</strong>
                <span className="hint">
                  {p.card.status === 'focusing' ? 'Focusing' : p.card.status === 'break' ? 'On a break' : p.card.status === 'paused' ? 'Paused' : p.card.status === 'away' ? 'Away' : 'Here'}
                  {p.card.minutes !== undefined && p.card.status === 'focusing' ? ` · ${p.card.minutes} min` : ''}
                </span>
              </li>
            ))}
          </ul>
          {room.peers.length === 0 && room.status === 'open' && <p className="hint">Nobody else yet. Connections usually take a few seconds after a friend opens the link; strict networks can block peer-to-peer links entirely.</p>}

          <h4 className="sect">Say something small</h4>
          <div className="row wrap">
            {EMOTES.map((e) => (
              <button key={e} className="chip emote" onClick={() => { if (studyRoom.emote(e)) window.dispatchEvent(new CustomEvent('qw-emote', { detail: e })); }} aria-label={`Send ${e}`} data-testid="emote">
                {e}
              </button>
            ))}
          </div>
          <span className="hint">There is no chat. Just a wave or a cheer, at most one every second and a half.</span>
        </>
      )}

      <h4 className="sect">What friends can see</h4>
      <Toggle checked={s.main.prefs.shareProgress} onChange={(v) => setPrefs({ shareProgress: v })} label="Share minutes focused" hint="Shows “Focusing · 32 min”. Off shows only “Focusing”." />
      <p className="hint">Always shared in a room: your name, your avatar’s look, and whether you are focusing, paused or on a break. Never shared: task names, intentions, notes, parked thoughts, history or statistics.</p>
      <Toggle checked={s.main.prefs.showAmbient} onChange={(v) => setPrefs({ showAmbient: v })} label="Ambient company when alone" hint="Seats two translucent lantern-folk nearby. They are simulated and always labelled so — not people." />
    </Sheet>
  );
}

// ---------------------------------------------------------------- settings

const SHORTCUTS: [string, string][] = [
  ['Space', 'Start a session, or pause / resume'],
  ['F', 'Open the clock (focus)'],
  ['T', 'Planner'],
  ['G', 'Progress'],
  ['B', 'My room (shop, decorate, wardrobe)'],
  ['N', 'Wick’s field notes'],
  ['K', 'Your sky'],
  ['R', 'Study rooms'],
  ['S', 'Sound mixer'],
  ['M', 'Mute / unmute'],
  ['P', 'Notebook: park a thought, from anywhere'],
  ['L', 'Look around: the room as a list'],
  ['← ↑ → ↓', 'Walk your avatar (when not focusing)'],
  ['1–5', 'Camera views (5 is Nell’s nook, in the library)'],
  ['Z', 'Quiet view'],
  ['1 – 4', 'Camera: room, desk, close-up, window'],
  ['Esc', 'Close the open panel'],
];

export function SettingsPanel({ s, world }: { s: Slices; world: World | null }) {
  const p = s.main.prefs;
  const [confirm, setConfirm] = useState(false);
  const [perf, setPerf] = useState<ReturnType<World['stats']> | null>(null);
  return (
    <Sheet title="Settings" onClose={ui.close}>
      <h4 className="sect">Comfort</h4>
      <p className="hint">Set things up the way you focus best. Presets only flip the switches they list; every switch stays yours to change.</p>
      <div className="presets">
        {COMFORT_PRESETS.map((c) => (
          <button key={c.id} className="preset" onClick={() => { c.apply(); ui.toast(`${c.name} applied.`, { tone: 'good' }); }} data-testid={`comfort-${c.id}`}>
            <strong>{c.name}</strong>
            {c.changes.map((x) => (
              <span key={x} className="hint">· {x}</span>
            ))}
          </button>
        ))}
      </div>
      <Toggle checked={p.reducedMotion} onChange={(v) => setPrefs({ reducedMotion: v })} label="Reduce motion" hint="Stills sway, flicker and camera glides. Your system setting is respected automatically as well." />
      <Toggle checked={p.calmVisuals} onChange={(v) => setPrefs({ calmVisuals: v })} label="Still weather" hint="Hides falling rain and snow and stops the hotspot pulse." />
      <Toggle checked={p.zen} onChange={(v) => setPrefs({ zen: v })} label="Quiet view while focusing" hint="Hides the top bar and dims the controls during a session (Z)." />
      <Toggle checked={p.textLarge} onChange={(v) => setPrefs({ textLarge: v })} label="Larger text and controls" />
      <Toggle checked={p.highContrast} onChange={(v) => setPrefs({ highContrast: v })} label="Stronger contrast" hint="Brighter secondary text, firmer borders, solid panels." />
      <div className="field">
        <span>While focusing, the timer shows</span>
        <div className="row wrap" role="radiogroup" aria-label="Timer display">
          {([['countdown', 'Time left'], ['elapsed', 'Time so far'], ['hidden', 'Nothing — just a progress bar']] as const).map(([id, label]) => (
            <button key={id} role="radio" aria-checked={p.timerView === id} className={`chip${p.timerView === id ? ' on' : ''}`} onClick={() => setPrefs({ timerView: id })} data-testid={`timer-${id}`}>
              {label}
            </button>
          ))}
        </div>
      </div>
      <Toggle checked={s.main.timer.halfwayCue} onChange={(v) => setTimer({ halfwayCue: v })} label="Gentle halfway chime" hint="One soft note at the midpoint of sessions of ten minutes or more." />
      <button className="btn small ghost" onClick={() => { resetComfort(); ui.toast('Comfort settings reset.'); }}>
        Reset comfort settings
      </button>

      <h4 className="sect">Graphics</h4>
      <div className="row wrap" role="radiogroup" aria-label="Graphics quality">
        {(
          [
            ['high', 'High', 'Sharp, soft shadows, 60 fps'],
            ['balanced', 'Balanced', 'Recommended for laptops'],
            ['low', 'Low', 'No shadows, fewer particles, 24 fps'],
            ['off', 'Off', 'A still picture instead of 3D'],
          ] as const
        ).map(([id, label, hint]) => (
          <button key={id} role="radio" aria-checked={p.quality === id} className={`chip${p.quality === id ? ' on' : ''}`} title={hint} onClick={() => setPrefs({ quality: id })} data-testid={`quality-${id}`}>
            {label}
          </button>
        ))}
      </div>
      <span className="hint">While you focus the room renders at half the frame rate, and it stops rendering entirely when the tab is hidden. The timer never depends on it.</span>
      <div className="row wrap" role="radiogroup" aria-label="Time of day">
        {(['auto', 'dawn', 'day', 'dusk', 'night'] as const).map((t) => (
          <button key={t} role="radio" aria-checked={p.timeOfDay === t} className={`chip${p.timeOfDay === t ? ' on' : ''}`} onClick={() => setPrefs({ timeOfDay: t })}>
            {t === 'auto' ? 'Light follows my clock' : t[0].toUpperCase() + t.slice(1)}
          </button>
        ))}
      </div>
      <span className="hint">The light and weather in a room are decoration. They do not reflect the real weather.</span>
      <Toggle checked={p.lampOn} onChange={(v) => setPrefs({ lampOn: v })} label="Desk lamp" />
      {world && (
        <div className="row wrap">
          <button className="btn small" onClick={() => world.preset('overview')}>Reset camera</button>
          <button className="btn small" onClick={() => setPerf(world.stats())}>Measure this frame</button>
          {perf && <span className="hint">{perf.calls} draw calls · {perf.triangles.toLocaleString()} triangles · {perf.geometries} geometries · {perf.textures} textures</span>}
        </div>
      )}

      <h4 className="sect">Goals</h4>
      <div className="grid2">
        <label className="field compact">
          <span>Daily focus goal (min)</span>
          <input type="number" value={s.main.timer.dailyGoalMin} onChange={(e) => setTimer({ dailyGoalMin: Number(e.target.value) })} />
        </label>
        <label className="field compact">
          <span>Weekly focus goal (min)</span>
          <input type="number" value={s.main.timer.weeklyGoalMin} onChange={(e) => setTimer({ weeklyGoalMin: Number(e.target.value) })} />
        </label>
      </div>
      <span className="hint">Goals are a line to aim at. Missing one changes nothing and takes nothing away.</span>

      <h4 className="sect">Keyboard</h4>
      <dl className="keys">
        {SHORTCUTS.map(([k, d]) => (
          <div key={k}>
            <dt><kbd>{k}</kbd></dt>
            <dd>{d}</dd>
          </div>
        ))}
      </dl>

      <h4 className="sect">Your data</h4>
      <Toggle checked={p.backupReminders} onChange={(v) => setPrefs({ backupReminders: v })} label="Offer a backup after real progress" hint="Never on a calendar and never while you are focusing — only after a fair number of new sessions or changes since your last export." />
      <p className="hint">Everything is kept in this browser only — it is not backed up or synced anywhere. A backup file is the way to protect it or move it to another device.</p>
      <button className="btn small" onClick={() => ui.open('progress', 'data')}>
        Back up or restore…
      </button>

      <h4 className="sect">About</h4>
      <p className="hint">
        Quietwick is a personal, non-commercial study world. No accounts, no ads, no tracking, no purchases. Your data stays in this browser unless you export it; friend rooms connect browsers directly.
      </p>
      <h4 className="sect">Start over</h4>
      {confirm ? (
        <div className="notice warn">
          <strong>Erase everything on this device?</strong>
          <span className="hint">Sessions, coins, items, tasks and settings. This cannot be undone — export a backup first if you might want it.</span>
          <div className="row">
            <button className="btn small warn" onClick={() => { getStore().resetAll(); setConfirm(false); ui.close(); ui.toast('Everything was erased.'); }} data-testid="reset-confirm">
              Yes, erase it
            </button>
            <button className="btn small" onClick={() => setConfirm(false)}>
              Keep my data
            </button>
          </div>
        </div>
      ) : (
        <button className="btn small ghost danger" onClick={() => setConfirm(true)}>
          Erase all data…
        </button>
      )}
    </Sheet>
  );
}
