# Instructions for agents working on Inverter Atlas

## Start here

Read [README](README.md), [architecture](docs/architecture.md), [the research notebook](docs/findings.md) and [publication rules](SECURITY.md). Inspect the working tree for user edits before changing anything. Preserve unrelated work. Determine the profile, evidence source, expected observation and smallest reproducible test. When the request is a question, answer it directly.

The mission is an open library of independently authored inverter implementations and testable firmware behavior. The current implementation supports two HESP release sets. Be precise about which set was exercised.

## Non-negotiable boundaries

- Keep the repository offline and source-only. Never include vendor programs, binary slices, decoded assets, firmware-derived listings, factory memory, device credentials, unredacted traces, personal paths or third-party tools. This also applies to fixtures, screenshots, comments, commit descriptions and AI prompts.
- Work only on authorized local inputs. Never flash hardware, bypass access controls, change grid protections, open network services or contact a live inverter as part of these tests.
- No invented success states. A missing signal, an unhandled instruction and an observed zero are distinct. Unknown instructions must stop with a diagnostic. Keep estimated behavior explicit and opt-in. Never patch an input to pass a test.
- Keep original application bytes immutable. A registered profile is a matched set. Select by SHA-256. Do not combine versions or substitute a close match. Test values for protected fields belong only to the offline fixture.
- The author contributed models/equipment-room.html under the project license. Preserve its interactions and attribution. The builder parses its numeric geometry without executing the drawing. Never import an unreviewed model as executable content.
- Do not publish, push, or license an external contributor's work on their behalf. Flag unresolved provenance before inclusion.

## Where to work

| Change | Files to inspect first | Required regression |
|---|---|---|
| Input identity | profiles/hesp.json, src/catalog.js, src/hesp/release.js | Unknown, incomplete and mixed sets fail closed |
| Front panel | src/hesp/cpu.js, screen.js, bus.js, ui.js, cabinet.js | Original page navigation, key input, lights, inverse touch mapping |
| Controller execution | src/hesp/controller.js, mcu.js, cla.js | Strict stop, disabled clock, bounded estimated run and shared RAM |
| Settings | src/settings, src/hesp/controller.js, connections.js | Compare status, final words, ordered changes and queued keys |
| Electrical behavior | src/hesp/inputs.js, grid.js, inverter.js, history.js | Conservation, limits, source direction, clock rollover and fault edges |
| Static recovery | tools/recover.py, tools/recovery | Check byte coverage, alias mapping, endianness and independent comparison |
| Browser packaging | tools/build.cjs, src/start.html, src/launch.js | No input bytes in build, offline startup and incomplete input rejection |

The C28x and CLA use word addresses. Display code and file offsets are byte-addressed. Always label the unit. JavaScript uses CommonJS in Node and a shared browser closure. Keep the script order in src/hesp/index.html synchronized. A top-level name collision can break the browser even when isolated Node tests pass.

## Work cycle

1. Write down the question and define one test that can falsify the proposed behavior. Record the shortest reproducer without including private material.
2. Run `make test`. Use synthetic, independently authored vectors for public regressions. Avoid new dependencies unless they solve a demonstrated problem.
3. For a supplied matching release, set ATLAS_ID and ATLAS_DIR only for that command and run `make verify`. Run both releases for shared changes. See [testing](docs/testing.md) for browser checks. Never search personal folders for missing inputs.
4. For reconstruction changes, use a fresh directory outside the repository. Check all three images per affected release. Preserve the previous run for comparison. Never treat reconstructed bytes as newly licensed source.
5. Update the notebook with the profile, address units, conditions, observed output, interpretation, counterexamples and remaining uncertainty. Put new families in separate adapters and reports.
6. Run `make audit`. Inspect every changed path and the actual diff. The ignore policy is restrictive. Explicitly add reviewed source types to the allowlist and audit when extending the structure. Never use force-add for a blocked file.
7. Report the exact checks run and their limits. Separate public tests, local firmware execution, static reconstruction and physical validation. If private files are absent, complete the public suite and mark integration unverified.

## Good next tasks

Trace the grid polling interrupt source, characterize application-to-application traffic, and establish an evidence-backed analog channel map. Read the open milestones in the architecture guide. No board mapping should be inferred solely from an HMI label or a power rating.
