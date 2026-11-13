import { useEffect, useMemo, useRef, useState } from 'react';
import { validSessions } from '../core/stats';
import type { Slices } from '../core/store';
import type { SessionRecord } from '../core/types';
import { MIN, dayKey, fmtDuration, hashStr } from '../core/util';
import { Icon, ui } from './common';
import { makePostcard } from './postcard';

interface Star {
  r: SessionRecord;
  x: number; // 0..1
  y: number; // 0..1
  size: number;
  color: string;
  group: string;
}

/**
 * Lay the sky out deterministically: each subject is its own constellation,
 * every session one star in it, and sessions from the same day are joined by
 * a line. The same history always draws the same sky.
 */
function layout(s: Slices): { stars: Star[]; groups: { id: string; name: string; color: string; cx: number; cy: number; count: number; ms: number }[] } {
  const v = validSessions(s.history);
  const ids = [...new Set(v.map((r) => r.projectId ?? ''))];
  const groups = ids.map((id, i) => {
    const p = s.main.projects.find((x) => x.id === id);
    const n = ids.length;
    const a = (i / Math.max(1, n)) * Math.PI * 2 - Math.PI / 2;
    const single = n === 1;
    return {
      id,
      name: p?.name ?? (id ? 'Removed subject' : 'Unsorted'),
      color: p?.color ?? '#cfd6ff',
      cx: single ? 0.5 : 0.5 + Math.cos(a) * 0.3,
      cy: single ? 0.5 : 0.5 + Math.sin(a) * 0.27,
      count: 0,
      ms: 0,
    };
  });
  const byId = new Map(groups.map((g) => [g.id, g]));
  const stars: Star[] = v.map((r) => {
    const g = byId.get(r.projectId ?? '')!;
    const i = g.count++;
    g.ms += r.focusMs;
    const h = hashStr(r.id);
    const ang = i * 2.399963 + ((h % 100) / 100) * 0.6;
    const rad = 0.022 * Math.sqrt(i + 0.6) * (1 + ((h >> 8) % 100) / 400);
    return {
      r,
      x: Math.min(0.97, Math.max(0.03, g.cx + Math.cos(ang) * rad * 1.25)),
      y: Math.min(0.94, Math.max(0.08, g.cy + Math.sin(ang) * rad * 1.5)),
      size: 1.6 + Math.min(4.2, r.focusMs / (22 * MIN)),
      color: g.color,
      group: g.id,
    };
  });
  return { stars, groups };
}

