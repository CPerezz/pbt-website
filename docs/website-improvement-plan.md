# Website improvement plan

## 1. Refresh the landing page

- Use the [PBT Planning README](https://github.com/misilva73/pbt-planning/blob/main/README.md) as the content guide: explain what PBT is, why Ethereum is considering it, and the migration from MPT.
- Add a short development-status section covering specifications, client implementations, testing progress, and open questions. Verify status before publishing and include a “last updated” date; the README’s status checks are dated September 2026.
- Keep the section boxes: **Explore the tree**, **Performance and testing**, and **Design notes**.

## 2. Add “Performance and testing”

Create `/performance-and-testing/` with a short introduction and exactly two devnet cards:

- **PBT devnet:** describe its testing of PBT from genesis and live migration across geth, Erigon, Nethermind, and Besu. Link to [CPerezz/pbt-devnet](https://github.com/CPerezz/pbt-devnet) and a dedicated **PBT devnet results** page at `/devnets/pbt-devnet/`, populated in step 3.
- **Mainnet rehearsal devnet:** populate this card with a summary of the results from [PR #8](https://github.com/CPerezz/pbt-website/pull/8) and a prominent **Mainnet rehearsal results** link to `/devnets/mainnet-rehearsal/`, the full results page described in step 4.

Below the cards, link to the EIP-8297 implementation and tree test suite in `execution-specs` on the `projects/binary-trie` branch, plus the converter and snapshot-consumer checks in [Hive PR #1614](https://github.com/ethereum/hive/pull/1614); explain their coverage and verify their current status.

## 3. Populate the PBT devnet results page

- Create `/devnets/pbt-devnet/` with the setup, participating clients and commit pins, scenarios exercised, run identifiers, and PASS/FAIL/INCONCLUSIVE results. Summarize the latest run on the PBT devnet card and link to the full page.
- Use the repository's recorded lap results as sources. [PR #28](https://github.com/CPerezz/pbt-devnet/pull/28) records `out-reopen1` at geth `fbb4759ac`: exit 0 with every check PASS; geth self-converted block 166 from anchor 155, shadow roots agreed at 64 sampled blocks, and Nethermind imported geth's exported pair. It also records successful rejection of corrupt preimages and earlier runs with inconclusive checks.
- Include the newer October 20, 2026 `out-disk-convert` finding documented in [PR #29](https://github.com/CPerezz/pbt-devnet/pull/29): Nethermind node 5 lost its chain on restart, failing fork-block convergence, while the old orphan check incorrectly passed it. Explain the proposed verifier correction and link to the reported client issue; do not present this run as a success or apply the proposed fix retroactively without rerunning the verifier.
- For online snapshot import, [PR #27](https://github.com/CPerezz/pbt-devnet/pull/27) records a lap with all 21 checks PASS and a later lap with 20 PASS plus one INCONCLUSIVE deep-reorg check. Keep those outcomes tied to their respective runs and pins.
- Before publishing, recheck the latest PR bodies and discussions for newer run evidence, including [PR #30](https://github.com/CPerezz/pbt-devnet/pull/30), which adds Besu as a snapshot consumer but currently provides no lap verdict. Distinguish results from open PR branches from results on `main`.
- Link each result to its source. Where available, include the run's `summary.md`, logs, manifest, and swap/artifact evidence; the PRs name local output directories, which are not public download links. Label the README's monitor animation as a synthetic demonstration if used.

## 4. Replace Benchmarks with “Mainnet rehearsal results”

- Reuse the mainnet rehearsal results page from [PR #8](https://github.com/CPerezz/pbt-website/pull/8), including its charts, data, and source links, at `/devnets/mainnet-rehearsal/`.
- Preserve its coverage: setup and timeline; import versus self-conversion; validation and resource use; the fork; network health and failures; conclusions and provenance.
- Replace Benchmarks links and labels across the site. Redirect the old benchmarks entry page to the results page, preserving shared assets required by other pages.
- Use “rehearsal devnet” or “mainnet rehearsal” consistently in page titles, cards, navigation, links, and accompanying text.

## Delivery and checks

Build both devnet results pages first, then the testing overview and landing page. Check navigation, old URLs, mobile layout, data loading, source links, run provenance, and PR #8’s data-validation checks before publishing.
