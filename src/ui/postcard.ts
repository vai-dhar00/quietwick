// Focus postcards: a small illustrated card drawn on a canvas and saved as a PNG.
// It carries totals only — never task names, notes or anything personal.

import { ENV_BY_ID } from '../core/catalog';
import type { EnvId } from '../core/types';
import { ui } from './common';

export interface PostcardData {
  title: string;
  big: string;
  lines: string[];
  date: Date;
  env: EnvId;
}

const SKY: Record<EnvId, [string, string, string]> = {
  library: ['#161a36', '#2c3460', '#55598a'],
  cabin: ['#2a2b5e', '#b9647c', '#f5b27c'],
  observatory: ['#0b0c22', '#1c1f4a', '#3f447e'],
};

export function drawPostcard(d: PostcardData): HTMLCanvasElement {
  const W = 1200;
  const H = 800;
  const cv = document.createElement('canvas');
  cv.width = W;
  cv.height = H;
  const c = cv.getContext('2d')!;
  const [a, b, lo] = SKY[d.env];
  const g = c.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, a);
  g.addColorStop(0.6, b);
  g.addColorStop(1, lo);
  c.fillStyle = g;
  c.fillRect(0, 0, W, H);

  // stars
  for (let i = 0; i < 140; i++) {
    const x = (i * 197.3) % W;
    const y = ((i * 89.7) % (H * 0.62)) + 10;
    c.fillStyle = `rgba(255,244,214,${0.25 + ((i * 7) % 10) / 16})`;
    c.beginPath();
    c.arc(x, y, 0.8 + ((i * 3) % 4) * 0.5, 0, Math.PI * 2);
    c.fill();
  }

  // ground silhouettes
  c.fillStyle = 'rgba(16,13,24,0.55)';
  c.beginPath();
  c.moveTo(0, H);
  const ridge = [560, 500, 540, 470, 520, 455, 530, 490, 560];
  ridge.forEach((y, i) => c.lineTo((i / (ridge.length - 1)) * W, y));
  c.lineTo(W, H);
  c.fill();
  c.fillStyle = '#15111d';
  c.fillRect(0, 610, W, 190);

  // a little house with a lit window
  c.fillStyle = '#231c30';
  c.fillRect(820, 470, 220, 150);
  c.beginPath();
  c.moveTo(800, 474);
  c.lineTo(930, 392);
  c.lineTo(1060, 474);
  c.fill();
  const glow = c.createRadialGradient(930, 540, 4, 930, 540, 190);
  glow.addColorStop(0, 'rgba(255,196,110,0.75)');
  glow.addColorStop(1, 'rgba(255,196,110,0)');
  c.fillStyle = glow;
  c.fillRect(730, 350, 400, 400);
  c.fillStyle = '#ffd08a';
  c.fillRect(895, 505, 70, 70);
  c.fillStyle = '#231c30';
  c.fillRect(928, 505, 4, 70);
  c.fillRect(895, 538, 70, 4);

  // candle mark
  c.fillStyle = '#f5a94e';
  c.beginPath();
  c.moveTo(96, 74);
  c.bezierCurveTo(116, 100, 122, 112, 112, 126);
  c.bezierCurveTo(104, 136, 88, 136, 80, 126);
  c.bezierCurveTo(70, 112, 78, 98, 96, 74);
  c.fill();
  c.fillStyle = '#f4e9d8';
  c.fillRect(82, 140, 28, 34);

  c.fillStyle = '#f4e9d8';
  c.font = '600 30px "Fraunces Variable", Georgia, serif';
  c.fillText('Quietwick', 128, 150);

  c.font = '500 34px "Nunito Variable", system-ui, sans-serif';
  c.fillStyle = 'rgba(244,233,216,0.82)';
  c.fillText(d.title, 84, 300);
  c.font = '600 150px "Fraunces Variable", Georgia, serif';
  c.fillStyle = '#fff3dd';
  c.fillText(d.big, 78, 440);
  c.font = '500 32px "Nunito Variable", system-ui, sans-serif';
  c.fillStyle = 'rgba(244,233,216,0.9)';
  d.lines.forEach((l, i) => c.fillText('· ' + l, 86, 500 + i * 46));

  c.font = '500 26px "Nunito Variable", system-ui, sans-serif';
  c.fillStyle = 'rgba(244,233,216,0.7)';
  c.fillText(`${ENV_BY_ID[d.env].name} · ${d.date.toLocaleDateString(undefined, { year: 'numeric', month: 'long', day: 'numeric' })}`, 84, 724);

  // postcard border
  c.strokeStyle = 'rgba(244,233,216,0.35)';
  c.lineWidth = 3;
  c.strokeRect(28, 28, W - 56, H - 56);
  return cv;
}

export function makePostcard(d: PostcardData) {
  try {
    const cv = drawPostcard(d);
    cv.toBlob((blob) => {
      if (!blob) return ui.toast('Could not create the postcard.', { tone: 'warn' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `quietwick-postcard-${d.date.toISOString().slice(0, 10)}.png`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 2000);
      ui.toast('Postcard saved to your downloads.', { tone: 'good', glyph: '🖼' });
    }, 'image/png');
  } catch {
    ui.toast('Could not create the postcard.', { tone: 'warn' });
  }
}
