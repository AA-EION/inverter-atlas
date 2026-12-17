# Build Inverter Atlas for macOS

[Project](../README.md) · [Firmware analysis](recovery.md) · [Test guide](testing.md) · [Research limits](architecture.md)

Build one local Mac app and choose the input at run time. The executable contains the independently written C decision code and the offline test interface. It contains no manufacturer firmware.

| What you have | Where to start | What runs |
|---|---|---|
| Only this repository | **Reconstructed C** | Selected controller decisions compiled into the app |
| An original update | **Firmware package** | The original display application and bounded controller runs |
| A verified local reconstruction plus matching display assets | **Firmware package** | The same interpreters using byte-identical reassembled programs |
| No firmware and no need to run code | **3D room** | The creator's interactive equipment drawing |

**Scope.** The independent implementation is partial. It covers 76 settings decisions for 8.32.121 and the E403 handler for 8.33.110. It cannot boot an entire controller or generate the original display. A byte-identical reassembly still contains vendor material. The project makes no claim of a formally separated clean-room development process.

## 1. Build the app

Use a Mac running macOS 13 or later with a current Apple Swift toolchain, the macOS SDK, Make and Node.js 22 or later. No package manager dependencies are required. You do not need Ghidra to build the app.

Open Terminal in the repository folder. If you need to navigate there, type `cd` followed by a space, drag the repository folder into Terminal and press Return. Check the tools first.

```sh
xcrun swiftc --version
xcrun --show-sdk-path
node --version
make --version
```

If Apple tools are missing, run `xcode-select --install` and finish installation. If Node is missing, install a current release from [Node.js](https://nodejs.org/). Once the tools are ready, build and check the app.

```sh
make mac-check
```

The result is **dist → Inverter Atlas.app**. Open it in Finder, or run the following in a logged-in Mac desktop session.

```sh
open "dist/Inverter Atlas.app"
```

For a rebuild without the checks, run `make mac`. Close the prior instance before rebuilding. The app is built for the local Mac architecture and signed locally. It is not notarized for distribution. Keep both generated browser pages in place when using the separate browser build. The Mac app contains its own resources and can be moved as a unit.

## 2. Test without firmware

1. Select **Reconstructed C** in the top bar. No package is needed. Each run starts with a fresh test state.
2. Choose **Profile 9**. Starting from zero with ten pending changes, the 8.32 result queues E403 and E20F. The 8.33 result queues only E403.
3. Choose **Profile 24** to reproduce the change in accepted values. Choose **Busy queue** to see how the two handlers reject the same request for different reasons.
4. Enter another four-digit hexadecimal register and decimal input values. Expand **Test conditions** to change the assumptions. Press **Run comparison**. An unsupported result is labeled **Outside coverage**.

The [native bridge](../src/macos/Study.c) calls the [same C implementations](../src/settings/settings.c) used by the [cross-version study](../research/hesp/README.md). The inputs are raw register words. Power limits, battery state and table selection are experiment inputs. Unspecified memory is initialized to zero. The result shows return status, final value and ordered notifications for a single write. It makes no claim about persistence or inverter output.

## 3. Test with an original package

Keep extracted files in a private folder outside this checkout. Select **Firmware package**, choose the complete version triple and click **Choose local folder**. Select the folder containing both controller programs and the matching display files. A display folder by itself is insufficient.

| Profile | Version triple |
|---|---|
| hesp-832 | 8.32.121 / 1.07 / 5.34.27 |
| hesp-833 | 8.33.110 / 1.09 / 5.34.16 |

The loader checks the SHA-256 fingerprints for the two controllers, T5L51.bin, 13TouchFile.bin, 14ShowFile.bin, 22_Config.bin, 23background.icl and 42.icl. All eight must match [one release](../profiles/hesp.json). To restart with another folder, use **Choose Another Package** or **Command–O**.

After Home appears, use **MCU startup & signals** for the controller traces. The strict mode stops at missing chip data. Estimated calibration is optional. The electrical model is separate from controller startup. See [the test guide](testing.md#interactive-simulator) for the display and fault experiments. Keep exported activity private.

## 4. Test a byte-identical rebuild

Complete the [local Ghidra procedure](recovery.md) and confirm three exact comparisons. In a new private folder place these three files from the analysis output's workbench directory.

* controller.rebuilt
* grid.rebuilt
* display.rebuilt

Add the five matching display resources listed above, excluding T5L51.bin because display.rebuilt takes its place. Leave out the original program images to ensure the check uses only the reconstructed copies. Select this folder in **Firmware package**. Matching uses size and digest, so no renaming is required. Altered binaries fail verification. Keep all three rebuilt programs private.

## Verification and troubleshooting

| Symptom or check | What to do |
|---|---|
| The command runs without a window | `make mac-check` intentionally tests the signed bundle and its C decisions without initializing AppKit. Open the app in Finder to start the interface. |
| macOS cannot register the application | Run the headless check in automation. Open the graphical app from a normal, logged-in desktop session. |
| Files are missing or mismatched | Check the selected triple and the eight input roles. Only .bin, .icl and .rebuilt candidates are considered. |
| App opens but a setting is unsupported | Compare the same input with `make research` for E403. The second implementation covers only that handler with table variant 2. |
| Rebuild fails before replacing the app | Check the first compiler or signing error. The build stages and verifies the new bundle before replacing a previous local build. |

The optional `node tests/macos.cjs` check uses an external installation of jsdom to exercise the packaged form through the compiled binary. It does not verify native window rendering. For a desktop check, open the app, exercise all three tabs, run Profile 24 and select a matching local package. The optional `--ui-test` flag is reserved for a logged-in graphical session with AppKit access.

Keep generated binaries private and out of Git. The [source archive](testing.md#prepare-a-source-release) contains the build scripts, native source and tests.
