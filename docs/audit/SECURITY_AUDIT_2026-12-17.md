# Prompt Vault: Security Audit (evidence-based)

- তারিখ: 2026-12-17, Asia/Dhaka (+06)
- Auditor: Claude (AI). এটি human security review নয়।
- "(agent)" চিহ্নিত test একটি সহকারী AI review agent scratch test দিয়ে চালিয়েছে; সেই test repo-তে নেই। গুরুত্বপূর্ণ finding (SEC-01, SEC-02, SEC-04) আলাদাভাবে আবার যাচাই করা হয়েছে।
- Mode: audit read-only ছিল (HEAD `fadd787`)। পরে owner-এর অনুমোদনে SEC-01 ও SEC-04-এর fix working tree-তে প্রয়োগ করা হয়েছে (uncommitted)। বাকি সব finding এখনও open।
- Report-এ কোনো raw secret, real prompt বা ব্যক্তিগত তথ্য নেই। Test data synthetic (`[PLACEHOLDER]`, `PVCANARY...`)।

## 1. Executive summary

| Verdict          | ফলাফল                                                                                                                                                               |
| ---------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| A. Vulnerability | 1টি confirmed Medium (SEC-01, release blocker; working tree-তে fixed, এখনও release হয়নি), 3টি confirmed Low (SEC-04 fixed; SEC-02, SEC-03 open), কয়েকটি hardening |
| B. Compromise    | **No evidence found within assessed scope** (published store artifact ও account-level log দেখা হয়নি)                                                               |

সবচেয়ে জরুরি: **SEC-01**। যেকোনো website নিজের script দিয়ে (কোনো click বা keypress ছাড়া) `document.execCommand('insertText', false, '//sig ')` চালিয়ে
extension-কে shortcut-যুক্ত prompt নিজের field-এ expand করাতে পারে, তারপর field পড়ে prompt body নিয়ে নিতে পারে। Current HEAD এবং
local 1.2.0 release zip দুটোতেই runtime-এ reproduce হয়েছে। Password field-এ হয় না।

## 2. Scope, version ও limitations

| বিষয়                                      | মান                                                                                                                        |
| ------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------- |
| Source                                     | branch `feat/world-class-v1.1`, HEAD `fadd787`, working tree clean                                                         |
| Package / manifest version                 | 1.2.0 / 1.2.0                                                                                                              |
| Runtime / tools                            | Node v24.14.0, npm 11.9.0, Google Chrome 159.0.8154.58 (headless, throwaway profile)                                       |
| পরীক্ষিত artifact                          | (1) HEAD-এর isolated build `dist/`; (2) `release/prompt-vault-1.2.0.zip` (SHA-256 `29e6f0f9...873c`, built from `8eb5e46`) |
| Published Chrome Web Store artifact        | **Not assessed** (download করা হয়নি)। Tracker-এর PV-131 অনুযায়ী published 1.2.0 local build থেকে আলাদা হতে পারে          |
| Website                                    | `site/` source review ও local test। Deployed GitHub Pages header **Not assessed**                                          |
| Backend / API / login / database           | **Not applicable**: কোনো backend নেই, extension কোনো server-এ request পাঠায় না                                            |
| GitHub / Google publisher / domain account | **Not assessed** (dashboard বা audit log access নেওয়া হয়নি)                                                              |
| OS / ব্যক্তিগত browser profile             | **Not assessed** (scope-এর বাইরে)                                                                                          |

Component inventory (বাস্তবে আছে): MV3 manifest, module service worker, একটি classic IIFE content script (`<all_urls>`, `all_frames`,
`match_origin_as_fallback`, ISOLATED world), popup, side panel, options/library, onboarding, Quick Capture window, template engine
(`{{...}}`, blocks, workflows), import/export (JSON, encrypted JSON, CSV, Markdown, text, share code), `chrome.storage` local/sync/session/managed,
landing site (`site/`), npm build scripts, GitHub Actions CI ও Pages workflow।

## 3. Threat ও data-flow summary

