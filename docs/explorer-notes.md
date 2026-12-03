# Explorer implementation and design notes

These notes preserve the explorer design handoff and review history formerly kept in the README. Review outcomes describe the checks recorded at the time; they are not a fresh audit. See [the README](../README.md) for current site maintenance.

## About the Design Files
The files here started as **design references built in HTML** (a Claude Design handoff): a working prototype showing the intended look and behaviour, not production code. It has since been debugged and published as-is. Porting it to a framework (React + three.js / react-three-fiber) is future work, not yet done. The tree maths in `pbt-core.js` is framework-free and can be ported almost directly (add unit tests against `pbt-fixtures.json`).

## Fidelity
**High-fidelity.** Colours, typography, layout, window placement and animation timing are final. Every numbered item under "Design review history and remaining work" below is resolved or confirmed-already-fixed except #3 (a hover leader-line) and #11 (a deliberate decision, not a bug).

## Screens / Views
1. **Hero / picker**: full-bleed 3D tree slowly orbiting, action cards grouped by theme. Header top-left: Home + "Pick another action".
2. **Journey**: one beat at a time.
   - Top: caption with coloured keywords (`{b|…}` blue account, `{c|…}` amber code, `{s|…}` mint storage, `{g|…}` green hash/path, `{a|…}` header).
   - Floating window (the `fx`): **stage** mode (centred, large) for concepts. **hud** mode (docked bottom/side) whenever the tree must stay visible (walks, writes, flashes, "look" steps).
   - Left: **Layout panel**: account card (header subs 0–2, header band 64–127 = slots 0–63, storage-zone entries) or **code layout** (chunks by group, green = written now, dashed = all-zero/absent, hover ↔ leader line to the tree leaf/stem).
   - Bottom: beat rail, play/step controls, zoom tier, follow mode.
3. **Summary**: after the last beat. Git-diff colouring on the tree (green created, orange updated, red "− removed" labels, lilac rehashed). A "What changed" list per account/code group with +/~/− counts and "inspect →", pre/post root, in-browser root check, rehash cost. Buttons: Pick another action, Replay.
4. **Atlas / Why PBT**: self-paced facets (zones, header, code zone, storage zone, hash lab, witnesses, proof-size race).

## Interactions & Behaviour
- **Hash animations**: `hashTrack` cells scramble with a tag (keccak256 / BLAKE3) and then **settle and stay** on the result. Required behaviour: keccak must finish and persist exactly like BLAKE3 does in J1 (see the design review history).
- **Walks**: step through the key bit by bit. Each branch highlights the chosen side, the path turns green, and it ends either "found" or "parts at bit N" against the leaf actually there.
- **Writes**: the button (`run: 'world'`) swaps to the next world snapshot with staggered appear (chunks stagger by index). New leaves get a green ring, updated ones orange. The window moves to hud so the growth is visible.
- **Flash**: lights keys one by one (`flashIv` ms), e.g. dedup checks all 23 VaultTemplate chunks, dispatcher chunks in lilac.
- **Root recompute**: a wave rehashes touched paths bottom-up (lilac), with a count of hashes / branches / leaves.
- Hovering leaves or stems shows a tooltip. Clicking an account stem or code leaf opens inspect (in the summary).
- Camera: `frameFor(beat, tier, focus)` fits the focus into the free region left after the floating window and layout panel.

## Design Tokens
- Background `#0A0D14`, panel `rgba(10,13,20,.96)`, ink `#E2E6E2`, secondary `#B9C2B9`, muted `#8F9A8F`
- Hash/path green `#33FF33` · account blue `#6CB8EA` · code amber `#E69F00` · storage mint `#1FC08F` · update orange `#FF9F43` · remove red `#F0504A` · rehash / executed lilac `#B57BFF` · absent / miss vermilion `#D55E00`
- Font: IBM Plex Mono (all UI). Sizes 9.5–13px UI, 18–34px window values, 10px uppercase labels with .1em tracking
- Radii 3–8px. Borders 1px at .09–.45 alpha of the zone colour

## State (Component)
`mode` (hero | journey | summary | atlas | why), `ji` / `bi` (journey / beat index), `fx` (resolved window + current step), `playing`, `zoom`, `follow`, `layoutLab` / `layoutOpen`, `inspect`, `walk`, `tip`, `spec`. Worlds are immutable `Map<keyHex, valueHex>` snapshots; the scene diffs them on `setWorld`.

