# Screenshot Capture Guide - Prompt Vault

Produces the **5 Chrome Web Store screenshots** at exactly **1280x800, 24-bit
PNG, no alpha channel** (the store rejects alpha).

---

## 0. One-time setup: load realistic data

The screenshots must not show `hello`/`test` junk. Import the seed library first.

1. Load the packaged build unpacked: `chrome://extensions` > **Developer mode**
   on > **Load unpacked** > select the `dist/` folder (run `npm run build`
   first if it is missing).
2. Open the extension **Options** page > **Import** > choose
   [`scripts/seed-prompts.json`](../scripts/seed-prompts.json). You should see
   _"Imported 5 prompt(s); skipped 0 duplicate(s)."_
3. The seed gives you 5 professional prompts across 4 categories, one **pinned**
   (_Professional Email Draft_), and prompts with `{{name}}`, `{{clipboard}}`,
   and `{{cursor}}` variables:

   | Prompt                   | Category      | Pinned | Variables                                 |
   | ------------------------ | ------------- | ------ | ----------------------------------------- |
   | Professional Email Draft | Communication | yes    | `{{name}}`, `{{cursor}}`, `{{clipboard}}` |
   | Code Review Request      | Engineering   | no     | `{{clipboard}}`                           |
   | Bug Report Template      | Engineering   | no     | `{{cursor}}`                              |
   | Commit Message Helper    | Git           | no     | `{{clipboard}}`                           |
   | Meeting Notes Summarizer | Productivity  | no     | `{{clipboard}}`                           |

> Tip: set the OS appearance (System Settings > Appearance) to match each shot's
> Light/Dark requirement, and set the target **site** to the same theme where it
> has its own toggle.

---

## 1. The five shots

For each: the surface + state, the exact steps, the theme, and a caption you can
paste straight into the store screenshot description.

### Shot 1 - Toolbar popup (Light)

- **Surface:** the Prompt Vault **toolbar popup**.
- **Site:** any page (or `chrome://newtab`); click the **Prompt Vault toolbar
  icon**.
- **Do:** show the popup with the **search field**, the **sort and category
  dropdowns**, and the 5 seeded prompts. The pinned row (_Professional Email
  Draft_) sorts to the top with its pushpin icon. Each row shows its **title**,
  a **one-line body preview**, and a quiet **meta line** (category dot + name,
  usage count in mono, relative last-used time). The quiet **+ New prompt**
  button sits in the header row.
- **Theme:** **Light**.
- **Caption:** _Your prompt library lives in the toolbar with search, categories,
  and one-click access to every prompt._

### Shot 2 - Inline suggestion popup (Dark)

- **Surface:** the in-page **suggestion popup** anchored to the caret.
- **Site:** `claude.ai` (a new chat, dark mode).
- **Do:** click into the chat box and type **`//em`**. The popup appears
  anchored to the caret showing matching results (at least _Professional Email
  Draft_ with its pushpin). Each row shows the title, a preview snippet, and a
  category dot. The footer shows a result count.
- **Theme:** **Dark**.
- **Caption:** _Type // in any chat box to fuzzy-search your prompts and insert
  one inline, no copy-paste needed._

### Shot 3 - Variable fill-in form (Dark)

- **Surface:** the in-page **variable fill-in form**.
- **Site:** `claude.ai` (same dark chat).
- **Do:** first, copy some sample text to the clipboard so the clipboard preview
  is not empty. Then trigger _Professional Email Draft_ (type **`//email`**,
  press Enter). The fill-in form opens showing the humanized **Name** label for
  `{{name}}`, the `{{raw}}` hint, and the **clipboard preview** for
  `{{clipboard}}`.
- **Theme:** **Dark**.
- **Caption:** _Prompts with variables pop a quick fill-in form, including
  one-click clipboard insertion._

### Shot 4 - Browse mode (Light)

- **Surface:** the in-page **browse overlay** opened from the focus icon.
- **Site:** `chatgpt.com` (a new chat, light mode).
- **Do:** before opening browse mode, **select a short phrase** on the page so
  the "Save selected text as prompt" row appears at the top. Then click into the
  message box and click the small **// focus icon** on the field to open browse
  mode. Show the **save row** at the top, the **search field**, and the
  **full list** of prompts with their pin indicators and category dots. The
  footer shows the result count.
