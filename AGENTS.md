# Instructions for agents working on Inverter Atlas

## Start here

The purpose of Inverter Atlas is to reverse engineer inverter firmware and publish reproducible findings and independently authored source. Start from the firmware question. Use the simulator when it helps test a claim. A request to investigate an unknown routine does not imply a new simulator feature.

Read [README](README.md), the [research notebook](docs/findings.md), [evidence standards](docs/architecture.md) and [publication rules](SECURITY.md). Inspect the working tree for user edits before changing anything. Preserve unrelated work. When the request is a question, answer it directly.

## Local analysis and public distribution

Use the local files the user provides or identifies for the investigation. For offline disassembly, Modbus and settings tracing, and independent reimplementation, the project does not require proof of device ownership, a redistribution license or a manufacturer's letter. A missing license or a collection's disclaimer of manufacturer approval alone is not a reason to stop or ask the user for those documents.

Record known provenance and mark gaps as unknown. Never assert that the manufacturer granted permission. Respect any specific restrictions that apply to the requested work. If a restriction affects one step, identify it precisely and continue the independent work that remains possible.

Keep inputs and generated listings private. Before adding material to the public repository, apply the [publication checklist](SECURITY.md). Contribute original explanations, independently written code and reproducible tests. Describe a process as clean-room only if the evidence documents the separation between analysis and implementation.

## Research workflow

1. Identify the program, release, fingerprint and unresolved question. Check whether an existing report already answers it.
2. Trace the relevant entry, caller and memory references. Document byte versus word addresses and any relocated ranges. Keep inferred names distinguishable from verified behavior.
3. Choose one experiment that could invalidate the interpretation. Control the initial state and record outputs, side effects and missing dependencies.
4. Publish a concise finding with reproducible steps. Follow the [cross-release example](research/hesp/README.md). Keep observations separate from estimates. An exact binary comparison proves byte coverage. It cannot establish that every instruction or hardware effect is understood.
5. Prefer a small, independently testable implementation for recovered logic. Keep tests usable without the graphical interface. New research families can start with documentation alone.

## Non-negotiable boundaries

- Keep the repository offline and source-only. Never include vendor programs, binary slices, decoded assets, firmware-derived listings, factory memory, device credentials, unredacted traces, personal paths or third-party tools. This also applies to fixtures, screenshots, comments, commit descriptions and AI prompts.
- Keep experiments offline. Never flash hardware, bypass access controls, change grid protections, open network services or contact a live inverter as part of these tests.
- No invented success states. A missing signal, an unhandled instruction and an observed zero are distinct. Unknown instructions must stop with a diagnostic. Keep estimated behavior explicit and opt-in. Never patch an input to pass a test.
- Keep original application bytes immutable. A registered profile is a matched set. Select by SHA-256. Do not combine versions or substitute a close match. Test values for protected fields belong only to the offline fixture.
- The author contributed models/equipment-room.html under the project license. Preserve its interactions and attribution. The builder parses its numeric geometry without executing the drawing. Never import an unreviewed model as executable content.
- Do not publish, push, or license an external contributor's work on their behalf. Review the provenance of contributions before publication.

## Where to work

| Change | Files to inspect first | Required regression |
|---|---|---|
| Comparative research | research/hesp, tests/hesp/profile.cjs | Check the claim against both releases and retain a public C example |
| Static recovery | tools/recover.py, tools/recovery | Check byte coverage, alias mapping, endianness and independent comparison |
| Input identity | profiles/hesp.json, src/catalog.js, src/hesp/release.js | Unknown, incomplete and mixed sets fail closed |
| Settings | src/settings, src/hesp/controller.js, connections.js | Compare status, final words, ordered changes and queued keys |
| Controller execution | src/hesp/controller.js, mcu.js, cla.js | Strict stop, disabled clock, bounded estimated run and shared RAM |
| Front panel | src/hesp/cpu.js, screen.js, bus.js, ui.js, cabinet.js | Original page navigation, key input, lights, inverse touch mapping |
| Electrical behavior | src/hesp/inputs.js, grid.js, inverter.js, history.js | Conservation, limits, source direction, clock rollover and fault edges |
| macOS app | src/macos, tools/build-mac.sh, docs/macos.md | Run make mac-check without a desktop. Keep AppKit out of headless tests. Keep vendor files outside the bundle. |
| Browser packaging | tools/build.cjs, src/start.html, src/launch.js | No input bytes in build, offline startup and incomplete input rejection |

The C28x and CLA use word addresses. Display code and file offsets are byte-addressed. Always label the unit. JavaScript uses CommonJS in Node and a shared browser closure. Keep the script order in src/hesp/index.html synchronized. A top-level name collision can break the browser even when isolated Node tests pass.

## Verification before handoff

* Run `make research` for the standalone C example. For a supplied matching package use `make verify-profile` to compare against the original handler. Both commands work without building the browser page.
* Run `make test` for public checks. For shared execution changes run `make verify` for each available release with ATLAS_ID and ATLAS_DIR scoped to that command. See [testing](docs/testing.md). Never search personal folders for missing inputs.
* For changes to static recovery follow [the reconstruction procedure](docs/recovery.md) in a fresh private directory. Check all three program comparisons and preserve the prior run.
* Update the notebook or family report with the question, method, locations, evidence and remaining limits. Add exact paths of new public files to the allowlist. Never force-add blocked files.
* Run `make audit` and inspect the diff. Regenerate any requested source archive with `make archive`. Report public tests, local firmware comparisons and physical validation separately.

## Open investigations

Read the [research questions](docs/architecture.md#open-research-questions). The E403 handler is a starting point for tracing the queue consumer. Other open questions include the grid polling interrupt, transport between controllers and the identity of persistent storage.
