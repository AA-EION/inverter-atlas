# Architecture and evidence boundaries

[Home](../README.md) · [Notebook](findings.md) · [Tests](testing.md)

## What owns each value?

| Component | Input | Result | Boundary |
|---|---|---|---|
| [Catalog](../src/catalog.js) | Selected local files | Complete release by role | Each candidate is checked against its profile digest |
| [Display CPU](../src/hesp/cpu.js) and [renderer](../src/hesp/screen.js) | Display application, touch definitions, pictures and variables | Page changes, serial bytes, panel activity | Rendering and device timing are approximations |
| [Serial peer](../src/hesp/bus.js) | Requests from the display | Modbus frames and write outcomes | No physical transport |
| [Controller interpreter](../src/hesp/controller.js) | Word-addressed application image and explicitly selected memory | Selected routine outputs and bounded startup | Unsupported instructions halt the run |
| [Chip model](../src/hesp/mcu.js) and [math processor](../src/hesp/cla.js) | Oscillator state, simulated registers, optional private memory | Traces, converter samples and task results | Partial peripherals and instruction timing |
| [Electrical model](../src/hesp/inverter.js) and [grid monitor](../src/hesp/grid.js) | Model settings, load, grid, PV, battery and faults | Modeled energy, relay behavior and alarms | Independent of the two startup runs |
| [C99 model](../src/settings/settings.c) | Register words and trial state | Decision, changes and queue effects | Independent behavior tests for the 832 paths |
| [Cabinet](../src/hesp/cabinet.js) | Contributed geometry, live display canvas and GPIO state | Projected controls and inverse touch mapping | Housing dimensions alone reveal no electrical routing |

The builder reads the room file as text and extracts 15 boxes, a circular bezel and a screen rectangle. The complete drawing also opens independently. Altering screen geometry requires updating the projection tests. The browser loads verified images only after the user picks a folder. The offline display's fault ring may persist in browser storage per release. Chip inputs and memory writes stay in the current session. A user can explicitly export a private activity report.

## Calibration modes

* **Supplied firmware only** stops on missing chip content. This is the default.
* **Estimated chip behavior** uses the application's blank-entry branch on main and a separate nominal calibration routine on grid. It also assumes zeroed data SRAM in selected regions. The model does not patch the application image.
* **Local factory data** maps little-endian chip words read-only. Main expects 4,096 bytes from word 070000 and grid expects 2,048 bytes from 3D7C00. Each slot is independent. A size check cannot establish authenticity. No real factory capture was available for validation.
* **Optional board memory** accepts powers of two from 256 through 65,536 bytes. The simulated two-wire device wraps at the chosen length. Writes affect a per-run copy. No file means a disconnected device. Real page writes and persistence are unresolved.

## Next research milestones

1. Confirm each board revision and match serial requests to time-aligned observations. Identify the memory part and correlate a setting change with the queue and subsequent readback.
2. Derive interrupt and clock behavior at the first grid polling loop. Preserve traces with and without the oscillator. Demonstrate a serviced interrupt before claiming progress past polling.
3. Establish the transport between chips from evidence. Use deterministic time and replayable byte transfers. Compare display and peer traffic with the same inputs.
4. Characterize the analog map, reference levels, offsets and scaling. Establish how each output reaches contacts, fans and sensors. Supply measured pin inputs and let the actual program choose its output.
5. Validate each stage against independent board traces. Check normal and fault states. Report tolerances and unexplained divergences. Do not claim closed-loop equivalence on the basis of display agreement.

Full silicon behavior, boot ROM state, flash checks, converter timing, relay feedback, power-stage dynamics, interprocessor traffic, battery buses and auxiliary protections remain open. The end goal is reproducible, source-available implementations for each supported family.
