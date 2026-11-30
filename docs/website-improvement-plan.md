# Website improvement plan

## 1. Refresh the landing page

- Use the [PBT Planning README](https://github.com/misilva73/pbt-planning/blob/main/README.md) as the content guide: explain what PBT is, why Ethereum is considering it, and the migration from MPT.
- Add a short development-status section covering specifications, client implementations, testing progress, and open questions. Verify status before publishing and include a “last updated” date; the README’s status checks are dated September 2026.
- Keep the section boxes: **Explore the tree**, **Performance and testing**, and **Design notes**.

## 2. Add “Performance and testing”

Create `/performance-and-testing/` with a short introduction and the three highlights from [Tests and devnet](https://github.com/misilva73/pbt-planning#tests-and-devnet):

- **Tree tests:** EIP-8297 implementation and test suite in `execution-specs`, on the `projects/binary-trie` branch.
- **Converter and snapshot-consumer tests:** shared checks in [Hive PR #1614](https://github.com/ethereum/hive/pull/1614); explain its coverage and verify its current status.
- **Devnet:** PBT from genesis and live migration across geth, Erigon, Nethermind, and Besu.

Link each highlight to its source, add a prominent **pbt-devnet-1 results** link, and link to the testing inventory for coverage and remaining gaps.

## 3. Replace Benchmarks with “pbt-devnet-1 results”

- Reuse the results page from [PR #8](https://github.com/CPerezz/pbt-website/pull/8), including its charts, data, and source links, at `/devnets/pbt-devnet-1/`.
- Preserve its coverage: setup and timeline; import versus self-conversion; validation and resource use; the fork; network health and failures; conclusions and provenance.
- Replace Benchmarks links and labels across the site. Redirect the old benchmarks entry page to the results page, preserving shared assets required by other pages.

## Delivery and checks

Build the results page first, then the testing overview and landing page. Check navigation, old URLs, mobile layout, data loading, source links, and the PR’s data-validation checks before publishing.