- **User input**: popup/options editor, import file, share code, page selection (context menu, Quick Capture), template variable form।
- **Host page থেকে extension-এ**: content script field-এর text পড়ে (trigger খোঁজার জন্য), insertion-এর সময় `{{@url}}`, `{{@title}}`,
  `{{@selection}}` পড়ে; `{{clipboard}}` থাকলে clipboard পড়ে। এগুলো শুধু inserted text-এ যায়, কোনো message-এ বা storage-এ নয় (static + runtime)।
- **Content script → service worker**: 14টি typed RPC (`SEARCH`, `GET_PROMPT`, `GET_BY_SHORTCUT`, `SAVE_VALUES`, ...), শুধু
  `sender.id === chrome.runtime.id` যাচাই। কোনো page-to-extension bridge নেই (no `externally_connectable`, no `window.message`, no WAR)।
- **Storage**: library ও settings `chrome.storage.sync` (Google account-এ sync), device-only prompt, usage, history, remembered values
  `chrome.storage.local`-এ plaintext। Undo ও diagnostics `storage.session`।
- **Network**: extension নিজে কোনো network destination ব্যবহার করে না (CSP `connect-src 'self'`)। Sync Chrome নিজে করে।
- **Release**: owner local-এ build ও zip করেন; CI শুধু artifact বানায়, store-এ publish করে না। Pages workflow `site/` deploy করে।
- **Threat actors বিবেচিত**: malicious webpage (প্রধান), untrusted import/template, compromised dependency, leaked credential, unauthorized repo/publish access।

## 4. Confirmed findings

### SEC-01. Page-driven `execCommand` দিয়ে shortcut prompt expand করিয়ে পড়ে নেওয়া যায়

|                               |                                                                                                                                                                                                                                                                                            |
| ----------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Category                      | Confirmed vulnerability (prompt confidentiality)                                                                                                                                                                                                                                           |
| Severity                      | **Medium**, release blocker। যেকোনো site, কোনো user interaction লাগে না; তবে prompt-এর shortcut থাকতে হবে, variable থাকা চলবে না, আর attacker-কে shortcut নাম অনুমান করতে হবে                                                                                                              |
| Confidence                    | High (runtime reproduce, দুটো artifact-এ)                                                                                                                                                                                                                                                  |
| Affected                      | HEAD `fadd787` এবং `release/prompt-vault-1.2.0.zip` (`8eb5e46`)                                                                                                                                                                                                                            |
| Evidence                      | `src/content/controller.ts:354-356` (`isUserEvent` শুধু `isTrusted`), `:358-365` (`onInput`), `:247-259` (expander branch), `:325-334` (`tryExpand` → insert)                                                                                                                              |
| Expected                      | শুধু user-এর আসল typing expansion ঘটাবে                                                                                                                                                                                                                                                    |
| Observed                      | `execCommand('insertText')` browser-generated `input` event দেয় যার `isTrusted === true`; তাই page script নিজেই trigger টাইপ করাতে পারে                                                                                                                                                   |
| Precondition                  | extension সেই site-এ চালু (blocklist-এ নয়), expander চালু (default), প্রম্পটে shortcut আছে, `{{var}}`/`{{clipboard}}` নেই                                                                                                                                                                 |
| Impact                        | prompt body (signature, ঠিকানা, snippet হিসেবে রাখা গোপন লেখা) site পেয়ে যায়; dictionary probe দিয়ে কোন shortcut আছে তাও জানা যায়; usage stats বদলায়। Agent-এর test-এ page-এর খোলা list-এ পরে user-এর আসল Tab চাপলে pinned prompt-ও insert হয়েছে                                     |
| Reproduction                  | local scratch script: local fixture page-এর নিজের `<script>` (no CDP input, `navigator.userActivation.hasBeenActive === false`) `//a`, `//hi`, `//sig`, `//addr` চেষ্টা করে। ফল: `{"sig":"CANARY_BODY_ONE_[PLACEHOLDER]","passwordField":"//sig "}` (HEAD ও 1.2.0 zip উভয়ে)               |
| Root cause                    | `isTrusted` আসল keypress আর page-এর `execCommand`-কে আলাদা করতে পারে না                                                                                                                                                                                                                    |
| Fix (working tree-তে প্রয়োগ) | field change তখনই গণ্য, যখন একই field-এ গত 1s-এর মধ্যে trusted `keydown`, `compositionstart/end`, `paste` বা `drop` হয়েছে (`followsUserInput`)। Expander ও list দুটোই এতে বন্ধ হয়                                                                                                        |
| Verification                  | মূল project build-এ একই exploit: `{"passwordField":"//sig "}` (কিছুই leak হয়নি)। Unit 613/613, e2e-smoke 42/42 (নতুন SEC-01 check সহ), e2e-features 58/58, e2e-a11y 34/34। Negative control: পুরনো HEAD build-এ নতুন check fail করে (page নিজেই prompt expand করায়, usage count-ও বাড়ে) |
| Remaining risk                | attacker-এর নিজের field-এ user নিজে টাইপ করার 1s window-এ page `execCommand` চালালে এখনও সম্ভাব্য (সংকীর্ণ)। Voice typing বা কিছু on-screen keyboard keydown না দিলে trigger কাজ নাও করতে পারে: আসল ডিভাইসে যাচাই দরকার                                                                    |
| Regression test               | Real Chrome e2e: page script `execCommand('insertText','//sig ')` → field `//sig ` থাকবে; control: CDP real typing `//sig ` → expand হবে                                                                                                                                                   |

