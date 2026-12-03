// Live block processing while nodes build, catch up and maintain both state trees.
import { CLIENT, COL, HOSTS, NAME, avatar, clientOf, color, date, day, fmt, h, hatch, hover, ms, nearest, nodeLabel, num, s, scale, secHead, term, vline } from './kit.js';

const FILE = 'validating.json';
const DUAL = ['two trees', 'two trees + load'];
const range = (values) => `${fmt.n(Math.min(...values))}–${fmt.n(Math.max(...values))}`;

export default async function (root, ctx) {
  const [data, methods] = await Promise.all([ctx.data(FILE), ctx.data('methods.json')]);
  const dev = ctx.dev;
  const clients = [...new Set(dev.nodes.map((node) => node.client))];
  const hosts = HOSTS.filter((host) => data.grid[host]);
  const source = (view) => `<span class="lbl">source</span><br>${FILE} · ${view}`;
  const tip = (title, lines, view) => `<b>${title}</b><br>${lines.join('<br>')}<br>${source(view)}`;
  const snum = (text, view, attrs) => hover(s('a', { class: 'num', href: new URL(FILE, ctx.base).href, target: '_blank', rel: 'noopener' },
    s('text', attrs, text)), source(view));
  const sw = (col) => h('span', { class: 'sw', style: `background:${col}` });
  const n = (value, view = 'c0_states · blocks_node') => num(value, FILE, view);
  const samples = (state) => hosts.map((host) => data.grid[host][state]).filter(Boolean);
  const normal = samples(DUAL[0]), stress = samples(DUAL[1]);

  root.append(h('style', {}, `
    #validating .val-sub { margin: 28px 0 12px; font-size: 1.125rem; font-weight: 500; color: var(--ink) }
    #validating .val-note { margin: 10px 0 16px; font-size: 1rem; color: var(--ink2); line-height: 1.65 }
    #validating .val-panels { display: grid; grid-template-columns: repeat(2,minmax(0,1fr)); gap: 14px }
    #validating .val-panel { min-width: 0; padding: 12px }
    #validating .val-panel-head { display: flex; align-items: center; flex-wrap: wrap; gap: 8px 14px; margin-bottom: 6px }
    #validating .val-panel .legend { gap: 10px; font-size: .875rem }
    #validating .val-panel svg { width: 100%; display: block }
    #validating .val-panel svg text { font-size: 10px }
    #validating .legend { font-size: .875rem }
    @media (max-width: 760px) { #validating .val-panels { grid-template-columns: 1fr } }
  `));
  root.append(secHead('Block processing', [
    'Nodes kept processing live blocks while building the PBT, catching it up and then maintaining both state trees. ',
    'Once caught up, each new block updated both the existing Merkle-Patricia tree and the binary tree until the fork. ',
    'The chart follows live block processing during these two migration phases, namely, PBT conversion and dual tree processing.',
  ]));

  root.append(h('h3', { class: 'val-sub' }, 'Live block processing through conversion and two-tree operation'));

  const groups = hosts.map((host) => ({ host, rows: [
    ...data.conversion.filter((run) => run.host === host).map((run) => ({ ...run,
      label: run.method === 'self' ? 'Self-conv.' : 'Import', conversion: true })),
    ...DUAL.filter((state) => data.grid[host][state]).map((state, index) => ({ ...data.grid[host][state],
      label: index ? 'XEN stress' : 'mainnet load', stress: Boolean(index) })),
  ] }));
  const W = 1120, L = 260, R = 900, T = 44;
  let bottom = T;
  groups.forEach((group) => { group.y = bottom; bottom += group.rows.length * 21 + 18; });
  const B = bottom;
  const max = Math.ceil(Math.max(...groups.flatMap((group) => group.rows.map((row) => row.p95_ms))) / 100) * 100;
  const xs = scale(0, max, L, R);
  const dualSvg = s('svg', { viewBox: `0 0 ${W} ${B + 28}`, style: 'width:100%;display:block', role: 'img',
    'aria-label': 'Median and 95th-percentile live block-processing times during import, self-conversion and two-tree operation for each node' });
  dualSvg.append(s('defs', {}, ...clients.map((client) => hatch(`processing-xen-${client}`, CLIENT[client]))));
  dualSvg.append(s('text', { x: L, y: 14, fill: COL.muted, 'font-size': 14, text: 'processing time for blocks larger than 50M gas · milliseconds' }),
    s('text', { x: R + 18, y: 14, fill: COL.muted, 'font-size': 14, text: 'median / 95th pct.' }));
  for (let value = 0; value <= max; value += 100) {
    dualSvg.append(s('line', { x1: xs(value), x2: xs(value), y1: T - 15, y2: B - 8, stroke: COL.line, 'stroke-dasharray': '2 4' }),
      s('text', { x: xs(value), y: B + 14, fill: COL.muted, 'font-size': 14, 'text-anchor': 'middle', text: String(value) }));
  }
  groups.forEach(({ host, rows, y }) => {
    nodeLabel(dualSvg, 0, y + 18, host, 13);
    const cap = dev.nodes.find((node) => node.host === host).cap_gib;
    dualSvg.append(hover(s('a', { class: 'num', href: new URL('devnet.json', ctx.base).href, target: '_blank', rel: 'noopener',
      'aria-label': `${host}: ${cap} GiB execution-client memory limit` },
      s('text', { x: 26, y: y + 35, fill: COL.muted, 'font-size': 10, text: `${cap} GiB` })),
      `${host} · ${cap} GiB execution-client memory limit<br>Source: devnet.json · hosts`));
    rows.forEach((row, index) => {
      const cy = y + index * 21, col = color(host);
      const label = `${host} · ${row.conversion ? `live processing during ${row.method === 'self' ? 'self-conversion' : 'import'}` : row.stress ? 'two trees under XEN stress' : 'two trees before XEN'}`;
      const view = row.conversion ? 'a1_runs · blocks_node' : 'c0_states · blocks_node';
      dualSvg.append(s('text', { x: 145, y: cy + 11, fill: COL.ink2, 'font-size': 12, text: row.label }));
      const html = tip(label, [`${ms(row.ms_per_block)} median per block`, `${ms(row.p95_ms)} at the 95th percentile`,
        `${ms(row.p99_ms)} at the 99th percentile`, `${fmt.n(row.n)} sampled blocks using at least 50 Mgas`], view);
      const bar = s('g', { tabindex: 0, role: 'img', 'aria-label': `${label}: median ${row.ms_per_block} ms, 95th percentile ${row.p95_ms} ms` },
        s('title', {}, `${label}: median ${row.ms_per_block} ms; 95th percentile ${row.p95_ms} ms; ${row.n} blocks`),
        s('line', { x1: xs(row.ms_per_block), x2: xs(row.p95_ms), y1: cy + 6, y2: cy + 6, stroke: col, 'stroke-width': 2 }),
        s('line', { x1: xs(row.p95_ms), x2: xs(row.p95_ms), y1: cy + 2, y2: cy + 10, stroke: col, 'stroke-width': 2 }),
        s('rect', { x: L, y: cy, width: xs(row.ms_per_block) - L, height: 12, fill: row.conversion ? 'none' : row.stress ? col : `url(#processing-xen-${clientOf(host)})`, stroke: row.conversion ? col : null, 'stroke-width': row.conversion ? 1.5 : null, rx: 2 }),
        s('rect', { x: L, y: cy - 2, width: xs(row.p95_ms) - L, height: 16, fill: 'transparent' }));
      dualSvg.append(hover(bar, html), snum(`${row.ms_per_block} / ${row.p95_ms} ms`, view, { x: R + 18, y: cy + 11, fill: col, 'font-size': 14 }));
    });
  });
  root.append(h('div', { class: 'scroll' }, h('div', {}, dualSvg)));

  const live = methods.live_operation.runs;
  const continued = live.filter((run) => run.build_valid_blocks > 0 && run.replay_valid_blocks > 0);
  const takeaway = (id, title, ...body) => h('article', { class: 'overview-phase', 'aria-labelledby': id },
    h('h3', { id }, title), h('p', {}, ...body));
  root.append(h('div', { class: 'overview-phases', 'aria-label': 'Block-processing takeaways' },
    takeaway('processing-live', 'Migration ran alongside live blocks',
      'All ', num(String(continued.length), 'methods.json', 'blocks_node · a1_runs'),
      ' completed migration runs recorded successful live block processing during both tree building and catch-up. Per-run medians were ',
      n(`${range(data.conversion.map((run) => run.ms_per_block))} ms`, 'a1_runs · blocks_node'), '. ',
      'Processing continued through the migration phases, though individual nodes also had outages. ',
      h('a', { href: '#network' }, 'Network incidents'), ' covers those interruptions and recovery.'),
    takeaway('processing-dual', 'Two trees, sub-second processing',
      'Per-node median processing times were ', n(`${range(normal.map((row) => row.ms_per_block))} ms`),
      ' under mainnet load and ', n(`${range(stress.map((row) => row.ms_per_block))} ms`),
      ' under XEN stress load. Even the highest per-node 95th percentile across those phases was ',
      n(`${fmt.n(Math.max(...normal.concat(stress).map((row) => row.p95_ms)))} ms`),
      '. Maintaining both trees remained practical under the workloads tested.')));

  const hourly = Object.fromEntries(hosts.map((host) => [host, data.hourly[host].filter(([t]) => t < dev.fork.t)]));
  // Static hourly medians: independent client y scales, common UTC x scale, and no interpolation across long gaps.
  const timeseries = h('details', { class: 'report-details' },
    h('summary', {}, 'Explore median block processing times per hour'),
    h('p', { class: 'val-note' }, 'Each point is one node’s median processing time for an hour, up to the fork. Shaded periods show tree building and catch-up; afterward nodes maintain both trees. Each client has its own vertical scale. Gaps mean missing samples, not zero processing time.'),
    h('div', { class: 'legend' }, h('span', {}, sw('rgba(226,230,226,.2)'), 'migration + catch-up'),
      h('span', {}, sw(COL.amber), term('xen', 'XEN load')), h('span', {}, sw(COL.red), term('fork', 'fork'))));
  const panels = h('div', { class: 'val-panels' });
  for (const client of clients) {
    const members = hosts.filter((host) => clientOf(host) === client);
    const W = 520, H = 230, L = 44, R = 506, T = 25, B = 200;
    const max = Math.max(...members.flatMap((host) => hourly[host].map((p) => p[1])));
    const xs = scale(dev.window.t0, dev.fork.t, L, R), ys = scale(0, max, B, T);
    const shade = (i) => i ? `color-mix(in srgb,${CLIENT[client]} ${100 - i * 28}%,white)` : CLIENT[client];
    const svg = s('svg', { viewBox: `0 0 ${W} ${H}`, role: 'img', 'aria-label': `${NAME[client]} hourly median newPayload milliseconds on full blocks`, style: 'cursor:crosshair' });
    members.forEach((host, i) => {
      for (const [a, b] of data.migrating_spans[host] ?? []) {
        svg.append(hover(s('rect', { x: xs(a), y: T, width: xs(b) - xs(a), height: B - T, fill: shade(i), opacity: 0.09 }),
          tip(`${host} · migration + catch-up`, [`${date(a)} → ${date(b)} UTC`], 'a1_runs')));
      }
    });
    for (const v of [0, max / 2, max]) {
      svg.append(s('line', { x1: L, x2: R, y1: ys(v), y2: ys(v), stroke: COL.line }),
        snum(fmt.n(v, 0), 'blocks_node', { x: L - 7, y: ys(v) + 3, fill: COL.muted, 'text-anchor': 'end' }));
    }
    for (let t = (Math.floor(dev.window.t0 / 86400) + 1) * 86400; t <= dev.fork.t; t += 86400) {
      svg.append(s('line', { x1: xs(t), x2: xs(t), y1: T, y2: B, stroke: COL.line, 'stroke-dasharray': '2 4' }));
      if (new Date(t * 1000).getUTCDate() % 2 === 0) svg.append(snum(day(t), 'blocks_node', { x: xs(t), y: B + 17, fill: COL.muted, 'text-anchor': 'middle' }));
    }
    svg.append(s('text', { x: L - 7, y: T - 12, fill: COL.muted, 'text-anchor': 'end', text: 'ms' }));
    members.forEach((host, i) => {
      const rows = hourly[host];
      const path = rows.map(([t, value], j) => `${!j || t - rows[j - 1][0] > 3600 ? 'M' : 'L'}${xs(t).toFixed(2)},${ys(value).toFixed(2)}`).join(' ');
      svg.append(s('path', { d: path, fill: 'none', stroke: shade(i), 'stroke-width': 1.5, 'stroke-linejoin': 'round', 'pointer-events': 'none' }));
      for (const row of rows) {
        svg.append(s('circle', { cx: xs(row[0]), cy: ys(row[1]), r: 1.3, fill: shade(i), 'pointer-events': 'none' }));
      }
    });
    vline(svg, xs(dev.xen_t), T, B, COL.amber, 'XEN');
    vline(svg, xs(dev.fork.t), T, B, COL.red);
    svg.append(s('text', { x: R - 4, y: T - 8, fill: COL.red, 'text-anchor': 'end', text: 'fork' }));
    const ring = s('circle', { r: 4, fill: COL.bg, stroke: COL.ink, 'stroke-width': 1.5, style: 'display:none;pointer-events:none' });
    svg.append(ring);
    hover(svg, (e) => {
      const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(svg.getScreenCTM().inverse());
      let best, distance = Infinity;
      for (const host of members) {
        const rows = hourly[host], at = nearest(rows, xs.inv(p.x));
        for (const j of new Set([Math.max(0, at - 1), at])) {
          const row = rows[j], x = xs(row[0]), y = ys(row[1]);
          const d = (p.x - x) ** 2 + (p.y - y) ** 2;
          if (d < distance) { distance = d; best = { host, row, x, y }; }
        }
      }
      ring.setAttribute('cx', best.x); ring.setAttribute('cy', best.y); ring.style.display = '';
      return tip(best.host, [`${date(best.row[0])} UTC`, `${ms(best.row[1])} hourly median`, `${fmt.n(best.row[2])} full blocks`], 'blocks_node');
    });
    svg.addEventListener('pointerleave', () => { ring.style.display = 'none'; });
    panels.append(h('div', { class: 'panel val-panel' },
      h('div', { class: 'val-panel-head' }, avatar(client, 18), h('b', { style: `color:${CLIENT[client]}` }, NAME[client]),
        h('span', { class: 'legend' }, ...members.map((host, i) => h('span', {}, sw(shade(i)), host)))), svg));
  }
  timeseries.append(panels);
  root.append(timeseries);
}
