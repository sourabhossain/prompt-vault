# Screenshot Capture Guide — Prompt Vault 1.0.0

Produces the **5 Chrome Web Store screenshots** at exactly **1280×800, 24-bit PNG, no
alpha channel** (the store rejects alpha). The shot list here is the one in
[STORE_LISTING.md](../STORE_LISTING.md#screenshot-shot-list-capture-from-the-real-build--5);
it is reproduced verbatim below with the extra capture detail. No differences were found, so
nothing needed reconciling — the only addition is the exact query for each shot, tuned to the
seed data below.

---

## 0. One-time setup: load realistic data

The screenshots must not show `hello`/`test` junk. Import the seed library first.

1. Load the packaged build unpacked: `chrome://extensions` → **Developer mode** on → **Load
   unpacked** → select the `dist/` folder (run `npm run build` first if it's missing).
2. Open the extension **Options** page → **Import** → choose
   [`scripts/seed-prompts.json`](../scripts/seed-prompts.json). You should see
   _"Imported 5 prompt(s); skipped 0 duplicate(s)."_
3. The seed gives you 5 professional prompts across 4 categories, one **pinned**
   (_Professional Email Draft_), and prompts with `{{name}}`, `{{clipboard}}`, and `{{cursor}}`
   variables:

   | Prompt                   | Category      | Pinned | Variables                                 |
   | ------------------------ | ------------- | ------ | ----------------------------------------- |
   | Professional Email Draft | Communication | ★ yes  | `{{name}}`, `{{cursor}}`, `{{clipboard}}` |
   | Code Review Request      | Engineering   | no     | `{{clipboard}}`                           |
   | Bug Report Template      | Engineering   | no     | `{{cursor}}`                              |
   | Commit Message Helper    | Git           | no     | `{{clipboard}}`                           |
   | Meeting Notes Summarizer | Productivity  | no     | `{{clipboard}}`                           |

> Tip: set the OS appearance (System Settings → Appearance) to match each shot's Light/Dark
> requirement, and set the target **site** to the same theme where it has its own toggle.

---

## 1. The five shots

For each: the surface + state, the site, what to type, the theme, and a caption you can paste
straight into the store screenshot description.

### Shot 1 — Inline suggestion popup (Dark)

- **Site:** `claude.ai` (a new chat).
- **Do:** click into the chat box and type **`//em`**. The popup anchors to the caret showing
  2–3 results — **Professional Email Draft** leads with its **pushpin**, followed by **Bug
  Report Template** and **Meeting Notes Summarizer** — with the footer key hints (↑↓ Enter Esc).
- **Theme:** **Dark**.
- **Caption:** _Type `//` in any chat box to fuzzy-search your prompts and insert one inline — no copy-paste._

### Shot 2 — Browse mode (Light)

- **Site:** `chatgpt.com` (a new chat).
- **Do:** click into the message box, then click the **focus icon** on the field to open browse
  mode. Show the **search field**, the **full list** of 5 prompts, and the **result count** in
  the footer. Leave the search empty so all prompts (pinned first) are visible.
- **Theme:** **Light**.
- **Caption:** _Browse your whole prompt library right inside ChatGPT and drop in the one you need._

### Shot 3 — Toolbar popup (Light)

- **Site:** any page (or `chrome://newtab`); click the **Prompt Vault toolbar icon**.
- **Do:** show the library with the **pinned row at the top** (_Professional Email Draft_), and
  **hover a row** to reveal the action cluster (copy / pin / edit / duplicate / delete).
- **Theme:** **Light**.
- **Caption:** _Your prompt library in the toolbar — pin favorites and copy, edit, or duplicate in a click._

### Shot 4 — Variable fill-in form (Dark)

- **Site:** `claude.ai`.
- **Do:** trigger **Professional Email Draft** (type **`//email`**, Enter). The fill-in form
  opens showing the humanized **Name** label for `{{name}}`, the `{{raw}}` hint, and the
  **clipboard preview** for `{{clipboard}}`. (Copy some sample text to the clipboard first so the
  preview isn't empty.)
- **Theme:** **Dark**.
- **Caption:** _Prompts with `{{variables}}` pop a quick fill-in form, including one-click clipboard insertion._

### Shot 5 — Options page (Light)

- **Surface:** the extension **Options** page.
- **Do:** show **Prompts + Categories + Settings** together, including the **trigger sequence**
  field and the **per-site blocklist**. The 4 seed categories make the Categories panel look real.
- **Theme:** **Light**.
- **Caption:** _Organize prompts into categories and customize the trigger — all from the options page._

---

## 2. Capturing at (or near) 1280×800

You do **not** have to nail the pixels in-camera — Step 3 normalizes any capture to exactly
1280×800. Two ways to capture:

**(a) Size the Chrome window first (less scaling, sharper).** Set the front Chrome window to a
1280×800 content-ish box, then capture:

```bash
# 1280 wide x 800 tall window (points): bounds = {left, top, left+1280, top+800}
osascript -e 'tell application "Google Chrome" to set bounds of front window to {80, 80, 1360, 880}'
```

Then grab it interactively (press **Space** to switch to window mode, click the window; `-o`
drops the drop-shadow, `-x` mutes the shutter sound):

```bash
screencapture -o -x shot1.png          # click the window after Space
# ...or drag a region (region captures are already opaque = no alpha):
screencapture -i -x shot1.png
```

> On a Retina display every capture is 2× (a 1280×800-point window yields 2560×1600 px). That's
> fine — Step 3 downsizes to exactly 1280×800 and keeps it crisp.

**(b) Capture at any size** (window, region, whatever frames the UI best) and let Step 3 fit +
pad it to 1280×800. Simplest, and works regardless of display scaling.

---

## 3. Normalize to exactly 1280×800, 24-bit, no alpha

This is the step that **guarantees** the store-required format: it fits your capture inside a
1280×800 canvas (preserving aspect), pads the rest with white, flattens/drops any alpha, and
writes a 24-bit PNG.

**Use the helper (recommended — prefers ImageMagick, falls back to macOS `sips`):**

```bash
scripts/normalize-screenshot.sh shot1.png shot1-final.png
# omit the 2nd arg to write shot1-1280x800.png next to the input
```

Or run the raw commands yourself:

**ImageMagick (lossless — the recommended tool).** Not currently installed on this machine;
install it once with:

```bash
brew install imagemagick
```

then, per file:

```bash
magick shot1.png \
  -resize 1280x800 \
  -background white -gravity center -extent 1280x800 \
  -alpha remove -alpha off \
  -strip PNG24:shot1-final.png
```

**macOS `sips` (no install needed — works right now).** `-p H W` fits-within + pads on white;
the JPEG round-trip drops the alpha channel only if one is present:

```bash
sips -p 800 1280 --padColor FFFFFF shot1.png --out shot1-final.png
# if the source had transparency, strip it:
sips -s format jpeg -s formatOptions best shot1-final.png --out /tmp/_s.jpg
sips -s format png /tmp/_s.jpg --out shot1-final.png
```

Batch all five at once:

```bash
for f in shot1 shot2 shot3 shot4 shot5; do
  scripts/normalize-screenshot.sh "$f.png" "$f-final.png"
done
```

---

## 4. Verify before upload

Confirms each file is **exactly 1280×800 with no alpha**. Exit code is non-zero if any file
fails, so it's safe to gate an upload on it.

**Use the helper (ImageMagick `identify`, or `sips` fallback):**

```bash
scripts/verify-screenshot.sh shot1-final.png shot2-final.png shot3-final.png shot4-final.png shot5-final.png
# PASS  shot1-final.png  1280x800  no-alpha  8-bit/channel
```

Or the raw ImageMagick `identify` one-liner (after `brew install imagemagick`):

```bash
magick identify -format '%f: %wx%h alpha=%A depth=%z-bit\n' *-final.png
# Good line looks like:  shot1-final.png: 1280x800 alpha=False depth=8-bit
# alpha=False and 1280x800 = accepted.  alpha=True or any other size = fix it.
```

`sips`-only check (no install):

```bash
sips -g pixelWidth -g pixelHeight -g hasAlpha shot1-final.png
# want: pixelWidth 1280, pixelHeight 800, hasAlpha no
```

---

## Checklist

- [ ] Imported `scripts/seed-prompts.json` (5 prompts, no test junk).
- [ ] Captured all 5 shots with the correct site + Light/Dark theme.
- [ ] Ran `normalize-screenshot.sh` on each → 5 `*-final.png`.
- [ ] `verify-screenshot.sh` prints **PASS** for all 5 (1280×800, no-alpha).
- [ ] Uploaded to the store with the matching captions.
