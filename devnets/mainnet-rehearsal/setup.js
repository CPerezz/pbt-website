// Configuration and input scale; migration outcomes and recovery are covered above.
import { NAME, avatar, fmt, h, num, secHead } from './kit.js';

export default async function (root, ctx) {
  const { dev } = ctx;
  const n = (value, view) => num(value, 'devnet.json', view);
  const section = (id, title, description) => {
    const article = h('article', { class: 'setup-metric', 'aria-labelledby': id },
      h('h3', { id }, title), h('p', { class: 'reading' }, ...description));
    root.append(article);
    return article;
  };
  const table = (caption, headings, rows) => h('div', { class: 'scroll' },
    h('table', { class: 'ledger setup-table' },
      h('caption', {}, caption),
      h('thead', {}, h('tr', {}, ...headings.map((label) => h('th', { scope: 'col' }, label)))),
      h('tbody', {}, ...rows.map(([label, ...cells]) => h('tr', {},
        h('th', { scope: 'row' }, label), ...cells.map((cell) => h('td', {}, cell)))))));

  root.append(secHead('Test setup', [
    'All nodes ran on hosts with the same CPU, memory and disk capacity. ',
    'The tables below describe the hardware, snapshot state and workload behind the results.',
    ' See the ', h('a', { href: '#provenance' }, 'original rehearsal configs and source data'), ' in Sources and methods.',
  ]));

  const hardware = section('setup-hardware', 'Host capacity', [
    'The execution and consensus clients shared each host. ',
    'Execution-client memory limits applied to the container, rather than the whole machine; ',
    'the remaining host memory also supported the consensus client and operating-system caches.',
  ]);
  hardware.append(table('Resources available on each host', ['Resource', 'Capacity'], [
    ['CPU', n(`${dev.hosts.vcpu} vCPU`, 'hosts')],
    ['Memory', n(`${fmt.n(dev.hosts.ram_gib, 1)} GiB`, 'hosts')],
    ['Disk', n(`${fmt.n(dev.hosts.disk_tib, 2)} TiB · one disk`, 'hosts')],
  ]));

  const state = dev.state;
  const snapshot = section('setup-snapshot', 'State at the snapshot anchor', [
    'The snapshot was anchored at block ', n(fmt.n(state.anchor_block), 'state'),
    ' of mainnet. The counts below describe its state, before the subsequent replay and live workload added further changes.',
  ]);
  const stateCounts = [
    ['Accounts', state.accounts, 1e6, 0, 'million', 'accounts'],
    ['Storage slots', state.slots, 1e9, 2, 'billion', 'slots'],
    ['Contract code blobs', state.codes, 1e6, 1, 'million', 'codes'],
    ['Binary-tree leaves', state.leaves, 1e9, 2, 'billion', 'leaves'],
  ];
  snapshot.append(h('dl', { class: 'setup-state-counts' }, ...stateCounts.map(([label, count, unit, digits, suffix, key]) =>
    h('div', {}, h('dt', {}, label), h('dd', {}, n(`${state.approximate.includes(key) ? '≈ ' : ''}${fmt.n(count / unit, digits)} ${suffix}`, 'state'))))));

  const workload = section('setup-workload', 'State access under each workload', [
    'The load generator, spamoor, exercised storage access and contract creation. ',
    'Sampled block-access lists show how much state each workload changed. ',
    'The replay window contained ', n(fmt.n(dev.load.synthetic_blocks), 'workload_devnet'),
    ' blocks; its sampled blocks made substantially more storage writes than either live workload.',
  ]);
  workload.append(table('Average state changes per sampled block',
    ['Workload', 'Storage writes', 'Code changes'],
    dev.load.eras.map((era) => [
      { synthetic: 'Replay window', pre: 'Mainnet-like live load', xen: 'XEN live load (≥150M gas)' }[era.id],
      n(fmt.n(era.writes, 1), 'workload_devnet'), n(fmt.n(era.creates, 1), 'workload_devnet'),
    ])),
  h('p', { class: 'reading' },
    'These are logical state changes, rather than measurements of physical disk IO. ',
    'The replay and mainnet-like figures include all sampled blocks. XEN figures include only blocks using at least 150M gas; ',
    'that scenario alternated large and near-empty blocks, so these counts do not describe its average across all blocks.'));

  const clients = [...new Set(dev.nodes.map((node) => node.client))];
  const initialBuilds = clients.flatMap((client) => {
    const builds = new Set(dev.nodes.filter((node) => node.client === client)
      .map((node) => [...node.builds].sort((a, b) => a.t - b.t)[0].sha));
    return [...builds].map((sha) => [
      h('span', { class: 'setup-client' }, avatar(client, 20), NAME[client]),
      h('code', {}, n(sha, 'hosts')),
    ]);
  });
  const builds = section('setup-builds', 'First recorded client builds', [
    'These commit IDs identify the first build recorded for each client. Later deployments and fixes are listed in Network incidents.',
  ]);
  builds.classList.add('setup-builds');
  builds.append(table('Client commits at the start of the recorded deployment history', ['Client', 'Commit'], initialBuilds));
}
