# Verification and testing

[Home](../README.md) · [Firmware notebook](findings.md) · [Recovery](recovery.md)

Choose a check based on the claim you want to verify. A source test can confirm the intended logic. Testing that logic against an original image requires the matching private input.

| Question | Check | Inputs |
|---|---|---|
| How do the E403 handlers differ? | `make research` | Make and a C99 compiler |
| Does the public source pass its assertions? | `make test` | Public files and the build tools below |
| Does the reconstruction match the original instructions? | [`make verify-profile`](../research/hesp/README.md#verify-against-the-applications) | One matching package per run |
| Can every application byte be reproduced? | [Static recovery](recovery.md) | Three program images, Python and a compatible Ghidra installation |
| How do the selected routines interact with other components? | `make verify` | One matching package per run |
| Can I run the tests in a local Mac application? | [Build Inverter Atlas.app](macos.md) | macOS, Apple developer tools and Node.js |
| How can I examine a display transaction? | [Interactive simulator](#interactive-simulator) | Browser and a matching package |

## Public regression checks

For automated tests use a POSIX shell, Make, Node.js 22+, Python 3.10+ and a C99 compiler on macOS or Linux. From the repository root run the following.

```sh
make test
make audit
```

The tests check both C reconstructions against 396 boundary cases per release. They also compile the browser scripts, validate the cabinet geometry, test a small original 8051 program, seven meter channels, packed startup records, C settings, address coverage and queue behavior. The audit scans publishable files and local documentation links. No external service or firmware is needed.

## Select a private package

Keep each extracted package **outside the repository**. Remove unrelated files from the directory you choose. The integration tests and simulator read candidates locally and compare SHA-256 digests with [the profile manifest](../profiles/hesp.json).

| Required input | Role |
|---|---|
| Main and grid application binaries | Two separate controller images |
| T5L51.bin | Display CPU application |
| 13TouchFile.bin and 14ShowFile.bin | Touch and widget tables |
| 22_Config.bin | Initial display variables |
| 23background.icl and 42.icl | Background and icon libraries |

Select the folder containing **both** controllers and the corresponding display directory. Selecting DWIN_SET alone omits the controllers. The CLI checks the folder and two subdirectory levels. For each profile each of the eight roles must have an exact digest match. An archive, a different release, or a file of the right size with a different digest will fail. Renaming files cannot fix a mismatch.

## Run private integration checks

Replace the example directories below with private folders. These assignments last for one command. Run from the repository root.

```sh
ATLAS_ID=hesp-832 ATLAS_DIR="/path/to/first-package" make verify
ATLAS_ID=hesp-833 ATLAS_DIR="/path/to/second-package" make verify
```

Expect both to pass the profile comparison, startup, calibration, serial memory, power flow, export, reserve, sign-in and history tests. The 832 suite also exercises manual readings, schedules, current limits, and the 57,456 C comparisons. The C comparison uses a little-endian host. It stores temporary decision vectors under the ignored build directory and removes them automatically. A startup stop at unprovided factory memory is expected. The suite checks the stop reason explicitly.

## Recreate the detailed tables

```sh
ATLAS_ID=hesp-832 ATLAS_DIR="/path/to/first-package" python3 -B tools/findings.py ../private-reports
```

Choose a new directory outside the checkout. The tests generate a navigation index, less obvious routes, readback records, stage conversions, connection coverage and a screen inventory. Treat all generated artifacts as private. Keep only summary counts in public reports.

## Interactive simulator

The [native Mac app](macos.md) includes a second mode that runs the reconstructed C logic. For the browser version, follow the steps below.

1. The [equipment room](../models/equipment-room.html) is an independent 3D drawing contributed by the project creator. Open it in a browser to inspect the geometry without firmware.
2. For the simulator, open a terminal in the repository folder and run `node tools/build.cjs`. Use Node.js 22 or later. Open **dist → index.html** directly. Keep both HTML files together. No web server, dependency install or device connection is required.
3. The opening view should show the drawing and a package selector. Picking an incomplete folder should list missing roles and leave the firmware session closed. Choose a matching package to start the display.

### Walk through the display

* Wait for Home, page 63. Try **3D inverter**, rotate the cabinet and use **Focus screen**. The switch locations, touch plane and controls come from the same 3D drawing. Return to **Flat screen** and check that the page is unchanged.
* The sign-in fixture starts at **2718**. This is an arbitrary test value for this software only. Tap the field, enter digits, use the keypad return arrow and then the page confirmation. Do not enter a real credential.
* Under **MCU startup & signals**, default execution should stop at the two missing factory dependencies. Try estimated calibration and compare the traces with [the notebook](findings.md). Disable the main oscillator to check the clock wait. Reload to clear session inputs.
* The dashboard contains a virtual electrical peer. With **Manual registers** selected, an individual reported fault can be raised and cleared. The history view should retain a new record unless the logger filters it. Use the local history clear control when finished.

Optional browser control checks use an external installation of jsdom. Set NODE_PATH to its parent node_modules directory. After building, run `ATLAS_ID=hesp-832 ATLAS_DIR="/path/to/first-package" node tests/hesp/browser.cjs`. Repeat for 833. This checks DOM behavior, with a stub canvas. Inspect actual pixels in the browser.

## Troubleshooting

| Symptom | Next check |
|---|---|
| Page opens without the 3D drawing | Rebuild and keep both generated files together. |
| Browser lacks directory selection or Web Crypto | Use a current desktop browser with both features enabled for local files. |
| No firmware screen | Check the release, unpack both controllers and display assets, then check the missing-role message. |
| Questionable zero on screen | Inspect *Firmware connections*. A missing source can yield a zero. |
| A step limit or unsupported opcode appears | Record the profile, mode and stopping address. Avoid sharing raw dumps or panel logs. |
| Timings differ from equipment | Tests count instructions and modeled elapsed time. No cycle-accurate guarantee exists. |

## Prepare a source release

Run `make archive` for a fresh build, public checks and a ZIP containing only the reviewed source list. Open **dist/inverter-atlas.zip** to inspect the result. It includes the standalone drawing and the build tools. Generated pages and private inputs are excluded. Review the diff and the archive manually before distribution.
