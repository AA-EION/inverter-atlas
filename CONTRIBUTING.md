# Contributing

Start with [the test guide](docs/testing.md) and [the publication checklist](SECURITY.md). Small contributions are welcome, including corrections to a register scale, a failure case for a decoder, improved geometry tests and better explanations of unknowns.

## Add a family

1. Give the family a stable, neutral identifier. Create its own profile manifest and adapter directory. Keep vendor-specific opcodes, memory maps and test expectations out of shared code.
2. Record the release tuple, file roles, byte lengths, SHA-256 fingerprints, processor hypotheses, endianness and address units. Distinguish a confirmed identity from a model inferred from a filename.
3. Add a loader that rejects ambiguous, partial and mixed input. Wire the adapter into the catalog, the browser launch path and private test runner. The existing builder currently targets HESP. A manifest alone cannot add an emulator.
4. Start with one independently testable behavior. Include public synthetic cases and a private test that reads authorized files locally. Keep any new processor toolchain outside the checkout.
5. Publish an evidence table and limitations. Describe what other researchers can reproduce locally. Mark untested paths and hardware assumptions.
6. Update the allowlist, public tests and documentation. Run the release checks in [AGENTS.md](AGENTS.md).

## Observation template

| Field | What to supply |
|---|---|
| Subject | Family, release tuple, file role and public fingerprint |
| Location | Address, units and execution context |
| Procedure | Offline inputs and exact test command |
| Result | Expected and actual outcomes, units and tolerance |
| Evidence | Static observation, interpreter trace, independent model or hardware measurement |
| Unknowns | Alternative explanations and the next distinguishing test |

Submit original code and prose you can contribute under MIT. Link to public documentation where applicable. Keep sensitive details out of public discussions. Provide a short test report with each change.
