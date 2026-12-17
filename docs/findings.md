# HESP research notebook

[Home](../README.md) · [Version comparison](../research/hesp/README.md) · [Reconstruction](recovery.md) · [Verification](testing.md)

The first set combines 8.32.121, 1.07 and 5.34.27. The second combines 8.33.110, 1.09 and 5.34.16. Unless a second address is shown, detailed addresses below refer to the first set. Controller and CLA addresses are hexadecimal **16-bit words**. Display addresses are hexadecimal **bytes**. Register identifiers belong to a separate protocol address space.

**Observed** means read from the supplied programs or seen during a controlled interpreter run. **Derived** identifies an interpretation supported by those observations. **Modeled** marks a choice made to supply an input or approximate a peripheral. None of the measurements below is a physical bench capture.

## What is in each update?

| Release | Program | Size in bytes | Instructions assembled | Startup records | Bytes from instructions | Startup bytes | Other bytes |
|---|---|---:|---:|---:|---:|---:|---:|
| 832 | Main including CLA | 475,136 | 109,170 | 460 | 305,546 | 5,788 | 163,802 |
| 832 | Grid | 65,520 | 7,327 | 14 | 18,810 | 120 | 46,590 |
| 832 | Display | 64,849 | 30,161 | 423 | 58,572 | 4,434 | 1,843 |
| 833 | Main including CLA | 475,136 | 109,270 | 549 | 305,746 | 6,582 | 162,808 |
| 833 | Grid | 65,520 | 7,369 | 34 | 18,926 | 286 | 46,308 |
| 833 | Display | 64,334 | 29,954 | 411 | 58,168 | 4,323 | 1,843 |

**Observed.** A fresh local disassembly, reassembly and comparison matched every byte of all six applications. Instructions, typed startup tables and remaining data are separate inputs to the linker. Some unresolved data may be code. The 832 analysis found 1,113 main, 213 grid, 14 CLA and 884 display function candidates. One display function at D4E8 lacked decompiler output. Alias regions give duplicate instruction addresses, which the exporter reconciles by file offset. Counts can change with the language module.

**What this establishes.** All three application types contain executable instructions readable without a decryption step. The display package also contains a separate high-entropy graphics engine. Its encoding is unresolved. High entropy alone cannot establish encryption. The analyses do not establish signing, signature enforcement, an updater's acceptance rules, or the resident bootloader. The use of a tool such as iPower tells us nothing conclusive about those checks. No modified update was validated. A file digest here identifies bytes and conveys no publisher authentication.

**Identity caveat.** The first main filename identifies HESP48120U200H and F28377S. The second folder identifies HESP4865U140-H, while the main filename names HESP4880U190H and the grid filename names HESP4860U135H. The latter names F28027. The hardware revisions and exact chip markings remain unverified. Keep the sets intact. The second bench rating came from the project owner. Changes between builds cannot be attributed solely to capacity.

## Startup and processor differences

| Observation | 832 | 833 |
|---|---|---|
| Main mapped base, entry and destination | 84000 → 84002 → AA7C6 | 84000 → 84002 → AC3A2 |
| Grid base, entry and destination | 3F0000 → 3F0002 → 3F1D77 | 3F0000 → 3F0002 → 3F2056 |
| Display branch from zero | E1ED | DFE7 |
| Main version stores | 9C48C | A06AB |
| Grid version routine | 3F099A | 3F0E8E |
| Version words, decimal | 832, 121, 107 | 833, 110, 109 |
| Main cold stop at ADC setup | A7405 | A8E7B |
| CLA request | 8FD4A | 93BD9 |
| CLA task 8 entry to stop | 9968 → 9D16 | 99AC → 9D38 |
| Isolated averaging routine | 1807B | 180CF |
| Grid polling after estimated calibration | 3F1AE8 | 3F1DC1 |
| Main settings dispatch | 92007 | 923F0 |
| Profile initializer | A4614 | A3D7B |

**Observed.** Both main applications copy seven program regions and a separate CLA math program into RAM. CLA code starts at file byte 8 and maps to 9000. The two lengths are 16,308 and 15,588 bytes. Eight task vectors were identified in each. Grid code at byte 8 maps to 8030 for 5AC bytes. The 832 grid branch at 3F1D7D occurs after entry. A simulated oscillator failure prevents normal lock progression.

