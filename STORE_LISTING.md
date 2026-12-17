# Chrome Web Store Submission Sheet: Prompt Vault 1.2.1

Everything the reviewer form asks for. Copy fields verbatim, and capture the assets from the
real packaged build (`prompt-vault-1.2.1.zip`). The listing is provided in **English** and
**Bangla (বাংলা)**. The extension itself is localized in both languages (`default_locale: en`).

---

## Product identity

- **Name (from `extName`):** Prompt Vault: AI Prompt Manager & Templates _(43 characters)_.
  Bangla: Prompt Vault: AI প্রম্পট ম্যানেজার ও টেমপ্লেট. The extension's own pages show the
  short name, Prompt Vault (`extShortName`).
- **Category:** Productivity (pick the Tools subcategory if the dashboard offers one)
- **Languages:** English, Bangla
- **Single purpose (required statement):** Prompt Vault lets you save reusable text prompts and
  insert them into editable fields on web pages.

Search wording and the reasons behind it are in `docs/STORE_SEO.md`.

## Short description (≤132 characters, from `extDescription`)

- **en:** Your AI prompt library and text templates. Type // where you write to insert one, with fill-in fields, fast search and Chrome sync. _(131 characters)_
- **bn:** আপনার AI প্রম্পট লাইব্রেরি ও টেমপ্লেট। যেখানে লিখছেন সেখানে // টাইপ করে বসান, সঙ্গে ফিল-ইন ঘর, দ্রুত সার্চ ও Chrome সিঙ্ক। _(122 characters)_

A unit test enforces the 132-character limit for both locales.

## Detailed description: English

Prompt Vault is a prompt manager and template library for the text you write again and again:
AI prompts, email replies, support answers, review checklists and more. Save it once, then type
`//` in a text box to find it and insert it in a second.

**Insert where you write**

- Type `//` in a supported text field or editor to search your saved prompts inline, and press
  Tab to insert. If an editor does not accept inserted text, the prompt is copied so you can
  paste it.
- Text expansion: give a prompt a shortcut and type `//hi` followed by a space to expand it
  instantly.
- Press Alt+Shift+P on a web page to search, or pick a prompt from the toolbar popup or the side
  panel.
- Ctrl+Z undoes an insertion. Bangla conjuncts and emoji insert exactly.

**Templates with fill-in fields**

- Fill-in fields with defaults, multi-line notes and choices: `{{name}}`, `{{tone:formal|casual}}`.
- `{{clipboard}}`, `{{cursor}}`, today's date, the page title and the page URL.
- Required fields, checkboxes, dates and conditional text, plus reusable blocks such as a
  signature and your own variables (name, company) in separate profiles.
- Live preview, a playground, version history and optional on-device AI to improve a prompt,
  suggest a variation or suggest a title, where Chrome provides its built-in model (not for
  Bangla text).

**Organize your library**

- Categories, tags, pins and fast fuzzy search, plus workspaces, smart collections and saved
  searches.
- Save selected text from a web page with Quick Capture (right-click), with a duplicate check.
- 68 ready-made templates in English and Bangla, step-by-step workflows, and a health check.
- Bulk actions with Undo. Deleting moves a prompt to the Trash.
- Pause suggestions or change the trigger on any site.

**Made for**

- People who use AI chat tools and want their best prompts one keystroke away.
- Support and sales teams who send canned responses and email templates.
- Developers, writers, students and recruiters who reuse the same instructions every day.
- Bangla speakers: a full Bangla interface and Bangla templates.

**Backups and data control**

- Plain or passphrase-encrypted backups, an import preview, CSV and Markdown export, share
  codes and prompt packs.
- A warning before you save something that looks like a card number, API key or password,
  with the option to keep that prompt on this device only.
- A data page that shows everything stored and clears it.
- No account, no servers, no analytics and no remote code. Your prompts sync only through your
  own Chrome account, and the extension stays out of the password and payment fields it
  recognizes.

