import { date, fmt, h, num, pct, secHead } from './kit.js';

export default async function (root, ctx) {
  const files = ['devnet.json', 'timeline.json', 'methods.json', 'validating.json', 'cost.json', 'fork.json', 'network.json'];
  const data = await Promise.all(files.map((file) => ctx.data(file)));
  const observation = ctx.dev.observations, window = ctx.dev.load.mainnet_window;
  root.append(secHead('Sources and methods', 'Client logs, Prometheus metrics, beacon sentries and a polling monitor supply the observations. The linked exports contain the values used by every chart.'),
    h('div', { class: 'row', style: 'gap:8px;margin:18px 0' }, ...files.map((file, i) =>
      h('a', { class: 'chip', href: ctx.base + file, target: '_blank', rel: 'noopener', title: data[i]._views.join(', ') }, file))),
    h('p', { class: 'reading' }, 'This is one nine-node rehearsal, observed from October 22–30, 2026. Run timings and resource use are measured; ≈ marks an inferred endpoint, and the optional snapshot-age chart is a model.'),
    h('details', { class: 'report-details' }, h('summary', {}, 'Measurement coverage and calculation details'),
      h('ul', {},
        h('li', {}, 'The monitor had ', num(String(observation.watch_gaps), 'devnet.json', 'watch_samples'), ' gaps longer than five minutes, totaling ',
          num(`${fmt.n(observation.watch_gap_h, 1)} hours`, 'devnet.json', 'watch_samples'), '. Cross-client roots and geth/Nethermind replay cursors come from this monitor.'),
        h('li', {}, 'Root counts distinguish sampling occasions from distinct block heights. They describe observed agreement; the fork result comes from each client accepting the transition.'),
        h('li', {}, 'Per-block workload follows one connected chain of accepted payloads. Latency uses the first response for each node and selected payload; the state grid uses VALID blocks ≥50 Mgas, and the fork comparison uses >150 Mgas.'),
        h('li', {}, 'The mainnet reference is one distinct ', num(fmt.n(window.last_block - window.first_block + 1), 'devnet.json', 'workload_mainnet'),
          '-block window, ', num(`${date(window.t0)} → ${date(window.t1)} UTC`, 'devnet.json', 'workload_mainnet'), '. Devnet storage-write and code-change figures come from stratified block-access-list samples.'),
        h('li', {}, 'State-grid memory is RSS p95 and excludes ±10 minutes around OOM events. Execution containers, consensus clients and host caches have separate accounting; the memory detail table shows them separately.'),
        h('li', {}, 'Execution-metric coverage of the full collection window: ', Object.entries(observation.execution_coverage).map(([host, share], i) => [i ? ' · ' : '', host, ' ', num(pct(share), 'devnet.json', 'validation')])),
        h('li', {}, 'RPC and host snapshots end October 27. Post-fork block measurements come from sentries; erigon’s initial tree preparation was not instrumented.'),
        h('li', {}, 'Account, storage-slot and code totals are rounded estimates. Build histories and verification capabilities come from client logs; linked PRs identify recorded updates rather than proving which update resolved every incident.'))),
    h('p', { class: 'reading' }, 'Adapted from ', h('a', { href: 'https://github.com/CPerezz/pbt-website/pull/8' }, 'PR #8'),
      '. The run identifier is pbt-devnet-1. These exports include the reviewed chain selection, mainnet window and network incidents.'));
}
