/** Anime-styled gull artwork: rounded silhouette, luminous eyes, soft cel-shaded wings. */
export type GullExpression = { blink?: number; headTilt?: number; gaze?: number; happy?: number };
export type GullPose = GullExpression & { lift: number; fold: number; feet: number };
type Point = [number, number];
const up: Point[] = [[104,106],[115,94],[115,76],[133,54],[149,36],[170,21],[192,12],[184,33],[169,49],[181,41],[170,61],[151,77],[159,72],[136,100],[111,115],[102,115]];
const down: Point[] = [[104,106],[117,115],[130,135],[142,146],[158,154],[179,165],[191,179],[173,174],[155,163],[171,178],[150,171],[133,155],[143,168],[119,144],[108,116],[101,113]];
const folded: Point[] = [[101,106],[112,101],[126,104],[137,112],[143,117],[150,122],[155,128],[147,129],[139,126],[146,131],[136,130],[123,125],[116,123],[108,117],[103,112],[99,110]];
export const clamp01 = (n: number) => Math.min(1, Math.max(0, n));
export const smooth = (n: number) => { const t = clamp01(n); return t * t * (3 - 2 * t); };
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export function gullWing(lift: number, fold: number) {
  return up.map((p, index): Point => {
    const q = down[index]; const f = folded[index];
    return [lerp(lerp(q[0], p[0], clamp01(lift)), f[0], smooth(fold)), lerp(lerp(q[1], p[1], clamp01(lift)), f[1], smooth(fold))];
  });
}
const point = (p: Point) => p.map((v) => v.toFixed(2)).join(' ');
export function wingPath(p: Point[]) {
  return `M${point(p[0])} C${point(p[1])} ${point(p[2])} ${point(p[3])} C${point(p[4])} ${point(p[5])} ${point(p[6])} L${point(p[7])} ${point(p[8])} ${point(p[9])} ${point(p[10])} ${point(p[11])} C${point(p[12])} ${point(p[13])} ${point(p[14])} Q${point(p[15])} ${point(p[0])}Z`;
}
export function wingTip(p: Point[]) {
  const a: Point = [lerp(p[4][0], p[5][0], .38), lerp(p[4][1], p[5][1], .38)];
  const b: Point = [lerp(p[11][0], p[10][0], .7), lerp(p[11][1], p[10][1], .7)];
  return `M${point(a)} Q${point(p[5])} ${point(p[6])} L${point(p[7])} ${point(p[8])} ${point(p[9])} ${point(p[10])} ${point(b)} Q${point(p[4])} ${point(a)}Z`;
}
export function gullMarkup(id: string, perched = false) {
  const p = gullWing(perched ? .5 : 1, perched ? 1 : 0);
  return `<svg viewBox="0 0 210 190" fill="none" xmlns="http://www.w3.org/2000/svg" focusable="false">
  <defs>
    <linearGradient id="${id}-body" x1="70" y1="77" x2="122" y2="139" gradientUnits="userSpaceOnUse"><stop stop-color="#fffaff"/><stop offset=".45" stop-color="#f1ecff"/><stop offset="1" stop-color="#b9c3ff"/></linearGradient>
    <linearGradient id="${id}-wing" x1="104" y1="80" x2="180" y2="107" gradientUnits="userSpaceOnUse"><stop stop-color="#eaf7ff"/><stop offset=".42" stop-color="#bcd6ff"/><stop offset="1" stop-color="#777ed1"/></linearGradient>
    <linearGradient id="${id}-far" x1="104" y1="90" x2="170" y2="28" gradientUnits="userSpaceOnUse"><stop stop-color="#7781c9"/><stop offset="1" stop-color="#d4e4ff"/></linearGradient>
    <linearGradient id="${id}-eye" x1="64" y1="82" x2="72" y2="92" gradientUnits="userSpaceOnUse"><stop stop-color="#fff"/><stop offset=".5" stop-color="#8ef3ff"/><stop offset="1" stop-color="#cc8aff"/></linearGradient>
  </defs>
  <g data-gull-far transform="translate(194 22) scale(-.84 .8)" opacity="${perched ? .06 : 1}"><path data-gull-wing-far d="${wingPath(p)}" fill="url(#${id}-far)" stroke="#7f8e9b" stroke-opacity=".2" stroke-width=".65"/><path data-gull-tip-far d="${wingTip(p)}" fill="#37434e"/></g>
  <g data-gull-feet stroke="#e9a9ff" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><path d="M103 125 101 142 96 145 106 145M115 126 116 142 111 146 121 145"/><path d="m99 143-5 2m20-1-5 2" stroke="#ffd5ff" stroke-width="1.1"/></g>
  <path d="m124 111 32 1-7 7 11 4-17 3-23-8Z" fill="#fff4bf" stroke="#ff9fca" stroke-width=".8"/><path d="m142 116 11-2m-13 6 13 3m-17-2 7 3" stroke="#ffca9e" stroke-width="1.1" stroke-linecap="round"/>
  <path d="M69 94C64 103 70 117 86 124c18 9 39 7 53-6 4-4-1-9-13-12l-23-5C91 98 88 87 78 87c-4 0-7 3-9 7Z" fill="url(#${id}-body)" stroke="#aab7ee" stroke-opacity=".72" stroke-width=".8"/>
  <path d="M77 111c12 12 30 17 47 7" stroke="#8e93d8" stroke-opacity=".42" stroke-width="2" stroke-linecap="round"/>
  <path d="M83 103c4-7 11-9 17-5" stroke="#fff" stroke-opacity=".72" stroke-width="2.2" stroke-linecap="round"/>
  <g data-gull-head><path d="M60 95c-4-11 2-23 13-23 14 0 19 13 15 25l-6 10-15-2Z" fill="url(#${id}-body)" stroke="#aab7ee" stroke-width=".8"/><path d="m63 89-20 6 20 5 7-5Z" fill="#ffd86f" stroke="#ffb68b" stroke-width=".8"/><path d="m62 96 3 1-1 3-3-1Z" fill="#ff8dba"/><g data-gull-eye-group><ellipse cx="68.5" cy="86.5" rx="3.35" ry="3.9" fill="url(#${id}-eye)" stroke="#5e64c8" stroke-width=".8" data-gull-eye/><g data-gull-pupil><ellipse cx="68.3" cy="86.6" rx="1.5" ry="2.5" fill="#5751a1"/><ellipse cx="69" cy="85.4" rx="1.05" ry="1.3" fill="#fff"/></g></g><ellipse data-gull-cheek cx="76" cy="95" rx="4.2" ry="2.2" fill="#f1a5db" opacity="0"/><path d="M65 79q4-3 8 0" stroke="#8c72da" stroke-width="1" stroke-linecap="round"/></g>
  <path data-gull-wing-near d="${wingPath(p)}" fill="url(#${id}-wing)" stroke="#9caab5" stroke-width=".65" stroke-opacity=".7"/>
  <path data-gull-tip-near d="${wingTip(p)}" fill="#5a58bb"/>
  <path data-gull-feathers d="" stroke="#6670c8" stroke-opacity=".55" stroke-width="1" stroke-linecap="round"/>
  <path data-gull-fold-detail d="M110 109q14 1 32 14m-25-10 21 10m-15-8 12 7" stroke="#676bc3" stroke-opacity=".65" stroke-width=".95" stroke-linecap="round" opacity="${perched ? 1 : 0}"/>
  </svg>`;
}
const partCache = new WeakMap<SVGElement, Map<string, Element | null>>();
const setPart = (svg: SVGElement, name: string, key: string, value: string) => {
  let parts = partCache.get(svg);
  if (!parts) { parts = new Map(); partCache.set(svg, parts); }
  if (!parts.has(name)) parts.set(name, svg.querySelector(name));
  parts.get(name)?.setAttribute(key, value);
};
export function expressGull(svg: SVGElement, expression: GullExpression = {}) {
  const blink = Math.max(.06, clamp01(expression.blink ?? 1));
  setPart(svg, '[data-gull-eye-group]', 'transform', 'translate(0 ' + 86.5 * (1 - blink) + ') scale(1 ' + blink + ')');
  setPart(svg, '[data-gull-head]', 'transform', 'rotate(' + Math.max(-26, Math.min(26, expression.headTilt ?? 0)) + ' 79 101)');
  setPart(svg, '[data-gull-pupil]', 'transform', 'translate(' + Math.max(-1.1, Math.min(1.1, expression.gaze ?? 0)) + ' 0)');
  setPart(svg, '[data-gull-cheek]', 'opacity', String(clamp01(expression.happy ?? 0) * .68));
}
export function poseGull(svg: SVGElement, pose: GullPose) {
  const fold = clamp01(pose.fold);
  const p = gullWing(pose.lift, fold);
  const far = gullWing(pose.lift * .92 + .04, fold);
  const set = (name: string, key: string, value: string) => setPart(svg, name, key, value);
  set('[data-gull-wing-near]', 'd', wingPath(p)); set('[data-gull-tip-near]', 'd', wingTip(p));
  set('[data-gull-wing-far]', 'd', wingPath(far)); set('[data-gull-tip-far]', 'd', wingTip(far));
  set('[data-gull-far]', 'opacity', String(1 - smooth(fold) * .94));
  const featherLines = [7, 8, 10, 11].map((i) => `M${point(p[i])} Q${point(p[4])} ${point([lerp(106, p[3][0], .6), lerp(107, p[3][1], .6)])}`).join(' ');
  set('[data-gull-feathers]', 'd', featherLines); set('[data-gull-feathers]', 'opacity', String(1 - fold * .85));
  set('[data-gull-fold-detail]', 'opacity', String(smooth(fold)));
  set('[data-gull-feet]', 'transform', `translate(0 ${125 * (1 - pose.feet)}) scale(1 ${Math.max(.03, pose.feet)})`);
  set('[data-gull-feet]', 'opacity', String(Math.max(.12, pose.feet)));
  expressGull(svg, pose);
}
