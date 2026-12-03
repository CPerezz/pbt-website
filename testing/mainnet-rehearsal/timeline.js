// Static overview of each node's migration, incidents and fork activation.
import { COL, clientNames, color, date, dayTicks, dur, h, hatch, hover, nodeLabel, num, s, scale, secHead, term, vline } from './kit.js';

const W = 1120, X0 = 150, X1 = 1110, TOP = 26, RH = 50;
const KIND = {
  oom_kill: ['OOM kill', COL.red], jvm_heap_oom: ['JVM heap exhausted', COL.orange], segv: ['SIGSEGV', COL.lilac],
  replay_stall: ['replay stalled', COL.amber], crash_loop: ['crash loop', COL.muted],
};

export default async function (root, ctx) {
  const tl = await ctx.data('timeline.json');
  const t1 = tl.t1, xs = scale(tl.t0, t1, X0, X1);
  const H = TOP + RH * tl.lanes.length + 30;
  const sw = (col, cls = '') => h('span', { class: `sw ${cls}`, style: `background:${col}` });

  root.append(secHead('Overview',
    ['From 22 to 30 October 2026, the nodes built and caught up their binary trees, maintained both state trees under increasing load, then switched the chain’s state commitment at the scheduled fork. The timeline follows each node through that sequence and the recovery work that followed. All times are UTC.'],
    h('span', { class: 'legend' }, h('span', {}, sw(COL.ink2), 'building the tree'), h('span', {}, sw('repeating-linear-gradient(45deg,rgba(226,230,226,.25),rgba(226,230,226,.25) 2px,rgba(226,230,226,.8) 2px,rgba(226,230,226,.8) 3px)'), 'catching up'),
      h('span', {}, sw(COL.ink2, 'thin'), 'two trees'), h('span', {}, sw(COL.green, 'thin'), 'binary-tree operation'), h('span', {}, sw(COL.red), 'reduced validation'))));

  const svg = s('svg', { viewBox: `0 0 ${W} ${H}`, style: 'width:100%;display:block;overflow:visible' });
  svg.append(s('defs', null, hatch('tl-hatch', COL.ink2)));
  dayTicks(svg, xs, tl.t0, t1, TOP - 6, TOP + RH * tl.lanes.length);
  vline(svg, xs(tl.xen_t), TOP - 12, TOP + RH * tl.lanes.length, COL.amber, 'XEN load');
  vline(svg, xs(tl.fork_t), TOP - 12, TOP + RH * tl.lanes.length, COL.red, 'fork');

  const tip = (title, lines) => `<b>${title}</b><br>${lines.filter(Boolean).join('<br>')}`;
  tl.lanes.forEach((l, i) => {
    const y = TOP + i * RH, col = color(l.host), mid = y + RH / 2;
    nodeLabel(svg, 0, mid + 4, l.host);
    svg.append(s('text', { x: 118, y: mid + 4, 'font-size': 10, fill: COL.muted, text: `${l.cap_gib}G` }));
    svg.append(s('line', { x1: X0, x2: X1, y1: mid, y2: mid, stroke: COL.line }));

    // Hours of reduced validation: a red strip along the bottom of the lane.
    for (const hr of l.down_hours) {
      svg.append(hover(s('rect', { x: xs(hr), y: y + RH - 9, width: Math.max(xs(Math.min(hr + 3600, t1)) - xs(hr), 1), height: 5, fill: COL.red, opacity: 0.6 }),
        tip('reduced validation', [`${date(hr)}–${date(hr + 3600).slice(6)} UTC`, 'Confirmed fewer than half the network’s blocks as valid during this hour.'])));
    }
    // Runs: valid = solid build + hatched replay + label; failed / superseded = an outlined attempt.
    const valid = l.runs.filter((r) => r.status === 'valid').sort((a, b) => a.start - b.start);
    for (const r of l.runs) {
      const a = r.start, b = r.complete ?? r.synced ?? r.start, c = r.synced ?? b;
      const name = r.method === 'self' ? 'self-conversion' : 'snapshot import';
      if (r.status !== 'valid') {
        svg.append(hover(s('rect', { x: xs(a), y: mid - 8, width: Math.max(xs(b) - xs(a), 2), height: 16, fill: 'none', stroke: col, 'stroke-dasharray': '2 2', opacity: 0.7 }),
          tip(`${name} · ${r.status} attempt`, [`started ${date(a)}`, r.complete ? `stopped ${date(r.complete)}` : null, 'not counted: superseded by a later run'])));
        continue;
      }
      svg.append(hover(s('rect', { x: xs(a), y: mid - 10, width: Math.max(xs(b) - xs(a), 2), height: 20, fill: col, rx: 2 }),
        tip(`${name} · build`, [`${date(a)} → ${date(b)}`, `<b>${dur(b - a)}</b> to ${r.verified_before_fork ? 'an independently checked tree' : 'a built tree; independent check 2 absent'}`])));
      svg.append(hover(s('rect', { x: xs(b), y: mid - 7, width: Math.max(xs(c) - xs(b), 1), height: 14, fill: 'url(#tl-hatch)', stroke: col, 'stroke-width': 0.6 }),
        tip(`${name} · replay`, [`${date(b)} → ${date(c)}`, `<b>${dur(c - b)}</b> replaying to the head`, `at the head <b>${dur(r.t_total_s ?? c - a)}</b> after the start${r.completion_basis === 'inferred' ? ' · completion inferred from resource activity' : ''}`])));
      const nxt = Math.min(...valid.filter((o) => o.start > c).map((o) => o.start), tl.fork_t);
      svg.append(hover(s('rect', { x: xs(c), y: mid - 1.5, width: Math.max(xs(nxt) - xs(c), 0), height: 3, fill: col, opacity: 0.55 }),
        tip('two trees', [`${date(c)} → ${date(nxt)}`, 'maintaining the MPT and the binary tree on every block'])));
      svg.append(s('text', { x: xs(c) + 5, y: mid - 5, 'font-size': 9.5, fill: COL.ink, text: `${r.method === 'self' ? 'self' : 'import'} ${dur(r.t_total_s ?? c - a)}` }));
    }
    if (l.dual_from) {
      svg.append(hover(s('rect', { x: xs(l.dual_from), y: mid - 1.5, width: xs(tl.fork_t) - xs(l.dual_from), height: 3, fill: col, opacity: 0.55 }),
        tip('dual commitment', [`from ${date(l.dual_from)}`, 'Erigon keeps a binary commitment next to its hexary one by design'])));
      svg.append(s('text', { x: xs(l.dual_from) + 5, y: mid - 5, 'font-size': 9.5, fill: COL.muted, text: 'two trees (hex + bin)' }));
    }
    const binaryFrom = ctx.dev.fork.window_close_t;
    svg.append(hover(s('rect', { x: xs(tl.fork_t), y: mid - 1.5, width: xs(binaryFrom) - xs(tl.fork_t), height: 3, fill: col, opacity: 0.55 }),
      tip('transition window', ['Both trees remain available until the fork is finalized'])));
    svg.append(hover(s('rect', { x: xs(binaryFrom), y: mid - 1.5, width: xs(t1) - xs(binaryFrom), height: 3, fill: COL.green, opacity: 0.8 }),
      tip('binary-tree operation', [`from finalization, ${date(binaryFrom)}`, 'Red strips show periods of reduced validation; disposal and disk reclaim differ by client.'])));
    // Builds and failures.
    for (const b of l.builds ?? []) {
      svg.append(hover(s('path', { d: `M${xs(b.t)} ${mid - 24} l4 7 h-8 z`, fill: COL.muted, opacity: 0.9 }), tip('new build', [date(b.t), `<code>${b.sha}</code>${b.label ? ` · ${clientNames(b.label)}` : ''}`])));
    }
    for (const e of l.events ?? []) {
      const [label, kcol] = KIND[e.kind] ?? [e.kind, COL.muted];
      const el = e.kind === 'crash_loop'
        ? s('rect', { x: xs(e.t) - 1, y: mid - 24, width: 2, height: 8, fill: kcol })
        : s('circle', { cx: xs(e.t), cy: mid - 20, r: 3.2, fill: kcol, stroke: COL.bg, 'stroke-width': 1 });
      svg.append(hover(el, tip(label, [`${date(e.t)} UTC`, e.recovered_t ? `answering VALID again after <b>${dur(e.recovered_t - e.t)}</b>` : null, e.note])));
    }
  });
  root.append(h('div', { class: 'scroll' }, h('div', {}, svg)));

  root.append(h('details', { class: 'report-details reading timeline-guide' },
    h('summary', {}, 'How to read the timeline'),
    h('p', {}, 'Each row follows one node. Read from left to right to see what it was doing over time.'),
    h('ul', {},
      h('li', {}, h('b', {}, 'Solid bars: '), 'the node is building its binary tree.'),
      h('li', {}, h('b', {}, 'Striped bars: '), 'the node is applying blocks to bring its new tree up to date with the chain.'),
      h('li', {}, h('b', {}, 'Thin coloured lines: '), 'the node is keeping both the old and new trees up to date, ready for the fork.'),
      h('li', {}, h('b', {}, 'Green lines: '), 'the fork has finalized and the chain now uses the binary tree.'),
      h('li', {}, h('b', {}, 'Dashed outlines: '), 'earlier migration attempts, replaced by later runs.'),
      h('li', {}, h('b', {}, 'Red strips: '), 'hours when a node failed to keep up with most of the network’s blocks.')),
    h('p', {}, 'Small markers above each row show client updates and incidents. Hover over a bar or marker for details.')));

  // Summarize the sequence here; measurements and incident totals live in their dedicated sections.
  const phase = (id, when, title, body, href, link) => h('article', { class: 'overview-phase', 'aria-labelledby': id },
    h('p', { class: 'overview-date' }, when),
    h('h3', { id }, title),
    h('p', {}, ...body),
    h('a', { class: 'result-more', href }, link));
  const completed = tl.lanes.flatMap((lane) => lane.runs.filter((run) => run.status === 'valid'));
  const selfReruns = tl.lanes.filter((lane) => lane.runs.some((run) => run.status === 'valid' && run.method === 'import')
    && lane.runs.some((run) => run.status === 'valid' && run.method === 'self'));
  root.append(h('div', { class: 'overview-phases', 'aria-label': 'Key phases of the rehearsal' },
    phase('overview-build', '22–25 October', 'Build the tree and reach the head', [
      'Geth finished its first migrations on 22 October; Nethermind and Besu finished theirs by 23 October. Nodes built from snapshots or their own state, then caught up; snapshot imports replayed an IO-heavy block history. The two Erigon nodes maintained dual commitments from 25 October.',
    ], '#methods', 'Compare migration methods'),
    phase('overview-stress', '26–28 October', 'Maintain both trees under stress', [
      'The workload moved from normal mainnet-like traffic to ', term('xen', 'XEN stress load'), ' on 26 October. ',
      selfReruns.map((lane) => lane.host).join(' and '), ' repeated migration by self-conversion on 27 October, bringing the total to ',
      num(String(completed.length), 'timeline.json', 'a1_runs'), ' completed runs. Once caught up, nodes updated both trees for each block until the fork.',
    ], '#validating', 'Explore block processing'),
    phase('overview-activation', '29 October · 09:00 UTC', 'Switch the chain to the binary tree', [
      'All nine nodes accepted the fork block. The transition window closed after ',
      num(`${ctx.dev.fork.window_close_min} minutes`, 'devnet.json', 'network_events'),
      ', when the fork finalized. The binary tree became the active state commitment; cleanup of the old MPT differed by client.',
    ], '#resource-disk', 'See disk reclamation'),
    phase('overview-recovery', '29–30 October', 'Recover and continue after the fork', [
      'Post-fork outages affected Geth and Erigon nodes, with a finality stall later on 29 October. Restarts and client updates followed. Accepting the fork was one milestone; keeping nodes validating afterward exposed further recovery work.',
    ], '#network', 'Review incidents and recovery')));
}