## Design review history and remaining work
1. ~~keccak scramble must finish and persist like BLAKE3 in J1.~~ **Investigated, could not reproduce:** exhaustively tested the exact back→forward re-entry sequence (same-beat step re-entry, true beat-hop round trips, precise millisecond-level interrupts at the CSS fade boundary, and a multi-hash `mapFx` sequence) across 10+ variations in-browser; the hash cell settled cleanly every time with 0 console errors/warnings. `startStep()` already clears `this.stepT` timers before scheduling new ones, which prevents the stale-timer race this item worried about. No change made; re-open with a more specific repro if it recurs.
2. ~~Remove the rings around code-chunk leaves in the tree (they obscure the tiles).~~ **Resolved:** `pbt-scene-v4.js`'s node-styling `_applyStyle` default-ring fallback now excludes zone-1 leaves (`v.zone !== 1`), so a focused code-chunk leaf no longer gets an automatic ring. Explicit `st.ring[v.id]` assignments (e.g. J8.B3's PUSH32-boundary highlight) are a separate code path and are unaffected — verified both states in-browser (J2.B7 write step: 1 stray ring → 0; J8.B3: both explicit rings still present).
3. Code layout: the "BLAKE3(code_hash ‖ tree_index) · one stem per group" note should lead-line to the group's stem node where the chunks split.
4. ~~The dedup window (J3 "23 chunks · 0 all-zero…") has spare space; show the new account layout beside it.~~ **Resolved 2026-09-30:** `pbt-beats-v5.js` J3.B7 now sets `layout: 'VaultTemplate3'` alongside `codeLayout: 'VT'`, stacking the new account's (empty, pre-creation) layout panel below the code dedup panel — same combo pattern already used by J3.B10.
5. ~~The deploy header should show the **delegation flag / DELEGATION (sub 2)** as absent, so all three header fields are visible.~~ **Confirmed already fixed:** both J2.B10 and J3.B10's `rows` already include a `DELEGATION` row with value `∅`; verified in-browser with screenshots. No change made.
6. ~~J2: explain why 263 chunks need 2 groups. Chunks within a stem stay together (up to 256), and group 1's stem (BLAKE3 of code_hash ‖ 1) is unrelated to group 0's, so it lands far away. The camera should visit both.~~ **Resolved:** J2.B7's third seq-frame now carries a `look` (focus/frame on `stem:S.M0` and `stem:S.M1`, `tier:'zone'`) matching J8.B1's pattern, so the camera reframes to show both group stems during that narration instead of only group 0.
7. ~~J2: before MegaToken's key, a domain-separation step showing the zone byte (0x00 account / 0x01 code / 0xFF storage).~~ **Resolved:** added a new beat `J2.B7b` ("Zone byte") right before the key-derivation beat, showing the three zone values (accounts 0x00 · code 0x01 (just written) · storage 0xFF (coming up)) side by side, reusing the existing "zone 0x0X" vocabulary from the `derive`/`slotKeyFx` renderers.
8. ~~J2: a visible new-account creation animation (branch → stem → leaves) in the header step, after the window moves to hud.~~ **Confirmed already fixed:** the existing staggered `run:'world'` write (same mechanism as `worldNow`) already animates a new green branch growing to the two new leaves when "Write the header" fires; verified with before/after screenshots. No change made.
9. ~~J2 balanceOf[Acct0]: show the path + stem + leaf being created. Open question: the fixture world has no prior storage at that point; adding background storage would break fixture root parity.~~ **Confirmed already adequate:** `path:[depKey]` already expands to the full root→leaf ancestor chain via `pathIds`, so the write animation shows a branch + new leaf materializing (ring + dashed line). No separate "stem" node exists because this is genuinely the first leaf in the storage zone — there is nothing else to share a stem with, and the file's own constraint (no synthetic storage) rules out manufacturing one. No change made.
10. ~~Root wave: start in the account and storage zones, and run fast through the code zone.~~ **Resolved:** `applySpec`'s `if (b.wave)` block now partitions the depth-sorted `recomputeSet` nodes by `sc.zoneOf(n)` and runs two chained `sc.runWave()` calls — non-code zones first at the existing pace, then the code zone at a fixed fast interval (a third of normal, floored at 15ms). Verified on J2's final beat: phase 1 (18 nodes, 31.25ms/tick) then phase 2 (270 code-zone nodes, 15ms/tick) confirmed via instrumentation, wave completes 288/288 with the post-root ✓ check intact.

11. Decision taken: the storage zone stays sparse (fixture-faithful). No synthetic density.
12. ~~J8 ("Deploy a big contract") has no writes, so its generic Summary screen showed a confusing "0 hashes · 0 branches + 0 leaves", an empty "What changed" grid, and a "Your turn: explore... click any purple node" footer that didn't apply.~~ **Resolved:** the summary view-model now computes `noWrites`/`hasChanges` from the journey's actual `writes` array; the zero-write case shows "root · unchanged" + a short explanatory line instead of the hash-count row, hides the empty "What changed" grid, and points the footer at the code layout panel (group split, absent chunks, PUSH32 boundary) instead of a nonexistent account list. Every other journey (all of which have writes) renders byte-identical to before — verified J1's summary is unchanged.
13. Mobile/touch layout is desktop-oriented (floating windows, mouse-only hover leader-lines and drag/scroll hints). **Resolved (minimal, not a redesign):** added a one-time dismissible notice on the hero screen, shown when the existing `narrow` viewport model is true, "Best viewed on desktop — some controls need a mouse."; dismissal is remembered via one `localStorage` key so it never reappears, and it never shows on desktop widths. Verified via viewport emulation (show → dismiss → reload → stays hidden; desktop width → never shown).