**Factory dependencies.** Both main images read 0703B4. Grid unconditionally calls 3D7C80. These locations are outside the supplied images. Default execution stops there. The behavior is consistent with TI ADC and factory calibration routines. See the [F2802x reference](https://www.ti.com/lit/ug/sprui09a/sprui09a.pdf) and [F2837xS ADC fields](https://raw.githubusercontent.com/TexasInstruments/c2000ware-core-sdk/main/driverlib/f2837xs/driverlib/inc/hw_adc.h).

**Modeled.** Five blank main entries from 0703AC to 0703B4 in steps of two let the application choose its own fallback. A separately authored grid calibration routine sets nominal trims. The grid conversion test applies a signed nine-bit offset and clamps to 12 bits. The main test uses converter B6 and grounds B7. Task 8 executes synchronously. The 832 model schedules task 7 through the observed ePWM3 and ADCA trigger settings. It transfers the sample via 14AE. The 833 startup reads B6 directly. The isolated test uses task 7 or 1 respectively. At 25% and 50% of reference the observed internal results were 738 and 1476 for 832, 750 and 1500 for 833. These are fixture results, with no established physical sensor units.

The main and grid instruction limits in estimated mode are 3,800,000 and 200,000. Traces can stop earlier. Main timers, eCAP, ADC conversion, clock ratios and scheduling are approximate. A repeated polling address does not prove a serviced interrupt or normal control loop.

## Serial memory and configuration

**Observed.** Main programs drive GPIO 91 and 92 as data and clock. At ABC6F and AD931 they send A0, two address bytes, a repeated start and A1. These transactions fit I²C address 50 hex. With a test memory attached, two independent input patterns returned 0314 and 8192 hex at ABC85 or AD947. Both runs also wrote two bytes to private copies. The real component, capacity, page timing, calibration locations and persistence remain unknown.

**Cross-release finding.** In [the E403 study](../research/hesp/README.md), the numeric upper bound moves from 23 to 26 inclusive. Only the earlier handler queues a second key, E20F, when switching to profile 9. Both check queue depth before considering whether the request repeats the current value. The test covers 396 combinations per release. Later consumers of these changes remain unverified.

**832 settings.** The primary key table at 890CC and targets at ADDC4 contain 77 entries, including a repeated 020C. A miss routes through A4767, with 26 descriptors at 89534. AD2A6 performs the lookup and A5EE1 handles a fallback. The second set moves these tables to 89034, 89D16 and 8949C. The [independent C model](../src/settings/settings.c) covers 76 distinct settings decisions for 832 including nine fallback keys. The display sign-in flow is tested separately.

| Experiment | Observed boundary |
|---|---|
| E400 sell limit | Compares against a floating-point rating word at F570. Above the test rating returns status 3. |
| E01F / E020 | With the modeled battery link, discharge stop and restart require a five-point separation. Repeating a stored value can return success with no write. |
| E403 profile selection | For an in-range ID, more than ten pending changes gives status 4. The numeric range exceeds the three profiles tested through initialization. |
| Time words | High byte is hour, low byte is minute. The selected paths reject invalid times. |
| Write queue | ACDFA initializes 1,024 entries. AD5DC queues a key. At capacity the modeled mode-2 path replaces the last slot. A9981 consumes IDs and reads current values. |

A7EC3 maps 1,864 words. AD773 handles internal grid parameters and AA0E4 resolves logical storage indices. Some storage ranges overlap. A mapping does not grant write access. A queued change cannot demonstrate persistence. The C and interpreter paths agreed on 57,456 decision vectors and three full 65,536-input address sweeps. Both could share an interpretation error.

| Protocol range | RAM base | Protocol range | RAM base |
|---|---|---|---|
| 000A–005D | C900 | E000–E05F | CA30 |
| 0100–011B | C954 | E100–E169 | CA90 |
| 0200–0259 | C970 | E200–E261 | CAFA |
| 9D3B–9F4C | F77B | E400–E465 | CB5C |
| DF00–DF0D | C9CA | F000–F061 | CBC2 |
| DF20–DF77 | C9D8 | F800–FA11 | CC24 |

The 832 connection audit classified 31 of 76 checks as feeding modeled behavior, four as partial and 41 as lacking an attached effect. The live *Firmware connections* view separates last requests, values, sources and write outcomes. A read can include spare fields in a block. Unassigned zeros cannot establish absent functionality.

## Display resources and navigation

The DWIN_SET folder is the separate panel package. The T5L51 application runs on an 8051 interpreter. File 13 describes touches, 14 describes widgets, 22 initializes variables, and libraries 23 and 42 provide backgrounds and icons. The larger package also supplied fonts, configuration and a graphics engine. The bench implements the observed rendering behavior independently. The 832 inventory found 5,894 JPEG streams, 3,783 display records and 953 touch rectangles. Substituting graphics on physical equipment remains untested.

The display routine E128 appends 18-byte descriptors and E796 looks up selections. The interpreter identified 113 live navigation entries. Layout 255 contains 13 descriptors resembling the five-row menus embedded in pages 18, 24, 40 and 54. Pages 15 and 52 use different label positions. No standalone page 255 was established.

**Observed navigation from Home, 832.** Use *Hidden screens & shortcuts* for one ordinary action at a time. Page 41 is the normal prompt. The guide leaves all sign-in and confirmation steps to the operator.

| Destination | Page sequence |
|---|---|
| Auto Test, then View records | 63 → 38 → 39 for frequency records |
| DC bus readings | 63 → 6 → 34 → 79 |
| Generator second leg | 63 → 103 → 104 |
| Battery diagnostics | 63 → 7 → 41 → 17 → 78 |
| Output voltages | 63 → 7 → 41 → 97 → 51 |
| Peak shaving | 63 → 7 → 41 → 23 → 102 |
| Enter Service | 63 → 7 → 41 → 23 → 30 |
| Generator controls | 63 → 7 → 41 → 111 → 46 |
| Meter and loads | 63 → 7 → 41 → 111 → 47 → 80 |

The bench shortcut holds the virtual Down and Confirm contacts on Home. The display requests page 38. Enter Service concerns grid connection criteria. No Easter egg or separate technician login was established. Diagnostics, generator and split-bus displays can lack source data. The test keypad uses a local session value, with separate enter and confirm actions and masked activity logging.

Menu, Up, Down and Confirm pulse P2.3, P2.4, P2.5 and P3.0 low. Indicators use P2.6, P2.7 and P3.1. P0.0 is unidentified. UART4 exchanges Modbus frames with the test peer. UART2 accepted test bytes. UART3 and UART5 were disabled in the observed run. These numbers are display interfaces, with no established external connector assignments.

## Grid limits, history and energy

The selected profile routine initializes Italy, Germany and Europe test profiles. Thresholds start at E404 and delays at E405 with a four-word stride across eight stages. Voltage uses tenths of volts, frequency hundredths of hertz and delay units of 20 ms. Record pairs start at FA00 and FA01. In record mode the top bit of the reading selects a failure icon. Address 99D4 reads an index from 1 through 8. An empty record can display a normal icon. No physical self-test took place.

The instruction path includes AC1AD voltage conversion and stops before validation at A867F. Delay becomes milliseconds, frequency becomes millihertz and voltage becomes ten-thousandths of a selected reference. Tests cover 1,512 combinations across 16 inputs and three profiles. Under the Europe fixture a 190 V event caused an estimated trip at 1.34 s followed by 40 ms to open the virtual relay. These timings and the debounce, hysteresis and contact logic are model behavior.

**Fault history.** At 9B79C the 832 logger compares four alarm words for new faults. Tests of codes 1–63 excluded 1, 3, 4, 23, 24, 30, 31, 32, 35, 45, 55, 58 and 59. A held or inhibited alarm does not create another record. AB284 writes a code and three time words at CC24 plus 16 words per slot. The 12 unavailable samples selected via 87C1B are zero in the fixture. The ring wraps at 32. Page 11 polls F800 through F9F0 in steps of 10 hex. The local store retains simulated history separately from the display.

**Energy.** Pages 10 and 13 read seven-day blocks starting at F000, F007, F00E, F015, F01C and F023 for PV, charge, discharge, grid charge, load and grid-to-load energy. Page 14 requests daily counters. Page 9 reads low-word-first totals for PV, load, battery charge, discharge, grid charge, grid contribution and exports at F038, F03A, F050, F052, F054, F048 and F032. The model accumulates watt-hours and supplies 100 Wh units.

**Electrical fixture.** Grid L2 current is 0238, load L2 current 0230 and power 0232. Manual edits couple seven voltage, current and power channels. Grid watts carry direction and positive battery current denotes discharge. Available PV can be curtailed. Grid support, charge limits, unbalanced loads, failed relay and island overload are repeatable scenarios. The 3 kW export and 50% reserve example transfers the load to the grid and allows solar recharge. It does not automatically replenish a depleted reserve from the grid. See [the boundaries of the model](architecture.md).
