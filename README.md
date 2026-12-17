# Inverter Atlas

**An open-source project for reverse engineering solar inverter firmware.** Our goal is to document firmware across manufacturers, explain what changes between releases, and publish readable source for the behavior we can verify.

[Research notebook](docs/findings.md) · [Source reconstruction](docs/recovery.md) · [Version comparison](research/hesp/README.md) · [Contributing](CONTRIBUTING.md)

![SRNE HESP 8.32.121 main image. Of 475,136 bytes, assembly accounts for 305,546, startup records for 5,788 and other data for 163,802.](docs/banner.svg)

## Research coverage

The first family under investigation is **SRNE HESP**. Each release contains a main controller application, a grid controller application and a display program. The project tracks them together by [SHA-256 fingerprint](profiles/hesp.json).

| Release | Main controller | Grid controller | Display | Static reconstruction |
|---|---|---|---|---|
| `hesp-832` | 8.32.121 | 1.07 | 5.34.27 | 3 of 3 byte-identical |
| `hesp-833` | 8.33.110 | 1.09 | 5.34.16 | 3 of 3 byte-identical |

The reconstruction preserves unclassified bytes alongside assembled instructions and decoded startup records. A byte match confirms that the reconstruction reproduces the input. The original high-level source, symbols and hardware calibration remain unavailable. Conflicting model identifiers in the second package also leave its exact board revision open.

## Case study · Grid profile selection

What happens when the controller receives a new grid profile? Tracing register `0xE403` revealed two changes in the main application.

| Handler behavior | 8.32.121 | 8.33.110 |
|---|---|---|
| Profile IDs accepted with an empty queue | 0–23 | 0–26 |
| Notifications when changing from profile 0 to 9 | `E403`, then `E20F` | `E403` only |
| Handler address in C28x words | `0x09216E` | `0x09253E` |

The [case study](research/hesp/README.md) follows the dispatch table into both handlers. We compared the [C reconstruction](research/hesp/profile.c) with the original instructions on **396 test cases per release**. The result describes setting validation and queued changes. It does not establish which grid standards a physical unit supports.

### Reproduce the comparison

With Make and a C99 compiler, run this from the repository root.

```sh
make research
```

This prints the reconstructed decisions side by side. It requires no vendor files, browser or attached hardware. To check the original instructions yourself, follow the [private verification procedure](research/hesp/README.md#verify-against-the-applications).

## Reconstruct a release

The [Ghidra workflow](docs/recovery.md) starts from three local application images. It identifies entry points and RAM copies, separates instructions from startup records and other data, and checks each rebuilt program against the input. For a first pass, run the following with Python 3.10+ and a new output directory outside the checkout.

```sh
python3 -B tools/recover.py hesp-832 "/path/to/extracted-release" ../private-preflight --prepare
```

This step checks the three fingerprints and prepares the memory maps without Ghidra. Keep the output private.

## Follow the evidence

| Research question | Start here |
|---|---|
| Where does execution start, and what moves into RAM? | [Entry points and startup](docs/findings.md#startup-and-processor-differences) · [Ghidra analysis](tools/recovery/Recover.java) |
| How do register writes reach memory? | [Address maps and queues](docs/findings.md#serial-memory-and-configuration) · [C99 implementation](src/settings/settings.c) |
| How does the panel select pages and read faults? | [Display records](docs/findings.md#display-resources-and-navigation) · [Fault history](docs/findings.md#grid-limits-history-and-energy) |
| Can the programs be rebuilt from local inputs? | [Recovery procedure](docs/recovery.md) · [Analysis scripts](tools/recovery/) |
| Which conclusions still need measurements? | [Evidence and open questions](docs/architecture.md) |

The broader settings study covers 76 register decisions in 8.32.121. Its C implementation agreed with the instruction interpreter on 57,456 test cases. Extending that comparison to other releases is an open research task.

## Validation tools

**[Build the local macOS app](docs/macos.md)** with `make mac-check`. Choose **Firmware package** to load verified original or reassembled programs. Choose **Reconstructed C** to test recovered settings logic without vendor files. The source implementation covers selected routines only.

Run `make test` for the public regression suite and `make audit` to review the source distribution. The [optional simulator](docs/testing.md#interactive-simulator) helps examine display traffic, selected routines and startup traces. Its electrical model runs separately from the controller programs. No physical inverter is required.

## Contributing

Local analysis and public distribution are separate steps. You can study user-supplied files offline without adding them to this repository. A missing redistribution license or a manufacturer disclaimer alone does not trigger a project approval requirement. Keep firmware and generated listings private and review any proposed public contribution against the [publication policy](SECURITY.md).

Contributions can start with a single documented register, a corrected address, or a reproducible finding from another family. See the [research contribution guide](CONTRIBUTING.md) and [instructions for coding agents](AGENTS.md).

[MIT license](LICENSE) for the contributed code, documentation and drawing. Firmware, extracted assets and private reconstruction outputs are excluded. Inverter Atlas is independent of the manufacturers it studies.
