// A small grid navigator. Rooms are a handful of rectangles, so a coarse grid
// with A* and line-of-sight smoothing is all the avatar, the companion and the
// residents need. Pure numbers: no rendering, fully testable.

export interface P {
  x: number;
  z: number;
}

export interface Rect {
  x0: number;
  z0: number;
  x1: number;
  z1: number;
}

export interface NavSpec {
  /** Walkable floor, as overlapping rectangles. */
  areas: Rect[];
  /** Furniture footprints. */
  blocks: Rect[];
}

const inRect = (r: Rect, x: number, z: number, pad = 0) => x >= r.x0 - pad && x <= r.x1 + pad && z >= r.z0 - pad && z <= r.z1 + pad;

export class NavGrid {
  readonly cell: number;
  private x0: number;
  private z0: number;
  private w: number;
  private h: number;
  private ok: Uint8Array;

  constructor(spec: NavSpec, cell = 0.25, pad = 0.3) {
    this.cell = cell;
    this.x0 = Math.min(...spec.areas.map((a) => a.x0));
    this.z0 = Math.min(...spec.areas.map((a) => a.z0));
    const x1 = Math.max(...spec.areas.map((a) => a.x1));
    const z1 = Math.max(...spec.areas.map((a) => a.z1));
    this.w = Math.max(1, Math.round((x1 - this.x0) / cell) + 1);
    this.h = Math.max(1, Math.round((z1 - this.z0) / cell) + 1);
    this.ok = new Uint8Array(this.w * this.h);
    for (let j = 0; j < this.h; j++) {
      for (let i = 0; i < this.w; i++) {
        const x = this.x0 + i * cell;
        const z = this.z0 + j * cell;
        const open = spec.areas.some((a) => inRect(a, x, z, 1e-6)) && !spec.blocks.some((b) => inRect(b, x, z, pad));
        this.ok[j * this.w + i] = open ? 1 : 0;
      }
    }
  }

  private ix(x: number) {
    return Math.round((x - this.x0) / this.cell);
  }
  private iz(z: number) {
    return Math.round((z - this.z0) / this.cell);
  }
  private open(i: number, j: number) {
    return i >= 0 && j >= 0 && i < this.w && j < this.h && this.ok[j * this.w + i] === 1;
  }
  private pt(i: number, j: number): P {
    return { x: this.x0 + i * this.cell, z: this.z0 + j * this.cell };
  }

  walkable(x: number, z: number): boolean {
    return this.open(this.ix(x), this.iz(z));
  }

  /** The closest standable point to (x, z). */
  nearest(x: number, z: number): P {
    const ci = this.ix(x);
    const cj = this.iz(z);
    if (this.open(ci, cj)) return { x, z };
    let best: P | null = null;
    let bd = Infinity;
    for (let r = 1; r < Math.max(this.w, this.h) && !best; r++) {
      for (let j = cj - r; j <= cj + r; j++) {
        for (let i = ci - r; i <= ci + r; i++) {
          if (Math.max(Math.abs(i - ci), Math.abs(j - cj)) !== r || !this.open(i, j)) continue;
          const p = this.pt(i, j);
          const d = (p.x - x) ** 2 + (p.z - z) ** 2;
          if (d < bd) {
            bd = d;
            best = p;
          }
        }
      }
    }
    return best ?? { x, z };
  }

  /** True when a straight walk from a to b stays on open floor. */
  clear(a: P, b: P): boolean {
    const d = Math.hypot(b.x - a.x, b.z - a.z);
    const n = Math.max(1, Math.ceil(d / (this.cell * 0.5)));
    for (let k = 0; k <= n; k++) {
      const t = k / n;
      if (!this.walkable(a.x + (b.x - a.x) * t, a.z + (b.z - a.z) * t)) return false;
    }
    return true;
  }

  /** Waypoints from `from` to `to` (excluding the start), or null when there is no way. */
  path(from: P, to: P): P[] | null {
    const a = this.nearest(from.x, from.z);
    const b = this.nearest(to.x, to.z);
    const si = this.ix(a.x);
    const sj = this.iz(a.z);
    const ti = this.ix(b.x);
    const tj = this.iz(b.z);
    if (si === ti && sj === tj) return [b];
    const N = this.w * this.h;
    const g = new Float32Array(N).fill(Infinity);
    const f = new Float32Array(N).fill(Infinity);
    const came = new Int32Array(N).fill(-1);
    const closed = new Uint8Array(N);
    const openSet: number[] = [];
    const hfn = (i: number, j: number) => Math.hypot(i - ti, j - tj);
    const s = sj * this.w + si;
    g[s] = 0;
    f[s] = hfn(si, sj);
    openSet.push(s);
    const goal = tj * this.w + ti;
    let found = false;
    while (openSet.length) {
      let bi = 0;
      for (let k = 1; k < openSet.length; k++) if (f[openSet[k]] < f[openSet[bi]]) bi = k;
      const cur = openSet.splice(bi, 1)[0];
      if (cur === goal) {
        found = true;
        break;
      }
      if (closed[cur]) continue;
      closed[cur] = 1;
      const ci = cur % this.w;
      const cj = (cur - ci) / this.w;
      for (let dj = -1; dj <= 1; dj++) {
        for (let di = -1; di <= 1; di++) {
          if (!di && !dj) continue;
          const ni = ci + di;
          const nj = cj + dj;
          if (!this.open(ni, nj)) continue;
          // no squeezing diagonally between two blocked cells
          if (di && dj && (!this.open(ci + di, cj) || !this.open(ci, cj + dj))) continue;
          const n = nj * this.w + ni;
          if (closed[n]) continue;
          const ng = g[cur] + (di && dj ? 1.4142 : 1);
          if (ng < g[n]) {
            g[n] = ng;
            f[n] = ng + hfn(ni, nj);
            came[n] = cur;
            openSet.push(n);
          }
        }
      }
    }
    if (!found) return null;
    const cells: P[] = [];
    for (let c = goal; c !== -1 && c !== s; c = came[c]) {
      const i = c % this.w;
      cells.push(this.pt(i, (c - i) / this.w));
    }
    cells.reverse();
    cells[cells.length - 1] = b;
    // String-pull: keep only the corners that are needed.
    const out: P[] = [];
    let anchor = a;
    let k = 0;
    while (k < cells.length) {
      let far = k;
      for (let m = cells.length - 1; m > k; m--) {
        if (this.clear(anchor, cells[m])) {
          far = m;
          break;
        }
      }
      out.push(cells[far]);
      anchor = cells[far];
      k = far + 1;
    }
    return out;
  }
}

export function pathLength(from: P, pts: P[]): number {
  let d = 0;
  let a = from;
  for (const p of pts) {
    d += Math.hypot(p.x - a.x, p.z - a.z);
    a = p;
  }
  return d;
}
