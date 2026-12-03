// CPU and memory timelines, peak disk growth and post-fork reclamation.
import { COL, HOSTS, NAME, clientOf, color, fmt, h, num, pct, s, scale, secHead } from './kit.js';

const FILE = 'cost.json';

export default async function (root, ctx) {
  const [cost, fork] = await Promise.all([ctx.data(FILE), ctx.data('fork.json')]);
  const hosts = HOSTS.filter((host) => cost.machines[host]);
  const n = (value, view = 'resources · c0_states') => num(value, FILE, view);
  const section = (id, title, description) => {
    const article = h('article', { class: 'cost-metric', 'aria-labelledby': id },
      h('h3', { id }, title), h('p', { class: 'reading' }, ...description));
    root.append(article);
    return article;
  };
  root.append(secHead('Resource use', [
    'Nodes used CPU, memory and disk space to build the PBT and maintain both state trees while processing live blocks. ',
    'The charts track CPU and memory through the rehearsal, compare the extra disk space needed during migration and show how much space clients reclaimed after the fork. ',
    'Tables below the line charts show median and p95 usage during PBT conversion and dual tree processing.',
  ]));

  const { T0, T1, XEN, FORK } = ctx;
  const series = cost.timeseries.hosts;
  root.append(h('p', { class: 'reading' },
    'After the memory fixes, nodes maintained both trees with CPU capacity to spare. Completed migrations also fit within the EIP-7870 attester reference’s disk capacity. ',
    'Memory remained the main constraint: some execution containers ran close to their limits, and whether the whole node fits within the reference memory budget depends on the client and its configuration.'));
  const active = new Set(hosts);
  const label = (host) => `${NAME[clientOf(host)]} ${host.split('-')[1]}`;
  const dash = (host) => ['', '7 4', '2 4'][Number(host.split('-')[1]) - 1];
  const updates = [];
  const controls = h('div', { class: 'cost-controls' });
  const buttons = hosts.map((host) => {
    const key = s('svg', { width: 28, height: 10, 'aria-hidden': 'true' },
      s('line', { x1: 0, x2: 28, y1: 5, y2: 5, stroke: color(host), 'stroke-width': 2, 'stroke-dasharray': dash(host) }));
    const button = h('button', { type: 'button', class: 'cost-node-toggle', 'aria-pressed': 'true' }, key, label(host));
    button.addEventListener('click', () => {
      active.has(host) ? active.delete(host) : active.add(host);
      buttons.forEach(([name, el]) => el.setAttribute('aria-pressed', String(active.has(name))));
      updates.forEach((update) => update());
    });
    return [host, button];
  });
  const all = h('button', { type: 'button', class: 'cost-node-toggle' }, 'Show all nodes');
  all.addEventListener('click', () => {
    hosts.forEach((host) => active.add(host));
    buttons.forEach(([, el]) => el.setAttribute('aria-pressed', 'true'));
    updates.forEach((update) => update());
  });
  controls.append(h('p', { class: 'cost-caption' }, 'Compare nodes · click a name to hide or show its line. Solid, dashed and dotted lines distinguish nodes within a client.'),
    h('div', { class: 'cost-node-controls' }, ...buttons.map(([, el]) => el), all));
  root.append(controls);

  // CPU and memory share a UTC scale and break paths at missing buckets.
  function lineChart(article, metric, max, unit, format) {
    const W = 1120, H = 340, L = 72, R = 1090, TOP = 36, B = 292;
    const xs = scale(T0, T1, L, R), ys = scale(0, max, B, TOP);
    const title = ['CPU usage', 'Memory usage', 'Disk usage'][metric - 1];
    const svg = s('svg', { viewBox: `0 0 ${W} ${H}`, role: 'img', 'aria-label': `${title} through time for the selected nodes; ${unit}` });
    svg.append(s('title', {}, `${title} · 22–30 October 2026`),
      s('desc', {}, 'Ten-minute measurements. Line gaps indicate missing samples. Tables below show median and p95 usage per node and phase.'));
    for (let i = 0; i <= 4; i++) {
      const value = max * i / 4;
      svg.append(s('line', { x1: L, x2: R, y1: ys(value), y2: ys(value), stroke: COL.line }),
        s('text', { x: L - 12, y: ys(value) + 5, 'text-anchor': 'end', fill: COL.muted, text: metric === 2 ? `${Math.round(value * 100)}%` : fmt.n(value, metric === 3 ? 1 : 0) }));
    }
    svg.append(s('text', { x: L, y: 17, fill: COL.ink2, text: unit }));
    for (let t = (Math.floor(T0 / 86400) + 1) * 86400; t <= T1; t += 86400) {
      svg.append(s('line', { x1: xs(t), x2: xs(t), y1: TOP, y2: B, stroke: COL.line, 'stroke-dasharray': '2 5' }),
        s('text', { x: xs(t), y: B + 26, 'text-anchor': 'middle', fill: COL.muted, text: `${new Date(t * 1000).getUTCDate()} Oct` }));
    }
    for (const [t, text, col] of [[XEN, 'XEN stress starts', COL.amber], [FORK, 'Fork', COL.red]]) {
      svg.append(s('line', { x1: xs(t), x2: xs(t), y1: TOP, y2: B, stroke: col, 'stroke-dasharray': '5 5' }),
        s('text', { x: xs(t) - 6, y: TOP - 12, 'text-anchor': 'end', fill: col, text }));
    }
    hosts.forEach((host) => {
      const rows = series[host];
      let d = '', last = null;
      for (const row of rows) {
        if (row[0] < T0 || row[0] > T1 || row[metric] == null) { last = null; continue; }
        d += `${last && row[0] - last[0] <= 600 ? 'L' : 'M'}${xs(row[0]).toFixed(2)},${ys(row[metric]).toFixed(2)} `;
        last = row;
      }
      const path = s('path', { d, fill: 'none', stroke: color(host), 'stroke-width': 1.7, 'stroke-dasharray': dash(host), 'stroke-linejoin': 'round' });
      svg.append(path);
      updates.push(() => { path.style.display = active.has(host) ? '' : 'none'; });
    });
    const summaries = h('div', { class: 'cost-phase-stats' });
    for (const [phase, heading] of [['conversion', 'PBT conversion'], ['dual', 'Dual tree processing']]) {
      const rows = hosts.map((host) => {
        const stats = cost.phase_stats[host]?.[phase]?.[metric === 1 ? 'cpu' : 'memory'];
        const cell = (key) => h('td', {}, stats?.samples && stats[key] != null
          ? n(format(stats[key]), 'resources · phase_stats · raw samples')
          : h('span', { class: 'muted' }, '—'));
        const row = h('tr', {}, h('th', { scope: 'row', style: `color:${color(host)}` }, label(host)), cell('median'), cell('p95'));
        updates.push(() => { row.hidden = !active.has(host); });
        return row;
      });
      summaries.append(h('div', { class: 'cost-phase-panel' },
        h('h4', {}, heading), h('p', { class: 'cost-caption' }, phase === 'conversion'
          ? 'Building and catch-up during completed runs. Erigon has no conversion run.'
          : 'Maintaining both trees before the fork, including mainnet and XEN load.'),
        h('table', { class: 'ledger cost-stats-table' },
          h('caption', {}, `${heading} · ${unit}`),
          h('thead', {}, h('tr', {}, ...['Node', 'Median', 'p95'].map((text) => h('th', { scope: 'col' }, text)))),
          h('tbody', {}, ...rows))));
    }
    article.append(h('div', { class: 'scroll cost-line-chart' }, h('div', {}, svg)), summaries);

  }

  const cpu = section('resource-cpu', 'CPU usage', [
    'Average busy CPU cores in each 10-minute interval, including execution and consensus work. ',
    'Follow the peaks during conversion and catch-up, then compare ongoing operation before and after the fork.',
  ]);
  const cpuMax = Math.max(ctx.dev.hosts.vcpu, ...Object.values(series).flatMap((rows) => rows.map((row) => row[1] ?? 0)));
  lineChart(cpu, 1, Math.ceil(cpuMax / 4) * 4, 'busy cores', (v) => `${fmt.n(v, 1)} cores`);

  const memory = section('resource-memory', 'Memory usage', [
    'Peak resident anonymous memory in each 10-minute interval, as a percentage of the execution container’s current limit. ',
    'Higher lines mean less memory headroom.',
  ]);
  lineChart(memory, 2, 1, '% of memory limit', pct);
  memory.append(h('p', { class: 'cost-caption' },
    'Limits began at 16 or 32 GiB. Geth restarted with 64 GiB after the fork, so its percentage drops when the limit increases.'));

  const runs = cost.disk.runs;
  const disk = section('resource-disk', 'Disk usage', [
    'Extra database space at the peak of each completed import or conversion, compared with its size immediately before that run. ',
    'The shaded segment shows the pre-run baseline; the full-colour segment shows the extra space at peak. Together they show total peak size. Labels show the increase in GiB and percent.',
  ]);
  const diskMax = Math.ceil(Math.max(...runs.map((run) => run.before_datadir_gib + run.peak_growth_gib)) / 100) * 100;
  disk.append(h('div', { class: 'cost-disk-legend' },
    h('span', {}, h('i', { class: 'cost-disk-key-baseline' }), 'Baseline before the run'),
    h('span', {}, h('i', { class: 'cost-disk-key-growth' }), 'Added at peak · client colour')));
  disk.append(h('div', { class: 'cost-disk-axis', 'aria-hidden': 'true' },
    ...[0, diskMax / 2, diskMax].map((value) => h('span', {}, `${fmt.n(value)} GiB`))));
  const diskRows = h('div', { class: 'cost-disk-bars', role: 'list', 'aria-label': 'Peak database increase above the pre-run baseline' });
  for (const run of runs) {
    const [host, method] = run.run_id.split('/');
    const methodLabel = method === 'self' ? 'Self-conversion' : 'Snapshot import';
    const value = `+${fmt.n(run.peak_growth_gib, 1)} GiB`;
    const percent = `+${fmt.n(run.peak_growth_fraction * 100, 1)}%`;
    const row = h('div', { class: 'cost-disk-row', role: 'listitem',
      'aria-label': `${label(host)}, ${methodLabel}: peak increase ${value} (${percent}), baseline ${fmt.n(run.before_datadir_gib, 1)} GiB, peak ${fmt.n(run.peak_datadir_gib, 1)} GiB` },
      h('div', { class: 'cost-disk-run' }, h('span', { style: `color:${color(host)}` }, label(host)), h('span', {}, methodLabel)),
      h('span', { class: 'cost-disk-track', 'aria-hidden': 'true' },
        h('span', { class: 'cost-disk-before', style: `width:${run.before_datadir_gib / diskMax * 100}%;background:${color(host)}` }),
        h('span', { class: 'cost-disk-added', style: `width:${run.peak_growth_gib / diskMax * 100}%;background:${color(host)}` })),
      h('div', { class: 'cost-disk-value' }, n(value, 'c1_run_resources'), n(percent, 'c1_run_resources')),
      h('p', { class: 'cost-disk-baseline' }, 'Baseline ', n(`${fmt.n(run.before_datadir_gib, 1)} GiB`, 'c1_run_resources'),
        ' · peak ', n(`${fmt.n(run.peak_datadir_gib, 1)} GiB`, 'c1_run_resources')));
    diskRows.append(row);
    updates.push(() => { row.hidden = !active.has(host); });
  }
  disk.append(diskRows);
  const reclamationRows = hosts.map((host) => {
    const retained = host.startsWith('nethermind-') || host.startsWith('erigon-');
    const row = h('tr', {},
      h('th', { scope: 'row', style: `color:${color(host)}` }, label(host)),
      h('td', {}, num(`${fmt.n(fork.after[host].disk_released_gib)} GiB`, 'fork.json', 'n1_fork')),
      h('td', {}, retained ? 'Kept the old tree’s bytes' : 'Reclaimed disk space'));
    updates.push(() => { row.hidden = !active.has(host); });
    return row;
  });
  disk.append(h('div', { class: 'cost-phase-stats' },
    h('div', { class: 'cost-phase-panel cost-reclamation' }, h('h4', {}, 'After the fork · disk reclamation'),
      h('p', { class: 'cost-caption' }, 'Once the fork finalized, clients could retire the old MPT. Released space is the decrease from the datadir size before disposal to its minimum afterwards; retiring a tree does not always reclaim its bytes.'),
      h('table', { class: 'ledger cost-stats-table' },
        h('caption', {}, 'Disk space released after the fork'),
        h('thead', {}, h('tr', {}, ...['Node', 'Released', 'Cleanup'].map((text) => h('th', { scope: 'col' }, text)))),
        h('tbody', {}, ...reclamationRows)))));

  updates.forEach((update) => update());

}
