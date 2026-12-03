import { h, secHead } from './kit.js';

// Pin the original deployment sources so later devnet changes cannot alter these references.
const CONFIG = 'https://github.com/ethpandaops/glamsterdam-devnets';
const CONFIG_REV = 'ffa525d66772c9e80dfa44b664a7d29da9d828b3';
const sourceLink = (href, label) => h('a', { href, target: '_blank', rel: 'noopener' }, label);

export default async function (root, ctx) {
  const files = ['devnet.json', 'timeline.json', 'methods.json', 'validating.json', 'cost.json', 'fork.json', 'network.json'];
  const data = await Promise.all(files.map((file) => ctx.data(file)));
  root.append(secHead('Sources and methods', 'The results come from one nine-node rehearsal, observed from 22–30 October 2026. The plots use recorded client activity, with estimates and modelled results identified below.'),
    h('ul', { class: 'reading provenance-process' },
      h('li', {}, 'Client logs, Prometheus metrics, beacon and execution-engine events, RPC samples and migration-monitor readings are archived in ',
        sourceLink('https://github.com/CPerezz/pbt-devnet-1-data', 'pbt-devnet-1-data'),
        ', together with the scripts and queries used to collect them.'),
      h('li', {}, 'The ', sourceLink('https://github.com/CPerezz/pbt-devnet-1-data', 'pbt-devnet-1-data'),
        ' analysis scripts turn these records into migration phases, replay progress and resource measurements. SQL queries calculate the durations, averages and percentiles shown above.'),
      h('li', {}, 'The website’s ',
        sourceLink('https://github.com/CPerezz/pbt-website/blob/main/scripts/export_mainnet_rehearsal.py', 'export script'),
        ' reads those analysis tables and writes the seven JSON files below. These files contain the values loaded by the browser to draw the plots.')),
    h('div', { class: 'row', style: 'gap:8px;margin:18px 0' }, ...files.map((file, i) =>
      h('a', { class: 'chip', href: ctx.base + file, target: '_blank', rel: 'noopener', title: data[i]._views.join(', ') }, file))),
    h('p', { class: 'reading' },
      'The original ethPandaOps configuration records the ',
      sourceLink(`${CONFIG}/tree/${CONFIG_REV}/ansible/inventories/pbt-1`, 'deployment and client settings'), ', ',
      sourceLink(`${CONFIG}/tree/${CONFIG_REV}/network-configs/pbt-1/metadata`, 'network and genesis settings'), ' and ',
      sourceLink(`${CONFIG}/blob/${CONFIG_REV}/kubernetes-archive/pbt-1/spamoor/values.yaml`, 'Spamoor load generator'),
      '. Links are pinned to the rehearsal revision. The 27 October ',
      sourceLink('https://github.com/CPerezz/pbt-devnet-1-data/tree/main/data/raw/hosts', 'host snapshots'),
      ' and client logs record deployed builds and updates; linked fixes do not establish the cause of each recovery.'));
}
