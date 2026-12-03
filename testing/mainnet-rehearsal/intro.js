// A visual TL;DR. Detailed measurements stay in the sections linked below.
import { CLIENT, COL, HOSTS, NAME, avatar, dur, fmt, h, hover, num } from './kit.js';

export default async function (root, ctx) {
  const { dev } = ctx;
  const [methods, cost, fork] = await Promise.all(
    ['methods.json', 'cost.json', 'fork.json'].map((file) => ctx.data(file)));
  const n = (value, file, view) => num(value, `${file}.json`, view);
  const clients = [...new Set(HOSTS.map((host) => host.split('-')[0]))];
  const self = methods.runs.filter((run) => run.method === 'self').sort((a, b) => clients.indexOf(a.client) - clients.indexOf(b.client));
  const times = self.map((run) => run.t_total_s);
  const longest = Math.max(...times);
  const growth = cost.disk.runs.map((run) => run.peak_growth_gib);
  const diskClients = clients.map((client) => ({
    client,
    run: cost.disk.runs.filter((run) => run.run_id.startsWith(`${client}-`)).sort((a, b) => b.peak_growth_gib - a.peak_growth_gib)[0],
  }));
  const diskScale = Math.max(...diskClients.filter(({ run }) => run).map(({ run }) => run.peak_datadir_gib));
  const accepted = Object.keys(fork.first10).length;
  const panel = (id, title, ...children) => h('article', { class: 'result-panel', 'aria-labelledby': id },
    h('h2', { id }, title), ...children);
  const value = (...children) => h('div', { class: 'result-value' }, ...children);

  const migrationBars = h('div', { class: 'result-bars result-visual', 'aria-label': 'Self-conversion time to the head by client' },
    ...self.map((run) => {
      const time = `${run.completion_basis === 'inferred' ? '≈ ' : ''}${dur(run.t_total_s)}`;
      return hover(h('div', { class: 'result-bar-row', 'data-summary-run': run.run_id },
        h('span', { class: 'result-client' }, avatar(run.client, 18), NAME[run.client]),
        h('span', { class: 'result-bar-track' }, h('span', { class: 'result-bar-fill', style: `width:${run.t_total_s / longest * 100}%;background:${CLIENT[run.client]}` })),
        n(time, 'methods', 'a1_runs')),
      `${run.host} · ${run.cap_gib} GiB EL cap<br>Build to head: ${time}<br>${run.completion_basis === 'inferred' ? 'Catch-up endpoint inferred from resource activity.' : 'Catch-up endpoint observed in logs or monitor.'}`);
    }));
  const migration = panel('result-migration', 'Live migration completed in hours',
    value(n(`≈ ${dur(Math.min(...times))}–${dur(longest)}`, 'methods', 'a1_runs')),
    migrationBars,
    h('p', {}, 'Clients built the binary tree alongside live validation. Self-conversion needed only the preimage file and a short catch-up.'),
    h('a', { class: 'result-more', href: '#methods' }, 'Compare migration methods'));

  const nodes = h('div', { class: 'result-nodes result-visual', 'aria-label': 'All nine nodes accepted the fork' }, ...HOSTS.map((host) => {
    const node = dev.nodes.find((entry) => entry.host === host);
    return hover(h('span', { class: 'result-node', 'aria-label': `${host} accepted the fork` },
      avatar(node.client, 28), h('span', { class: 'result-node-check', 'aria-hidden': 'true' }, '✓')), `${host} · accepted the fork`);
  }));
  const transition = panel('result-fork', 'All nine nodes accepted the fork',
    value(n(`${accepted} / ${dev.nodes.length}`, 'fork', 'n1_fork'), h('span', { class: 'result-unit' }, 'nodes')),
    nodes,
    h('p', {}, 'The transition finalized in ', n(`${dev.fork.window_close_min} minutes`, 'devnet', 'network_events'),
      '.'),
    h('a', { class: 'result-more', href: '#timeline' }, 'See the rehearsal overview'));

  const storageRows = diskClients.filter(({ run }) => run).map(({ client, run }) => {
    const label = h('span', { class: 'result-client' }, avatar(client, 18), NAME[client]);
    return hover(h('div', { class: 'result-bar-row', 'data-summary-disk': client }, label,
      h('span', { class: 'result-bar-track result-storage-stack', 'aria-label': `${NAME[client]}: existing datadir plus additional usage at peak` },
        h('span', { class: 'result-bar-fill result-storage-before', style: `width:${run.before_datadir_gib / diskScale * 100}%` }),
        h('span', { class: 'result-bar-fill', style: `width:${run.peak_growth_gib / diskScale * 100}%;background:${CLIENT[client]}` })),
      n(`+${fmt.n(run.peak_growth_gib)} GiB`, 'cost', 'resources')),
    `${run.run_id} · largest measured increase for ${NAME[client]}<br>Before: ${fmt.n(run.before_datadir_gib, 1)} GiB<br>Peak: ${fmt.n(run.peak_datadir_gib, 1)} GiB<br>Increase: +${fmt.n(run.peak_growth_gib, 1)} GiB (${fmt.n(run.peak_growth_fraction * 100, 1)}%)<br>${cost.disk.growth_definition}`);
  });
  const storage = h('div', { class: 'result-storage' },
    h('div', { class: 'result-chart-label' }, 'Grey: existing datadir · colour: added space'),
    h('div', { class: 'result-bars' }, ...storageRows));
  const resources = panel('result-resources', 'Migration required additional disk space',
    value(n(`+${fmt.n(Math.min(...growth))}–${fmt.n(Math.max(...growth))} GiB`, 'cost', 'resources'), h('span', { class: 'result-unit' }, 'additional datadir')),
    storage,
    h('p', {}, 'Bars show each client’s largest measured datadir increase, from just before the run to its peak. Input files are separate.'),
    h('a', { class: 'result-more', href: '#cost' }, 'Explore resource use'));

  const live = methods.live_operation;
  const maxLiveRate = Math.max(...live.runs.map((run) => run.processing_mgas_s));
  const clientRates = clients.filter((client) => live.runs.some((run) => run.run_id.startsWith(`${client}-`))).map((client) => {
    const runs = live.runs.filter((run) => run.run_id.startsWith(`${client}-`));
    const values = runs.map((run) => run.processing_mgas_s);
    const low = fmt.n(Math.min(...values)), high = fmt.n(Math.max(...values));
    const minimum = Math.min(...values), maximum = Math.max(...values);
    const rate = n(low === high ? low : `${low}–${high}`, 'methods', 'blocks_node · a1_runs');
    return hover(h('div', { class: 'result-bar-row', 'data-summary-live-client': client },
      h('span', { class: 'result-client' }, avatar(client, 18), NAME[client]),
      h('span', { class: 'result-bar-track result-range-track' },
        h('span', { class: 'result-bar-fill', style: `width:${minimum / maxLiveRate * 100}%;background:${CLIENT[client]}` }),
        h('span', { class: 'result-bar-fill', style: `width:${(maximum - minimum) / maxLiveRate * 100}%;background:${CLIENT[client]};opacity:.4` })), rate),
    `${NAME[client]} · processing throughput across completed migration runs<br>${runs.map((run) => `${run.run_id}: ${fmt.n(run.processing_mgas_s, 1)} Mgas/s`).join('<br>')}<br>Solid: minimum; faded extension: up to maximum.<br>${live.processing_definition}`);
  });
  const liveOperation = panel('result-live', 'Live block processing continued under load',
    value(n(`${fmt.n(dev.load.gas.migration_mean_used / 1e6, 1)}M`, 'devnet', 'workload_devnet · a1_runs'), h('span', { class: 'result-unit' }, 'average gas per block during migration')),
    h('div', { class: 'result-chart-label' }, 'Client processing · Mgas/s of engine time · range across runs'),
    h('div', { class: 'result-bars' }, ...clientRates),
    h('p', {}, 'The chain kept producing blocks while nodes built the new tree and processed live blocks. Live validation was observed during both build and catch-up in all ',
      n(String(live.runs.length), 'methods', 'blocks_node · a1_runs'), ' completed migration runs.'),
    h('a', { class: 'result-more', href: '#validating' }, 'See live processing during migration'));

  root.append(h('h1', { class: 'h1' }, 'Mainnet rehearsal ', h('span', { class: 'glow' }, 'results.')),
    h('p', { class: 'lead' }, 'This devnet rehearsed Ethereum’s move from the Merkle-Patricia trie to a binary state tree, following ',
      h('a', { href: 'https://eips.ethereum.org/EIPS/eip-8347', target: '_blank', rel: 'noopener' }, 'EIP-8347'),
      '. The goal was to test whether clients could build the new tree alongside live block processing, catch up to the chain head, and switch to the new state commitment together at a scheduled fork.'),
    h('p', { class: 'lead' }, n(`${dev.nodes.length} nodes`, 'devnet', 'hosts'),
      ' running Geth, Nethermind, Besu and Erigon used mainnet state expanded for the rehearsal. Following the Glamsterdam configuration, the devnet used a 200M gas block limit and a 100M gas target. The workload was designed to be more IO-intensive than typical mainnet traffic: a heavy replay window, followed by normal mainnet-like traffic, then a XEN stress scenario. The rehearsal tested snapshot imports, self-conversion and Erigon’s dual-commitment approach, measuring migration time, resource use and live block processing.'),
    h('p', { class: 'reading' }, 'Thanks to ethPandaOps and the client teams who ran, fixed and measured this devnet.'),
    h('div', { class: 'results-summary', 'aria-label': 'Key results' }, transition, migration, liveOperation, resources));
}
