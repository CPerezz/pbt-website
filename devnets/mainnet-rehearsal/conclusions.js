import { h, secHead, term } from './kit.js';

export default async function (root) {
  root.append(secHead('Before mainnet', 'The next steps are verification across clients, reliable recovery and controlled performance measurements.'),
    h('ul', { class: 'reading' },
      h('li', {}, 'Add independent ', term('check2', 'check 2'), ' to every self-conversion path.'),
      h('li', {}, 'Make restarts reliable through the transition window and remove obsolete import flags.'),
      h('li', {}, 'Measure processing overhead with identical workloads and client builds on migrating and non-migrating nodes, and validate memory budgets through recovery.'),
      h('li', {}, 'Reclaim the old tree’s disk space consistently across clients.')),
    h('p', { class: 'reading' }, 'Thanks to ethPandaOps and the client teams who ran, fixed and measured this devnet.'));
}