### SEC-02. Managed policy read ব্যর্থ হলে extras Chrome Sync-এ লেখা হয়

|              |                                                                                                                                                                                                                    |
| ------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Category     | Confirmed weakness (enterprise policy, data residency)                                                                                                                                                             |
| Severity     | Low (regulated deployment-এ Medium)                                                                                                                                                                                |
| Evidence     | `src/shared/extras.ts:413-420` (`isManagedLocal` error হলে `false`), `:422-431` (`primaryArea`)। Library path (`src/shared/storage.ts:146-170`) শেষ সফল policy রাখে, কিন্তু সেটি শুধু memory-তে, SW restart-এ `{}` |
| Reproduction | scratch unit test (repo-তে নেই): policy on → sync keys `[]`; policy read fail → `["pv:x:chunk:0","pv:x:meta"]`                                                                                                     |
| Impact       | admin "data device-এ রাখো" নির্দেশ সত্ত্বেও workspaces, blocks, variable values, site rules sync-এ যেতে পারে                                                                                                       |
| Fix          | extras-এ `readManagedPolicy()` ব্যবহার; শেষ জানা policy `storage.local`-এ রাখা; policy অজানা হলে sync write না করা (fail closed)                                                                                   |
| Test         | policy read fail অবস্থায় sync খালি থাকে, এমন unit test                                                                                                                                                            |

### SEC-03. Malformed synced data পুরো extension বন্ধ করে দেয় (DoS)

|              |                                                                                                                                                       |
| ------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
| Category     | Confirmed robustness bug                                                                                                                              |
| Severity     | Low। শুধু একই Google account-এর অন্য device, পুরনো/modified build, বা account compromise থেকে আসে                                                     |
| Evidence     | `src/shared/storage.ts:195-202` (`normalizePrompts` type যাচাই করে না)                                                                                |
| Reproduction | Storage agent-এর test: `title:5, body:{}` → `SEARCH`, `GET_PROMPT`, `GET_BY_SHORTCUT` throw; `settings.blocklist: [1,null,{}]` → `GET_SETTINGS` throw |
| Impact       | সব site-এ insertion বন্ধ (fail closed, তাই policy দুর্বল হয় না); reinstall করলেও sync আবার নিয়ে আসে                                                 |
| Fix          | read-এর সময় import-এর মতো per-field sanitizer; invalid item quarantine                                                                               |

### SEC-04. Repeated variable-এ template parser quadratic (page freeze)

|                               |                                                                                                            |
| ----------------------------- | ---------------------------------------------------------------------------------------------------------- |
| Category                      | Confirmed functional/DoS bug                                                                               |
| Severity                      | Low (self-inflicted; crafted prompt library-তে থাকতে হবে)                                                  |
| Evidence                      | `src/shared/variables.ts:320` প্রতিটি occurrence-এ পুরো array copy                                         |
| Measured                      | `{{a}}` × 20,000: parse 2.1s; × 40,000: 8.4s (agent, jsdom)                                                |
| Fix (working tree-তে প্রয়োগ) | existing list-এ `push`। একই 40,000 input-এ parse 39.5 ms, fill 97 ms; output অপরিবর্তিত, unit 611/611 pass |

