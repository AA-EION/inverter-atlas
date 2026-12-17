# Research methods and evidence

[Home](../README.md) · [Notebook](findings.md) · [Tests](testing.md)

## From an image to a defensible finding

| Stage | Public record | What still needs checking |
|---|---|---|
| Identify the input | [Release fingerprints](../profiles/hesp.json), sizes and component roles | Board revision, manufacturer provenance and update acceptance |
| Recover structure | [Static analysis](recovery.md), entry points, memory maps and relocation rules | Reachability of candidate functions and unresolved bytes |
| Reconstruct behavior | [Source hypotheses](../src/settings/settings.c), inputs, return values and side effects | Branches and runtime states outside the selected cases |
| Compare releases | [Cross-version study](../research/hesp/README.md) with repeatable tests | Downstream consequences of a changed handler |
| Check hardware assumptions | Explicit model parameters and missing observations | Independent device evidence |

A successful rebuild accounts for the bytes of one program. A successful instruction comparison supports a behavior under the tested conditions. A matching display is weaker evidence for a controller decision because a modeled peer can supply the displayed value. Record the strongest evidence available for each claim and describe its limits.

## Open research questions

1. **Storage.** Which queued keys persist across a power cycle? Correlate a documented change with the serial transaction and subsequent readback.
2. **Firmware revisions.** Does the 8.33 queue consumer handle the missing E20F update elsewhere? Find the consumer and trace both paths with equivalent inputs.
3. **Interrupts.** What releases the grid program from polling? Identify the configured source and verify a serviced interrupt.
4. **Board identity.** Which processor and board revisions match each package? Resolve contradictory model labels before interpreting a change as capacity dependent.
5. **Signal paths.** Which physical signals reach the converters, and which outputs drive each contact? Establish transport, scale, timing and direction from independent evidence.

## Optional validation tools

| Component | Input | Result | Boundary |
|---|---|---|---|
| [Catalog](../src/catalog.js) | Selected local files | Complete release by role | Each candidate is checked against its profile digest |
| [Display CPU](../src/hesp/cpu.js) and [renderer](../src/hesp/screen.js) | Display application, touch definitions, pictures and variables | Page changes, serial bytes, panel activity | Rendering and device timing are approximations |
| [Serial peer](../src/hesp/bus.js) | Requests from the display | Modbus frames and write outcomes | No physical transport |
| [Controller interpreter](../src/hesp/controller.js) | Word-addressed application image and explicitly selected memory | Selected routine outputs and bounded startup | Unsupported instructions halt the run |
| [Chip model](../src/hesp/mcu.js) and [math processor](../src/hesp/cla.js) | Oscillator state, simulated registers, optional private memory | Traces, converter samples and task results | Partial peripherals and instruction timing |
| [Electrical model](../src/hesp/inverter.js) and [grid monitor](../src/hesp/grid.js) | Model settings, load, grid, PV, battery and faults | Modeled energy, relay behavior and alarms | Independent of the two startup runs |
| [Mac app](macos.md) | Verified firmware package or independent C inputs | Browser bench and separate native decision study | No C replacement for the full firmware |
| [C99 model](../src/settings/settings.c) | Register words and trial state | Decision, changes and queue effects | Selected 832 paths and the 833 E403 handler |
| [Cabinet](../src/hesp/cabinet.js) | Contributed geometry, live display canvas and GPIO state | Projected controls and inverse touch mapping | Housing dimensions alone reveal no electrical routing |

The builder reads the room file as text and extracts 15 boxes, a circular bezel and a screen rectangle. The complete drawing also opens independently. Altering screen geometry requires updating the projection tests. The browser loads verified images only after the user picks a folder. The offline display's fault ring may persist in browser storage per release. Chip inputs and memory writes stay in the current session. A user can explicitly export a private activity report.

## Calibration modes

* **Supplied firmware only** stops on missing chip content. This is the default.
* **Estimated chip behavior** uses the application's blank-entry branch on main and a separate nominal calibration routine on grid. It also assumes zeroed data SRAM in selected regions. The model does not patch the application image.
* **Local factory data** maps little-endian chip words read-only. Main expects 4,096 bytes from word 070000 and grid expects 2,048 bytes from 3D7C00. Each slot is independent. A size check cannot establish authenticity. No real factory capture was available for validation.
* **Optional board memory** accepts powers of two from 256 through 65,536 bytes. The simulated two-wire device wraps at the chosen length. Writes affect a per-run copy. No file means a disconnected device. Real page writes and persistence are unresolved.
