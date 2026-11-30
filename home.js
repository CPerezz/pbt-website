// Shared page visuals: design-note stem on Home and import comparison on the testing overview.
import { CLIENT, fmt, getJSON, h, onVisible, reveal, scale, avatar } from './benchmarks/bench.js';

// "Design notes" card: the 256 sub-indices of an account header stem; mint = storage slots 0–63.
const stem = document.getElementById('stem-mini');
if (stem) for (let i = 0; i < 256; i++)
  stem.append(h('i', { class: i === 0 ? 'b' : i === 1 ? 'c' : i === 2 ? 'd' : i >= 64 && i < 128 ? 's' : null }));

const root = document.getElementById('race');
if (root) {
  try {
    const source = new URL('./uploads/devnets/mainnet-rehearsal/methods.json', import.meta.url).href;
    const { runs } = await getJSON(source);
    const best = ['geth', 'nethermind', 'besu'].map((client) => runs
      .filter((r) => r.client === client && r.method === 'import' && r.status === 'valid')
      .sort((a, b) => a.t_total_s - b.t_total_s)[0]);
    const pct = scale(0, Math.max(...best.map((r) => r.t_total_s)), 6, 100);
    const names = { geth: 'Geth', nethermind: 'Nethermind', besu: 'Besu' };
    const bars = best.map((r) => {
      const col = CLIENT[r.client];
      const fill = h('div', { class: 'fill', style: `background:${col};box-shadow:0 0 10px ${col}` });
      onVisible(fill, () => { fill.style.width = `${pct(r.t_total_s)}%`; });
      return h('div', { style: 'display:flex;flex-direction:column;gap:5px' },
        h('div', { class: 'row', style: 'justify-content:space-between;align-items:center' },
          h('span', { class: 'row', style: `gap:6px;color:${col}` }, avatar(r.client, 20), names[r.client]),
          h('a', { href: source, title: `${r.run_id} · ${r.cap_gib} GiB · build ${r.build}`, style: `color:${col};font-weight:600;font-size:13px` }, fmt.dur(r.t_total_s))),
        h('div', { class: 'track' }, fill));
    });
    root.append(
      h('div', { class: 'row', style: 'justify-content:space-between;align-items:baseline;margin-bottom:16px' },
        h('span', { class: 'lbl' }, 'Snapshot import → head'), h('span', { class: 'chip' }, 'Rehearsal · October 2026')),
      h('div', { style: 'display:flex;flex-direction:column;gap:14px;margin-bottom:14px' }, ...bars),
      h('p', { class: 'cap' }, 'Best recorded import per client, including replay; hosts and memory caps differ. Erigon used dual commitment.'),
    );
  } catch (e) {
    console.error('race tile:', e);
    root.append(h('div', { class: 'cap' }, 'Could not load snapshot import data.'));
  }
}

reveal();