_Owner note (not part of the listing text): naming specific sites (for example "Works in
ChatGPT, Claude, Gemini and Gmail") is allowed only after HV-01 to HV-04 in
`docs/HUMAN_VERIFICATION_CHECKLIST.md` pass on the release package. If names are added, add the
trademark line: "ChatGPT, Claude, Gemini and Gmail are trademarks of their respective owners.
Prompt Vault is an independent product and is not affiliated with or endorsed by them."_

## Detailed description: Bangla (বাংলা)

Prompt Vault একটি প্রম্পট ম্যানেজার ও টেমপ্লেট লাইব্রেরি, সেই সব লেখার জন্য যা আপনি বারবার লেখেন: AI
প্রম্পট, ইমেইলের উত্তর, সাপোর্টের উত্তর, রিভিউ চেকলিস্ট আর আরও অনেক কিছু। একবার সংরক্ষণ করুন, তারপর
টেক্সট বক্সে `//` টাইপ করে খুঁজে নিন আর এক মুহূর্তে বসিয়ে দিন।

**যেখানে লিখছেন, সেখানেই বসান**

- সমর্থিত টেক্সট ফিল্ড বা এডিটরে `//` টাইপ করে প্রম্পট খুঁজুন, Tab চাপলেই বসে যাবে। কোনো এডিটর লেখা না
  নিলে প্রম্পটটি কপি হয়ে যায়, আপনি পেস্ট করে নিন।
- প্রম্পটে শর্টকাট দিন, তারপর `//hi` আর স্পেস লিখলেই সঙ্গে সঙ্গে পুরো লেখা চলে আসবে।
- ওয়েব পেজে Alt+Shift+P চাপুন, অথবা টুলবার পপআপ বা সাইড প্যানেল থেকে প্রম্পট বেছে নিন।
- Ctrl+Z দিয়ে আগের অবস্থায় ফেরা যায়। বাংলা যুক্তাক্ষর ও ইমোজি নিখুঁতভাবে বসে।

**ফিল-ইন ঘরসহ টেমপ্লেট**

- ডিফল্ট মানসহ ঘর, বড় নোট ও অপশন: `{{নাম}}`, `{{tone:formal|casual}}`।
- `{{clipboard}}`, `{{cursor}}`, আজকের তারিখ, পেজের শিরোনাম ও ঠিকানা।
- আবশ্যিক ঘর, চেকবক্স, তারিখ ও শর্তসাপেক্ষ লেখা; সিগনেচারের মতো বারবার ব্যবহারের ব্লক, আর আলাদা
  প্রোফাইলে নিজের নাম বা কোম্পানির মতো ভেরিয়েবল।
- লাইভ প্রিভিউ, প্লেগ্রাউন্ড, সংস্করণের ইতিহাস, এবং ডিভাইসেই চলা ঐচ্ছিক AI (এখনো বাংলা লেখায় নয়)।

**আপনার লাইব্রেরি গুছিয়ে রাখুন**

- ক্যাটাগরি, ট্যাগ, পিন ও দ্রুত সার্চ, সঙ্গে ওয়ার্কস্পেস, স্মার্ট কালেকশন ও সংরক্ষিত সার্চ।
- দ্রুত সংরক্ষণ (Quick Capture, রাইট-ক্লিক) দিয়ে ওয়েব পেজের নির্বাচিত লেখা সংরক্ষণ করুন; একই লেখা আগে
  থেকে থাকলে তা জানিয়ে দেয়।
- ইংরেজি ও বাংলায় ৬৮টি তৈরি টেমপ্লেট, ধাপে ধাপে ওয়ার্কফ্লো, আর স্বাস্থ্য পরীক্ষা।
- একসঙ্গে অনেক প্রম্পটে কাজ, ফিরিয়ে আনার সুবিধাসহ। মুছলে প্রম্পট ট্র্যাশে যায়।
- যেকোনো সাইটে সাজেশন থামিয়ে রাখুন বা ট্রিগার বদলে নিন।

**কাদের জন্য**

- যাঁরা AI চ্যাট টুল ব্যবহার করেন আর নিজের সেরা প্রম্পটগুলো এক কিস্ট্রোক দূরে রাখতে চান।
- সাপোর্ট ও সেলস টিম, যাঁরা তৈরি উত্তর আর ইমেইল টেমপ্লেট পাঠান।
- ডেভেলপার, লেখক, শিক্ষার্থী ও রিক্রুটার, যাঁরা প্রতিদিন একই নির্দেশনা বারবার লেখেন।
- বাংলাভাষী ব্যবহারকারী: পুরো বাংলা ইন্টারফেস আর বাংলা টেমপ্লেট।

**ব্যাকআপ ও ডেটার নিয়ন্ত্রণ**

- সাধারণ বা পাসফ্রেজ দিয়ে এনক্রিপ্ট করা ব্যাকআপ, ইমপোর্টের আগে প্রিভিউ, CSV ও Markdown এক্সপোর্ট, শেয়ার
  কোড ও প্রম্পট প্যাক।
- কার্ড নম্বর, API key বা পাসওয়ার্ডের মতো কিছু থাকলে সংরক্ষণের আগে সতর্ক করে, আর শুধু এই
  ডিভাইসে রাখার সুযোগ দেয়।
- একটি পেজে দেখা যায় কী কী সংরক্ষিত আছে, আর চাইলে মুছে ফেলা যায়।
- কোনো অ্যাকাউন্ট, সার্ভার, অ্যানালিটিক্স বা রিমোট কোড নেই। আপনার প্রম্পট শুধু আপনার নিজের Chrome
  অ্যাকাউন্টে সিঙ্ক হয়, আর যেসব পাসওয়ার্ড বা পেমেন্টের ঘর এক্সটেনশন চিনতে পারে, সেখানে এটি চলে না।

_মালিকের নোট (লিস্টিং-এর অংশ নয়): HV-01 থেকে HV-04 পাস করার পরেই নির্দিষ্ট সাইটের নাম যোগ করুন, সঙ্গে
ট্রেডমার্ক লাইনটিও।_

---

## Permission justifications (paste into the reviewer notes)

**storage.** Stores the prompt library, categories and settings in Chrome's extension storage
(`storage.sync`, falling back reversibly to `storage.local` when the sync quota is full).
Blocks, workspaces, variable profiles, workflows and site rules are stored the same way.
Device-local data (usage counts and usage history, version history, remembered form values,
unsaved drafts and pending Quick Capture text) uses `storage.local`. Nothing is sent to us or
to any server; synced data travels only through the user's own Chrome Sync. An optional
`storage.managed` schema lets administrators restrict features.

**Host access to all sites (`<all_urls>`).** The core feature is a typed trigger that must work
in the text box the user is already typing in, on any website (AI chats, webmail, intranet
apps). The content script reads only the characters right before the caret to detect the
trigger, and writes only the prompt text the user picks. It is idle until the user types in an
editable field, reacts only to the user's own typing (not to text a page script inserts), does
not activate in fields it detects as password, one-time-code or payment fields, and contains no
remote code. It has no web-accessible resources and makes no network requests. `activeTab` is
insufficient because insertion is triggered by keystrokes and must work without first clicking
the toolbar icon on each page. Users can block any site in Settings.

**contextMenus.** Adds a single right-click item, “Save selection to Prompt Vault,” shown only
when text is selected. It opens a small extension window (Quick Capture) with the selected
text, held on the device in `storage.local` until the user saves or discards it. It becomes
a prompt only when the user saves it.

**sidePanel.** Lets users keep their library open in Chrome's side panel while they work, and
insert a prompt into the page with one click. The panel opens only when the user opens it,
from the popup's side-panel button or Chrome's side-panel menu.

**scripting.** Used only when the extension is installed or updated: it runs the extension's own
packaged content script (the same file declared in `content_scripts`) in tabs that are already
open, so the trigger works there immediately instead of after a manual reload. No remote or
dynamically built code is ever executed.

**Commands (no permission). `Alt+Shift+P` (changeable at `chrome://extensions/shortcuts`)
opens search on the current page. Three unbound commands, which the user can assign, save the
selected text, insert the last used prompt, and open the side panel. Opening the Quick Capture
window uses `chrome.windows.create`, which needs no permission.

_(Clipboard copy and the `{{clipboard}}` variable use `navigator.clipboard` during a user
action, which requires no permission. On-device AI uses Chrome's built-in Prompt API, with no
network access and no extra permission.)_

## Privacy practices declarations (dashboard selections)

- **Data collected/used:** None. Select **“This item does not collect or use”** for every data
  category. Prompt text never leaves the user's browser except through the user's own Chrome
  Sync.
- **Sold to third parties:** No.
- **Used or transferred for purposes unrelated to the single purpose:** No.
- **Used or transferred to determine creditworthiness / for lending:** No.
- **Remote code:** No. Production CSP: `script-src 'self'; object-src 'none'; base-uri 'none';
connect-src 'self'; frame-src 'none'; form-action 'none'; img-src 'self' data:; font-src 'self'
data:; media-src 'none'`.
- **Privacy policy URL:** `https://github.com/sourabhossain/prompt-vault/blob/main/PRIVACY.md`
  (shows the 1.2.1 policy only after this branch is merged into `main`).
- Certify the three developer-program-policy checkboxes.

---

## Asset requirements

| Asset              | Dimensions                       | Count           | Notes                                                                            |
| ------------------ | -------------------------------- | --------------- | -------------------------------------------------------------------------------- |
| Store icon         | 128×128 PNG                      | 1               | `store-icon-128.png`: 96×96 artwork with 16 px transparent padding on each side. |
| Screenshots        | 1280×800 **or** 640×400 PNG/JPEG | 1–5 (capture 5) | 1280×800, full bleed, square corners. Per language.                              |
| Small promo tile   | 440×280 PNG/JPEG                 | 1               | Required for search placement. Mark and name only: the store asks for no text.   |
| Marquee promo tile | 1400×560                         | optional        | Needed to be featured in the homepage carousel. Ready to upload.                 |

Promo images are not locale-specific in the Chrome Web Store, so there is one tile and one
marquee (in `store-assets/en/`) for every listing language.

### Screenshots and promo images (generated from the real build)

```sh
npm run build
node scripts/store-assets.mjs --lang=en      # screenshots, tile, marquee, store icon
node scripts/store-assets.mjs --lang=bn      # Bangla screenshots
python3 scripts/store-review.py              # review sheets and the compliance check
```

Every product surface is the real extension running in Chrome with real sample prompts. The
in-page UI opens on a neutral demo composer, extension pages are captured by element at 3x, and
each capture is placed on a branded frame with one headline and one supporting line. Nothing in
a frame is drawn by hand, and every usage count or date shown comes from what the capture run
itself does. Rerun after any visible UI change. Useful flags: `--raw=<dir>` keeps the captures,
`--frames-only` reuses them to iterate on layout, `--explore` renders the alternative tile,
marquee and layout compositions to `store-assets/review/explore-<lang>/`.

Upload in this order (the five tell one story: the problem, how it works, the time saved,
managing the library, and data control):

1. `1-stop-retyping.png` (forest green): typing `//` in a message opens the suggestion list.
2. `2-fill-in-the-blanks.png` (light mint): a prompt's placeholders become a form; the finished
   text lands in the message.
3. `3-one-shortcut.png` (deep green): Alt+Shift+P opens search over the whole library, with a
   preview.
4. `4-toolbar-library.png` (light mint): the toolbar popup with pinned prompts and row actions.
5. `5-private-by-design.png` (brand green): the real sync usage panel and the "Keep on this
   device only" switch, next to three privacy facts.

`store-assets/review/` is never uploaded: WebP sheets of the screenshots at 100, 75, 50 (the
store's 640×400) and 25 percent, the tile and marquee at store sizes on the store's light gray,
the icon at 16 to 128 px on light and dark, and a before and after comparison.

**Store icon:** the package icon updates with the release, but the dashboard's **Store icon**
is a separate upload: replace it with `store-assets/en/store-icon-128.png` (the same file as
`public/icons/icon-128.png`) so the store page and the toolbar match.

### Demo GIF storyboard (15–20 s, capture on claude.ai)

_Record this only after HV-02 (claude.ai) passes on the release package. Until then, record it
on a neutral page and do not show or name a third-party site._

1. (0–2 s) Empty claude.ai chat box, cursor blinking.
2. (2–5 s) Type `//` → the suggestion popup appears; keep typing `bug` → the list filters to a
   “Bug report” prompt.
3. (5–8 s) Press ↓ once, then Enter → the prompt text inserts into the chat box.
4. (8–12 s) Insert a prompt containing `{{name}}` → the fill-in form appears; type a value;
   press Enter → resolved text inserts with the caret landing at `{{cursor}}`.
5. (12–16 s) Click the focus icon → browse opens; press Alt+C on a row → footer shows “Copied”.
6. (16–20 s) End on the toolbar popup with a pinned prompt and the hover action row visible.

_Do not fabricate assets. Capture all screenshots and the GIF from the packaged build._
