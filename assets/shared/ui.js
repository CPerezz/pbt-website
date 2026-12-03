// Shared UI kit for the site: DOM/SVG builders, scales, formatting, data loading, visibility, and tooltips.
export const CLIENT = { geth: '#6CB8EA', besu: '#E69F00', nethermind: '#1FC08F', erigon: '#B57BFF' };
export const COL = {
  bg: '#0A0D14', ink: '#E2E6E2', ink2: '#B9C2B9', muted: '#8F9A8F', line: 'rgba(226,230,226,.16)', green: '#33FF33',
  blue: '#6CB8EA', amber: '#E69F00', mint: '#1FC08F', orange: '#FF9F43', red: '#F0504A', lilac: '#B57BFF', verm: '#D55E00',
};

// h('div', {class: 'x', onclick: fn, text: 'hi'}, ...children) / s('rect', {...}) for SVG. null/false children are skipped.
export const h = (tag, attrs, ...kids) => build(document.createElement(tag), attrs, kids);
export const s = (tag, attrs, ...kids) => build(document.createElementNS('http://www.w3.org/2000/svg', tag), attrs, kids);
function build(el, attrs, kids) {
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v == null || v === false) continue;
    if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2), v);
    else if (k === 'text') el.textContent = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  for (const c of kids.flat(Infinity)) if (c != null && c !== false) el.append(c instanceof Node ? c : String(c));
  return el;
}

// Client mark (pbt-devnet monitor's one-colour silhouettes, clients.svg) in the client's colour.
// Inline in HTML, or nested inside an SVG chart by passing {x, y}.
const MARKS = new URL('clients.svg', import.meta.url).href;
export const avatar = (id, size = 18, attrs = {}) =>
  s('svg', { width: size, height: size, color: CLIENT[id], class: 'avatar', 'aria-hidden': 'true', ...attrs },
    s('use', { href: `${MARKS}#${id}`, width: '100%', height: '100%' }));
// Linear scale: f(x) maps domain → range, f.inv maps back.
export function scale(d0, d1, r0, r1) {
  const f = (x) => r0 + ((x - d0) / (d1 - d0)) * (r1 - r0);
  f.inv = (y) => d0 + ((y - r0) / (r1 - r0)) * (d1 - d0);
  return f;
}

const nf = (d) => new Intl.NumberFormat('en-US', { minimumFractionDigits: d, maximumFractionDigits: d });
const p2 = (n) => String(n).padStart(2, '0');
export const fmt = {
  n: (v, d = 0) => nf(d).format(v),
  dur(sec) {
    sec = Math.round(sec);
    const h = Math.floor(sec / 3600), m = Math.floor((sec % 3600) / 60), x = sec % 60;
    return h ? `${h}h ${p2(m)}m ${p2(x)}s` : m ? `${m}m ${p2(x)}s` : `${x}s`;
  },
  short: (hex, a = 8, b = 4) => `${hex.slice(0, a + 2)}…${hex.slice(-b)}`,
};

// Cache JSON requests so sections can share one response.
const cache = new Map();
export const getJSON = (url) => {
  if (!cache.has(url)) cache.set(url, fetch(url).then((r) => {
    if (!r.ok) throw new Error(`${r.status} ${url}`);
    return r.json();
  }));
  return cache.get(url);
};

export function onVisible(el, fn, threshold = 0.3) {
  const io = new IntersectionObserver((es) => { if (es.some((e) => e.isIntersecting)) { io.disconnect(); fn(); } }, { threshold });
  io.observe(el);
}
export const reveal = (root = document) =>
  root.querySelectorAll('.reveal:not(.in)').forEach((el) => onVisible(el, () => el.classList.add('in'), 0.15));

// One floating tooltip for the page. hover(el, html | (event) => html).
const tipEl = h('div', { class: 'tip', role: 'tooltip' });
document.body.append(tipEl);
export const tip = {
  show(html, ev) { tipEl.innerHTML = html; tipEl.classList.add('on'); tip.move(ev); },
  move(ev) {
    const x = Math.max(8, Math.min(ev.clientX + 14, innerWidth - tipEl.offsetWidth - 8));
    const y = ev.clientY + 18 + tipEl.offsetHeight > innerHeight ? ev.clientY - tipEl.offsetHeight - 10 : ev.clientY + 18;
    tipEl.style.left = `${x}px`; tipEl.style.top = `${y}px`;
  },
  hide() { tipEl.classList.remove('on'); },
};
export function hover(el, html) {
  el.addEventListener('pointerenter', (e) => tip.show(typeof html === 'function' ? html(e) : html, e));
  el.addEventListener('pointermove', (e) => { if (typeof html === 'function') tipEl.innerHTML = html(e); tip.move(e); });
  el.addEventListener('pointerleave', tip.hide);
  return el;
}
