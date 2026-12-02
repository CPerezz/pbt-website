import { h, reveal } from '../../assets/shared/ui.js';
import { BASE, data } from './kit.js';

const dev = await data('devnet.json').catch((error) => {
  document.getElementById('intro').append(h('p', { role: 'alert' },
    'Could not load mainnet rehearsal data. Reload this page or ',
    h('a', { href: 'https://github.com/CPerezz/pbt-website/pull/8' }, 'read the source report'), '.'));
  throw error;
});

// Shared context for every section: export default async function (root, ctx).
const ctx = {
  dev, data, base: BASE,
  T0: dev.window.t0, T1: dev.window.t1, FORK: dev.fork.t, XEN: dev.xen_t,
  nodes: dev.nodes, node: (host) => dev.nodes.find((n) => n.host === host),
};

await Promise.all(['intro', 'timeline', 'methods', 'validating', 'cost', 'network', 'setup', 'provenance'].map(async (id) => {
  const sec = document.getElementById(id);
  try {
    const mod = await import(`./${id}.js`);
    await mod.default(sec.querySelector('.wrap') || sec, ctx);
  } catch (e) {
    console.error(`section ${id}:`, e);
    (sec.querySelector('.wrap') || sec).append(h('p', { role: 'alert' },
      `Could not load the ${id} section. Reload this page to try again.`));
  }
}));
reveal();
