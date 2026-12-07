# Performance Report: Prompt Vault 1.2.0 (with the 1.1.0 baseline)

## Final quality gate: 1.1.0 and 1.2.0 side by side (2026-12-07)

**Method.** Same harness as the previous section (`scripts/perf-bench.mjs`), with four changes:

- Readiness is now polled with a 2 ms timer. Chrome throttles `requestAnimationFrame` in
  background targets, which had produced a 119 ms outlier at 10 prompts (PV-087).
- New: time until the whole list is built (`allRows`).
- New: in-page browse open time.
- New: idle main-thread task time per 10 s on a web page with the content script.

Setup:

- Each build runs in a fresh headless Chrome 158 profile on the same Linux machine, and the two
  builds alternate at each size.
- 15 runs per surface (options 8, Quick Capture 8, workflows 5). Medians and p95 are reported.
- 1.1.0 is commit `ac89939` rebuilt from source. 1.2.0 is the final code of this round.
- Before the run, no headless Chrome was left from earlier scripts and nothing else was
  started during it. The user's own browser was not touched.
- An earlier run in this round overlapped with the test suite and was discarded: it showed
  1.2's search round trip at 4.0 ms against 1.8 ms at 1,000 prompts. That turned out to be
  noise, and the clean run below shows 1.5 against 1.6 ms.
- Raw data: `node_modules/.cache/perf-final3.json`. Headless numbers on one machine are
  indicative: compare the columns, not the absolute values.

| Prompts | Metric (median / p95, ms)           |       1.1.0 |       1.2.0 |
| ------: | ----------------------------------- | ----------: | ----------: |
|      10 | Popup warm, first row               |     43 / 44 |     44 / 58 |
|      10 | Options library                     |     45 / 50 |     48 / 53 |
|      10 | Service-worker search round trip    |   0.5 / 0.9 |     0.6 / 1 |
|     100 | Popup warm, first row               |    83 / 118 |     67 / 76 |
|     100 | Options library                     |    95 / 104 |     62 / 69 |
|   1,000 | Popup first open                    |         526 |         122 |
|   1,000 | Popup warm, first row               |   492 / 755 |   203 / 275 |
|   1,000 | Side panel, first row               |   507 / 617 |   211 / 250 |
|   1,000 | Options library, first row          |   507 / 915 |   198 / 216 |
|   1,000 | Popup, whole list built             |   527 / 576 |   232 / 366 |
|   1,000 | Library search incl. 90 ms debounce |   106 / 138 |    96 / 111 |
|   1,000 | Service-worker search round trip    |   1.6 / 4.5 |   1.5 / 3.8 |
|   1,000 | In-page `//` to list                |     67 / 83 |     63 / 77 |
|   1,000 | Insertion (Tab to text in field)    |       6 / 9 |       3 / 9 |
|   1,000 | Browse (Alt+Shift+P) open           |     17 / 33 |     23 / 33 |
|   1,000 | Quick Capture window ready          |         n/a |     47 / 65 |
|   5,000 | Popup first open                    |        2322 |         367 |
|   5,000 | Popup warm, first row               | 2353 / 2753 |   585 / 681 |
|   5,000 | Side panel, first row               | 2242 / 2662 |   570 / 725 |
|   5,000 | Options library, first row          | 2473 / 2802 |   563 / 651 |
|   5,000 | Popup, whole list built             | 2234 / 2580 | 1129 / 1312 |
|   5,000 | Options, whole list built           | 2451 / 2697 | 1031 / 1052 |
|   5,000 | Library search incl. 90 ms debounce |   174 / 377 |   105 / 123 |
|   5,000 | Service-worker search round trip    |  8.6 / 25.3 |  5.0 / 16.1 |
|   5,000 | In-page `//` to list                |   105 / 152 |   103 / 200 |
|   5,000 | Insertion (Tab to text in field)    |       5 / 8 |      5 / 10 |
|   5,000 | Browse open                         |     21 / 33 |     21 / 31 |
|   5,000 | Quick Capture window ready          |         n/a |    78 / 102 |
|   5,000 | Workflows view ready                |         n/a |   263 / 296 |

