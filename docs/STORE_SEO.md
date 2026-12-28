# Chrome Web Store search plan

How Prompt Vault's listing is worded for store search, and what to do next to rank higher.
The listing text itself lives in `STORE_LISTING.md`.

## How the store ranks items

From the Chrome Web Store developer docs (best-listing, discovery, spam FAQ):

- Search uses the listing's metadata. The name and the 132-character summary come from the
  package (`extName`, `extDescription`). The detailed description, screenshots and video are
  set per language in the dashboard.
- Ranking takes user ratings and usage into account, such as installs against uninstalls over
  time. A complete, accurate listing and a clear first-run experience help.
- The Established Publisher badge can raise an item in search. It is granted automatically
  after the publisher's identity is verified and there is a few months' record of policy
  compliance. There is no request form.
- Editorial featuring and collections are chosen by editors. They cannot be bought or
  requested.

Rules that apply to every change here:

- No keyword stuffing in the name. Use any one keyword fewer than five times in the
  description. List at most five brands or sites.
- Never rate or review the extension yourself or through people you know, and never offer
  anything in return for installs or reviews. Either can get the item removed.
- Do not name ChatGPT, Claude, Gemini or Gmail until HV-01 to HV-04 in
  `docs/HUMAN_VERIFICATION_CHECKLIST.md` pass, and then add the trademark line from
  `STORE_LISTING.md`.
- Do not claim "private" or that text "never leaves your device". Describe the facts instead:
  no account, no servers, no analytics, sync only through the user's own Chrome account.

## Keyword map

No public tool reports search volume inside the Chrome Web Store. The terms below come from
how competing extensions name themselves and from the words people use for this kind of tool.
Check them against the dashboard's impression numbers after a few weeks.

| Term                                    | Type      | Where it appears                     |
| --------------------------------------- | --------- | ------------------------------------ |
| AI prompt manager                       | Primary   | Name, first line of the description  |
| prompt library                          | Primary   | Summary, description headings        |
| templates, text templates               | Primary   | Name, summary, description           |
| fill-in fields                          | Feature   | Summary, description                 |
| text expansion, shortcut                | Secondary | Description                          |
| canned responses, email templates       | Long tail | "Made for" section                   |
| প্রম্পট ম্যানেজার, AI প্রম্পট, টেমপ্লেট | Bangla    | Bangla name, summary and description |
| ChatGPT prompts and similar             | Blocked   | Only after HV-01 to HV-04 pass       |

"Text Expander" is avoided as a capitalized name because TextExpander is another company's
trademark. The generic phrase "text expansion" is used instead.

## What changed (listing for the next version)

- Name: "Prompt Vault" became "Prompt Vault: AI Prompt Manager & Templates" (43 characters).
  The popup header, the popup tab title and the options page still show "Prompt Vault" through
  `extShortName`.
- Summary: now opens with "AI prompt library and text templates" and names the `//` trigger.
- Description: the first paragraph says what the product is in plain search words. A "Made for"
  section adds use-case terms. The "Private by design" heading became "Backups and data
  control" and states facts only.
- README: the title and first paragraph describe the product in the same words, because the
  GitHub page is the extension's homepage.

These reach the store only with a new package version. The name and summary come from the
package, so they change only when that version is published. The detailed description is
pasted into the dashboard for each language.

## Next steps, by expected impact

1. **Pass HV-01 to HV-04.** Most people search with an AI product's name. After real-site
   checks pass, add one line such as "Works in ChatGPT, Claude, Gemini and Gmail" plus the
   trademark line. Do not put those names in the extension's name.
2. **Ratings and retention.** These are the strongest ranking signals. Ask early users you
   reach directly (not friends rating on your behalf) for honest reviews, answer every review
   in the dashboard, and fix what reviews report. An in-product request for a review after a
   few successful inserts is possible, but it is a product change that needs owner approval.
3. **Verified publisher.** Verify a domain in Google Search Console and link it to the
   publisher account, so an official URL shows under the name. This also starts the record
   needed for the Established Publisher badge.
4. **Outside traffic.** Installs from outside the store also count. Options include adding
   GitHub topics (`chrome-extension`, `prompt-manager`, `text-expander`, `productivity`),
   publishing the landing page (below), a Product Hunt launch, and posts in relevant
   communities, including Bangla tech groups.
5. **Promo video.** The dashboard accepts a YouTube link per language. Record the storyboard in
   `STORE_LISTING.md` on a neutral page, or on real sites once HV passes.

## Landing page (`site/`)

A one-page site for `https://sourabhossain.github.io/prompt-vault/`: a hero with an
interactive `//` demo (sample prompts, in memory, with a one-time guided playback that has Pause
and Replay), three workflow steps, three feature panels, a Bangla preview whose language switch
changes only the preview, three privacy facts, a four-question FAQ and a closing install button
with Google's official "Available in the Chrome Web Store" badge below it.

- Plain HTML, CSS and two small scripts: `js/demo.js` (the hero demo) and `js/page.js` (sticky
  nav, small-screen menu, the preview language switch). Content is never hidden waiting for
  scroll; the hero entrance is the only automatic motion. Sections are marked
  with comments in `index.html` and `styles.css`. The page is readable with JavaScript off.
- Static files only, with a strict Content Security Policy. Fonts and script come from the site
  itself: no third-party requests, no cookies, no analytics.
- Search basics: title, description, canonical URL, Open Graph image (`img/og.png`), a
  `SoftwareApplication` JSON-LD block with no ratings, `robots.txt` and `sitemap.xml`.
- A Bangla copy of the page at `/bn/` (`site/bn/index.html`) with its own title, description,
  canonical URL and Open Graph image (`img/og-bn.png`). Both pages have `hreflang` links (en, bn,
  x-default) and a nav link to the other language, and `sitemap.xml` lists both. The scripts pick
  their text by the page's `lang`. Keep the two pages in step when either changes. Its Bangla is
  pending native review (HV-18).
- Product previews are built in HTML from the extension's own UI strings and the sample prompts
  used for the store captures. The first version of the site is kept in
  `release/superseded/site-v1/`.
- The badge (`img/chrome-web-store-badge.png`) is used unmodified, links to the listing and is
  smaller than the install button, per https://developer.chrome.com/docs/webstore/branding. The
  install buttons use a generic puzzle-piece mark drawn for this site, not the Chrome logo, which
  needs Google's written permission. Keep the badge only while the listing is live and public.
- `.github/workflows/pages.yml` publishes `site/` when it changes on `main`, but only after
  Settings > Pages > Source is set to "GitHub Actions".

The store listing is live at https://chromewebstore.google.com/detail/prompt-vault/kpimmhpdfgmfmjbnidbnappdnnmjlddf. The site's install buttons, its JSON-LD `installUrl`
and the README link point there.

The manifest's `homepage_url` points at the site from the release after 1.3.0 (see
`CHANGELOG.md`, Unreleased). Adding the site to Google Search Console to submit the sitemap is
still to do.

## What to measure

- Dashboard statistics: impressions, page views, installs and uninstalls per week, by language.
- Every two weeks, search in a signed-out window for "prompt manager", "AI prompt library",
  "prompt templates" and "প্রম্পট ম্যানেজার", and note Prompt Vault's position.
- Change one thing at a time so a ranking change can be traced to its cause.
