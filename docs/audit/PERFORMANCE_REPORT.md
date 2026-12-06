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
| Store package                           |          n/a |    364,540 B | 32 files, no source maps                         |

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