**Memory and idle CPU** (one sample each, no forced garbage collection, so only a rough guide):

| Prompts | Options page JS heap (1.1 / 1.2) | Web page JS heap with the content script (1.1 / 1.2) | Idle task time on a web page per 10 s (1.1 / 1.2) |
| ------: | -------------------------------- | ---------------------------------------------------- | ------------------------------------------------- |
|      10 | 3.7 / 4.7 MB                     | 1.38 / 1.43 MB                                       | 6 / 7 ms                                          |
|   1,000 | 29.3 / 34.9 MB                   | 1.42 / 1.53 MB                                       | 8 / 8 ms                                          |
|   5,000 | 26.5 / 27.8 MB                   | 1.36 / 1.40 MB                                       | 10 / 7 ms                                         |

The 100-prompt heap sample (3.1 / 32.7 MB) was taken before garbage collection on the 1.2 side
and is left out as unreliable.

**Reading.**

- At 1,000 and 5,000 prompts the first rows of the popup, side panel and options list appear
  2.4 to 4.4 times sooner than in 1.1 (PV-067). The whole list is built about 2 times sooner.
- Search, insertion, the in-page list and browse are equal or faster.
- At 10 prompts both builds are about 45 ms (within noise).
- The in-page `//` p95 at 5,000 (200 against 152 ms) is one slow run in 15; the medians are
  equal.
- Idle CPU on web pages is the same: about 7 ms of main-thread tasks per 10 s.

**Not measured.** Service-worker memory and idle CPU (the worker had already stopped when
sampled, which is itself the expected idle state), real (non-headless) Chrome, other machines,
Windows and macOS, libraries above 5,000 prompts, and the cost of a sync write. The sync clash
guard reads the local repair copy once more per write, which was not timed separately.

---

## Final stabilization: 1.1.0 and 1.2.0 side by side (2026-12-07)

**Method.** `scripts/perf-bench.mjs` (`npm run bench`) loads each built extension into a fresh
headless Chrome 158 profile on the same Linux machine, imports a library of the given size
through the real Data page, then measures each surface 15 times (options and Quick Capture 8
times, workflows 5) and reports the median and the 95th percentile. Timings are measured inside
the page from navigation start until the first prompt row (or the field) exists. 1.1.0 is commit
`ac89939` built from source; 1.2.0 is the final build. Raw data:
`node_modules/.cache/perf-final.json`. Headless numbers on one machine are indicative; compare
the two columns, not absolute values. During the final run, a few idle headless Chrome
processes left over from earlier scratch scripts were still running. Both builds ran
interleaved under the same conditions, so the comparison holds, but the absolute numbers may be
slightly high.

**Two problems found and fixed in this round.**

- **PV-068 (regression against 1.1, fixed).** In the first benchmark run of this round the service-worker search was 11.1 ms median
  at 5,000 prompts against 4.8 ms in 1.1: 1.2 normalized every prompt body to NFC on every
  keystroke (needed for Bangla). The normalized text is now kept per prompt object and checked
  against the raw text. After the fix: 4.4 ms.
- **PV-067 (shared with 1.1, partially resolved).** The popup, side panel and options list laid
  out every row before the first appeared: 2.8 s at 5,000 prompts. A profile showed most of the
  time was layout forced by focusing the search box. Rows outside the visible area now use
  `content-visibility: auto`. Result: about 1.0 s at 5,000 and 0.2 s at 1,000. Building the
  rows (JavaScript) still takes most of the remaining time; rendering only the visible rows
  would remove it but changes scroll and focus behaviour, so it was left for after the feature
  freeze.

**10 prompts**

