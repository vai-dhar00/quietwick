import { useEffect, useMemo, useRef, useState } from 'react';
import { noteClue } from '../core/actions';
import { ENV_BY_ID } from '../core/catalog';
import { FLAME, FLAME_LINES, FLAME_RING, clues } from '../core/lore';
import { validSessions } from '../core/stats';
import type { Slices } from '../core/store';
import type { SessionRecord } from '../core/types';
import { MIN, dayKey, fmtDuration, hashStr, parseDayKey, weekStart } from '../core/util';
import { Icon, ui } from './common';
import { makePostcard } from './postcard';

interface Star {
  r: SessionRecord;
  x: number; // 0..1
  y: number; // 0..1
  size: number;
  color: string;
  group: string;
  /** Index of the previous star of the same day in the same group, or -1. */
  prev: number;
  /** Index of the last star of the previous day in the same group, or -1. */
  prevDay: number;
}

interface Group {
  id: string;
  name: string;
  color: string;
  cx: number;
  cy: number;
  count: number;
  ms: number;
  r: number;
}

type By = 'subject' | 'week';
const WEEK_COLORS = ['#f5d08a', '#93b4e6', '#8fbf93', '#e9a1b8', '#c9a36a', '#b9a3e6'];

/**
 * Lay the sky out so it can be read. Each group (a subject, or a week) is one
 * constellation. Inside it, time runs outward along a spiral: each day's
 * sessions sit together as a short chain joined by a line, and a fainter line
 * leads on to the next day. The same history always draws the same sky.
 */
function layout(s: Slices, by: By): { stars: Star[]; groups: Group[] } {
  const v = validSessions(s.history);
  const keyOf = (r: SessionRecord) => (by === 'subject' ? (r.projectId ?? '') : weekStart(dayKey(r.endedAt)));
  let ids = [...new Set(v.map(keyOf))];
  if (by === 'week') ids = ids.sort().slice(-8);
  const n = ids.length;
  const groups: Group[] = ids.map((id, i) => {
    const p = by === 'subject' ? s.main.projects.find((x) => x.id === id) : undefined;
    const a = (i / Math.max(1, n)) * Math.PI * 2 - Math.PI / 2;
    return {
      id,
      name: by === 'subject' ? (p?.name ?? (id ? 'Removed subject' : 'Unsorted')) : 'Week of ' + parseDayKey(id).toLocaleDateString(undefined, { month: 'short', day: 'numeric' }),
      color: by === 'subject' ? (p?.color ?? '#cfd6ff') : WEEK_COLORS[i % WEEK_COLORS.length],
      cx: n === 1 ? 0.46 : 0.46 + Math.cos(a) * 0.29,
      cy: n === 1 ? 0.5 : 0.5 + Math.sin(a) * 0.25,
      count: 0,
      ms: 0,
      r: 0,
    };
  });
  const byId = new Map(groups.map((g) => [g.id, g]));
  const cursor = new Map<string, { day: string; dayIdx: number; inDay: number; last: number; lastOfPrevDay: number }>();
  const stars: Star[] = [];
  for (const r of v) {
    const g = byId.get(keyOf(r));
    if (!g) continue;
    const day = dayKey(r.endedAt);
    let c = cursor.get(g.id);
    if (!c) cursor.set(g.id, (c = { day, dayIdx: 0, inDay: 0, last: -1, lastOfPrevDay: -1 }));
    else if (c.day !== day) c = Object.assign(c, { day, dayIdx: c.dayIdx + 1, inDay: 0, lastOfPrevDay: c.last, last: -1 });
    else c.inDay++;
    // Days step outward along a spiral; sessions within a day fan a little further along it.
    const ang = c.dayIdx * 0.95 + c.inDay * 0.2 + (hashStr(g.id) % 10) * 0.3;
    const rad = 0.018 + 0.021 * Math.sqrt(c.dayIdx + 0.4) + c.inDay * 0.006;
    g.r = Math.max(g.r, rad);
    g.count++;
    g.ms += r.focusMs;
    stars.push({
      r,
      x: Math.min(0.97, Math.max(0.03, g.cx + Math.cos(ang) * rad * 1.2)),
      y: Math.min(0.9, Math.max(0.14, g.cy + Math.sin(ang) * rad * 1.75)),
      size: 1.6 + Math.min(4.2, r.focusMs / (22 * MIN)),
      color: g.color,
      group: g.id,
      prev: c.last,
      prevDay: c.inDay === 0 ? c.lastOfPrevDay : -1,
    });
    c.last = stars.length - 1;
  }
  return { stars, groups };
}

