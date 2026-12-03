// Network availability, finality gaps and recorded node incidents.
import {
  COL, HOSTS, avatar, clientNames, clientOf, color, date, day, dur, fmt, h, hover, num, pct, s, scale, secHead,
} from './kit.js';
import { tip } from '../../assets/shared/ui.js';

const KIND = {
  oom_kill: ['Process killed for memory use', COL.red],
  jvm_heap_oom: ['Java heap exhausted', COL.orange],
  segv: ['Segmentation fault', COL.lilac],
  replay_stall: ['Replay stalled', COL.amber],
  shadow_stopped: ['Shadow processing stopped', COL.muted],
  crash_restart: ['Restart without a clean stop', COL.muted],
};
const cellColor = (v) => (v >= 0.9 ? COL.green : v >= 0.5 ? COL.amber : COL.red);

export default async function (root, ctx) {
  const net = await ctx.data('network.json');
  const file = 'network.json';
  const { totals, ledger, fixes, valid_share: shares } = net;
  const hourly = net.hourly.map((row) => ({
    ...row, missed_share: row.slots > 0 && row.missed != null ? row.missed / row.slots : null,
  }));
  const n = (value, view = 'h1_network_hourly') => num(value, file, view);
  const section = (title, description = []) => {
    const article = h('article', { class: 'net-metric' },
      h('h3', {}, title), description.length ? h('p', { class: 'reading' }, ...description) : null);
    root.append(article);
    return article;
  };

  root.append(secHead('Network incidents', [
    'Nodes crashed, ran out of memory and stalled during the rehearsal. ',
    'The charts track node availability and missed slots. ',
    'The table below groups recorded node incidents, followed by client updates.',
  ]));
  root.append(
    h('p', { class: 'reading' },
      'The early drop was largely Erigon: invalid blocks, database crashes and a stopped binary-tree builder. ',
      'Recovery required new builds, restored node data and offline tree reconstruction.'),
    h('p', { class: 'reading' },
      'Nethermind and Besu also hit memory limits during catch-up. Updates improved memory budgeting and replay, ',
      'while Geth’s profiler leak was fixed in ', '#78', '.'),
    h('p', { class: 'reading' },
      'After the 29 October fork, all three Geth nodes ran out of memory and hit restart problems; both Erigon nodes later stalled on a commitment error. ',
      'Geth-1/3 recovered that day with ', '#79',
      ', while Geth-2 needed replay fixes and returned the next day. Erigon recovered with build ',
      h('code', {}, 'd3ce394b'), '; further Geth fixes followed on 30 October.'));

  const timeline = section('Network health through the rehearsal');
  const panels = h('div', { class: 'net-panels' });
  timeline.append(panels);
  const t0 = hourly[0].t, t1 = hourly[hourly.length - 1].t + 3600;
  const W = 560, H = 260, L = 56, R = 536, TOP = 42, B = 220;
  const xs = scale(t0, t1, L, R), hourW = (R - L) / hourly.length;
  function chart(title, description, key, max, format, col, bars = false) {
    const ys = scale(0, max, B, TOP);
    const svg = s('svg', { viewBox: `0 0 ${W} ${H}`, role: 'img', 'aria-label': `${title}. ${description}` },
      s('title', {}, title), s('desc', {}, description));
    for (let i = 0; i <= 3; i++) {
      const v = max * i / 3;
      svg.append(s('line', { x1: L, x2: R, y1: ys(v), y2: ys(v), stroke: COL.line }),
        s('text', { x: L - 8, y: ys(v) + 4, 'text-anchor': 'end', fill: COL.muted, text: format(v) }));
    }
    for (let t = (Math.floor(t0 / 86400) + 1) * 86400; t < t1; t += 86400) {
      svg.append(s('line', { x1: xs(t), x2: xs(t), y1: TOP, y2: B, stroke: COL.line, 'stroke-dasharray': '2 5' }),
        s('text', { x: xs(t), y: B + 24, 'text-anchor': 'middle', fill: COL.muted, text: `${new Date(t * 1000).getUTCDate()}` }));
    }
    svg.append(s('text', { x: L, y: B + 24, fill: COL.muted, text: 'Oct' }));
    for (const gap of net.pauses) svg.append(s('rect', { x: xs(gap.from), y: TOP, width: Math.max(2, xs(gap.to) - xs(gap.from)), height: B - TOP, fill: COL.red, opacity: .12 }));
    for (const [t, label, c] of [[ctx.XEN, 'XEN load', COL.amber], [ctx.FORK, 'Fork', COL.red]]) {
      svg.append(s('line', { x1: xs(t), x2: xs(t), y1: TOP, y2: B, stroke: c, 'stroke-dasharray': '5 5' }),
        s('text', { x: xs(t) - 4, y: TOP - 14, 'text-anchor': 'end', fill: c, text: label }));
    }
    let d = '', previous = null;
    for (const row of hourly) {
      const value = row[key];
      if (value == null) { previous = null; continue; }
      const x = xs(row.t), y = ys(value);
      if (bars) svg.append(s('rect', { x, y, width: Math.max(.8, hourW - .3), height: B - y, fill: col }));
      else {
        const connected = previous != null && row.t - previous <= 3600;
        d += connected ? ` H ${x} V ${y}` : ` M ${x} ${y}`;
        d += ` H ${xs(row.t + 3600)}`;
        previous = row.t;
      }
    }
    if (!bars) svg.append(s('path', { d, fill: 'none', stroke: col, 'stroke-width': 1.7 }));
    for (const row of hourly) svg.append(hover(s('rect', { x: xs(row.t), y: TOP, width: hourW, height: B - TOP, fill: 'transparent', style: 'cursor:help' }),
      `<b>${date(row.t)} UTC</b><br>${title}: ${row[key] == null ? 'no observation' : format(row[key])}`));
    panels.append(h('div', { class: 'net-panel' }, h('h4', {}, title), h('p', { class: 'net-caption' }, description), h('div', { class: 'scroll net-chart' }, h('div', {}, svg))));
  }
  chart('Nodes validating', 'Hourly count out of nine nodes. Read the per-node response shares below for more detail.',
    'validating', 9, (v) => String(Math.round(v)), COL.ink2);
  chart('Missed slots', 'Percentage of recorded slots in each hour with no observed block. Across the rehearsal, ' + fmt.n(totals.missed / totals.slots * 100, 1) + '% of slots were missed.',
    'missed_share', 1, (v) => `${fmt.n(v * 100, 1)}%`, COL.muted, true);

  const availability = section('Block acceptance by node');
  availability.classList.add('net-availability');
  availability.append(h('p', { class: 'net-caption' },
    'Hourly share of sampled blocks each node accepted on its first response. Green means at least 90%, amber 50–90% and red below 50%; blanks indicate missing observations.'));
  const HW = 1120, HX0 = 150, HX1 = 1090, HT = 42, RH = 22, HB = HT + HOSTS.length * RH;
  const hx = scale(t0, t1, HX0, HX1), hw = (HX1 - HX0) / hourly.length;
  const heat = s('svg', { viewBox: `0 0 ${HW} ${HB + 36}`, role: 'img', 'aria-label': 'Hourly VALID response share for each of the nine nodes' });
  for (const [t, label, col] of [[ctx.XEN, 'XEN load', COL.amber], [ctx.FORK, 'Fork', COL.red]]) {
    heat.append(s('line', { x1: hx(t), x2: hx(t), y1: HT - 6, y2: HB, stroke: col, 'stroke-dasharray': '5 5' }),
      s('text', { x: hx(t) - 5, y: HT - 14, 'text-anchor': 'end', fill: col, text: label }));
  }
  for (let t = (Math.floor(t0 / 86400) + 1) * 86400; t < t1; t += 86400) heat.append(
    s('text', { x: hx(t), y: HB + 24, 'text-anchor': 'middle', fill: COL.muted, text: `${new Date(t * 1000).getUTCDate()} Oct` }));
  HOSTS.forEach((host, i) => {
    const y = HT + i * RH;
    heat.append(s('text', { x: 0, y: y + 16, fill: color(host), text: host }));
    for (const [t, v] of shares[host] ?? []) {
      if (v == null) continue;
      heat.append(hover(s('rect', { x: hx(t), y: y + 1, width: Math.max(hw - .5, 1), height: RH - 2, fill: cellColor(v) }),
        `<b>${host} · ${date(t)} UTC</b><br>First response VALID for ${pct(v)} of sampled blocks`));
    }
  });
  availability.append(h('div', { class: 'scroll net-heatmap' }, h('div', {}, heat)));

  const failures = section('Node incidents and recovery');
  // Group recorded signals without treating them as independent outages.
  const recRange = (list) => {
    const rec = list.map((e) => e.recovery_s).filter((v) => v != null);
    if (!rec.length) return '\u2014';
    const lo = Math.min(...rec), hi = Math.max(...rec);
    return lo === hi ? dur(lo) : `${dur(lo)}\u2013${dur(hi)}`;
  };
  const classRows = Object.keys(KIND).map((kind) => {
    const events = ledger.filter((e) => e.kind === kind);
    if (!events.length) return null;
    const byHost = new Map();
    for (const e of events) { if (!byHost.has(e.host)) byHost.set(e.host, []); byHost.get(e.host).push(e); }
    const nodes = HOSTS.filter((host) => byHost.has(host));
    return { kind, nodes, byHost, events };
  }).filter(Boolean);

  const escape = (value) => String(value).replace(/[&<>"']/g, (c) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  })[c]);
  const incidentLink = (host, kind, events) => {
    const sorted = [...events].sort((a, b) => a.t - b.t);
    const days = new Map();
    for (const event of sorted) {
      const key = day(event.t);
      if (!days.has(key)) days.set(key, []);
      days.get(key).push(event);
    }
    const lines = [...days.values()].map((list) => {
      const first = date(list[0].t), last = date(list.at(-1).t);
      const when = first === last ? first : `${first}–${last.slice(6)}`;
      return `${when} · ${list.length} record${list.length === 1 ? '' : 's'} · next VALID: ${recRange(list)}`;
    });
    const builds = [...new Set(sorted.map((e) => /\(([^)]+)\)$/.exec(e.note ?? '')?.[1]).filter((v) => v && v !== 'nan'))];
    if (builds.length) lines.push(`Builds: ${builds.join(', ')}`);
    const note = sorted.at(-1).note;
    if (note && kind !== 'crash_restart') lines.push(`Latest note: ${note.length > 200 ? `${note.slice(0, 200)}…` : note}`);
    const title = `${host} · ${KIND[kind][0]} (UTC)`;
    const html = `<b>${escape(title)}</b><br>${lines.map(escape).join('<br>')}<br>Open network.json for full records.`;
    const link = hover(h('a', {
      class: 'net-incident-link', href: new URL(file, ctx.base).href,
      target: '_blank', rel: 'noopener', style: `color:${color(host)}`,
      'aria-label': `${title}. ${lines.join('. ')}. Open full records.`,
    }, `${host} ×${events.length}`), html);
    link.addEventListener('focus', () => {
      const rect = link.getBoundingClientRect();
      tip.show(html, { clientX: rect.left, clientY: rect.bottom });
    });
    link.addEventListener('blur', tip.hide);
    link.addEventListener('keydown', (event) => { if (event.key === 'Escape') tip.hide(); });
    return link;
  };

  failures.append(h('table', { class: 'ledger net-classes' },
    h('thead', {}, h('tr', {}, h('th', {}, 'Recorded event'), h('th', {}, 'Nodes · event counts'), h('th', {}, 'Total records'), h('th', {}, 'Time to next VALID'))),
    h('tbody', {}, ...classRows.map(({ kind, nodes, byHost, events }) => {
      const [kLabel, kCol] = KIND[kind];
      return h('tr', {},
        h('td', {}, h('span', { class: 'dot', style: `background:${kCol}` }), ' ', kLabel),
        h('td', {}, nodes.map((host, i) => [i ? ', ' : '', incidentLink(host, kind, byHost.get(host))])),
        h('td', {}, String(events.length)),
        h('td', {}, recRange(events)));
    }))));

  const updates = section('Client updates during the rehearsal', [
    'Operators restarted nodes and deployed client updates during recovery. The entries below record those builds and their deployment times in UTC.',
  ]);
  updates.append(h('div', { class: 'net-fixes' }, ...fixes.map((f) => h('div', { class: 'net-fix' },
    h('span', {}, date(f.t)), '\u00b7', avatar(clientOf(f.host), 13), h('b', { style: `color:${color(f.host)}` }, f.host), '\u00b7',
    f.url && clientOf(f.host) !== 'geth' ? h('a', { class: 'chip', href: f.url, target: '_blank', rel: 'noopener' }, clientNames(f.label)) : h('span', {}, clientNames(f.label))))));

  const rejected = net.rejected_payloads;
  failures.append(h('p', { class: 'reading' },
    'Early in the rehearsal, nodes also returned ', n(fmt.n(rejected.responses), 'execution_engine_new_payload'),
    ' rejected payload responses across ', n(String(rejected.heights), 'execution_engine_new_payload'),
    ' block heights because of state-root validation errors. These are separate from the sampled PBT-root comparisons reported above.'));

}