| Metric                                                 |     1.1.0 |     1.2.0 |
| ------------------------------------------------------ | --------: | --------: |
| Popup, first open (ms)                                 |        50 |        39 |
| Popup, warm, median / p95 (ms)                         |   41 / 45 |   35 / 44 |
| Side panel, warm, median / p95 (ms)                    |   42 / 50 |   36 / 47 |
| Options library, median / p95 (ms)                     |   42 / 65 |   46 / 66 |
| Library search incl. 90 ms debounce, median / p95 (ms) |   91 / 93 |   91 / 93 |
| Service-worker SEARCH round trip, median / p95 (ms)    | 0.5 / 0.8 | 0.6 / 0.9 |
| In-page `//` to list, median / p95 (ms)                |   47 / 69 |   53 / 71 |
| Insertion (Tab to text in field), median / p95 (ms)    |    3 / 13 |     3 / 6 |
| Quick Capture window ready, median / p95 (ms)          |       n/a |   38 / 69 |
| Workflows view ready, median / p95 (ms)                |       n/a |   53 / 56 |
| Options page JS heap                                   | 14,239 KB | 12,699 KB |
| Web page JS heap with the content script               |  1,355 KB |  1,400 KB |

**100 prompts**

| Metric                                                 |     1.1.0 |     1.2.0 |
| ------------------------------------------------------ | --------: | --------: |
| Popup, first open (ms)                                 |        88 |        57 |
| Popup, warm, median / p95 (ms)                         |   81 / 96 |   60 / 75 |
| Side panel, warm, median / p95 (ms)                    |  84 / 112 |   56 / 66 |
| Options library, median / p95 (ms)                     |  98 / 122 |   73 / 97 |
| Library search incl. 90 ms debounce, median / p95 (ms) |  92 / 100 |  92 / 105 |
| Service-worker SEARCH round trip, median / p95 (ms)    | 0.6 / 1.9 | 0.6 / 1.1 |
| In-page `//` to list, median / p95 (ms)                |   51 / 83 |   53 / 68 |
| Insertion (Tab to text in field), median / p95 (ms)    |    3 / 14 |    3 / 21 |
| Quick Capture window ready, median / p95 (ms)          |       n/a |   40 / 65 |
| Workflows view ready, median / p95 (ms)                |       n/a |   48 / 54 |
| Options page JS heap                                   | 16,172 KB | 24,147 KB |
| Web page JS heap with the content script               |  1,376 KB |  1,401 KB |

**1,000 prompts**

| Metric                                                 |     1.1.0 |     1.2.0 |
| ------------------------------------------------------ | --------: | --------: |
| Popup, first open (ms)                                 |       479 |       209 |
| Popup, warm, median / p95 (ms)                         | 488 / 581 | 216 / 353 |
| Side panel, warm, median / p95 (ms)                    | 489 / 675 | 224 / 275 |
| Options library, median / p95 (ms)                     | 521 / 620 | 213 / 333 |
| Library search incl. 90 ms debounce, median / p95 (ms) | 105 / 138 |  96 / 133 |
| Service-worker SEARCH round trip, median / p95 (ms)    | 1.4 / 3.5 | 1.9 / 4.6 |
| In-page `//` to list, median / p95 (ms)                |   68 / 86 |   62 / 69 |
| Insertion (Tab to text in field), median / p95 (ms)    |     5 / 6 |    3 / 11 |
| Quick Capture window ready, median / p95 (ms)          |       n/a |  50 / 114 |
| Workflows view ready, median / p95 (ms)                |       n/a |   72 / 93 |
| Options page JS heap                                   | 36,919 KB | 42,121 KB |
| Web page JS heap with the content script               |  1,432 KB |  1,491 KB |

**5,000 prompts**

| Metric                                                 |       1.1.0 |       1.2.0 |
| ------------------------------------------------------ | ----------: | ----------: |
| Popup, first open (ms)                                 |        2186 |        1009 |
| Popup, warm, median / p95 (ms)                         | 2371 / 2734 | 1037 / 1222 |
| Side panel, warm, median / p95 (ms)                    | 2318 / 2692 |  987 / 1299 |
| Options library, median / p95 (ms)                     | 2422 / 2811 |  958 / 1133 |
| Library search incl. 90 ms debounce, median / p95 (ms) |   157 / 521 |   134 / 336 |
| Service-worker SEARCH round trip, median / p95 (ms)    |  5.3 / 13.3 |  4.4 / 14.4 |
| In-page `//` to list, median / p95 (ms)                |   112 / 187 |   104 / 134 |
| Insertion (Tab to text in field), median / p95 (ms)    |      4 / 14 |      3 / 11 |
| Quick Capture window ready, median / p95 (ms)          |         n/a |   103 / 277 |
| Workflows view ready, median / p95 (ms)                |         n/a |   240 / 292 |
| Options page JS heap                                   |   35,231 KB |   32,846 KB |
| Web page JS heap with the content script               |    1,329 KB |    1,368 KB |

