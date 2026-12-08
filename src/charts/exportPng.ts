import { readToken } from '../theme/readToken';
import { downloadBlob, MIME } from '../util/download';
import { CHART_FONT, CHART_TOKENS } from './colors';
import { inlineSvgStyles } from './inlineSvgStyles';

/*
 * Screenshot of the chart stack: every <canvas> (bulk lines) and every <svg> inside the
 * element marked `data-chart-root`, composited in DOM order at 2x on the panel colour.
 */

const SCALE = 2;

function svgImage(svg: SVGSVGElement, tokens: Record<string, string>): Promise<HTMLImageElement> {
  const markup = inlineSvgStyles(new XMLSerializer().serializeToString(svg), tokens, CHART_FONT);
  const url = URL.createObjectURL(new Blob([markup], { type: 'image/svg+xml;charset=utf-8' }));
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('PNG export failed'));
    };
    img.src = url;
  });
}

export async function screenshotCharts(fileName: string): Promise<void> {
  const root = document.querySelector<HTMLElement>('[data-chart-root]');
  if (!root) throw new Error('No charts');
  const box = root.getBoundingClientRect();
  const tokens: Record<string, string> = {};
  for (const name of CHART_TOKENS) tokens[name] = readToken(name);
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(box.width * SCALE));
  canvas.height = Math.max(1, Math.round(box.height * SCALE));
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('PNG export failed');
  ctx.scale(SCALE, SCALE);
  ctx.fillStyle = readToken('--panel');
  ctx.fillRect(0, 0, box.width, box.height);
  for (const el of Array.from(
    root.querySelectorAll<HTMLCanvasElement | SVGSVGElement>('canvas, svg[data-export]'),
  )) {
    const r = el.getBoundingClientRect();
    if (r.width === 0 || r.height === 0) continue;
    const source = el instanceof HTMLCanvasElement ? el : await svgImage(el, tokens);
    ctx.drawImage(source, r.left - box.left, r.top - box.top, r.width, r.height);
  }
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
  if (!blob) throw new Error('PNG export failed');
  downloadBlob(fileName, new Blob([blob], { type: MIME.png }));
}