## 5. Suspicious indicators

কোনো suspicious indicator পাওয়া যায়নি। যা দেখা হয়েছে:

- Bundle-এ remote URL: শুধু GitHub homepage, Chrome Web Store review link, docs link, `example.com` placeholder, SVG namespace। কোনো endpoint call নেই।
- একমাত্র `fetch(` হলো Vite-এর modulepreload polyfill (extension-এর নিজের file; CSP `connect-src 'self'`)।
- `eval`, `new Function`, remote script, `importScripts`, WebSocket, `sendBeacon`, XHR: নেই।
- `atob`/`btoa`: share code ও crypto envelope-এর base64, উদ্দেশ্য স্পষ্ট।
- কোনো obfuscated বা encoded blob (200+ char base64) source-এ নেই।
- Git history: 78 commit, author owner ও dependabot। Permission ইতিহাস স্বাভাবিক ধাপে (`storage` → `+contextMenus` → `+sidePanel` → `+scripting`)।
- Tracked executable: শুধু দুটো screenshot shell script। Git hooks নেই।
- **Provenance**: `release/prompt-vault-1.2.0.zip`-এর SHA-256 `SHA256SUMS`-এর সাথে মেলে, এবং `8eb5e46` আবার build করলে zip-এর 39টি file-ই byte-for-byte এক। Checksum মিল মানে zip ওই source থেকে তৈরি; code নিরাপদ এমন প্রমাণ নয়।

## 6. Dependency ও release review

- Runtime dependency: শুধু `@fontsource-variable/anek-bangla@5.3.0` (font file, OFL-1.1, কোনো script নেই)।
- Lockfile v3: 232 package, সবই `registry.npmjs.org`, সবকটির `integrity` আছে, কোনো git/URL dependency নেই। Install script শুধু `fsevents` (optional, macOS)।
- `.npmrc` নেই, registry override নেই।
- `npm audit` (2026-12-17, lockfile আগে থেকেই public repo-তে): 4 moderate, সবই build-time chain `@crxjs/vite-plugin → node-html-parser → css-select → css-what`
  (GHSA-4x64-245j-54h4, GHSA-2xp8-p559-r942, GHSA-9j36-46c5-8qff; css-what < 8.1.0)। crxjs শুধু project-এর নিজের HTML parse করে;
  এই package-গুলো bundle-এ যায় না (grep নিশ্চিত)। Runtime reachability নেই। npm-এর প্রস্তাবিত fix crxjs 2.3.0-তে downgrade (major), blind apply করা উচিত নয়; upstream fix এলে compatibility test করে update।
- CI (`ci.yml`): `permissions: contents: read`, `pull_request` (fork PR secret পায় না), কোনো secret ব্যবহার নেই, store publish নেই।
- Pages (`pages.yml`): `pages: write`, `id-token: write` শুধু deploy job-এ, শুধু `main` push বা manual।
- **Hardening (SEC-H1)**: সব action movable tag-এ (`actions/checkout@v7`, `setup-node@v7`, `upload-artifact@v7`, `configure-pages@v5`,
  `upload-pages-artifact@v4`, `deploy-pages@v4`)। GitHub-এর বর্তমান guidance: `gh actions-lock` দিয়ে `.github/workflows/actions.lock`,
  না পারলে full-length commit SHA pin। Tag সরানো হলে Pages site deface বা CI artifact বদলানো সম্ভব।
- Dependabot চালু (npm weekly, actions monthly); auto-merge workflow নেই।
- Secrets: tracked file ও পুরো git history-তে scan, শুধু synthetic test fixture (`tests/data-security.test.ts`, `[PLACEHOLDER]` private key, generated fake token)। কোনো real secret পাওয়া যায়নি।

## 7. Test matrix ও evidence

Evidence (logs, NetLog, scratch scripts) একটি local scratch folder-এ রাখা হয়েছিল, repo-তে commit হয়নি। Regression test repo-তে আছে: `scripts/e2e-smoke.mjs` (SEC-01) ও `tests/variables.test.ts` (SEC-04)।