**Reading.**

- From 100 prompts up, every page-load measure is faster in 1.2 than in 1.1: popup, side
  panel and options are about 2.2 times faster at 1,000 and 5,000 prompts.
- At 10 prompts both are about 40 ms.
- The in-page list (`//` to list) and insertion are equal within noise.
- The service-worker search is 0.5 ms slower at 1,000 prompts (1.9 against 1.4 ms median) and
  faster at 5,000. It sits behind a 90 ms typing debounce, so a user cannot see the difference.

**Bundle.**

| Item                                                        | 1.1.0             | 1.2.0             |
| ----------------------------------------------------------- | ----------------- | ----------------- |
| `dist/` without source maps                                 | 744,463 B         | 1,125,373 B       |
| Content script (runs on every page)                         | 72,662 B          | 78,359 B          |
| Web page JS heap with the content script (range over sizes) | 1,329 to 1,432 KB | 1,368 to 1,491 KB |

**Not measured.** Service-worker memory (the worker was idle and not attached when sampled), CPU
time per surface, real (non-headless) Chrome, other machines, and libraries above 5,000 prompts.

---

## 1.2.0 before and after (2026-12-06)

Same machine, Chrome 158 headless, `scripts/e2e-audit.mjs`, one run. "1.1.0" is the final
column of the 1.1 report below (same script and machine); bundle sizes for 1.1.0 were measured
again from commit `ac89939` built in a temporary worktree.

| Metric                                       |       1.1.0 |       1.2.0 | Note                                                   |
| -------------------------------------------- | ----------: | ----------: | ------------------------------------------------------ |
| Popup ready, cold                            |       80 ms |       77 ms | single sample                                          |
| Popup ready, warm median                     |       50 ms |       48 ms | now also reads the extras record and the active tab    |
| Side panel ready, warm median                |       46 ms |       48 ms | within noise                                           |
| Options ready, warm median                   |       49 ms |       50 ms |                                                        |
| Options ready with 1,001 prompts             |      359 ms |      359 ms |                                                        |
| Search "gamma" (1,001 prompts)               |      131 ms |      129 ms | includes debounce                                      |
| Search "bulk prompt 77"                      |      104 ms |      101 ms |                                                        |
| Search Bangla "যুক্তাক্ষর"                   |       98 ms |       99 ms |                                                        |
| Search "lorem" (matches all)                 |      157 ms |      144 ms |                                                        |
| Search no match                              |      120 ms |      116 ms |                                                        |
| In-page list open, median of 120             |      108 ms |      109 ms | includes typing two keys                               |
| Listeners after 120 list cycles              |     flat 87 |     flat 87 | no leak                                                |
| Content script, page heap with the extension |    1,083 KB |    1,089 KB | 2 frames                                               |
| Content script, listeners on the page        |          36 |          36 |                                                        |
| Content script bundle                        |    72,662 B |    78,090 B | +7.5 %: site rules, new field kinds, selection         |
| Unpacked `dist/`                             | 1,407,435 B | 2,262,131 B | +61 %; 1,154,309 B of it are source maps (not shipped) |
| `dist/` without source maps                  |   744,463 B | 1,107,822 B | +49 %: 17 views, 68 templates, Quick Capture page      |
| Store package (zip)                          |   364,549 B |   458,075 B | +26 %                                                  |

**Reading:** runtime numbers are unchanged within noise. The growth is in download size, mostly
the options page (new views and the template gallery, which is bundled so it works offline). The
content script that runs on every page grew 5.4 KB. The template gallery could be split into a
lazily loaded chunk later; it is not loaded by the popup, side panel or content script today.

Not measured for 1.2: the Quick Capture window open time, bulk actions on 1,000 prompts, CSV
import of a large file.

---

# Performance Report: Prompt Vault 1.1.0 pre-release audit

## Method

