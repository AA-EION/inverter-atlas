# Firmware analysis and reconstruction

[Home](../README.md) · [Notebook](findings.md) · [Worked example](../research/hesp/README.md) · [Testing](testing.md)

The repository contains the analysis programs. Disassembly, pseudocode, data tables and reconstructed binaries are generated locally from your own inputs. They are deliberately excluded from publication.

## Check the programs first

Use Python 3.10+ with normal assertions enabled. Supply an extracted release containing both controllers and T5L51.bin. Choose an unused output path outside the project.

```sh
python3 -B tools/recover.py hesp-832 "/path/to/first-package" ../private-preflight --prepare
```

This verifies the three application digests, copies matching inputs to a private work area, infers entry candidates and prepares relocation maps. It needs no Ghidra installation. The second release uses `hesp-833`. The display resources required for the browser are unnecessary here.

## Full analysis

The verified setup used Ghidra 12.2, a compatible JDK and a separate C28x language extension with CLA support and an IACK constructor. The tools use language IDs `TMS320C28x:LE:32:default`, `TMS320C28x:LE:32:cla` and `8051:BE:16:default`. Install compatible tools independently and check these IDs in your installation. The package does not install extensions or alter Ghidra. A stock distribution without these processors cannot complete this step. See [Ghidra](https://github.com/NationalSecurityAgency/ghidra) and the [C28x language project](https://github.com/outlandnish/ghidra-tms320c28x).

```sh
export GHIDRA_HOME="/path/to/ghidra"
python3 -B tools/recover.py hesp-832 "/path/to/first-package" ../private-832
python3 -B tools/recover.py hesp-833 "/path/to/second-package" ../private-833
```

Use separate new directories for every run. Never point the output at a directory containing existing work. Analysis can take several minutes. Read the private logs if a stage fails. Tool revisions and processor definitions may affect the disassembly. The original validation used a local extension build. Reproduction with arbitrary upstream releases remains unverified.

| Stage | What happens |
|---|---|
| Identify | Match the three application hashes against the public manifest. |
| Map | Locate RAM copies, CLA tasks, 8051 inline data and candidate calls. |
| Analyze | Run [Recover.java](../tools/recovery/Recover.java) in temporary Ghidra projects and export listings with inferred functions and approximate decompiler output. |
| Partition | [Export](../tools/recovery/export_source.py) deduplicates aliases, checks instruction bytes and partitions each file into assembly, packed startup records and residual data. |
| Reassemble | [Encode.java](../tools/recovery/Encode.java) handles variant encodings and produces fixed-offset instructions. |
| Link | [The linker](../tools/recovery/link.py) rejects gaps, overlaps and inconsistent region sizes. |
| Compare | [The comparator](../tools/recovery/compare.py) checks the input digest and every output byte. Expect three exact matches per set. |

To test the three exact outputs, follow the [Mac app guide](macos.md#4-test-a-byte-identical-rebuild). Rebuilt binaries remain private.

Inside the private directory, **source** contains fixed-address assembly, initialization records, data directives and image metadata. **recovered** contains listings, estimated pseudocode and comparison notes. **workbench** contains temporary processor inputs, encoded instructions and reconstructed outputs. **input** contains private originals. Keep this whole directory local.

The optional [focused pass](../tools/recovery/LayoutPass.java) is a separate Ghidra script for the first release. Its named functions are hypotheses. The general build does not depend on it. For CPU instruction details consult the [C28x instruction reference](https://www.ti.com/lit/ug/spru430f/spru430f.pdf). A matching build establishes byte preservation, with no guarantee of original variable names, compiler semantics, board operation or a deployable update.
