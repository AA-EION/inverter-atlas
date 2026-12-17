![Inverter Atlas · Firmware research](docs/banner.svg)

# Inverter Atlas

**An offline workbench for understanding how inverters run.** Explore a 3D equipment room, follow a touch from the screen to a register write, and compare firmware revisions against repeatable tests. The long-term goal is a public library of documented behavior, emulators and independently written source across inverter families.

[Try it](#first-run) · [Discoveries](docs/findings.md) · [Testing](docs/testing.md) · [Reconstruction](docs/recovery.md) · [Add a family](CONTRIBUTING.md) · [AI guide](AGENTS.md) · [MIT](LICENSE)

| Today | Evidence |
|---|---|
| **1 family · 2 release sets** | SRNE HESP is the first adapter. Each release keeps its two controller programs and display together. |
| **6 programs reconstructed locally** | All six matched their input bytes. Some bytes are preserved as unclassified data. Original high-level source remains unavailable. |
| **76 settings checked in C** | 57,456 comparisons against isolated controller instructions for the 8.32 release. |
| **1 live display, 2 startup traces** | The display runs from reset. Both controllers execute bounded startup tests. Their control loops do not yet drive the electrical model. |

> **Offline research only.** No firmware, extracted graphics, factory memory or programming utility ships here. Bring a package you are authorized to study. The test bench cannot establish device compatibility, safe operating limits or update acceptance.

## First run

**No firmware or development tools?** Open [the original 3D equipment room](models/equipment-room.html) locally in your browser. Drag to rotate, scroll to zoom and double-click to reset. The project creator contributed the Spanish-language drawing. It also supplies the cabinet, screen and switch positions used by the simulator.

**To use the bench**, install Node.js 22 or newer. Run this command from the repository root.

```sh
node tools/build.cjs
```

Open **dist/index.html** in a current desktop browser. You can explore the room immediately. To launch a firmware session, select the matching version and choose your extracted update folder. The browser verifies eight file fingerprints in memory. [See the expected inputs and test steps](docs/testing.md).

| Profile | Main | Grid | Display | Bench assumption |
|---|---|---|---|---|
| `hesp-832` | 8.32.121 | 1.07 | 5.34.27 | 12 kW |
| `hesp-833` | 8.33.110 | 1.09 | 5.34.16 | 6 kW, model identity unresolved |

## Three experiments

1. **Follow a signal.** In *MCU startup & signals*, keep the default to see where factory data is missing. Select *Estimated chip behavior*. Change the test pin from 25% to 50% and compare the firmware results in [the notebook](docs/findings.md).
2. **Watch a fault travel.** In *Manual registers*, raise a reported fault, clear it, and inspect the history page. The display requests records across a virtual serial connection. The browser keeps a local history for each release.
3. **Test a power limit.** In the reserve example, advance the model from 55% to 50% charge. Observe the grid take over the load. Compare surplus solar, grid support and isolated overload. These electrical responses are model predictions.

## How the pieces fit

```mermaid
flowchart LR
  I[Private files] --> V{Match all hashes}
  V --> D[Display CPU]
  D <--> B[Virtual serial peer]
  B <--> P[Electrical model]
  B <--> S[Selected controller routines]
  V --> M[Main and grid startup]
  M --> T[Instruction and pin traces]
  G[Contributed drawing] --> U[3D console]
  D <--> U
```

The gap between startup traces and the electrical model is the next major research problem. See [architecture and open questions](docs/architecture.md).

## Test and contribute

```sh
make test
make audit
```

Public tests need Node.js, Python 3.10+, Make and a C99 compiler. They use small handwritten examples and require no vendor downloads. Private tests exercise the real inputs. [Testing guide](docs/testing.md) · [Contribution process](CONTRIBUTING.md) · [Reporting sensitive findings](SECURITY.md)

| Directory | Contents |
|---|---|
| [models](models/) | Standalone interactive room and geometric source |
| [src](src/) | Catalog, browser bench, interpreters, electrical model and C settings implementation |
| [profiles](profiles/) | Release identifiers, sizes and SHA-256 digests |
| [tools](tools/) | Offline builder, review checks, private reporting and optional Ghidra analysis |
| [tests](tests/) | Public checks and isolated tests for authorized firmware owners |
| [docs](docs/) | Research notebook, reproducibility steps and limitations |

## License and independence

The [MIT license](LICENSE) covers the contributed code, drawing and documentation. Vendor materials, local reconstruction outputs and separately installed tools are outside this grant. Model names identify the research subjects. This is an independent project with no manufacturer affiliation. Review [publication boundaries](SECURITY.md) before sharing work.
