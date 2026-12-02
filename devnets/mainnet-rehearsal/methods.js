// Completed migrations: phase durations and the snapshot-age model.
import { CLIENT, COL, NAME, avatar, dur, fmt, h, hatch, hover, nodeLabel, num, s, scale, secHead, term } from './kit.js';

const FILE = 'methods.json', CLIENTS = ['geth', 'nethermind', 'besu'];
const W = 1120, AX = { fill: COL.muted, 'font-size': 10 };
const scroll = (svg) => h('div', { class: 'scroll' }, h('div', {}, svg));
const elapsed = (sec) => new Date(sec * 1000).toISOString().slice(11, 19);

export default async function (root, ctx) {
  const data = await ctx.data(FILE), runs16 = data.runs.filter((r) => r.cap_gib === 16);
  const n = (text, view = 'a1_runs', attrs = {}) => num(text, FILE, view, attrs);
  // SVG equivalent of num(): keep the chart labels linked, too.
  const sn = (text, view, attrs) => hover(s('a', { class: 'num', href: ctx.base + FILE, target: '_blank', rel: 'noopener' },
    s('text', attrs, text)), `<span class="lbl">source</span><br><b>${FILE}</b><br>${view} ↗`);
  const sw = (bg) => h('span', { class: 'sw', style: `background:${bg}` });

  root.append(h('style', {}, `
    #methods .methods-controls { align-items: center; justify-content: space-between; gap: 10px; margin-bottom: 10px }
    #methods .methods-client { display: flex; align-items: center; gap: 8px; font-size: 12px; font-weight: 600 }
    #methods .methods-model { margin-top: 24px }
    #methods .methods-model p { margin: 6px 0 12px; font-size: 1rem; color: var(--ink2); max-width: var(--report-text-width) }
    #methods .methods-readout { gap: 10px; margin-top: 12px }
    #methods .methods-readout .panel { display: flex; flex-direction: column; gap: 7px; font-size: 12px; padding: 10px 12px }
    #methods .methods-readout .methods-client { justify-content: space-between }
    #methods .methods-readout .methods-times { display: flex; flex-wrap: wrap; gap: 4px 10px; color: var(--ink2) }
    @media (max-width: 760px) {
      #methods .methods-client { margin-top: 8px }
      #methods .methods-readout .methods-client { margin-top: 0 }
    }
  `));
  root.append(secHead('Import vs self-conversion', [
    'This comparison measures the time to bring the PBT to tip, the chain’s latest block. Both routes build the binary tree while the chain keeps moving, then catch it up. ',
    'An ', term('import', 'import'), ' starts from a snapshot at an earlier ', term('anchor', 'anchor block'),
    ' and replays the blocks since then. ', term('self', 'Self-conversion'),
    ' builds from the node’s own recent state, using a ', term('preimages', 'preimage file'),
    ', so it only needs to catch up on blocks produced during conversion.',
  ]));
  const phaseLegend = h('span', { class: 'legend', 'aria-label': 'Migration phases' },
    h('span', {}, sw(`linear-gradient(90deg,${CLIENT.geth} 0 33%,${CLIENT.nethermind} 33% 66%,${CLIENT.besu} 66%)`), 'build · client colour'),
    h('span', {}, sw(COL.green), 'verification'),
    h('span', {}, sw('repeating-linear-gradient(45deg,rgba(226,230,226,.25) 0 3px,rgba(226,230,226,.85) 3px 4px)'), term('replay', 'catch-up')));

  // One elapsed-time scale, rebuilt when the larger-cap imports are included.
  const phaseBox = h('div', { class: 'methods-phases' });
  const buttons = [false, true].map((expanded) => h('button', {
    type: 'button', class: `pill${expanded ? '' : ' on'}`, 'aria-pressed': String(!expanded),
    onclick: () => drawRuns(expanded),
  }, expanded ? '+ 32 GiB imports' : '16 GiB runs'));
  root.append(h('div', { class: 'row methods-controls' },
    h('div', { class: 'toggle', 'aria-label': 'Migration runs shown' }, ...buttons),
    phaseLegend,
    h('span', { class: 'muted', style: 'font-size:11px' }, 'Completed runs · hours from migration start to tip')), phaseBox);

  function drawRuns(expanded) {
    buttons.forEach((b, i) => { b.classList.toggle('on', i === Number(expanded)); b.setAttribute('aria-pressed', String(i === Number(expanded))); });
    const shown = CLIENTS.flatMap((client) => [
      ...runs16.filter((r) => r.client === client).sort((a, b) => a.method.localeCompare(b.method)),
      ...(expanded ? data.runs.filter((r) => r.client === client && r.cap_gib === 32) : []),
    ]);
    const L = 164, R = W - 90, T = 34, RH = 56, B = T + shown.length * RH;
    const max = Math.max(...shown.map((r) => r.t_total_s)), x = scale(0, max, L, R);
    const svg = s('svg', { viewBox: `0 0 ${W} ${B + 16}`, style: 'width:100%;display:block', role: 'img',
      'aria-label': `Time to tip for ${shown.length} completed migrations, split into build, verification and catch-up phases` });
    svg.append(s('defs', {}, ...CLIENTS.map((client) => hatch(`methods-replay-${client}`, CLIENT[client]))));
    for (let t = 0; t <= max; t += 3600) {
      svg.append(s('line', { x1: x(t), x2: x(t), y1: T - 10, y2: B - 8, stroke: COL.line, 'stroke-dasharray': t ? '2 4' : null }),
        s('text', { x: x(t), y: 15, 'text-anchor': 'middle', ...AX, text: `${t / 3600}h` }));
    }
    shown.forEach((r, i) => {
      const y = T + i * RH, col = CLIENT[r.client];
      const lane = s('g', { 'data-run': r.run_id });
      nodeLabel(lane, 0, y + 15, r.host);
      lane.append(sn(`${r.method} · ${r.cap_gib}G`, 'a1_runs', { x: 26, y: y + 31, ...AX }),
        s('line', { x1: L, x2: R, y1: y + 14, y2: y + 14, stroke: COL.line }));
      // Paint narrow commit phases last so their hover targets remain reachable.
      [...r.phases].sort((a, b) => (b.end_s - b.start_s) - (a.end_s - a.start_s)).forEach((p) => {
        const width = x(p.end_s) - x(p.start_s), mid = (x(p.start_s) + x(p.end_s)) / 2;
        const fill = p.kind === 'replay' ? `url(#methods-replay-${r.client})` : p.kind === 'verify' ? COL.green : col;
        const label = p.name.replace(/^U\S+\s+/, '');
        const tip = `<b>${r.host} · ${r.method}</b><br>${p.name}<br><b>${dur(p.end_s - p.start_s)}</b><br>` +
          `elapsed ${elapsed(p.start_s)} → ${elapsed(p.end_s)}<br>${fmt.n(r.replay_blocks)} blocks replayed in this run<br>` +
          `Client build: ${r.build}<br>Verification: ${r.verify}` +
          `${r.completion_basis === 'inferred' ? '<br>Completion inferred from CPU and disk activity.' : ''}`;
        const phase = s('g', { 'data-phase': p.name, tabindex: 0, role: 'img', 'aria-label': `${r.host} ${r.method}: ${p.name}, ${dur(p.end_s - p.start_s)}` },
          s('title', {}, `${p.name}: ${dur(p.end_s - p.start_s)}; ${elapsed(p.start_s)} → ${elapsed(p.end_s)}; ${fmt.n(r.replay_blocks)} blocks replayed`),
          s('rect', { x: x(p.start_s), y: y + 3, width: Math.max(width, 1), height: 22, fill, opacity: p.kind === 'verify' ? 0.8 : 1, stroke: COL.bg, 'stroke-width': 0.5 }));
        if (width > label.length * 6.2 + 12) phase.append(s('text', { x: mid, y: y + 17, 'text-anchor': 'middle', 'font-size': 10, fill: p.kind === 'replay' ? COL.ink : COL.bg, text: label, 'pointer-events': 'none' }));
        phase.append(s('rect', { x: mid - Math.max(width, 6) / 2, y: y + 3, width: Math.max(width, 6), height: 22, fill: 'transparent', style: 'cursor:help' }));
        lane.append(hover(phase, tip));
      });
      lane.append(sn(`${r.completion_basis === 'inferred' ? '≈ ' : ''}${dur(r.t_total_s)}`, 'a1_runs', { x: x(r.t_total_s) + 8, y: y + 18, fill: col, 'font-size': 12, 'font-weight': 600 }));
      svg.append(lane);
    });
    phaseBox.replaceChildren(scroll(svg));
  }
  drawRuns(false);

  const run = (client, method) => runs16.find((entry) => entry.client === client && entry.method === method);
  root.append(h('p', { class: 'reading' },
    'Self-conversion performed better than expected: Geth and Besu each reached tip in about ',
    n('2 hours 40 minutes'), ', compared with about ', n('6 hours'),
    ' for their imports. Nethermind was the exception: its import reached tip in about ',
    n(`${Math.round(run('nethermind', 'import').t_total_s / 3600)} hours`),
    ', versus about ', n(`${Math.round(run('nethermind', 'self').t_total_s / 3600)} hours`), ' for self-conversion. These comparisons use the 16 GiB runs.'));

  const replayRange = (method) => {
    const values = runs16.filter((entry) => entry.method === method).map((entry) => entry.replay_blocks);
    return n(`${fmt.n(Math.min(...values))}–${fmt.n(Math.max(...values))}`);
  };
  const takeaway = (id, title, ...body) => h('article', { class: 'overview-phase', 'aria-labelledby': id },
    h('h3', { id }, title), h('p', {}, ...body));
  root.append(h('div', { class: 'overview-phases', 'aria-label': 'Migration route takeaways' },
    takeaway('methods-gap', 'A shorter path to tip',
      'Self-conversion replayed just ', replayRange('self'), ' blocks, compared with ', replayRange('import'),
      ' for imports. It starts from recent local state, so an old snapshot does not add to its catch-up work. Import must close the full gap between the snapshot’s anchor and tip; the larger that gap, the more history it must replay.'),
    takeaway('methods-default', 'Default to self-conversion',
      'With a large anchor-to-tip gap expected for the real migration, these results support self-conversion as the default route. Its short catch-up makes it well suited to that case. Import remains an option when a sufficiently recent snapshot makes it faster; the result depends on the client and the size of the gap.')));

  // Snapshot-age model, not the heavier synthetic history measured in the bars above.
  const projection = data.projection, ages = projection.ages_d, models = projection.clients;
  const L = 48, R = W - 22, T = 32, B = 266, H = 310;
  const x = scale(ages[0], ages.at(-1), L, R);
  const ymax = Math.ceil(Math.max(...CLIENTS.flatMap((client) => [...models[client].import_h, models[client].self_h])) / 2) * 2;
  const y = scale(0, ymax, B, T);
  const svg = s('svg', { viewBox: `0 0 ${W} ${H}`, style: 'width:100%;display:block', role: 'img',
    'aria-label': 'Modelled hours to tip versus snapshot age: solid import lines and dashed self-conversion lines' });
  for (let hours = 0; hours <= ymax; hours += 2) {
    svg.append(s('line', { x1: L, x2: R, y1: y(hours), y2: y(hours), stroke: COL.line }),
      s('text', { x: L - 8, y: y(hours) + 3, 'text-anchor': 'end', ...AX, text: `${hours}h` }));
  }
  for (let age = ages[0]; age <= ages.at(-1); age += 5) {
    svg.append(s('text', { x: x(age), y: B + 17, 'text-anchor': 'middle', ...AX, text: `${age}d` }));
  }
  svg.append(s('text', { x: L, y: 14, ...AX, text: 'hours to tip · mainnet-scaled replay model' }),
    s('text', { x: R, y: H - 5, 'text-anchor': 'end', ...AX, text: 'snapshot age · days' }));
  const dots = {}, readouts = {};
  CLIENTS.forEach((client) => {
    const m = models[client], col = CLIENT[client];
    svg.append(hover(s('polyline', { fill: 'none', stroke: col, 'stroke-width': 2,
      points: ages.map((age, i) => `${x(age)},${y(m.import_h[i])}`).join(' ') }), `${NAME[client]} · import<br>${m.basis}`),
    hover(s('line', { x1: L, x2: R, y1: y(m.self_h), y2: y(m.self_h), stroke: col, 'stroke-width': 1.5, 'stroke-dasharray': '6 4', opacity: 0.8 }),
      `${NAME[client]} · self-conversion<br>${dur(m.self_h * 3600)} to tip<br>${m.basis}`));
    if (m.breakeven_d != null) {
      const bx = x(m.breakeven_d), by = y(m.self_h), above = client === 'geth';
      svg.append(hover(s('circle', { cx: bx, cy: by, r: 5, fill: COL.bg, stroke: col, 'stroke-width': 1.5 }),
        `${NAME[client]} · breakeven at ${fmt.n(m.breakeven_d, 1)} days<br>self-conversion wins with an older snapshot`),
        s('line', { x1: bx, x2: bx, y1: by + (above ? -7 : 7), y2: by + (above ? -27 : 23), stroke: col, opacity: 0.6 }),
        sn(`${NAME[client]} · ${fmt.n(m.breakeven_d, 1)}d`, 'j2_projection', { x: bx + 7, y: by + (above ? -30 : 36), fill: col, 'font-size': 10 }));
    }
    dots[client] = s('circle', { r: 4, fill: col, stroke: COL.bg, 'stroke-width': 1.5, 'pointer-events': 'none' });
  });
  const ageLine = s('line', { y1: T, y2: B, stroke: COL.ink, 'stroke-width': 1, 'stroke-dasharray': '3 3', opacity: 0.7, 'pointer-events': 'none' });
  svg.append(ageLine, ...Object.values(dots));
  const ageNumber = n('', 'j2_projection'), ageLabel = h('span', { class: 't', 'aria-live': 'polite' }, ageNumber);
  const input = h('input', { type: 'range', min: ages[0], max: ages.at(-1), step: 1, value: 7, 'aria-label': 'Snapshot age in days', oninput: (e) => updateAge(+e.target.value) });
  const readout = h('div', { class: 'grid3 methods-readout', 'aria-live': 'polite' }, ...CLIENTS.map((client) => {
    const m = models[client], imp = n('', 'j2_projection'), self = n(dur(m.self_h * 3600), 'j2_projection'), winner = h('b');
    readouts[client] = { imp, winner };
    return h('div', { class: 'panel', 'data-client': client },
      h('div', { class: 'methods-client', style: `color:${CLIENT[client]}` },
        h('span', { class: 'who' }, avatar(client, 17), NAME[client]), winner),
      h('div', { class: 'methods-times' }, h('span', {}, 'import ', imp), h('span', {}, 'self ', self)),
      h('div', { class: 'muted', style: 'font-size:11px' }, 'Model breakeven: ',
        m.breakeven_d == null && m.wins === 'self' ? n('self faster at every modeled age', 'j2_projection') : n(`${fmt.n(m.breakeven_d, 1)} days`, 'j2_projection')));
  }));
  const modelBox = h('div', { class: 'panel' },
    h('div', { class: 'row methods-controls' }, h('span', { class: 'lbl' }, 'How old can the snapshot be?'),
      h('span', { class: 'legend' }, h('span', {}, sw(COL.ink2), 'import'), h('span', {}, sw('repeating-linear-gradient(90deg,var(--ink2) 0 5px,transparent 5px 8px)'), 'self-conversion'))),
    h('p', {}, 'Explore how the gap between a snapshot’s anchor and tip changes the time to tip. Import takes longer as the snapshot ages; self-conversion starts from recent local state. This model uses the 16 GiB runs and scales replay to mainnet’s storage-write volume, using the same replay rate for both routes.'),
    h('label', { class: 'slider' }, h('span', { class: 'lbl' }, 'Snapshot age'), input, ageLabel), scroll(svg), readout);
  const be = (v) => v == null ? 'self at all ages' : `${fmt.n(v, 1)} days`;
  root.append(h('details', { class: 'methods-model report-details' }, h('summary', {}, 'Explore the effect of the anchor-to-tip gap'), modelBox,
    h('p', {}, 'Sensitivity: the synthetic-history rate gives a second scenario. The two scenarios are assumptions, not confidence bounds; Geth and Nethermind have only a few minutes of live replay samples.'),
    h('div', { class: 'scroll' }, h('table', { class: 'ledger' },
      h('thead', {}, h('tr', {}, ...['Import run', 'Cap', 'Live-rate breakeven', 'Synthetic-rate breakeven', 'Live intervals / duration'].map((label) => h('th', {}, label)))),
      h('tbody', {}, ...projection.sensitivity.map((r) => h('tr', {}, h('td', {}, r.run_id), h('td', {}, n(`${r.cap_gib} GiB`, 'j2_projection')),
        h('td', {}, n(be(r.breakeven_d), 'j2_projection')), h('td', {}, n(be(r.conservative_d), 'j2_projection')),
        h('td', {}, n(`${r.live_intervals} / ${dur(r.live_seconds)}`, 'd3_replay_by_era')))))))));
  function updateAge(age) {
    const i = ages.indexOf(age);
    ageNumber.textContent = `${age} days`;
    input.setAttribute('aria-valuetext', `${age} days`);
    ageLine.setAttribute('x1', x(age)); ageLine.setAttribute('x2', x(age));
    CLIENTS.forEach((client) => {
      const m = models[client], imp = m.import_h[i], out = readouts[client];
      dots[client].setAttribute('cx', x(age)); dots[client].setAttribute('cy', y(imp));
      out.imp.textContent = dur(imp * 3600);
      out.winner.textContent = `${imp < m.self_h ? 'import' : imp > m.self_h ? 'self' : 'tie'}${imp === m.self_h ? '' : ' wins'}`;
    });
  }
  updateAge(+input.value);
}
