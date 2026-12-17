# Responsible use and publication

Inverter Atlas publishes reverse engineering methods, research findings and independent source implementations. Keep investigations separate from installed systems. The optional simulator cannot establish safe grid settings, device compatibility or update acceptance.

## Local research

Keep third-party inputs and intermediate results in a separate local workspace. Record what is known about each source without inventing permission or endorsement. The checklist below applies to material proposed for publication. This project cannot grant rights over third-party files.

## Material for the public repository

* Original code, original diagrams, independently authored tests and factual observations with sources.
* Reviewed file fingerprints, byte sizes and non-sensitive address maps for interoperability.
* The creator's interactive equipment room, included with their express permission.

Keep firmware packages, extracted or reconstructed software, display images and fonts, manuals, service tools, raw bus traffic, personal identifiers, credentials, board photographs and chip dumps private. Do not paste them into issues or CI logs. A filename change, base64 conversion or a pseudocode export does not make that material appropriate to share.

## Before publishing

1. Run `make test` and `make audit`. The audit checks file types, embedded payload indicators and links. It cannot determine rights or establish that a release is legally risk-free.
2. Review pending files, staged changes and commit history. Check the generated archive separately. Only share the source folder or an archive made from its reviewed files. Never upload the surrounding research workspace.
3. Confirm the rights to distribute each proposed contribution. The MIT grant covers the work in this repository. Consult qualified counsel if ownership, local interoperability rules or distribution rights are unclear.

## Reporting a concern

Use the hosting platform's private vulnerability reporting option if available, or contact a maintainer privately. Provide an affected profile, version and minimal harmless reproducer. Avoid including secrets, exploit details, proprietary files or device access information in public reports. If private material is accidentally included, stop distribution, notify the owner and coordinate remediation before releasing again.
