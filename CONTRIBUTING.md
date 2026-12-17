# Contributing firmware research

A useful contribution answers a specific question about a specific release. Examples include locating a reset branch, correcting a register scale, separating data from instructions or reproducing a change between two versions. A new family can begin with a single supported observation.

Read the [HESP case study](research/hesp/README.md) for an example and the [publication policy](SECURITY.md) before preparing material.

## Submit a finding

| Include | Example from the HESP study |
|---|---|
| Question | Did the accepted range for E403 change? |
| Scope | Main applications 8.32.121 and 8.33.110, identified by their manifest entries |
| Location | C28x word addresses 09216E and 09253E |
| Method | Resolve the branch table, follow the checks and compare isolated instruction results |
| Control | Keep the prior profile and queue depth constant |
| Result | Request 24 returns status 3 on the first release and 0 on the second with an empty queue |
| Limit | Acceptance by a handler does not prove implementation of a grid standard |

Label each observation as static analysis, interpreter execution, reconstructed source, a modeling assumption or an independent hardware measurement. Include counterexamples and explain how another researcher could disprove the interpretation.

## Add a firmware family

1. Start a report under `research/<family>/`. Identify the manufacturer, family, release identifiers and uncertain board revisions. Distinguish processor markings from filename clues.
2. Record file roles, sizes, SHA-256 fingerprints and address units. Include endianness, entry points, data regions and relocation evidence as they become known.
3. Keep family-specific discovery rules separate from the general recovery tools. Reject incomplete or mixed input sets. Preserve all unclassified bytes privately and state the coverage of the disassembly.
4. Where behavior is understood, write an independent implementation and a small public regression test. Describe how an authorized researcher can compare it against local inputs.
5. Add simulator support only when it helps answer a documented question. A browser interface is optional. Contributions to the research archive can stand on their own.

## Prepare a pull request

* Keep vendor images, listings, graphics, raw traces and generated binaries outside the checkout. Submit original code and prose you can contribute under MIT.
* Add reviewed public files by exact path to the allowlist in `.gitignore`. Confirm the staged changes match the proposed contribution.
* Run `make test` and `make audit`. For changes to recovery or instruction behavior, run the relevant [private checks](docs/testing.md) when authorized inputs are available.
* Report the profile, method, test results, remaining uncertainties and any checks you could not run. Keep sensitive details out of public discussion.

[Recovery procedure](docs/recovery.md) · [Evidence standards](docs/architecture.md) · [Instructions for coding agents](AGENTS.md)