| Test                                                               | ধরন                                 | Status                                                                                                                          |
| ------------------------------------------------------------------ | ----------------------------------- | ------------------------------------------------------------------------------------------------------------------------------- |
| HEAD isolated build + build verifiers                              | local                               | Passed                                                                                                                          |
| Generated manifest: no WAR, no externally_connectable, strict CSP  | static                              | Passed                                                                                                                          |
| Bundle sink/endpoint scan (HEAD ও 1.2.0 zip)                       | static                              | Passed (কিছু সন্দেহজনক নেই)                                                                                                     |
| Secret scan, HEAD + পুরো history                                   | static                              | Passed                                                                                                                          |
| Release zip checksum + reproducible rebuild                        | local                               | Passed (39/39 file identical)                                                                                                   |
| `npm audit`                                                        | registry                            | 4 moderate, build-time only                                                                                                     |
| NetLog network observation, baseline vs extension, canary          | local browser (headless)            | Passed: extension থেকে নতুন destination নেই, canary বাইরে যায়নি                                                                |
| Password ও OTP field-এ trigger                                     | local browser                       | Passed (list খোলে না)                                                                                                           |
| SEC-01 repro (page script, no gesture), HEAD                       | local browser                       | **Failed (vulnerable)**                                                                                                         |
| SEC-01 repro, 1.2.0 zip                                            | local browser                       | **Failed (vulnerable)**                                                                                                         |
| SEC-01 repro, fixed main build                                     | local browser                       | Passed                                                                                                                          |
| Synthetic `dispatchEvent` input rejected                           | local browser (agent)               | Passed                                                                                                                          |
| Closed shadow root, page library পড়তে পারে না                     | local browser (agent)               | Passed                                                                                                                          |
| XSS payload rendering (promptRow, variableForm)                    | jsdom (agent)                       | Passed                                                                                                                          |
| Template ReDoS, cycle, depth, fan-out limits                       | jsdom (agent)                       | Passed                                                                                                                          |
| Repeated variable performance (`tests/variables.test.ts`)          | unit                                | Failed on HEAD (14.6s for 40k), Passed on fix                                                                                   |
| Crypto: wrong password, tampered, truncated, KDF clamp             | unit (agent)                        | Passed                                                                                                                          |
| Import: proto pollution, depth, size, cancel/invalid = no mutation | unit (agent)                        | Passed                                                                                                                          |
| CSV formula neutralisation                                         | unit (agent)                        | Passed (`\n=` edge: hardening)                                                                                                  |
| Managed policy fail → sync (SEC-02)                                | unit (agent)                        | **Failed**                                                                                                                      |
| Malformed synced data (SEC-03)                                     | unit (agent)                        | **Failed**                                                                                                                      |
| Unit suite, main working tree                                      | unit                                | Passed 613/613                                                                                                                  |
| Real-Chrome e2e-smoke, main build                                  | local browser                       | Passed 42/42 (real typing: expander, Tab insert, Bangla, emoji, contenteditable, clipboard form, 20k prompt; নতুন SEC-01 check) |
| Real-Chrome e2e-features, main build                               | local browser                       | Passed 58/58                                                                                                                    |
| Real-Chrome e2e-a11y, main build                                   | local browser (axe, automated only) | Passed 34/34                                                                                                                    |
| New SEC-01 smoke check on unfixed HEAD build                       | local browser                       | Failed as expected (negative control)                                                                                           |
| Published store artifact comparison                                |                                     | Not run                                                                                                                         |
| Deployed site headers                                              |                                     | Not run                                                                                                                         |
| GitHub/Google account, audit log                                   |                                     | Not run                                                                                                                         |
| Real device, headed browser, real sites                            |                                     | Not run                                                                                                                         |

## 8. Hardening suggestions (vulnerability নয়)

