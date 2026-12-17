# HESP · Grid profile selection across releases

[Project](../../README.md) · [Firmware notebook](../../docs/findings.md) · [C source](profile.c) · [Test vectors](../../tests/hesp/profile.cjs)

**Question.** Does a write to register `0xE403` have the same effect in both main controller releases?

**Finding.** Version 8.33.110 accepts three additional profile IDs. The 8.32.121 handler also queues a change to `0xE20F` when the profile changes to 9. The 8.33.110 handler only queues the profile ID in the same test. Both handlers check the proposed value before checking queue depth.

## Locate the decision

All addresses in this table are C28x **word addresses** in the main processor's address space. Register IDs are protocol identifiers. Each column belongs to a separate [matched release](../../profiles/hesp.json).

| Landmark | 8.32.121 | 8.33.110 |
|---|---|---|
| Settings dispatcher | `092007` | `0923F0` |
| Key table base | `0890CC` | `089034` |
| Branch table base | `0ADDC4` | `089D16` |
| Selected handler | `09216E` | `09253E` |
| RAM word for E403 | `00CB5F` | `00CB6B` |
| Queue depth reader | `0ADC59` | `0AFA7F` |
| Notification routine | `0AD5DC` | `0AF403` |

The [instruction runner](../../src/hesp/controller.js) resolves each key to the first matching branch pointer. The comparison test checks the pointer, the execution trace and the RAM destination. This matters because the handler moved between builds.

The earlier handler rejects values starting at 24. The later handler uses 27. Both reject an otherwise valid request when more than ten changes are pending. Only then do they compare the request with the current setting. A successful return can therefore mean that nothing changed.

## Reproduce with public source

Run `make research` with Make and a C99 compiler. The program invokes the [existing 8.32 settings model](../../src/settings/settings.c) and a [8.33 profile function](../../src/settings/settings.c) scoped to this handler. The test uses variant 2. Initial values, requested values and queue depths below are decimal.

| Prior | Requested | Pending | 8.32.121 | 8.33.110 |
|---:|---:|---:|---|---|
| 0 | 9 | 10 | E403 = 9, then E20F = 1 | E403 = 9 |
| 9 | 9 | 10 | Unchanged | Unchanged |
| 0 | 24 | 0 | Out of range | E403 = 24 |
| 0 | 26 | 0 | Out of range | E403 = 26 |
| 0 | 27 | 0 | Out of range | Out of range |
| 0 | 24 | 11 | Out of range | Queue busy |

The last row distinguishes two possible causes of rejection in a single experiment. Version 8.32.121 returns status 3 before it checks queue depth. Version 8.33.110 accepts the numeric range and returns status 4 at the queue check. Status 0 denotes completion, including an unchanged setting.

The [Mac app](../../docs/macos.md) runs these same C decisions from an interactive form.

## Verify against the applications

Use a local copy of each [release set](../../docs/testing.md#select-a-private-package) and Node.js 22 or later. Run these commands from the project root. They use the local instruction interpreter without launching a browser.

```sh
ATLAS_ID=hesp-832 ATLAS_DIR="/path/to/first-package" make verify-profile
ATLAS_ID=hesp-833 ATLAS_DIR="/path/to/second-package" make verify-profile
```

The test evaluates 33 requested values (0 through 28, 255, 256, 265 and 65535), two prior IDs (0 and 9), two initial E20F values (0 and 1) and three queue depths (0, 10 and 11). Each release passed all **396 cases** for return status, resulting values, queue depth and ordered notifications. The extra values above 255 check that a truncated low byte cannot silently select a valid profile.

## Limits and next question

This experiment ends at the handler's return. The queue contains keys for later processing. The test does not establish persistent storage, a physical relay response, grid compliance, or the names of the additional profiles. The next question is whether a downstream consumer applies equivalent changes to E20F on 8.33.110. That requires a separate trace of the queue consumer.