- **Theme:** **Light**.
- **Caption:** _Browse your whole prompt library right on the page and save selected text
  as a new prompt._ (Name the site only after it passes HV-01 to HV-04.)

### Shot 5 - Onboarding page (Dark)

- **Surface:** the extension **onboarding / welcome page**.
- **Do:** open the onboarding page (`chrome-extension://<id>/onboarding/index.html`)
  in dark mode. Show the **// signature mark** logo, the "Welcome to Prompt
  Vault" heading, and the numbered step cards (1. Type the slash trigger, 2. Or click the focus icon, 3. Fill in the blanks, etc.).
- **Theme:** **Dark**.
- **Caption:** _A friendly onboarding page walks you through the // trigger, the
  focus icon, and variable placeholders._

---

## 2. Capturing at (or near) 1280x800

You do **not** have to nail the pixels in-camera. Step 3 normalizes any capture
to exactly 1280x800. Two ways to capture:

**(a) Size the Chrome window first (less scaling, sharper).** Set the front
Chrome window to a 1280x800 content box, then capture:

```bash
# 1280 wide x 800 tall window (points): bounds = {left, top, left+1280, top+800}
osascript -e 'tell application "Google Chrome" to set bounds of front window to {80, 80, 1360, 880}'
```

Then grab it interactively (press **Space** to switch to window mode, click the
window; `-o` drops the drop-shadow, `-x` mutes the shutter sound):

```bash
screencapture -o -x shot1.png          # click the window after Space
# ...or drag a region (region captures are already opaque = no alpha):
screencapture -i -x shot1.png
```

> On a Retina display every capture is 2x (a 1280x800-point window yields
> 2560x1600 px). That is fine. Step 3 downsizes to exactly 1280x800 and keeps
> it crisp.

**(b) Capture at any size** (window, region, whatever frames the UI best) and
let Step 3 fit + pad it to 1280x800. Simplest, and works regardless of display
scaling.

---

## 3. Normalize to exactly 1280x800, 24-bit, no alpha

This step **guarantees** the store-required format: it fits your capture inside
a 1280x800 canvas (preserving aspect), pads the rest with white, flattens/drops
any alpha, and writes a 24-bit PNG.

**Use the helper (prefers ImageMagick, falls back to macOS `sips`):**

```bash
scripts/normalize-screenshot.sh shot1.png shot1-final.png
# omit the 2nd arg to write shot1-1280x800.png next to the input
```

Or run the raw ImageMagick command yourself, per file:

```bash
magick shot1.png \
  -resize 1280x800 \
  -background white -gravity center -extent 1280x800 \
  -alpha remove -alpha off \
  -strip PNG24:shot1-final.png
```

Batch all five at once:

```bash
for f in shot1 shot2 shot3 shot4 shot5; do
  scripts/normalize-screenshot.sh "$f.png" "$f-final.png"
done
```

---

## 4. Verify before upload

Confirms each file is **exactly 1280x800 with no alpha**. Exit code is non-zero
if any file fails, so it is safe to gate an upload on it.

```bash
scripts/verify-screenshot.sh shot1-final.png shot2-final.png shot3-final.png shot4-final.png shot5-final.png
# PASS  shot1-final.png  1280x800  no-alpha  8-bit/channel
```

**One-line normalize + verify:**

```bash
scripts/normalize-screenshot.sh shot1.png shot1-final.png && scripts/verify-screenshot.sh shot1-final.png
```

---

## Checklist

- [ ] Imported `scripts/seed-prompts.json` (5 prompts, no test junk).
- [ ] Captured all 5 shots with the correct site + Light/Dark theme.
- [ ] Ran `normalize-screenshot.sh` on each -> 5 `*-final.png`.
- [ ] `verify-screenshot.sh` prints **PASS** for all 5 (1280x800, no-alpha).
- [ ] Uploaded to the store with the matching captions.