- **H1** Workflow action lock/SHA pin (উপরে)।
- **H2** Service worker-এ per-type scoping: `SEARCH`/`GET_PROMPT`/`GET_BY_SHORTCUT`-এ `sender.tab.url` blocklist দিয়ে যাচাই; এখন blocklist শুধু content script-এ (compromised renderer-এর বিরুদ্ধে সুরক্ষা)।
- **H3** `chrome.storage.local/sync.setAccessLevel({ accessLevel: 'TRUSTED_CONTEXTS' })`। Content script এখন কেবল `onChanged` ব্যবহার করে, তাই SW broadcast দিয়ে বদলাতে হবে; test করা হয়নি।
- **H4** Router lookup-এ `Object.hasOwn` (`src/background/router.ts:331-333, 347`): `{type:'constructor'}` echo, `{type:'__proto__'}` উত্তরহীন। Impact নেই।
- **H5** Quick Capture page URL ও title দিয়ে draft `storage.local`-এ রাখে user save করার আগেই (7 দিন পর্যন্ত)। `storage.session` বা opt-in-এ রাখা।
- **H6** Host-এর `data-pv-mode` attribute থেকে page জানতে পারে extension installed ও কোন mode-এ।
- **H7** Sensitive field heuristic-এ নেই: `credit_card`, `cardNo`, `sms_code`, `account_number`, `nid`, `national_id`, `routing`, `secret`, `token`, `apikey`, show-password toggle (`type` বদলে text), `<label for>` text। Bangladesh-এর NID বা account number field-এ এখনও trigger চলে।
- **H8** Crypto: salt (16) ও IV (12) length যাচাই, header AAD হিসেবে bind, iteration upper clamp 5,000,000 থেকে কমানো।
- **H9** Import: number range ও bidi/control character সতর্কতা; CSV-এ `\n=` prefix।
- **H10** Plain JSON export device-only prompt ও values-সহ plaintext; export-এ সতর্কতা বা encrypted default।
- **H11** Site: GitHub Pages custom header দেয় না, তাই `frame-ancestors`/clickjacking header নেই। Site-এ কোনো state-changing action নেই, impact নগণ্য।

## 9. Prioritized remediation

1. **SEC-01**: fix ও e2e regression test working tree-তে আছে; commit, তারপর নতুন version (1.2.1) build ও upload। Store-এর বর্তমান version-এ এটি আছে ধরে নিতে হবে।
2. PV-131: নতুন version number দিয়ে release, যাতে store-এর 1.2.0-এর সাথে বিভ্রান্তি না থাকে।
3. SEC-02 (ছোট fix), SEC-03 (read sanitizer)। SEC-04 working tree-তে fixed।
4. H1 workflow lock, H7 sensitive-field শব্দ তালিকা (বাংলাদেশি NID/account সহ)।
5. বাকি hardening।

## 10. Owner-only checklist

- [ ] Chrome Web Store developer account: 2-Step Verification, সম্ভব হলে passkey/security key; recovery email ও phone হালনাগাদ; group publisher হলে member তালিকা least-privilege।
- [ ] Store dashboard: published version, শেষ upload-এর সময় ও কে করেছে মিলিয়ে দেখা; অপরিচিত upload থাকলে জানান।
- [ ] GitHub: 2FA/passkey; collaborator, deploy key, fine-grained token, OAuth/GitHub App তালিকা; `main` branch protection; Settings > Actions-এ "Allow GitHub Actions to create and approve pull requests" বন্ধ; security log-এ অপরিচিত event।
- [ ] GitHub Pages ও domain (থাকলে): কে settings বদলাতে পারে।
- [ ] SEC-01-এর পরে নতুন release, এবং published zip-এর SHA-256 local build-এর সাথে মেলানো।
- [ ] চাইলে published CRX download করে local build-এর সাথে তুলনার অনুমতি দিন (এই audit-এ করা হয়নি)।

## 11. Unassessed area ও remaining risk

- Published store artifact, deployed site header, account security, audit log: দেখা হয়নি।
- Real Chrome Sync propagation, managed policy delivery, quota error: শুধু unit test।
- Real site-এর rich editor (ProseMirror, Lexical, Slate, CKEditor) ও contenteditable-এ SEC-01: fixture-এ contenteditable reproduce হয়নি; ধরে নিন সম্ভব।
- সব test headless Chrome 159, Linux। অন্য OS, headed, mobile পরীক্ষা হয়নি।
- Sensitive field detection একটি heuristic; সব field শনাক্ত হয় এমন দাবি করা যায় না।
- "No evidence found" মানে কখনো hack হয়নি এমন নয়; "no other known vulnerability" মানে 100% secure নয়।