- **Where:** Google Chrome 158.0.8127.107, `--headless=new`, `--disable-gpu`, fresh temporary
  profiles, Linux 6.8 x86_64. Headless timings are lower than a real window with a GPU and
  extensions; treat them as relative numbers, not as user-perceived latency.
- **Tool:** `scripts/e2e-audit.mjs` over the DevTools protocol. Raw output:
  `node_modules/.cache/audit/e2e-baseline/results.json` (base commit `ab1fd6c`) and
  `node_modules/.cache/audit/e2e-fixed/results.json` (final).
- **Page ready:** time from `Target.createTarget` to the page's first meaningful element, one cold
  load and five warm loads; the median of the warm loads is reported.
- **Search:** typed into the options search on a 1,001-prompt library; a `MutationObserver`
  marks when the results changed. The figure **includes** the input debounce.
- **In-page list:** time from the first `/` key to the list being visible, typing two keys over
  CDP (12 ms apart), median of 120 cycles.
- **Memory:** `HeapProfiler.collectGarbage`, then `Performance.getMetrics` (`JSHeapUsedSize`)
  and `Memory.getDOMCounters`.
- **Content-script cost:** the same local test page (a textarea, a contenteditable, an input and
  one `srcdoc` iframe) in a profile without the extension versus one with it, three loads each.
- Single machine, single run per build; differences under about 10 % are within noise.

## Results

| Metric                                  |     Baseline |        Final | Note                                             |
| --------------------------------------- | -----------: | -----------: | ------------------------------------------------ |
| Popup ready, cold                       |        63 ms |        80 ms | cold single sample, noisy                        |
| Popup ready, warm median                |        45 ms |        50 ms | within noise                                     |
| Side panel ready, warm median           |        48 ms |        46 ms |                                                  |
| Options ready, warm median              |        47 ms |        49 ms |                                                  |
| Options ready with 1,001 prompts        |       312 ms |       359 ms | 333 ms on the packaged build; see below          |
| Search "gamma" (1,001 prompts)          |       143 ms |       131 ms | includes debounce                                |
| Search "bulk prompt 77"                 |       107 ms |       104 ms |                                                  |
| Search Bangla "যুক্তাক্ষর"              |        96 ms |        98 ms |                                                  |
| Search "lorem" (matches all)            |       155 ms |       157 ms |                                                  |
| Search no match                         |       114 ms |       120 ms |                                                  |
| In-page list open, median of 120        |       109 ms |       108 ms | includes typing two keys                         |
| Listeners after 120 list cycles         |      flat 87 |      flat 87 |                                                  |
| DOM growth above control, 80 cycles     |          n/a |            0 | see TEST_REPORT.md section 4                     |
| Content script, heap per frame          | about 266 KB | about 236 KB | final page has 2 frames with the script          |
| Content script, listeners per frame     |           18 |           18 | final: 36 on the page = 2 frames x 18            |
| Content script, DOM nodes added at load |            0 |            0 | UI is built only on first trigger                |
| Content script, `ScriptDuration`        |         0 ms |         0 ms | below this metric's resolution; Not Verified     |
| Unpacked `dist/` size                   |  1,373,393 B |  1,406,087 B | +2.4 %; 21,278 B of the 32,694 B are source maps |
| Store package                           |          n/a |    364,549 B | 32 files, no source maps                         |

The final build runs the content script in one more frame on the test page (the `srcdoc`
iframe, PV-007), which is why page-level heap (611 -> 1,083 KB) and listeners (0 -> 36) are higher
than the baseline (611 -> 877 KB, 18). Per frame the cost did not grow.

**Options with 1,001 prompts:** 312 ms on the baseline, 359 ms on the final `dist/` and 333 ms on
the final packaged build, one run each. The spread between two runs of the same code (26 ms) is
about half the difference, so a regression of at most about 10 % is possible; the new per-read
hash check (PV-005) is the plausible cause if it is real. Not profiled further. Acceptable for a
1,001-prompt library; typical libraries are under 100 prompts.

## Not measured

- Real-window paint and input latency with a GPU (headless only).
- Low-end hardware, battery, CPU throttling.
- Interaction to Next Paint on real third-party sites.
- Service-worker cold start in isolation (it is included in the "after the SW is stopped" flow,
  which passed but was not timed).