/** Where the old constellation sits: low in the east, away from your own. */
const FL = { x: 0.865, y: 0.62, sx: 0.085, sy: 0.15 };
const flamePt = (p: [number, number], W: number, H: number): [number, number] => [(FL.x + p[0] * FL.sx) * W, (FL.y - p[1] * FL.sy) * H];

export function SkyOverlay({ s, reduced }: { s: Slices; reduced: boolean }) {
  const [by, setBy] = useState<By>('subject');
  const { stars, groups } = useMemo(() => layout(s, by), [s.history, s.main.projects, by]);
  const total = useMemo(() => validSessions(s.history), [s.history]);
  const cl = clues(s.main, total.length);
  const ref = useRef<HTMLCanvasElement>(null);
  const [hover, setHover] = useState<Star | null>(null);
  const [pinned, setPinned] = useState<Star | null>(null);
  const [flame, setFlame] = useState(false);
  const [pos, setPos] = useState({ x: 0, y: 0 });
  const sel = pinned ?? hover;
  const live = useRef({ sel, cl, flame });
  live.current = { sel, cl, flame };
  const totalMs = total.reduce((a, r) => a + r.focusMs, 0);

  useEffect(() => {
    const cv = ref.current!;
    const ctx = cv.getContext('2d')!;
    let raf = 0;
    let W = 0;
    let H = 0;
    const bg: { x: number; y: number; a: number; p: number }[] = Array.from({ length: 220 }, (_, i) => ({ x: (i * 0.6180339) % 1, y: (i * 0.381966 * 1.7) % 1, a: 0.15 + ((i * 7) % 10) / 22, p: i }));
    const resize = () => {
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      W = cv.clientWidth;
      H = cv.clientHeight;
      cv.width = W * dpr;
      cv.height = H * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(cv);
    const draw = (ms: number) => {
      const t = ms / 1000;
      const { sel: cur, cl: c, flame: fOpen } = live.current;
      const g = ctx.createLinearGradient(0, 0, 0, H);
      g.addColorStop(0, '#070818');
      g.addColorStop(0.6, '#12143a');
      g.addColorStop(1, '#2a2c62');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, W, H);
      for (const b of bg) {
        ctx.fillStyle = `rgba(214,222,255,${b.a * (reduced ? 1 : 0.7 + 0.3 * Math.sin(t * 0.8 + b.p))})`;
        ctx.fillRect(b.x * W, b.y * H, 1.3, 1.3);
      }
      // a soft ring behind each constellation so the groups read as groups
      for (const gr of groups) {
        if (!gr.count) continue;
        const rr = (gr.r * 1.75 + 0.03) * H;
        const halo = ctx.createRadialGradient(gr.cx * W, gr.cy * H, 0, gr.cx * W, gr.cy * H, rr);
        halo.addColorStop(0, gr.color + '14');
        halo.addColorStop(1, gr.color + '00');
        ctx.fillStyle = halo;
        ctx.beginPath();
        ctx.arc(gr.cx * W, gr.cy * H, rr, 0, Math.PI * 2);
        ctx.fill();
      }
      // lines: solid within a day, faint and dashed from one day to the next
      ctx.lineWidth = 1;
      for (const a of stars) {
        const link = (j: number, style: string, dash: number[]) => {
          if (j < 0) return;
          const b = stars[j];
          ctx.strokeStyle = style;
          ctx.setLineDash(dash);
          ctx.beginPath();
          ctx.moveTo(a.x * W, a.y * H);
          ctx.lineTo(b.x * W, b.y * H);
          ctx.stroke();
        };
        link(a.prev, 'rgba(245,208,138,0.5)', []);
        link(a.prevDay, 'rgba(214,222,255,0.16)', [2, 5]);
      }
      ctx.setLineDash([]);
      for (const st of stars) {
        const x = st.x * W;
        const y = st.y * H;
        const tw = reduced ? 1 : 0.82 + 0.18 * Math.sin(t * 1.6 + (hashStr(st.r.id) % 7));
        const rr = st.size * tw;
        const glow = ctx.createRadialGradient(x, y, 0, x, y, rr * 4.5);
        glow.addColorStop(0, st.color + 'cc');
        glow.addColorStop(1, st.color + '00');
        ctx.fillStyle = glow;
        ctx.beginPath();
        ctx.arc(x, y, rr * 4.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#fff8e6';
        ctx.beginPath();
        ctx.arc(x, y, rr, 0, Math.PI * 2);
        ctx.fill();
        if (cur === st) {
          ctx.strokeStyle = '#f5d08a';
          ctx.lineWidth = 1.5;
          ctx.beginPath();
          ctx.arc(x, y, rr + 8, 0, Math.PI * 2);
          ctx.stroke();
          ctx.lineWidth = 1;
        }
      }
      ctx.font = '600 13px "Nunito Variable", system-ui, sans-serif';
      ctx.textAlign = 'center';
      for (const gr of groups) {
        if (!gr.count) continue;
        ctx.fillStyle = 'rgba(244,233,216,0.78)';
        ctx.fillText(gr.name.toUpperCase(), gr.cx * W, Math.min(H - 70, (gr.cy + gr.r * 1.75) * H + 34));
        ctx.fillStyle = 'rgba(244,233,216,0.45)';
        ctx.fillText(`${gr.count} session${gr.count === 1 ? '' : 's'} · ${fmtDuration(gr.ms)}`, gr.cx * W, Math.min(H - 54, (gr.cy + gr.r * 1.75) * H + 50));
      }
      // The old constellation: not sessions, not yours. Cold, steady light, drawn as small crosses.
      if (c.skyOpen) {
        const known = c.sky || c.solved;
        const alpha = c.solved ? 0.95 : known || fOpen ? 0.8 : 0.55;
        if (known) {
          ctx.strokeStyle = c.solved ? 'rgba(245,208,138,0.55)' : 'rgba(214,222,255,0.22)';
          ctx.setLineDash(c.solved ? [] : [2, 4]);
          for (const [i, j] of FLAME_LINES) {
            const [x1, y1] = flamePt(FLAME[i], W, H);
            const [x2, y2] = flamePt(FLAME[j], W, H);
            ctx.beginPath();
            ctx.moveTo(x1, y1);
            ctx.lineTo(x2, y2);
            ctx.stroke();
          }
          ctx.setLineDash([]);
        }
        ctx.strokeStyle = c.solved ? `rgba(255,232,170,${alpha})` : `rgba(226,236,255,${alpha})`;
        ctx.lineWidth = 1.2;
        for (const p of FLAME) {
          const [x, y] = flamePt(p, W, H);
          ctx.beginPath();
          ctx.moveTo(x - 3.2, y);
          ctx.lineTo(x + 3.2, y);
          ctx.moveTo(x, y - 3.2);
          ctx.lineTo(x, y + 3.2);
          ctx.stroke();
        }
        if (c.solved) {
          const [x, y] = flamePt(FLAME_RING, W, H);
          ctx.beginPath();
          ctx.arc(x, y, 4, 0, Math.PI * 2);
          ctx.stroke();
          ctx.fillStyle = 'rgba(255,232,170,0.85)';
          ctx.fillText('THE SMALL FLAME', FL.x * W, (FL.y + FL.sy * 0.72) * H + 30);
        }
        ctx.lineWidth = 1;
      }
      if (!reduced) raf = requestAnimationFrame(draw);
    };
    raf = requestAnimationFrame(draw);
    const iv = reduced ? setInterval(() => requestAnimationFrame(draw), 400) : null;
    return () => {
      cancelAnimationFrame(raf);
      if (iv) clearInterval(iv);
      ro.disconnect();
    };
  }, [stars, groups, reduced]);

  const openFlame = () => {
    setPinned(null);
    setFlame(true);
    if (!cl.solved && noteClue('sky')) ui.toast('A loose thread. It is in your field notes.', { glyph: '🧵', ms: 6000 });
  };

  const find = (e: React.MouseEvent): Star | 'flame' | null => {
    const r = ref.current!.getBoundingClientRect();
    const mx = e.clientX - r.left;
    const my = e.clientY - r.top;
    setPos({ x: mx, y: my });
    let best: Star | null = null;
    let bd = 18;
    for (const st of stars) {
      const d = Math.hypot(st.x * r.width - mx, st.y * r.height - my);
      if (d < bd) {
        bd = d;
        best = st;
      }
    }
    if (best) return best;
    if (cl.skyOpen && Math.abs(mx / r.width - FL.x) < FL.sx * 0.3 + 0.02 && my / r.height > FL.y - FL.sy * 0.7 && my / r.height < FL.y + FL.sy * 0.8) return 'flame';
    return null;
  };

  const task = sel ? s.main.tasks.find((t) => t.id === sel.r.taskId) : null;
  const proj = sel ? s.main.projects.find((p) => p.id === sel.r.projectId) : null;
  const shown = groups.filter((g) => g.count).length;

  return (
    <div className="sky" role="dialog" aria-label="Your sky">
      <canvas
        ref={ref}
        onMouseMove={(e) => {
          const f = find(e);
          setHover(f === 'flame' ? null : f);
          e.currentTarget.style.cursor = f ? 'pointer' : 'crosshair';
        }}
        onMouseLeave={() => setHover(null)}
        onClick={(e) => {
          const f = find(e);
          if (f === 'flame') return openFlame();
          setFlame(false);
          setPinned(f);
        }}
        aria-label={`A night sky with ${stars.length} stars, one for each focus session.`}
      />
      <header className="sky-head">
        <div>
          <div className="kicker">Your sky</div>
          <h2>
            {total.length} star{total.length === 1 ? '' : 's'} · {fmtDuration(totalMs)} of focus
          </h2>
          <p className="hint" data-testid="sky-legend">
            <b>One star is one focus session you finished</b> — bigger means longer. A solid line joins sessions from the same day; a dotted line leads on to the next day. Each cluster is one {by === 'subject' ? 'subject' : 'week'}. Click any star to see what it was.
          </p>
          <div className="row" role="group" aria-label="Group stars by">
            <button className={`chip${by === 'subject' ? ' on' : ''}`} aria-pressed={by === 'subject'} onClick={() => (setPinned(null), setBy('subject'))} data-testid="sky-by-subject">
              By subject
            </button>
            <button className={`chip${by === 'week' ? ' on' : ''}`} aria-pressed={by === 'week'} onClick={() => (setPinned(null), setBy('week'))} data-testid="sky-by-week">
              By week
            </button>
          </div>
        </div>
        <div className="row">
          {stars.length > 0 && (
            <button className="btn small" onClick={() => makePostcard({ title: 'My sky so far', big: `${total.length} ★`, lines: [`${fmtDuration(totalMs)} of focus`, `${shown} constellation${shown === 1 ? '' : 's'}`], date: new Date(), env: 'observatory' })}>
              <Icon name="camera" size={15} /> Postcard
            </button>
          )}
          <button className="icon-btn" onClick={ui.close} aria-label="Close the sky" data-testid="sky-close">
            <Icon name="x" />
          </button>
        </div>
      </header>

      {total.length === 0 && (
        <div className="sky-empty">
          <strong>The sky is waiting</strong>
          <p>Finish a focus session and your first star appears here — and stays.</p>
        </div>
      )}

      {sel && !flame && (
        <div className="star-card" style={pinned ? undefined : { left: Math.min(pos.x + 16, window.innerWidth - 300), top: Math.min(pos.y + 16, window.innerHeight - 240) }} data-pinned={!!pinned} data-testid="star-card">
          <div className="kicker">{new Date(sel.r.startedAt).toLocaleString(undefined, { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })}</div>
          <strong>{fmtDuration(sel.r.focusMs)} of focus</strong>
          <span className="hint">
            {proj?.name ?? 'Unsorted'} · {sel.r.mode} · {ENV_BY_ID[sel.r.envId]?.name ?? 'somewhere'}
            {sel.r.status === 'ended-early' ? ' · ended early' : ''}
          </span>
          {(task || sel.r.intention) && <span>{task?.title ?? sel.r.intention}</span>}
          {sel.r.outcome && <span className="hint">Outcome: {sel.r.outcome}</span>}
          {sel.r.learned && sel.r.learned.length > 0 && (
            <ul>
              {sel.r.learned.map((l, i) => (
                <li key={i}>{l}</li>
              ))}
            </ul>
          )}
          {pinned && (
            <button className="btn small ghost" onClick={() => setPinned(null)}>
              Unpin
            </button>
          )}
        </div>
      )}

      {flame && (
        <div className="star-card" data-pinned="true" data-testid="flame-card">
          <div className="kicker">{cl.solved ? 'Plate XIV' : 'Not on any chart'}</div>
          <strong>{cl.solved ? 'The Small Flame' : 'Fourteen stars that are not yours'}</strong>
          <span>
            {cl.solved
              ? 'Drawn by Ada Harrowgate, first keeper of the reading room: one star for everyone who finished what they came here to do. The ring at the wick is empty.'
              : 'They match none of your sessions, and they do not twinkle. Count them: fourteen. They were here before you were.'}
          </span>
          <button className="btn small ghost" onClick={() => setFlame(false)}>
            Close
          </button>
        </div>
      )}

      {(stars.length > 0 || cl.skyOpen) && (
        <nav className="sky-list" aria-label="Recent stars">
          <span className="hint">Recent</span>
          {stars.slice(-8).reverse().map((st) => (
            <button key={st.r.id} className={`chip${pinned === st ? ' on' : ''}`} onClick={() => (setFlame(false), setPinned(pinned === st ? null : st))} data-testid="sky-recent">
              <i style={{ background: st.color }} /> {new Date(st.r.endedAt).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })} · {fmtDuration(st.r.focusMs)}
            </button>
          ))}
          {cl.skyOpen && (
            <button className={`chip${flame ? ' on' : ''}`} onClick={openFlame} data-testid="sky-flame">
              ✧ {cl.solved ? 'The Small Flame' : 'Something low in the east'}
            </button>
          )}
        </nav>
      )}
    </div>
  );
}
