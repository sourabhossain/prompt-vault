# Performance Report: Prompt Vault 1.2.0 (with the 1.1.0 baseline)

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