export function SkyOverlay({ s, reduced }: { s: Slices; reduced: boolean }) {
  const { stars, groups } = useMemo(() => layout(s), [s.history, s.main.projects]);
  const ref = useRef<HTMLCanvasElement>(null);
  const [hover, setHover] = useState<Star | null>(null);
  const [pinned, setPinned] = useState<Star | null>(null);
  const [pos, setPos] = useState({ x: 0, y: 0 });
  const sel = pinned ?? hover;
  const selRef = useRef<Star | null>(null);
  selRef.current = sel;
  const total = stars.reduce((a, st) => a + st.r.focusMs, 0);

  useEffect(() => {
    const cv = ref.current!;
    const ctx = cv.getContext('2d')!;
    let raf = 0;
    let W = 0;
    let H = 0;
    const bg: { x: number; y: number; a: number; p: number }[] = Array.from({ length: 220 }, (_, i) => ({ x: ((i * 0.6180339) % 1), y: ((i * 0.3819660 * 1.7) % 1), a: 0.15 + ((i * 7) % 10) / 22, p: i }));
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
      // constellation lines: sessions of the same day within a subject
      ctx.lineWidth = 1;
      for (let i = 1; i < stars.length; i++) {
        const a = stars[i];
        let j = i - 1;
        while (j >= 0 && stars[j].group !== a.group) j--;
        if (j < 0) continue;
        const b = stars[j];
        if (dayKey(a.r.endedAt) !== dayKey(b.r.endedAt)) continue;
        ctx.strokeStyle = 'rgba(245,208,138,0.32)';
        ctx.beginPath();
        ctx.moveTo(a.x * W, a.y * H);
        ctx.lineTo(b.x * W, b.y * H);
        ctx.stroke();
      }
      for (const st of stars) {
        const x = st.x * W;
        const y = st.y * H;
        const tw = reduced ? 1 : 0.82 + 0.18 * Math.sin(t * 1.6 + hashStr(st.r.id) % 7);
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
        if (selRef.current === st) {
          ctx.strokeStyle = '#f5d08a';
          ctx.lineWidth = 1.5;
          ctx.beginPath();
          ctx.arc(x, y, rr + 8, 0, Math.PI * 2);
          ctx.stroke();
        }
      }
      ctx.font = '600 13px "Nunito Variable", system-ui, sans-serif';
      ctx.textAlign = 'center';
      for (const gr of groups) {
        if (!gr.count) continue;
        ctx.fillStyle = 'rgba(244,233,216,0.72)';
        const spread = 0.022 * Math.sqrt(gr.count + 0.6) * 1.5 * 1.25;
        ctx.fillText(gr.name.toUpperCase(), gr.cx * W, Math.min(H - 14, (gr.cy + spread) * H + 30));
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

  const find = (e: React.MouseEvent) => {
    const r = ref.current!.getBoundingClientRect();
    const mx = e.clientX - r.left;
    const my = e.clientY - r.top;
    let best: Star | null = null;
    let bd = 18;
    for (const st of stars) {
      const d = Math.hypot(st.x * r.width - mx, st.y * r.height - my);
      if (d < bd) {
        bd = d;
        best = st;
      }
    }
    setPos({ x: mx, y: my });
    return best;
  };

  const task = sel ? s.main.tasks.find((t) => t.id === sel.r.taskId) : null;

  return (
    <div className="sky" role="dialog" aria-label="Your sky">
      <canvas ref={ref} onMouseMove={(e) => setHover(find(e))} onMouseLeave={() => setHover(null)} onClick={(e) => setPinned(find(e))} aria-label={`A night sky with ${stars.length} stars, one for each focus session.`} />
      <header className="sky-head">
        <div>
          <div className="kicker">Your sky</div>
          <h2>
            {stars.length} star{stars.length === 1 ? '' : 's'} · {fmtDuration(total)} of focus
          </h2>
          <p className="hint">Every star is one real session. Subjects are constellations; sessions from the same day are joined by a line. Hover or click a star.</p>
        </div>
        <div className="row">
          {stars.length > 0 && (
            <button className="btn small" onClick={() => makePostcard({ title: 'My sky so far', big: `${stars.length} ★`, lines: [`${fmtDuration(total)} of focus`, `${groups.filter((g) => g.count).length} constellation${groups.filter((g) => g.count).length === 1 ? '' : 's'}`], date: new Date(), env: 'observatory' })}>
              <Icon name="camera" size={15} /> Postcard
            </button>
          )}
          <button className="icon-btn" onClick={ui.close} aria-label="Close the sky" data-testid="sky-close">
            <Icon name="x" />
          </button>
        </div>
      </header>

      {stars.length === 0 && (
        <div className="sky-empty">
          <strong>The sky is waiting</strong>
          <p>Finish a focus session and your first star appears here — and stays.</p>
        </div>
      )}

      {sel && (
        <div className="star-card" style={pinned ? undefined : { left: Math.min(pos.x + 16, window.innerWidth - 300), top: Math.min(pos.y + 16, window.innerHeight - 220) }} data-pinned={!!pinned}>
          <div className="kicker">{new Date(sel.r.startedAt).toLocaleString(undefined, { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })}</div>
          <strong>{fmtDuration(sel.r.focusMs)} of focus</strong>
          <span className="hint">
            {groups.find((g) => g.id === sel.group)?.name} · {sel.r.mode}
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

      {stars.length > 0 && (
        <nav className="sky-list" aria-label="Recent stars">
          <span className="hint">Recent</span>
          {stars.slice(-8).reverse().map((st) => (
            <button key={st.r.id} className={`chip${pinned === st ? ' on' : ''}`} onClick={() => setPinned(pinned === st ? null : st)}>
              <i style={{ background: st.color }} /> {new Date(st.r.endedAt).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })} · {fmtDuration(st.r.focusMs)}
            </button>
          ))}
        </nav>
      )}
    </div>
  );
}
