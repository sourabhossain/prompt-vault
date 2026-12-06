# Prompt Vault — পূর্ণাঙ্গ প্রোডাক্ট, টেকনিক্যাল ও UX রিভিউ

> **আপডেট (২০২৬-১২-০৬):** এখানকার সুপারিশগুলোর বাস্তবায়নের অবস্থা [§১৫](#১৫-বাস্তবায়নের-অবস্থা-v110-২০২৬-১২-০৬)-এ দেওয়া আছে।

> **ভার্সন:** 1.0.2 (commit `16cefa1`) · **রিভিউর তারিখ:** 2026-12-06
> **ভূমিকা:** Senior Software Engineer + UI/UX Expert + Product Strategist

---

## ০. যাচাই পদ্ধতি ও কনফিডেন্স লেভেল

**যা করা হয়েছে**

- `src/`-এর প্রতিটি সোর্স ফাইল (~৬,০০০ লাইন), manifest, build pipeline, PRIVACY, STORE_LISTING ও screenshot লাইন ধরে পড়া হয়েছে।
- `npm ci` → `npm test` চালানো হয়েছে: **31টি ফাইলে 216টি test pass**। `npm run lint` **clean**। `npm run build` **সফল**, এবং দুটি verify gate-ও pass করেছে।
- বিল্ড আউটপুট মাপা হয়েছে: `content-script.js` **38.3 KB minified / 12.4 KB gzip**। এটি প্রতিটি পেজের **প্রতিটি frame-এ** লোড হয়।
- Grapheme bug নিশ্চিত করতে Node-এ `Intl.Segmenter` দিয়ে আসল সংখ্যা বের করা হয়েছে।
- Chrome-এর storage quota ও Prompt API-র তথ্য Context7-এর মাধ্যমে বর্তমান অফিশিয়াল ডকুমেন্টেশন থেকে মিলিয়ে নেওয়া হয়েছে।

**যা করা হয়নি:** কোনো live browser-এ (ChatGPT, Claude, Gmail) ম্যানুয়াল টেস্ট করা হয়নি।

**চিহ্নের অর্থ**

| চিহ্ন           | অর্থ                                                             |
| --------------- | ---------------------------------------------------------------- |
| ✅ **নিশ্চিত**  | কোড পড়ে বা রান করে প্রমাণিত                                     |
| ⚠️ **সম্ভাব্য** | কোড দেখে যুক্তিসঙ্গত মনে হয়, তবে real browser-এ যাচাই করা দরকার |
| 💡 **সুপারিশ**  | বাগ নয়, উন্নতির সুযোগ                                           |

---

## ১. Executive Summary

**সার্বিক মূল্যায়ন:** ইঞ্জিনিয়ারিং ভিত্তি এই সেগমেন্টের গড় এক্সটেনশনের চেয়ে **স্পষ্টভাবে ভালো**। কারণগুলো:

- Strict TypeScript ব্যবহার করা হয়েছে, runtime dependency শূন্য।
- UI closed Shadow DOM-এ আছে।
- Torn-write guard ও last-known-good (LKG) recovery আছে।
- Contenteditable insertion-এ tiered fallback আছে।
- CSP-safe IIFE content script আছে।
- 216টি unit test আছে।

তবে "World-Class" হওয়ার পথে চারটি বড় বাধা আছে:

1. **ডেটা-নষ্টকারী ইনপুট বাগ।** বাংলা বা ইমোজি কোয়েরিতে ইউজারের নিজের লেখা মুছে যায়। বাংলা IME-তে Enter চাপলে ভুল prompt ঢুকে যায়। `//` + Enter চাপলে কোড কমেন্টের বদলে prompt ঢুকে যায়। বাংলাদেশি ইউজারদের জন্য এটা সবচেয়ে বড় ঝুঁকি।
2. **স্টোরেজ আর্কিটেকচারের সীমা।**
   - সব লাইব্রেরি মিলিয়ে sync-এ মাত্র ~100 KB জায়গা।
   - Fallback একমুখী: একবার local-এ গেলে আর sync-এ ফেরে না।
   - একাধিক জায়গা থেকে একসঙ্গে লিখলে race condition হয়।
   - প্রতিটি insert-এ পুরো vault নতুন করে sync-এ লেখা হয়।
3. **ফিচার-গভীরতা।** প্রতিযোগীদের (Text Blaze, AIPRM, TextExpander) তুলনায় variable সিস্টেম, keyboard shortcut, side panel, sharing, version history, trash/undo নেই।
4. **প্রেজেন্টেশন ও গ্রোথ।**
   - Store screenshot পুরনো এবং তাতে ব্যক্তিগত নাম দেখা যায়।
   - Onboarding শুধু static টেক্সট।
   - বাংলা localization নেই।
   - `<all_urls>` permission-এর ভীতিকর warning install conversion কমায়।

**কৌশলগত পজিশনিং (সুপারিশ):**
**"The privacy-first, keyboard-first prompt library for AI power users — works in every text box, never leaves your device."**

প্রতিযোগীরা প্রায় সবাই account বা cloud-নির্ভর। আপনার "no server" স্থাপত্য একটি আসল differentiator। এটা ধরে রেখেই premium ফিচার যোগ করা উচিত, যেমন on-device AI এবং ইউজারের নিজের Google Drive-এ encrypted sync।

---

## ২. যা ইতিমধ্যেই বিশ্বমানের (এগুলো ধরে রাখুন)

| ক্ষেত্র               | কেন ভালো                                                                                                                                                         |
| --------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Lazy content script   | লোডের সময় শুধু দুটি passive listener বসে। ইউজার ইন্টারঅ্যাক্ট না করলে কোনো storage read বা DOM তৈরি হয় না ([content/index.ts:25](../src/content/index.ts#L25)) |
| Closed Shadow DOM     | পেজের CSS ভেতরে ঢুকতে পারে না, পেজের JS-ও prompt DOM পড়তে পারে না                                                                                               |
| CSP-safe build        | কোনো web_accessible_resources নেই, runtime `import()` নেই। Strict-CSP সাইটেও কাজ করে                                                                             |
| Torn-write guard      | writeId seal, meta শেষে commit, তারপর LKG recovery। এটা খুবই পরিণত ডিজাইন                                                                                        |
| Insertion engine      | beforeinput → execCommand → Range, এবং একটির বেশি DOM-mutating tier কখনো চলে না, তাই double-insert হয় না                                                        |
| Design tokens         | একটাই source, আলাদা করে ডিজাইন করা dark palette, `prefers-reduced-motion` ও `forced-colors` সাপোর্ট                                                              |
| Permission minimalism | `tabs`, `scripting`, `clipboardRead` কোনোটাই নেই। প্রতিটি permission-এর কারণ ডকুমেন্টেড                                                                          |
| Test ও verify gate    | SW DOM-free gate, content standalone gate, package gate (sourcemap বা junk থাকলে fail)                                                                           |

---

## ৩. Existing Features — বাগ, সীমাবদ্ধতা ও সমাধান

### 🔴 B1. বাংলা বা ইমোজি কোয়েরি দিয়ে insert করলে ইউজারের আগের লেখা মুছে যায় ✅

- **কোথায়:** [insertion/contentEditable.ts:101-125](../src/content/insertion/contentEditable.ts#L101-L125)
- **কারণ:**
  - `removeBefore` গোনা হয় UTF-16 code unit-এ: `trigger.length + query.length`।
  - কিন্তু `sel.modify('extend','backward','character')` প্রতি ধাপে একটি **grapheme** পিছোয়।
  - কোডের নিজের কমেন্টেও ([variables.ts](../src/shared/variables.ts)) স্বীকার করা আছে যে selection.modify grapheme ধরে চলে।
- **প্রমাণ (রান করে মাপা):**
  | কোয়েরি   | UTF-16 দৈর্ঘ্য | Grapheme | অতিরিক্ত মুছে যায়            |
  | --------- | -------------- | -------- | ----------------------------- |
  | `//বাংলা` | 7              | 4        | **3টি অক্ষর**                 |
  | `//ইমেইল` | 7              | 6        | 1টি অক্ষর                     |
  | `//👍🏽ok`  | 8              | 5        | 3টি অক্ষর                     |
  | `//email` | 7              | 7        | 0 (ইংরেজিতে বাগ দেখা যায় না) |
- **প্রভাব:** ChatGPT, Claude, Gemini সবই contenteditable। কেউ "আমার প্রশ্ন //বাংলা" লিখে prompt বাছলে "প্রশ্ন"-এর শেষ অংশসহ মুছে যায়। এতে **নিঃশব্দে ডেটা নষ্ট হয়**, যা বাংলাদেশি মার্কেটে আস্থা ভেঙে দেয়।
- **সমাধান:** অক্ষর গুনে `modify` চালানো বাদ দিন। DOM offset থেকে সরাসরি সঠিক Range তৈরি করুন।
- **বাস্তবায়ন:**

  ```ts
  // TriggerMatch-এ consumed text রাখুন: { query, removeBefore, consumed: trigger + query }
  // সবচেয়ে কম পরিবর্তনের fix:
  import { countGraphemes } from '../../shared/variables';
  extendSelectionBackward(sel, countGraphemes(match.consumed));

  // আরও শক্ত fix: caret থেকে text node ধরে পিছনে হেঁটে
  // UTF-16 offset দিয়ে range.setStart(node, offset) সেট করুন।
  // তাহলে selection.modify-এর ওপর কোনো নির্ভরতা থাকে না।
  ```

  Regression test যোগ করুন: `//বাংলা`, `//👍🏽`, `//é` (combining mark)।

### 🔴 B2. বাংলা বা যেকোনো IME-তে Enter চাপলে ভুল prompt ঢুকে যায় ✅

- **কোথায়:** [content/index.ts:392-393](../src/content/index.ts#L392-L393), [suggestionPopup.ts:239](../src/content/ui/suggestionPopup.ts#L239)। পুরো codebase-এ `isComposing` কোথাও নেই।
- **কারণ:** Avro, Google Input Tools বা জাপানি/চাইনিজ IME-তে composition চলার সময় Enter বা Tab চাপলে সেটা আসলে "শব্দ commit" করে। কিন্তু capture-phase handler সেটা আটকে `performInsert` চালিয়ে দেয়।
- **প্রভাব:** বাংলা phonetic টাইপিস্টরা `//` লিখে কোয়েরি টাইপ করতে গিয়ে ভুল prompt পান, অথবা লেখা আটকে যায়।
- **সমাধান:**

  ```ts
  if (ev.isComposing || ev.keyCode === 229) return; // keydown handler-এর একদম শুরুতে
  ```

  Browse search ও variable form-এর keydown-এও একই guard বসান।

### 🔴 B3. `//` লিখে Enter চাপলে কোড কমেন্টের বদলে prompt ঢুকে যায় ✅

- **কোথায়:** [content/index.ts:300-316](../src/content/index.ts#L300-L316) ও [suggestionPopup.ts:444](../src/content/ui/suggestionPopup.ts#L444)
- **কারণ:** খালি কোয়েরিতেও popup "recent" তালিকা দেখায় এবং প্রথম আইটেম আগে থেকেই selected থাকে। ফলে Enter আটকে গিয়ে সেই আইটেম insert হয়।
- **প্রভাব:** ডেভেলপাররা GitHub, Jira, StackOverflow বা Slack-এর textarea-তে লাইনের শুরুতে `//` লিখে Enter চাপেন। তখন অপ্রত্যাশিতভাবে একটা পুরো prompt ঢুকে যায়। এই কারণে ইউজাররা uninstall করেন এবং ১-স্টার রিভিউ দেন।
- **সমাধান (সুপারিশকৃত UX):**
  1. কোয়েরি খালি থাকলে কোনো আইটেম preselect করবেন না। Enter স্বাভাবিকভাবে পেজে যাবে। ↓ চাপলে বা অন্তত ১টি অক্ষর টাইপ করলে তবেই selection active হবে।
  2. Settings-এ "Accept with: Enter + Tab / Tab only" অপশন দিন।
  3. Default trigger নিয়ে A/B ভাবুন। `//` মনে রাখা সহজ, কিন্তু কোডে খুব প্রচলিত। বিকল্প হতে পারে `;;` বা `\\`।

### 🔴 B4. Popup বা Options এবং Service Worker একসঙ্গে লিখলে ডেটা হারাতে পারে ✅ (ডিজাইনগত ঝুঁকি, সম্ভাবনা কম)

- **কোথায়:** [popup/main.ts](../src/popup/main.ts) ও [options/main.ts](../src/options/main.ts) সরাসরি `storage.ts`-এর CRUD কল করে। শুধু SW-এর নিজের লেখাগুলো [queue.ts](../src/background/queue.ts) দিয়ে serialize হয়।
- **কারণ:** প্রতিটি mutation পুরো vault পড়ে, বদলায়, তারপর পুরো vault লেখে। এখানে দুটি আলাদা context আছে। ধরুন options page-এ `updatePrompt` চলছে এবং একই সময়ে অন্য tab-এর insert থেকে SW-এ `incrementUsage` চলছে। তাহলে যে পরে লিখবে সে অন্যজনের পরিবর্তন মুছে দেবে। **ইউজারের সদ্য edit করা prompt হারিয়ে যেতে পারে।**
- **সমাধান (সবচেয়ে কম পরিবর্তনে):** Web Locks API ব্যবহার করুন। Extension page আর SW একই origin শেয়ার করে।

  ```ts
  async function mutate<T>(fn: (d: VaultData) => T): Promise<T> {
    return navigator.locks.request('pv-vault', async () => {
      const { data } = await readVault();
      const out = fn(data);
      await writeVault(data);
      return out;
    });
  }
  ```

  দীর্ঘমেয়াদে সব write SW-এর একটি typed `MUTATE` message API দিয়ে করুন (A3 দেখুন)।

### 🔴 B5. Rate-limit error-কে size quota ধরে নিয়ে sync চিরতরে বন্ধ হয়ে যায় ⚠️

- **কোথায়:** [storage.ts:199-202](../src/shared/storage.ts#L199-L202), `/quota|MAX_ITEMS/i`
- **কারণ:**
  - Chrome ডকুমেন্টেশন (Context7 দিয়ে যাচাই করা) অনুযায়ী sync-এ মিনিটে **120** এবং ঘণ্টায় **1800** write-এর সীমা আছে। সীমা পেরোলে Promise reject হয়।
  - এই error message-এও সাধারণত "quota" শব্দ থাকে (যেমন `MAX_WRITE_OPERATIONS_PER_MINUTE quota`)।
  - Regex সেটাকে size-overflow ধরে নিয়ে `fallbackFlag = true` সেট করে দেয়।
  - **এই flag আর কখনো false হয় না।**
  - প্রতিটি `writeVault`-এ ২-৩টি write operation হয়: chunks, meta, তারপর remove।
- **প্রভাব:**
  - ডিভাইসটি নিঃশব্দে sync থেকে বিচ্ছিন্ন হয়ে যায়। অন্য ডিভাইস পুরনো ডেটা দেখে।
  - পরে অন্য ডিভাইস sync-এ লিখলে দুই ডিভাইসের ডেটা স্থায়ীভাবে আলাদা হয়ে যায়।
  - Write-এর মাঝপথে fail হলে sync area torn অবস্থায় থেকে যায়।
- **সমাধান:**
  1. Error আলাদা করুন: `QUOTA_BYTES` বা `QUOTA_BYTES_PER_ITEM` হলে fallback; `MAX_WRITE_OPERATIONS_*` হলে exponential backoff দিয়ে retry বা queue coalescing।
  2. Fallback উল্টানো যায় এমন করুন। লাইব্রেরি ছোট হলে বা ইউজার "Try sync again" চাপলে আবার sync-এ ফিরবে।
  3. Popup header-এ স্থায়ী একটি sync-status indicator দিন: "Synced", "Local only", "Sync paused"। এক-বারের banner যথেষ্ট নয়।

### 🟠 B6. মাল্টি-ডিভাইস sync-এ পুরনো LKG দিয়ে নতুন ডেটা মুছে যেতে পারে ⚠️

- **কারণ:**
  - Chrome sync প্রতিটি key আলাদাভাবে, অ-পারমাণবিকভাবে ছড়ায়। ফলে ডিভাইস B-তে ডিভাইস A-র নতুন meta পৌঁছাতে পারে পুরনো chunk-এর আগেই।
  - তখন `validateAndAssemble` torn ধরে → `recoverFromLkg()` স্থানীয় **পুরনো** কপি ফেরত দেয়।
  - এরপর ইউজার কিছু বদলালে সেই পুরনো কপির ওপর ভিত্তি করে sync-এ লেখা হয়। এতে A-র নতুন পরিবর্তন মুছে যায়।
  - দুই ডিভাইস একসঙ্গে `writeId N+1` লিখলে একই writeId-ওয়ালা কিন্তু ভিন্ন content-এর chunk মিশে যেতে পারে।
- **সমাধান:**
  - Torn বা recovered অবস্থায় write করার আগে একটু অপেক্ষা করে আবার পড়ুন, অথবা merge করুন।
  - Meta-তে content hash বা `deviceId` রাখুন।
  - দীর্ঘমেয়াদে whole-blob বাদ দিয়ে **per-prompt key + per-prompt** `updatedAt` **last-writer-wins merge** করুন (A4 দেখুন)।

### 🟠 B7. প্রতিবার insert করলে পুরো vault আবার sync-এ লেখা হয় ✅

- **কোথায়:** [storage.ts:414](../src/shared/storage.ts#L414) `incrementUsage`, যা `writeVault` দিয়ে সব chunk নতুন করে লেখে।
- **প্রভাব:**
  - অপ্রয়োজনীয় sync churn হয়।
  - B5-এর rate limit-এর ঝুঁকি বাড়ে।
  - B6-এর conflict window বাড়ে।
  - ইউজার কোনো prompt edit না করলেও অন্য ডিভাইসে বড় payload যায়।
- **সমাধান:** `usageCount` ও `lastUsedAt`-কে local-only `pv:stats` key-তে সরান (ডিভাইস-ভিত্তিক)। Sort করার সময় merge করুন। অথবা অন্তত debounce বা batch করুন, যেমন ৩০ সেকেন্ডে একবার।

### 🟠 B8. Settings বদলালে খোলা tab-এ প্রভাব পড়ে না ✅

- **কোথায়:** [content/index.ts:82-93](../src/content/index.ts#L82-L93)। `initPromise` একবারই চলে, তাই settings চিরকাল cache-এ থাকে।
- **প্রভাব:** কোনো সাইট blocklist-এ যোগ করলেও খোলা tab-এ এক্সটেনশন চলতে থাকে। Trigger বদলালে পুরনো trigger-ই কাজ করে। UI-তে লেখা আছে "Changes apply the next time a page loads", কিন্তু premium প্রোডাক্টে ইউজার সঙ্গে সঙ্গে প্রভাব আশা করেন।
- **সমাধান:** Content script-এ `chrome.storage.onChanged` শুনে settings cache invalidate করুন। এখানে শুধু invalidate হয়, read নয়, তাই "content কখনো storage ছোঁবে না" নিয়মের মূল উদ্দেশ্য ভাঙে না।

### 🟠 B9. Blocklist আর allowlist-এ hostname মেলানোর নিয়ম আলাদা ✅

- **কোথায়:** [content/index.ts:87](../src/content/index.ts#L87)-এ `blocklist.includes(location.hostname)` হুবহু মিল খোঁজে। অথচ allowlist host বা subdomain দুটোই মেলায় ([settingsRules.ts](../src/shared/settingsRules.ts))।
- **প্রভাব:**
  - `google.com` block করলে `mail.google.com`-এ চলতে থাকে।
  - `example.com` block করলে `www.example.com`-এ চলে।
  - iframe-এ নিজের hostname চেক হয়, top page-এর নয়। তাই blocked সাইটে embed করা editor-এ এক্সটেনশন চলবে।
- **সমাধান:** `hostnameInAllowlist(location.hostname, blocklist)` পুনর্ব্যবহার করুন। iframe-এ `location.ancestorOrigins` দিয়ে top-origin-ও চেক করুন।

### 🟠 B10. Variable form-এ Cancel বোতামে focus রেখে Enter চাপলে prompt insert হয়ে যায় ✅

- **কোথায়:** [variableForm.ts:114](../src/content/ui/variableForm.ts#L114)। কোন element-এ Enter চাপা হয়েছে না দেখেই সবসময় `onSubmit` চলে।
- **প্রভাব:** কিবোর্ড ইউজার "বাতিল" করতে চাইলেও সেটা insert হয়ে যায়।
- **সমাধান:** `if (e.target instanceof HTMLButtonElement) return;` লিখে বোতামগুলোকে native activation করতে দিন।

### 🟠 B11. Options-এ edit চলার সময় নতুন selection এলে অসংরক্ষিত কাজ মুছে যায় ✅

- **কোথায়:** [options/main.ts:830-832](../src/options/main.ts#L830-L832) → `loadDraftIfAny()` → `state.view = edit(null)` → `render()`
- **সমাধান:** Editor dirty থাকলে view বদলাবেন না। শুধু "New selection captured — Open" banner দেখান।

### 🟠 B12. Popup-এ লিখতে লিখতে বাইরে ক্লিক করলে পুরো লেখা হারিয়ে যায় ✅ (প্ল্যাটফর্মের আচরণ)

- **কারণ:** Chrome-এর action popup blur হলেই বন্ধ হয়ে যায়। [PromptEditor.ts](../src/popup/PromptEditor.ts)-এ কোনো autosave নেই।
- **সমাধান:** Input-এ debounce দিয়ে draft `chrome.storage.session`-এ রাখুন। Popup খুললে "Restore unsaved draft?" দেখান। সঙ্গে Ctrl/Cmd+Enter দিয়ে save, আর dirty অবস্থায় Esc চাপলে নিশ্চিতকরণ চান।

### 🟠 B13. Browse search-এ টাইপ করা কী পেজের keyboard shortcut-এও পৌঁছাতে পারে ⚠️

- **কারণ:** Shadow DOM থেকে keyboard event composed হয়ে bubble করে। পেজ তখন target হিসেবে একটা `div` (host) দেখে, input দেখে না। তাই Gmail (`c`, `j`, `k`), GitHub (`s`, `/`), YouTube (`k`, `f`)-এর shortcut চালু হয়ে যেতে পারে। [suggestionPopup.ts:202](../src/content/ui/suggestionPopup.ts#L202)-এ শুধু কয়েকটি handled key-তে `stopPropagation` করা হয়।
- **সমাধান:** Popup খোলা থাকলে shadow root-এ `keydown`, `keypress`, `keyup` সব event-এ `stopPropagation()` করুন (`preventDefault` নয়)। Variable form-এও একই কাজ করুন।

### 🟡 B14. পেজের modal dialog বা popover-এর নিচে UI চাপা পড়তে পারে ⚠️

- **কারণ:** z-index যত বড়ই হোক, `<dialog>.showModal()` বা Popover API-র top layer-এর ওপরে উঠতে পারে না। [suggestionPopup.ts:93](../src/content/ui/suggestionPopup.ts#L93)
- **সমাধান:** Host-এ `popover="manual"` দিন এবং খোলার সময় `host.showPopover()` কল করুন (Chrome 114+)। SPA যদি `<html>`-এর child বদলে ফেলে, সেজন্য `host.isConnected` চেক করে আবার append করুন।

### 🟡 B15. বাংলা নামের variable (`{{নাম}}`) কাজ করে না ✅

- **কোথায়:** [variables.ts:5](../src/shared/variables.ts#L5) `[a-zA-Z0-9_]+` (রান করে যাচাই করা হয়েছে: `{{নাম}}` মেলে না)
- **সমাধান:** `'\\{\\{\\s*([\\p{L}\\p{M}\\p{N}_-]+)\\s*\\}\\}'`, সঙ্গে `u` flag। এখানে `\p{M}` জরুরি, কারণ বাংলা কার-চিহ্ন combining mark।

### 🟡 B16. Trigger কোয়েরিতে space দেওয়া যায় না ✅ (ডিজাইনগত)

"code review" লিখে খোঁজা যায় না, কারণ space দিলেই popup বন্ধ হয়ে যায়।

**সমাধান:** Popup ইতিমধ্যে খোলা থাকলে এবং ম্যাচ থাকলে space-কে কোয়েরির অংশ ধরুন। পরপর দুটি space দিলে বা কোনো ম্যাচ না থাকলে বন্ধ করুন।

### 🟡 B17. Fuzzy search অতিরিক্ত ঢিলা, তাই অপ্রাসঙ্গিক ফল আসে ✅

- **প্রমাণ:** [shots/02-claude-trigger.png](../shots/02-claude-trigger.png)-এ `//em` লিখলে "Bug Report T**em**plate" এবং "Meeting Notes Su**m**marizer"-ও দেখায়।
- **কারণ:** [fuzzy.ts](../src/shared/fuzzy.ts)-এর greedy subsequence অ্যালগরিদম gap-এর জন্য কোনো penalty দেয় না এবং কোনো minimum score নেই। সমান score হলে usage বা recency দিয়ে tie ভাঙা হয় না।
- **সমাধান:**
  - Gap penalty যোগ করুন, word-prefix match-কে অগ্রাধিকার দিন, short query-তে threshold দিন।
  - Score সমান হলে `usageCount` বা `lastUsedAt` দিয়ে tie-break করুন।
  - অথবা fzf v2 বা fzy ধাঁচের optimal-alignment স্কোরার ব্যবহার করুন (~2 KB)।

### 🟡 B18. Textarea বা input-এ insert করলে Undo (Ctrl+Z) কাজ করে না ✅

- **কোথায়:** [textField.ts:49](../src/content/insertion/textField.ts#L49)। `setNativeValue` পুরো value বদলে দেয়, তাই browser-এর undo stack ভেঙে যায়।
- **সমাধান:**

  ```ts
  el.focus();
  el.setSelectionRange(start, end);
  if (!document.execCommand('insertText', false, text)) {
    el.setRangeText(text, start, end, 'end');
    el.dispatchEvent(
      new InputEvent('input', { bubbles: true, inputType: 'insertText', data: text }),
    );
  }
  ```

  Chrome-এ input ও textarea-তে `execCommand('insertText')` undo-সহ কাজ করে এবং React-ও এই পরিবর্তন ধরতে পারে।

### 🟡 B19. Insert ব্যর্থ হলেও "সফল" ধরা হয় এবং কোনো fallback নেই ⚠️

- **কারণ:**
  - Tier-1 `frameworkCanceledNoChange` হলেও `ok:true` ফেরত আসে, তাই usage গোনা হয়।
  - Monaco, CodeMirror বা Google Docs-এ popup একেবারেই আসে না, এবং ইউজার জানতেও পারেন না কেন।
- **সমাধান:**
  - Microtask বা `requestAnimationFrame`-এর পর আবার যাচাই করুন।
  - ব্যর্থ হলে **text clipboard-এ কপি করে** একটি toast দেখান: "Couldn't insert here — copied to clipboard, press Ctrl+V"।
  - Unsupported editor-এ browse mode-এর Copy action দিন।

### 🟡 B20. Page-এর নিজস্ব Shadow DOM-এর ভেতরের input-এ trigger কাজ করে না ⚠️

- **কারণ:** `ev.target` retarget হয়ে host element হয়ে যায়, আর `document.activeElement`-ও host দেখায়। [content/index.ts](../src/content/index.ts)-এর `isEditableTarget(ev.target)` তাই ব্যর্থ হয়। Web-component নির্ভর সাইট যেমন Salesforce Lightning, Reddit-এর shreddit, অনেক enterprise app-এ এই সমস্যা হবে।
- **সমাধান:** `ev.composedPath()[0]` ব্যবহার করুন। Focused element খুঁজতে `activeElement.shadowRoot?.activeElement` ধরে recursive-ভাবে নামুন।

### 🟡 B21. ছোটখাটো বাগ ✅

- `truncated: draft.length >= MAX_DRAFT_LENGTH`-এ off-by-one আছে। ঠিক ৮০০০ অক্ষরের selection-কেও truncated দেখায় ([options/main.ts](../src/options/main.ts))।
- Popup-এ pin বা duplicate করলে পুরো `render()` হয়, তাই লম্বা তালিকায় scroll উপরে ফিরে যায় ⚠️।
- Import শুধু id দেখে skip করে। "Replace" বা "Update if newer" অপশন নেই, preview নেই, size-এর পূর্বাভাস নেই। বড় import ইউজারকে নিঃশব্দে স্থায়ী local fallback-এ ঠেলে দেয় (B5)। এমন category id-ও import হয় যার category নেই, ফলে filter ভুল হয়।
- Delete-এর পর কোনো Undo বা Trash নেই।
- Popup init-এ `readVault()` পরপর দুবার কল হয় ([popup/main.ts:426](../src/popup/main.ts#L426), options-এও একই)।

---

## ৪. UI/UX Design — Premium করার পরিকল্পনা

### বর্তমান অবস্থা (সৎ মূল্যায়ন)

Token সিস্টেম, warm-graphite neutral রং ও একটিমাত্র burnt-amber accent খুবই রুচিশীল এবং Linear বা Raycast ঘরানার। সমস্যা ডিজাইন ভাষায় নয়, **স্ক্রিন-লেভেলের অভিজ্ঞতায়**:

| স্ক্রিন                      | সমস্যা                                                                                                             | Premium সমাধান                                                                                                                                                                                               |
| ---------------------------- | ------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **Options page**             | Prompts, Categories, Settings, Data সব একটি লম্বা পাতায়। Inline `style=` অনেক। Header শুধু "Prompt Vault Options" | **Sidebar navigation** (Library · Categories · Settings · Data · About)। **Two-pane library**: বাঁয়ে তালিকা, ডানে editor (Raycast বা Things-এর মতো)। Bulk select, drag-reorder, tag chips                   |
| **Editor** (popup ও options) | সাধারণ textarea। Variable হাইলাইট, preview বা count নেই                                                            | `{{var}}` **syntax highlight** (overlay-mirror technique)। ধরা-পড়া variable-এর chip তালিকা। Sample value দিয়ে **live preview**। অক্ষর ও আনুমানিক token গণনা। Markdown preview toggle। Autosave ইন্ডিকেটর   |
| **Toolbar popup**            | 340px চওড়া। শুধু ম্যানেজমেন্ট, insert করা যায় না। কিবোর্ড দিয়ে তালিকায় চলা যায় না                             | ↑↓ roving navigation, Enter চাপলে **active tab-এর ফিল্ডে insert**, `E` edit, `P` pin। All / Pinned / Recent tab। হোভারে body preview                                                                         |
| **In-page popup**            | শুধু OS theme মানে, সাইটের dark mode নয়। ম্যাচ হাইলাইট নেই। পুরো body দেখা যায় না                                | পেজের background luminance দেখে auto theme, সঙ্গে ইউজারের override। ম্যাচ করা অক্ষর **bold বা underline**। Browse mode-এ ডানপাশে **preview pane**। ম্যাচ না পেলে "＋ Create prompt '…'" row। ⌘1–9 quick-pick |
| **Feedback**                 | Insert-এর পর কোনো দৃশ্যমান নিশ্চিতকরণ নেই                                                                          | ফিল্ডে ৩০০ms-এর সূক্ষ্ম amber outline pulse। Shadow DOM-এ "Inserted · Undo" toast                                                                                                                            |
| **Onboarding**               | Static লেখা, চেষ্টা করে দেখার জায়গা নেই                                                                           | **Interactive playground**: পাতাতেই একটি textarea, যেখানে "`//` লিখে দেখুন" (৩টি starter prompt আগে থেকে থাকবে)। Progress checklist। "Pin to toolbar" নির্দেশনা                                              |

1. টাইপোগ্রাফি ও বাংলা
2. `--pv-font`-এ বাংলা fallback যোগ করুন: `'Noto Sans Bengali', 'Hind Siliguri', 'SolaimanLipi'`।

- বাংলা কার ও ফলা ১.৩৫ line-height-এ nowrap preview-তে কেটে যেতে পারে ⚠️। `:lang(bn)` বা content-detect করে line-height ১.৫৫–১.৬ করুন।
- 11px meta টেক্সট ছোট। Settings-এ **Density / Text size** (Compact · Comfortable) অপশন দিন।

### Motion

এখনকার ১৪০ms-এর `pv-in` ঠিক আছে। এগুলো যোগ করুন:

- তালিকা ফিল্টার করার সময় row-এর `transform`-ভিত্তিক FLIP transition।
- Popup খোলার সময় ১২০ms-এ scale(.98→1) + opacity।
- `prefers-reduced-motion` সাপোর্ট আগের মতোই থাকবে।

### ব্র্যান্ড

- "Prompt Vault" নামটি জেনেরিক। Store-এ একই বা কাছাকাছি নামের এক্সটেনশন থাকার সম্ভাবনা বেশি ⚠️, যা SEO-তে প্রতিযোগিতা বাড়ায়। নামের সঙ্গে একটি স্বতন্ত্র descriptor রাখুন (যেমন "Prompt Vault — Slash Prompts Anywhere"), যা manifest আর listing-এ **হুবহু এক** হবে (C2 দেখুন)।
- `//` চিহ্নটি দারুণ signature। Icon, onboarding আর store tile-এ এটাকে আরও সাহসীভাবে ব্যবহার করুন।

---

## ৫. New Features — আধুনিক, ইউনিক ও কার্যকর

> অগ্রাধিকার: **H** = High, **M** = Medium, **F** = Future।

| #   | ফিচার                                                 | কেন                                                                                          | বাস্তবায়ন (সংক্ষেপে)                                                                                                                                                                           | P   |
| --- | ----------------------------------------------------- | -------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --- |
| F1  | **Global shortcut ও command palette**                 | কিবোর্ড ব্যবহারকারী ও accessibility-র জন্য জরুরি। Commit `6a63c17`-এ এটা সরিয়ে ফেলা হয়েছিল | `commands` manifest key (কোনো permission লাগে না) → `onCommand` → `chrome.tabs.sendMessage(activeTab)` → focused frame-এ browse খুলবে। সঙ্গে `_execute_action`                                  | H   |
| F2  | **Rich variables**                                    | Text Blaze-এর সবচেয়ে বড় সুবিধা                                                             | `{{tone=formal}}` default · `{{tone:formal\|casual}}` dropdown · `{{notes:textarea}}` · `{{date:YYYY-MM-DD}}` · `{{selection}}` · `{{url}}` · `{{title}}` · শেষবার দেওয়া মান মনে রাখা (local)  | H   |
| F3  | **Trash ও Undo toast**                                | কম খরচে বড় আস্থা তৈরি হয়                                                                   | `deletedAt` soft-delete, ৩০ দিন পর purge। ৫ সেকেন্ডের "Deleted · Undo" toast                                                                                                                    | H   |
| F4  | **Side Panel library**                                | AI chat-এর পাশে স্থায়ী লাইব্রেরি, একটি বড় differentiator                                   | `side_panel` + `sidePanel` permission (কোনো warning নেই)। Click বা drag করে active ফিল্ডে insert                                                                                                | H   |
| F5  | **বাংলা localization**                                | দেশীয় মার্কেটে সরাসরি সুবিধা                                                                | `_locales/en`, `_locales/bn`, `chrome.i18n.getMessage`। Store listing-ও বাংলায়                                                                                                                 | H   |
| F6  | **Text-expander mode**                                | Popup ছাড়াই দ্রুত, যেমন `//sig` + Space চাপলে auto-expand                                   | প্রতি prompt-এ ঐচ্ছিক `shortcut` ফিল্ড। Exact match হলে popup ছাড়াই replace                                                                                                                    | M   |
| F7  | **Version history**                                   | ভুল edit থেকে ফেরা যায়                                                                      | প্রতি prompt-এর শেষ ১০টি ভার্সন local-এ রাখা। Diff দেখিয়ে restore                                                                                                                              | M   |
| F8  | **Folders, tag chips ও smart collections**            | ১০০+ prompt সামলাতে দরকার                                                                    | Nested category, tag filter chip। "Unused 30 days", "Most used" smart view                                                                                                                      | M   |
| F9  | **Popup থেকে quick insert**                           | কম ক্লিক লাগে                                                                                | `tabs.query({active:true})` → `tabs.sendMessage`। `tabs` permission লাগে না                                                                                                                     | M   |
| F10 | **Server ছাড়া prompt sharing**                       | Viral গ্রোথ                                                                                  | URL fragment-এ base64 (`#p=…`) বা `.pvprompt` ফাইল। Clipboard থেকে import                                                                                                                       | M   |
| F11 | **Starter packs** (bundled, offline)                  | প্রথম দিনেই "aha" মুহূর্ত                                                                    | Coding, Writing, Email, বাংলা-কনটেন্ট প্যাক। Opt-in import                                                                                                                                      | M   |
| F12 | **Contextual ranking**                                | স্মার্ট মনে হয়                                                                              | কোন prompt কোন সাইটে বেশি ব্যবহার হয় তা local-এ গোনা, এবং সেই সাইটে সেগুলো আগে দেখানো                                                                                                          | M   |
| F13 | **Insert & Send** (AI সাইটে)                          | এক ধাপ বাঁচে                                                                                 | প্রতি prompt-এ "auto-submit" অপশন। পরিচিত সাইটে Enter dispatch। ডিফল্টে বন্ধ                                                                                                                    | M   |
| F14 | **On-device AI** (Gemini Nano)                        | Privacy নষ্ট না করে AI ফিচার                                                                 | Chrome Prompt API (`LanguageModel`) এখন extension-এ ব্যবহারযোগ্য (Context7 দিয়ে যাচাই করা, তবে hardware-এর শর্ত আছে)। "Improve this prompt", auto-title, auto-tag, variable সাজেশন, সব offline | F   |
| F15 | **Encrypted cloud sync** (ইউজারের নিজের Google Drive) | 100 KB-এর সীমা ভাঙে, নিজস্ব server লাগে না                                                   | `chrome.identity` + Drive `appDataFolder`। AES-GCM, key passphrase থেকে PBKDF2 দিয়ে তৈরি                                                                                                       | F   |
| F16 | **Prompt chains**                                     | Multi-step workflow                                                                          | ধাপ ১ insert হবে, তারপর popup-এ "Next step"                                                                                                                                                     | F   |
| F17 | **Capture from chat**                                 | AI চ্যাটে ভালো prompt সঙ্গে সঙ্গে সেভ                                                        | ChatGPT বা Claude-এর user message-এ "Save" বোতাম (সাইট-ভিত্তিক adapter, ভঙ্গুর, তাই feature-flag দিয়ে)                                                                                         | F   |
| F18 | **Team libraries**                                    | Monetization                                                                                 | Backend লাগবে। Read-only shared pack থেকে শুরু করুন                                                                                                                                             | F   |
| F19 | **Enterprise managed policy**                         | কর্পোরেট গ্রহণযোগ্যতা                                                                        | `storage.managed` schema: disableSync, forcedBlocklist, disableClipboardVariable                                                                                                                | F   |
| F20 | **Cross-browser**                                     | কম খরচে বাড়তি ইউজার                                                                         | Edge-এ একই build চলে। Firefox MV3-এ সামান্য পরিবর্তন লাগবে                                                                                                                                      | M   |

---

## ৬. Performance ও Optimization

### P1. প্রতিটি message-এ পুরো vault দুবার পড়া হয় ✅

- **কোথায়:** [service-worker.ts:88](../src/background/service-worker.ts#L88) `GET_SETTINGS` → `readVault()` → sync meta, সব chunk ও JSON.parse → [storage.ts:173](../src/shared/storage.ts#L173) `maybeRefreshLkg` → **পুরো LKG আবার পড়া**।
- **প্রভাব:**
  - প্রতিটি tab-এ প্রথম focus-এই SW জেগে ওঠে এবং পুরো লাইব্রেরি দুবার deserialize হয়, শুধু settings পেতে।
  - SW cold-start-এর খরচ এর সঙ্গে যোগ হয়।
- **সমাধান:**
  - SW-এ in-memory cache রাখুন, যা `chrome.storage.onChanged` দিয়ে invalidate হবে।
  - Settings আলাদা ছোট key-তে রাখুন।
  - LKG-এর writeId আলাদা key-তে রাখুন (`pv:lkg:w`), তাহলে পুরো snapshot পড়তে হয় না।

### P2. প্রতি trigger-এ পুরো লাইব্রেরি content script-এ পাঠানো হয় ✅

- **সমাধান:** Search SW-এ সরান: `SEARCH {query, limit: 8}` → শুধু `{id, title, preview, pinned}` ফেরত আসবে। Body আনা হবে শুধু pick করার সময় (`GET_BODY`)।
- **লাভ:** প্রতি frame-এ মেমরি কমে, IPC payload কমে। Privacy-ও ভালো হয় (S2 দেখুন)।

### P3. Contenteditable-এ প্রতি keystroke-এ পুরো ডকুমেন্ট পড়া হয় ✅

- **কোথায়:** [trigger/contentEditable.ts:47-97](../src/content/trigger/contentEditable.ts#L47-L97)। `walk(host)` শুরু থেকে caret পর্যন্ত **সব** text জোড়া দেয়, তারপর শেষ ২৫৬ অক্ষর কাটে।
- **প্রভাব:** লম্বা Gmail draft, Notion বা বড় CE ডকুমেন্টে প্রতি ৪০ms debounce-এ O(n) traversal হয়।
- **সমাধান:** Caret থেকে **পিছন দিকে** হাঁটুন (TreeWalker `previousNode`) এবং ২৫৬ অক্ষর পেলেই অথবা block boundary বা `\n` পেলেই থামুন। কাজ O(1)-এর কাছাকাছি নেমে আসে।

### P4. 38 KB-এর content script প্রতিটি frame-এ parse হয় ✅ (মাপা)

- বিজ্ঞাপনে ভরা পেজে ১০–২০টি iframe থাকতে পারে, এবং প্রতিটিতে ১২.৪ KB gzip parse হয়।
- **সমাধান (trade-off সহ):**
  - **Bootstrap split:** ~২–৩ KB-এর loader শুধু listener ও trigger detection রাখবে। প্রথম trigger বা focus-icon click-এ SW `chrome.scripting.executeScript({target:{tabId, frameIds:[sender.frameId]}, files:['content-main.js']})` দিয়ে মূল UI inject করবে।
  - এর জন্য `scripting` permission লাগবে। আগে থেকেই host permission থাকায় **নতুন কোনো warning আসবে না**।
  - বিকল্প: ছোট (< 40×24px) বা লুকানো (0×0) iframe-এ init একেবারে বাদ দিন।

### P5. Write amplification ✅

প্রতিটি mutation-এ পুরো vault লেখা হয়, সঙ্গে পুরো LKG কপি। ~৫০০ prompt পর্যন্ত এটা ঠিক আছে। এর বেশি স্কেলের জন্য A4 দেখুন।

### P6. Caret mirror ✅

Trigger active থাকলে লম্বা textarea-র পুরো value দিয়ে mirror div তৈরি হয়। Scroll করলেও reposition-এ প্রতিবার layout হয়। Scroll handler-কে `requestAnimationFrame` দিয়ে throttle করুন।

**পরিমাপের লক্ষ্য (KPI):**

| মেট্রিক                      | লক্ষ্য             |
| ---------------------------- | ------------------ |
| Content script প্রতি frame-এ | < 5 KB (bootstrap) |
| Trigger → popup দেখা যাওয়া  | < 50ms (warm)      |
| Insert-এর ধাপ                | < 16ms             |
| SW cold → প্রথম ফল           | < 120ms            |

এগুলো Playwright trace দিয়ে CI-তে মাপুন।

---

## ৭. Code Quality ও Architecture

| #      | সমস্যা                                                                                                                  | প্রভাব                                                                                                             | সমাধান                                                                                                                                                                                                                  |
| ------ | ----------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| A1 ✅  | Popup আর options-এ editor, list, filter, import/export ও banner-এর কোড প্রায় একই, আলাদা করে লেখা (~৩০০ লাইন duplicate) | একটা fix দুই জায়গায় করতে হয়। B21-এর মতো বাগ একটায় ঠিক হলে আরেকটায় থেকে যায়                                   | `shared/ui/editor.ts`, `shared/controllers/library.ts`-এ একটাই implementation                                                                                                                                           |
| A2 💡  | Manual `render()` আর `clear()`, কোনো reactive state নেই                                                                 | ফিচার বাড়লে (two-pane, side panel) জটিলতা অনেক বেড়ে যাবে                                                         | **শুধু extension page-এর জন্য** Preact + Signals (~5 KB) বা Lit। Content script vanilla-ই থাকবে                                                                                                                         |
| A3 ✅  | Write-এর কোনো একক পথ নেই (B4)                                                                                           | Race condition, অসংগতি                                                                                             | সব mutation SW-এর `VaultService`-এর typed message দিয়ে, অথবা অন্তত Web Locks                                                                                                                                           |
| A4 💡  | Whole-blob storage মডেল                                                                                                 | 100 KB সীমা, conflict, write amplification                                                                         | **Storage v2:** local হবে source of truth (`storage.local` + `unlimitedStorage`, বা IndexedDB)। Sync হবে শুধু replication layer: `pv:idx` + `pv:p:<id>`, প্রতি prompt-এ LWW merge। Migration framework আগে থেকেই আছে ✅ |
| A5 ✅  | **CI নেই** (`.github/` নেই)                                                                                             | কোনো regression কেউ ধরবে না                                                                                        | GitHub Actions: typecheck → lint → test → build → package-verify। Dependabot। Chrome Web Store API দিয়ে release workflow                                                                                               |
| A6 ✅  | **Real browser-এ E2E নেই।** শুধু jsdom আর MANUAL_TESTING.md                                                             | Contenteditable insertion-ই প্রোডাক্টের হৃদয়, অথচ সেটা jsdom-এ যাচাই করা যায় না (কোডের কমেন্টেও এটা স্বীকার করা) | Playwright + `--load-extension`। Local fixture page-এ ProseMirror, TipTap, Lexical, Slate, Quill, Draft.js, React controlled input, iframe ও shadow-DOM input। বাংলা ও ইমোজি কেস। IME simulation                        |
| A7 ✅  | Content-এর ব্যর্থতা নিঃশব্দে গিলে ফেলা হয় (`catch(() => undefined)`)                                                   | সাপোর্ট দেওয়া কঠিন                                                                                                | Local ring-buffer diagnostics (prompt content ছাড়া)। Options-এ "Copy diagnostics"                                                                                                                                      |
| A8 ✅  | i18n নেই, সব string hardcoded                                                                                           | Localization অসম্ভব                                                                                                | `_locales`, string ID                                                                                                                                                                                                   |
| A9 💡  | Options state-এ `DEFAULT_SETTINGS`-এর বদলে hardcoded object                                                             | Default বদলালে অমিল হবে                                                                                            | `{ ...DEFAULT_SETTINGS }`                                                                                                                                                                                               |
| A10 💡 | `MessageResponse` একটি বড় union, request অনুযায়ী টাইপ হয় না                                                          | প্রতিবার runtime-এ `type` চেক করতে হয়                                                                             | `type Rpc = { GET_PROMPTS: { req: …; res: … } }` ধাঁচের typed map                                                                                                                                                       |

---

## ৮. Security ও Privacy

> প্রতিষ্ঠান-প্রেক্ষাপট: SSLWIRELESS একটি PCI-DSS সার্টিফায়েড পেমেন্ট গেটওয়ে, এবং বাংলাদেশ ব্যাংকের নির্দেশনা প্রাসঙ্গিক। কর্মীরা এই এক্সটেনশন ব্যবহার করলে নিচের ঝুঁকিগুলো বিশেষভাবে গুরুত্বপূর্ণ।

| #     | ঝুঁকি                                                                                                                                                                                                                                      | মাত্রা                          | সমাধান                                                                                                                                                                                                                                                                                                                                                                           |
| ----- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| S1 ✅ | `<all_urls>` + `all_frames` মানে ব্যাংকিং ও পেমেন্ট পেজসহ **সব সাইটের সব text ফিল্ডে** content script চলে এবং ফিল্ডের value পড়ে। এটা শুধু local-এ, কোথাও পাঠানো হয় না। কার্ড নম্বরের ফিল্ড প্রায়ই `type="text"`                         | মাঝারি                          | `autocomplete` যদি `cc-number`, `cc-csc`, `one-time-code`, `current-password` বা `new-password` হয়, অথবা `inputmode="numeric"`-এর সঙ্গে কার্ড-প্যাটার্ন মেলে, তাহলে **ফিল্ডটি পুরোপুরি এড়িয়ে যান**। "Financial & payment sites" blocklist preset দিন। দীর্ঘমেয়াদে optional host permission (C1)                                                                              |
| S2 ✅ | প্রতি trigger-এ **পুরো লাইব্রেরি** content script-এ যায়, cross-origin iframe-সহ। Isolated world পেজের JS থেকে নিরাপদ, কিন্তু Chrome-এর নির্দেশনা অনুযায়ী content script কম বিশ্বস্ত context                                              | কম–মাঝারি                       | P2: search SW-এ, শুধু দরকারি field পাঠানো                                                                                                                                                                                                                                                                                                                                        |
| S3 ✅ | Prompt-এ সংবেদনশীল ডেটা (কাস্টমারের তথ্য, merchant credential, API key) রাখলে তা **Chrome Sync হয়ে Google-এ যায়**। Sync passphrase ছাড়া এটা end-to-end encrypted নয়। PCI-DSS বা ডেটা-রেসিডেন্সির দৃষ্টিতে এটা অনিয়ন্ত্রিত ডেটা-প্রবাহ | **উচ্চ** (কর্পোরেট ব্যবহারে)    | (ক) Save করার সময় **secret scanner**: Luhn-valid PAN, `sk_live_…` বা `AKIA…`-ধাঁচের key, `password=` প্যাটার্ন পেলে সতর্কবার্তা ও "Mask it" অপশন। (খ) প্রতি prompt-এ **"Local only (never sync)"** flag। (গ) ঐচ্ছিক **vault encryption** (AES-GCM, passphrase থেকে PBKDF2 ≥600k iteration বা Argon2id-wasm)। (ঘ) Enterprise-এর জন্য `storage.managed` দিয়ে `disableSync` (F19) |
| S4 ✅ | `{{clipboard}}` preview পেজের ওপর clipboard-এর লেখা দেখায়। কপি করা পাসওয়ার্ড বা কার্ড নম্বর screen-share-এ দেখা যেতে পারে                                                                                                                | কম                              | ডিফল্টে mask করুন (`••••` + "Show")। সংবেদনশীল প্যাটার্ন পেলে preview বন্ধ রাখুন                                                                                                                                                                                                                                                                                                 |
| S5 ✅ | Export JSON plaintext, এবং তাতে blocklist-ও থাকে (ব্রাউজিং অভ্যাস প্রকাশ পায়)                                                                                                                                                             | কম                              | Export করার সময় নোট দেখান। ঐচ্ছিক passphrase-encrypted export                                                                                                                                                                                                                                                                                                                   |
| S6 💡 | `onMessage`-এ sender যাচাই করা হয় না                                                                                                                                                                                                      | কম (externally_connectable নেই) | `SAVE_SELECTION`-এ `sender.tab` আবশ্যক করুন। Defense-in-depth হিসেবে rate-limit দিন                                                                                                                                                                                                                                                                                              |
| S7 ✅ | Supply chain: runtime dependency শূন্য, lockfile আছে (চমৎকার)                                                                                                                                                                              | —                               | CI-তে `npm audit --omit=dev`। Dependabot। Actions SHA দিয়ে pin                                                                                                                                                                                                                                                                                                                  |
| S8 💡 | Extension page-এর CSP MV3-এর default                                                                                                                                                                                                       | —                               | স্পষ্টভাবে `script-src 'self'; object-src 'none'; base-uri 'none'` ঘোষণা করে hardening                                                                                                                                                                                                                                                                                           |

**নিশ্চিত হওয়া ইতিবাচক দিক:** কোথাও `innerHTML` বা `eval` নেই, remote code নেই, network request নেই। Import validation কঠোর। `__proto__`-এর ঝুঁকি নেই, কারণ JSON.parse আর spread এটাকে own property হিসেবে রাখে।

---

## ৯. Accessibility

| #     | সমস্যা                                                                                                                                                        | সমাধান                                                                                                                                                                      |
| ----- | ------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| X1 ✅ | In-page listbox-এ `id` বা `aria-activedescendant` নেই। Screen reader ইউজার জানতে পারেন না popup খুলেছে বা কোন আইটেম selected                                  | Shadow root-এর ভেতরে একটি `aria-live="polite"` region রাখুন: "৩টি prompt, Professional Email Draft নির্বাচিত"। পেজের ফিল্ডে attribute বসানো এড়ান, কারণ সেটা পেজে হস্তক্ষেপ |
| X2 ✅ | Focus icon কিবোর্ড দিয়ে নাগাল পাওয়া যায় না (host থাকে document-এর শেষে)। Shortcut-ও সরানো হয়েছে। ফলে **কিবোর্ড-নির্ভর ইউজার browse mode খুলতেই পারেন না** | F1: global shortcut                                                                                                                                                         |
| X3 ⚠️ | Focus icon `opacity: 0.55`। Non-text contrast ৩:১-এর নিচে নামতে পারে                                                                                          | Rest অবস্থায় ০.৮। অথবা opacity না কমিয়ে ছোট আকারে দেখান                                                                                                                   |
| X4 ✅ | Popup-এর row কিবোর্ড দিয়ে navigate করা যায় না। Action শুধু focus-within-এ দেখা যায়                                                                         | Roving tabindex, ↑↓, Enter। প্রতিটি row-এর জন্য `role="listbox"` বা `grid`                                                                                                  |
| X5 💡 | 11–12px মেটা টেক্সট                                                                                                                                           | Density বা text-size সেটিং                                                                                                                                                  |
| X6 💡 | `lang="en"` স্থির                                                                                                                                             | i18n-এর সঙ্গে dynamic `lang`                                                                                                                                                |

ইতিবাচক দিক: `forced-colors` ও `prefers-reduced-motion` সাপোর্ট, label-wrap করা ফিল্ড, icon button-এ `aria-label`, popup পেজে live region ✅।

---

## ১০. Competitor Analysis

> নোট: এই তুলনা প্রতিযোগীদের সাধারণ পরিচিত অবস্থানের ভিত্তিতে। ২০২৬ সালের বর্তমান দাম বা ফিচার live যাচাই করা হয়নি। Launch-এর আগে প্রতিটির store পেজ মিলিয়ে নিন।

| প্রতিযোগী                                | শক্তি                                                                       | দুর্বলতা                                                       | আমরা কোথায় পিছিয়ে                    | কীভাবে ছাড়িয়ে যাওয়া যায়                           |
| ---------------------------------------- | --------------------------------------------------------------------------- | -------------------------------------------------------------- | -------------------------------------- | ----------------------------------------------------- |
| **Text Blaze**                           | শক্তিশালী snippet ভাষা (form, dropdown, date math, condition), team sharing | Account লাগে, cloud-নির্ভর, শেখার সময় লাগে, ফ্রি ভার্সনে সীমা | Rich variable, team, keyboard shortcut | F2 (সহজ সিনট্যাক্সে ৮০% ক্ষমতা) + "no account"        |
| **AIPRM**                                | বিশাল কমিউনিটি prompt লাইব্রেরি                                             | শুধু ChatGPT-কেন্দ্রিক, ভারী UI, বিজ্ঞাপন বা upsell            | Community gallery                      | Bundled offline curated pack (F11) + সব সাইটে কাজ করা |
| **TextExpander / Magical**               | Cross-app ও cross-browser, team, AI rewrite                                 | পেইড, account, ডেটা cloud-এ                                    | Cross-browser, AI                      | Edge বা Firefox (F20) + on-device AI (F14)            |
| **Sider / Monica / Merlin** (AI sidebar) | Sidebar-এ AI ও prompt                                                       | ভারী, account, server-এ ডেটা যায়                              | Side panel                             | হালকা privacy-first side panel (F4)                   |
| **ChatGPT-specific toolbox**             | Folder, prompt chain, export                                                | এক সাইটের সঙ্গে আটকানো, DOM বদলালে ভেঙে যায়                   | Chain, folder                          | F8 + F16, সব সাইটে                                    |
| **Espanso** (desktop)                    | OS-wide, open source                                                        | ইনস্টল ও কনফিগার করা জটিল                                      | —                                      | Zero-config ব্রাউজার অভিজ্ঞতা                         |

**আমাদের অনন্য সুবিধা (marketing-এ জোর দিন):**

1. **Account নেই, server নেই, analytics নেই।** এটা যাচাই করা যায় (open source, MIT)।
2. সব সাইটে কাজ করে, এবং contenteditable insertion-এ এমন যত্ন খুব কম প্রতিযোগী নেয়।
3. হালকা: 12 KB gzip।
4. বাংলা-প্রথম সাপোর্ট (B1, B2, B15, F5 ঠিক করার পর)। এটা দেশীয় মার্কেটে কেউ দিচ্ছে না।

---

## ১১. Chrome Web Store Compliance

| #   | বিষয়                        | অবস্থা                                                                                                                                                              | করণীয়                                                                                                                                                                                                                                                                                                                 |
| --- | ---------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| C1  | `<all_urls>` host permission | ⚠️ "Read and change all your data on all websites" warning দেখায়। In-depth review-এর কারণে প্রকাশে দেরি হয়। Install conversion কমে                                | **Hybrid মডেল:** `host_permissions`-এ শুধু curated AI সাইট + `optional_host_permissions: ["<all_urls>"]`। ইউজার "Enable everywhere" বা "Enable on this site" চাপলে `permissions.request()`। তারপর `scripting.registerContentScripts()` দিয়ে dynamic content script। পুরনো ইউজারদের migration-এ সব জায়গায় চালু রাখুন |
| C2  | নাম মেলে না                  | ✅ Manifest-এ "Prompt Vault", কিন্তু STORE_LISTING-এ "Prompt Vault: Slash Prompts Anywhere"                                                                         | Store-এর title আসে manifest-এর `name` থেকে। দুটো এক করুন                                                                                                                                                                                                                                                               |
| C3  | Privacy policy               | ✅ "Applies to 1.0.1"। STORE_LISTING-এ URL placeholder। README-তে `[Chrome Web Store](URL)` placeholder                                                             | ভার্সন আপডেট করুন। GitHub Pages-এ host করুন। "Limited Use" statement ও যোগাযোগের ইমেইল যোগ করুন                                                                                                                                                                                                                        |
| C4  | Trademark                    | ⚠️ Short description-এ "ChatGPT, Claude, Gmail"                                                                                                                     | কোন সাইটে কাজ করে তা বলা ঠিক আছে। শেষে "Not affiliated with OpenAI, Anthropic or Google" যোগ করুন। Keyword stuffing এড়িয়ে চলুন                                                                                                                                                                                       |
| C5  | Screenshot                   | ✅ পুরনো UI (টাইটেল কেটে যাওয়া, যা বর্তমান CSS-এ ঠিক হয়ে গেছে)। 1280×800 ক্যানভাসের কোণে ছোট্ট popup। **Claude-এর greeting-এ ডেভেলপারের ব্যক্তিগত নাম দেখা যায়** | ডেমো অ্যাকাউন্ট দিয়ে নতুন screenshot নিন। Device frame ও caption-সহ composed 1280×800। Light ও dark দুটোই                                                                                                                                                                                                             |
| C6  | Manifest metadata            | ✅ `minimum_chrome_version`, `homepage_url` নেই                                                                                                                     | `Intl.Segmenter`, popover, sidePanel-এর জন্য `"minimum_chrome_version": "116"` (বা যে ফিচার ব্যবহার করবেন সেই অনুযায়ী)                                                                                                                                                                                                |
| C7  | Single purpose               | ✅ স্পষ্ট                                                                                                                                                           | Side panel বা AI যোগ করার সময়ও "prompt library ও insertion"-এর ভেতরেই রাখুন                                                                                                                                                                                                                                           |
| C8  | Data disclosure              | ✅ "No data collected" সঠিক                                                                                                                                         | ভবিষ্যতে uninstall survey, Drive sync বা telemetry যোগ করলে dashboard ও policy **আগে** আপডেট করুন                                                                                                                                                                                                                      |

---

## ১২. Product Growth

**১. Activation (প্রথম ৬০ সেকেন্ড)**

- Interactive onboarding playground, ৩টি starter prompt, "Pin to toolbar" নির্দেশনা।
- North-star মেট্রিক: **প্রথম দিনেই প্রথম সফল insert**। Analytics ছাড়া এটা local-এ গোনা যায় এবং ইউজারকে দেখানো যায়।

**২. Retention**

- Popup-এ সূক্ষ্মভাবে দেখান "এই সপ্তাহে ~১,২০০ শব্দ বাঁচিয়েছেন" (insert করা অক্ষর থেকে হিসাব, local-এ)।
- Contextual ranking (F12) ও text-expander (F6) দিয়ে দৈনন্দিন অভ্যাস তৈরি করুন।

**৩. Reviews**

- ২০টি সফল insert-এর পর **একবার** non-blocking একটি অনুরোধ দেখান: "Enjoying Prompt Vault? Rate it"। Dismiss করলে আর কখনো দেখাবেন না।

**৪. Feedback loop**

- `chrome.runtime.setUninstallURL` দিয়ে একটি ছোট survey পেজ। Privacy policy-তে এটা উল্লেখ করুন।
- Options-এ "Send feedback" লিংক দিন।

**৫. What's new**

- `onInstalled` reason `update` হলে tab খুলবেন না। শুধু badge দেখান ("NEW") এবং popup-এ এক লাইনের changelog।

**৬. Distribution**

- Edge Add-ons-এ একই build দিন।
- Landing page বানান, যেমন "privacy-first prompt manager for ChatGPT, Claude, Gemini"। এটা SEO-র জন্য।
- Product Hunt, r/ChatGPT, Hacker News "Show HN" (open-source কোণ থেকে)।
- বাংলা YouTube বা Facebook টিউটোরিয়াল ও দেশীয় ডেভেলপার কমিউনিটি।

**৭. Monetization (যদি চান)**

- Core সবসময় ফ্রি থাকবে।
- **Pro:** encrypted Drive sync, unlimited version history, advanced variables, AI helpers।
- **Team:** shared libraries।
- **পেমেন্ট:** এক্সটেনশনের ভেতরে কখনো কার্ড ডেটা নেবেন না। Hosted checkout ব্যবহার করুন। দেশীয় ইউজারের জন্য hosted payment page (যেমন SSLCOMMERZ hosted checkout), আন্তর্জাতিক ইউজারের জন্য Paddle বা Stripe Checkout। License যাচাই হবে server-side signed token দিয়ে, যেমন `[LICENSE_TOKEN_PLACEHOLDER]`।

**৮. পরিমাপ (privacy অটুট রেখে)**

- CWS dashboard (install, uninstall, rating) এবং ঐচ্ছিক survey ব্যবহার করুন।
- Telemetry যদি কখনো লাগে, তাহলে **opt-in** রাখুন, শুধু aggregate ডেটা নিন, prompt content কখনো নয়। Policy ও CWS disclosure আগে আপডেট করুন।

---

## ১৩. Development Roadmap

> Effort: **S** ≤ ১ দিন · **M** ২–৫ দিন · **L** ১–৩ সপ্তাহ · **XL** > ৩ সপ্তাহ

### 🔴 Critical — জরুরি সমস্যা (Hotfix v1.0.3, ~১ সপ্তাহ)

| ID  | কাজ                                                                                    | Effort |
| --- | -------------------------------------------------------------------------------------- | ------ |
| B1  | বাংলা/ইমোজি কোয়েরিতে টেক্সট মুছে যাওয়া: grapheme-safe range তৈরি + regression test   | S–M    |
| B2  | IME composition guard (`isComposing`, keyCode 229), তিনটি keydown handler-এ            | S      |
| B3  | `//` + Enter hijack: খালি কোয়েরিতে preselect বন্ধ + "Accept key" সেটিং                | S      |
| B4  | Concurrent write race: সব RMW `navigator.locks.request('pv-vault')`-এর ভেতরে           | S      |
| B5  | Rate-limit ও size quota আলাদা করা + fallback-কে reversible করা + sync status indicator | M      |
| B10 | Variable form-এ Cancel-এ Enter চাপলে submit হওয়া                                      | S      |
| B11 | Draft এলে অসংরক্ষিত editor মুছে যাওয়া                                                 | S      |

### 🟠 High Priority — গুরুত্বপূর্ণ উন্নতি (v1.1, ৩–৪ সপ্তাহ)

| ID            | কাজ                                                                                                                             | Effort |
| ------------- | ------------------------------------------------------------------------------------------------------------------------------- | ------ |
| A5, A6        | CI (GitHub Actions) + Playwright E2E (editor fixture, বাংলা, IME)                                                               | M–L    |
| B7, P1        | Usage stats local-এ সরানো + SW in-memory cache + আলাদা settings key                                                             | M      |
| B8, B9        | Settings সঙ্গে সঙ্গে প্রয়োগ (onChanged) + blocklist-এ subdomain ও top-frame matching                                           | S–M    |
| B12           | Popup editor autosave (`storage.session`) + Ctrl/Cmd+Enter                                                                      | S      |
| B13           | Browse বা form থেকে পেজে key leakage বন্ধ                                                                                       | S      |
| B15, B17, B18 | বাংলা variable · search quality · textarea undo                                                                                 | M      |
| P2, P3        | Search SW-এ (payload কমানো) + CE-তে backward walk                                                                               | M      |
| F1, X2        | Global shortcut / command palette (accessibility)                                                                               | M      |
| F3            | Trash + Undo toast                                                                                                              | M      |
| F5            | বাংলা localization (`_locales/bn`) + বাংলা font ও line-height                                                                   | M      |
| S1, S3        | সংবেদনশীল ফিল্ড এড়ানো + secret scanner + "Local only" flag                                                                     | M      |
| C2–C6         | নাম এক করা, privacy policy host ও আপডেট, নতুন screenshot (ব্যক্তিগত তথ্য ছাড়া), trademark disclaimer, `minimum_chrome_version` | S–M    |
| —             | Interactive onboarding playground + starter prompts                                                                             | M      |
| F2 (ধাপ ১)    | Variable default, choice ও textarea                                                                                             | M      |

### 🟡 Medium Priority — অতিরিক্ত উন্নতি (v1.2–1.3, ১–২ মাস)

| ID               | কাজ                                                                               | Effort      |
| ---------------- | --------------------------------------------------------------------------------- | ----------- |
| A4               | **Storage v2**: local-first + per-prompt sync + LWW merge (B6-এর স্থায়ী সমাধান)  | L           |
| —                | Options redesign: sidebar + two-pane library + bulk action                        | L           |
| A1, A2           | Duplicate কোড একীকরণ + page-এ Preact/Lit                                          | M–L         |
| F4               | Side Panel library                                                                | M           |
| C1               | Optional host permission (hybrid) + dynamic content script                        | L           |
| P4               | Content script bootstrap split (< 5 KB)                                           | M           |
| —                | Editor: syntax highlight, live preview, token count                               | M           |
| —                | In-page: site-theme detection, match highlight, preview pane, "Create prompt" row | M           |
| F6, F7, F8       | Text-expander mode · version history · folders/tags/smart views                   | M প্রতিটি   |
| F9, F10, F11     | Popup quick insert · prompt sharing (URL/file) · starter packs                    | S–M প্রতিটি |
| B14, B20, X1, X4 | Top-layer popover · shadow-DOM input · live region · popup keyboard nav           | S–M প্রতিটি |
| B16, B19         | Space-সহ কোয়েরি · insert ব্যর্থ হলে clipboard fallback                           | S–M         |
| F20              | Edge Add-ons প্রকাশ                                                               | S           |
| —                | Review prompt, uninstall survey, "What's new" badge                               | S           |

### 🟢 Low Priority — ঐচ্ছিক উন্নতি

| ID          | কাজ                                                                          | Effort |
| ----------- | ---------------------------------------------------------------------------- | ------ |
| F12         | সাইট অনুযায়ী contextual ranking                                             | M      |
| —           | Local usage insights ("শব্দ বাঁচানো", অব্যবহৃত prompt cleanup)               | S      |
| X3, X5      | Focus icon contrast · density বা text-size সেটিং · manual theme সেটিং        | S      |
| S4, S5, S8  | Clipboard preview mask · encrypted export · স্পষ্ট CSP                       | S      |
| A7, A9, A10 | Local diagnostics · DEFAULT_SETTINGS পুনর্ব্যবহার · typed RPC map            | S      |
| B21         | Off-by-one, scroll position ধরে রাখা, import mode (replace/update) + preview | S–M    |
| —           | Micro-interaction (FLIP, insert pulse)                                       | S      |

### 🚀 Future Innovation — ভবিষ্যতের উদ্ভাবনী ফিচার

| ID   | কাজ                                                                                                                                  | Effort |
| ---- | ------------------------------------------------------------------------------------------------------------------------------------ | ------ |
| F14  | **On-device AI** (Gemini Nano, Prompt API): improve prompt, auto-title, auto-tag, variable সাজেশন, সম্পূর্ণ offline                  | L      |
| F15  | **ইউজারের নিজের Google Drive-এ encrypted sync** (100 KB সীমা ছাড়িয়ে, নিজস্ব server ছাড়া)                                          | L      |
| F16  | Prompt chains / multi-step workflow                                                                                                  | L      |
| F17  | AI চ্যাট থেকে এক ক্লিকে prompt capture                                                                                               | M–L    |
| F18  | Team libraries + Pro/Team monetization (hosted checkout)                                                                             | XL     |
| F19  | Enterprise managed policy (`storage.managed`): IT admin sync বন্ধ ও blocklist বাধ্য করতে পারবে, যা PCI-DSS পরিবেশে গ্রহণযোগ্যতা দেয় | M      |
| F20+ | Firefox ও Safari port                                                                                                                | L      |
| —    | Community prompt marketplace (moderated, opt-in)                                                                                     | XL     |

---

## ১৪. পরের ৭ দিনের জন্য নির্দিষ্ট অ্যাকশন প্ল্যান

1. **দিন ১–২:** B1, B2, B3, B10 ঠিক করুন। প্রতিটির জন্য failing test আগে লিখুন। `//বাংলা`, IME, `//`+Enter, Cancel+Enter।
2. **দিন ৩:** B4 (Web Locks), B11।
3. **দিন ৪–৫:** B5 (quota classification + reversible fallback + status pill)।
4. **দিন ৬:** GitHub Actions CI। PRIVACY ও STORE_LISTING-এর ভার্সন আপডেট। নাম এক করা।
5. **দিন ৭:** নতুন screenshot (demo account) → v1.0.3 প্রকাশ। Changelog-এ "বাংলা টাইপিং ফিক্স" আলাদা করে তুলে ধরুন। এটাই দেশীয় মার্কেটিংয়ের প্রথম গল্প।

---

## ১৫. বাস্তবায়নের অবস্থা: v1.1.0 (২০২৬-১২-০৬)

> এই রিভিউয়ের সুপারিশগুলো `feat/world-class-v1.1` ব্রাঞ্চে বাস্তবায়ন করা হয়েছে। নিচে প্রতিটির অবস্থা
> **সৎভাবে** দেওয়া হলো। ✅ = সম্পূর্ণ, ও automated test দিয়ে যাচাই করা · 🟡 = আংশিক · ⏸️ = ইচ্ছাকৃতভাবে পরের রিলিজে।

**যাচাই:** `npm run typecheck` ✓ · `npm run lint` ✓ · `npm run format:check` ✓ · `npm test` → **337 test পাস** ·
`npm run build` (SW DOM-free ও content-script standalone verifier সহ) ✓ · `npm run package` ✓ (345 KB, যার ~200 KB bundled font) ·
`npm run test:e2e` → আসল Chrome-এ **33/33 check পাস** (ইংরেজি ও বাংলা UI, সম্পূর্ণ user flow সহ)।

### বাগ (B1–B21)

| ID  | অবস্থা | কী করা হয়েছে                                                                                                                                |
| --- | ------ | -------------------------------------------------------------------------------------------------------------------------------------------- |
| B1  | ✅     | UTF-16-নির্ভুল backward range (`rangeForConsumed`) + grapheme fallback। বাংলা যুক্তাক্ষর, ZWJ ইমোজি ও property test, আসল Chrome-এও যাচাই করা |
| B2  | ✅     | সব keydown handler-এ `isComposing` / keyCode 229 guard। Composition চলাকালীন input-এ search হয় না                                           |
| B3  | ✅     | খালি কোয়েরিতে preselect নেই, Enter পেজের। "Accept with: Tab only" সেটিং                                                                     |
| B4  | ✅     | সব read-modify-write Web Locks-এর ভেতরে, OCC (writeId) সহ। Concurrency test                                                                  |
| B5  | ✅     | Rate-limit আর size quota আলাদা করা। Reversible fallback ("Try sync again") + merge। Sync pill ও meter                                        |
| B6  | 🟡     | LKG প্রতিটি নতুন read-এ refresh হয়, fallback থেকে ফেরার সময় LWW merge হয়। স্থায়ী সমাধান (Storage v2, per-prompt sync) ⏸️                 |
| B7  | ✅     | Usage stats, history ও শেষ মান `storage.local`-এ। Insert করলে sync payload বদলায় না (test দিয়ে প্রমাণিত)                                   |
| B8  | ✅     | `storage.onChanged` → content script lazily settings আবার পড়ে, reload লাগে না                                                               |
| B9  | ✅     | Blocklist-এ subdomain ও top-frame (iframe) matching, admin-forced list সহ                                                                    |
| B10 | ✅     | Button-এ Enter চাপলে native আচরণ, তাই Cancel-এ Enter মানে cancel                                                                             |
| B11 | ✅     | Dirty guard দেওয়া হয়েছে: অসংরক্ষিত editor থাকলে draft অপেক্ষা করে                                                                          |
| B12 | ✅     | Popup editor `storage.session`-এ autosave হয়, "Resume draft" কার্ড                                                                          |
| B13 | ✅     | আমাদের UI-র key/input event `stopPropagation`। Test আছে                                                                                      |
| B14 | ✅     | Popover API (top layer)। Modal `<dialog>`-এর ভেতরে mount হয়                                                                                 |
| B15 | ✅     | Variable নামে Unicode letter/mark (`\p{L}\p{M}`)                                                                                             |
| B16 | ✅     | ফল থাকলে কোয়েরিতে space চলে। ফলহীন multi-word লেখায় popup সরে যায়                                                                         |
| B17 | ✅     | ছোট কোয়েরিতে কড়া fuzzy matching, multi-token search, title highlight                                                                       |
| B18 | ✅     | `execCommand('insertText')` আগে চেষ্টা করা হয়, তাই Ctrl+Z কাজ করে (আসল Chrome-এ যাচাই করা)                                                  |
| B19 | ✅     | Insert ব্যর্থ বা canceled হলে clipboard fallback + toast। Async editor-এর জন্য দুই rAF পরে আবার যাচাই                                        |
| B20 | ✅     | `composedPath()` ও deep `activeElement` দিয়ে open shadow root-এর input সাপোর্ট করা হয়                                                      |
| B21 | ✅     | Draft boundary test, pin-এ scroll ধরে রাখা, একবার `readVault`, import mode ও preview, অজানা category → General, Trash + Undo                 |

### Performance (P1–P6)

P1 ✅ SW in-memory cache (`pv:` পরিবর্তনে invalidate হয়) · P2 ✅ SEARCH SW-এ চলে, content script শুধু summary পায় ·
P3 ✅ CE-তে সীমিত backward walk · P5 ✅ stats আলাদা · P6 ✅ ·
**P4 🟡:** content script runtime-এ পুরোপুরি lazy (কোনো DOM বা request নেই, যতক্ষণ না ইউজার টাইপ করে), কিন্তু ফিচার বাড়ায় আকার
৩৮ KB থেকে **৬৩.৭ KB (gzip ২০.২ KB)** হয়েছে। প্রতিটি frame-এ parse cost আছে। < ৫ KB bootstrap split ⏸️ (v1.2)।

### নতুন ফিচার (F1–F20)

| অবস্থা | ফিচার                                                                                                                                                                                           |
| ------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| ✅     | F1 shortcut (Alt+Shift+P, copy mode) · F3 Trash/Undo · F4 Side Panel · F5 বাংলা · F6 expander · F9 quick insert · F10 share code · F11 starter pack · F12 contextual ranking                    |
| ✅     | F14 on-device AI (Prompt API, feature-detected) · F19 managed policy (`managed_schema.json`)                                                                                                    |
| 🟡     | F2: default/long/choice/date/time/url/title/remembered value হয়েছে, `{{selection}}` বাকি · F7: history ও restore হয়েছে, diff view বাকি · F8: tag chip ও smart view হয়েছে, nested folder বাকি |
| ⏸️     | F13 Insert & Send · F15 Drive encrypted sync · F16 chain · F17 capture · F18 team · F20 Edge প্রকাশ (build Edge-এ চলে, listing বাকি)                                                            |

### অন্যান্য

- **UI/UX:** shared design system (`app.css`, tokens, light/dark/density), options redesign, editor highlight ও preview,
  in-page preview pane, theme detection, insert pulse, toast ও dialog ✅। FLIP animation ⏸️।
- **Design pass (generic look দূর করা):** নিজস্ব identity: cool neutral-এর ওপর গাঢ় সবুজ accent; bundled Anek Bangla
  typeface (ইংরেজি ও বাংলা একই কণ্ঠে); সব জায়গায় keycap (`//reply`, `Tab`, `Esc`); শান্ত row (ব্যবহার হলে তবেই usage/recency);
  label-and-control layout-এ options; live composer সহ onboarding; reduced-motion ও forced-colors ✅।
  `scripts/ui-snapshots.mjs` দিয়ে সব surface light/dark ও ইংরেজি/বাংলায় screenshot তুলে রিভিউ করা হয়েছে।
- **Audit-এ পাওয়া নতুন বাগ (ঠিক করা ও regression test সহ):** Esc চাপার পর পেজ নিজে field খালি করলে একই জায়গায় `//` আর
  list খুলত না · browse/form খোলা অবস্থায় page script field-এ লিখলে সেটা বন্ধ হয়ে যেত · content script থামলে debounce
  timer থেকে যেত, ফলে নতুন browse হঠাৎ বন্ধ হতো · empty state-এর অসম্পূর্ণ বাক্য ("Then type…") · দুটি দ্ব্যর্থক বাংলা string।
- **Security/Privacy:** sensitive field এড়ানো, secret scanner + local-only, masked clipboard, encrypted export,
  production CSP, ডায়াগনস্টিকে prompt-এর লেখা থাকে না ✅। (PCI-DSS প্রসঙ্গ: কার্ডের তথ্য prompt-এ রাখার বিরুদ্ধে
  সতর্কতা ও device-only বিকল্প আছে। IT admin managed policy দিয়ে sync বন্ধ ও সাইট block করতে পারেন।)
- **Accessibility:** live region, roving focus, role=switch, focus trap, reduced-motion ✅।
- **Code quality:** typed RPC router, popup/options/side panel-এর জন্য shared UI kit (`src/shared/ui/`), duplicate কোড সরানো ✅।
  Preact/Lit ⏸️ (vanilla kit যথেষ্ট প্রমাণিত)।
- **Testing/CI:** real-router integration test, zero-dependency real-Chrome E2E (Playwright-এর বদলে CDP, নতুন dependency নেই),
  GitHub Actions + Dependabot ✅।
- **Store:** নাম এক করা (`__MSG_extName__`), ইংরেজি ও বাংলা listing, permission justification, trademark disclaimer,
  `minimum_chrome_version: 116` ✅। **Screenshot নতুন করে তোলা বাকি** (এর জন্য মানুষের কাজ লাগবে)।
- **C1 (optional host permission):** ⏸️। `<all_urls>` রাখা হয়েছে, কারণ trigger-ই মূল ফিচার। সাইট block করার নিয়ন্ত্রণ ইউজারের হাতে।
