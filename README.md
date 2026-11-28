# FocusBuddy

A Chrome extension that cuts down Instagram's algorithmic surfaces:

- **Home feed** — blocks posts and reels from accounts you don't follow,
  replacing each with a plain "Post blocked" / "Reel blocked" square instead
  of the actual content, and hides the "Suggested for you" people-to-follow
  carousel Instagram interleaves between posts.
- **Explore** — hides the entire grid and its infinite-scroll spinner. The
  grid is algorithmic by definition and its tiles carry no per-item signal
  (no Follow button, no "Suggested for you" label) to filter selectively by.
- **Reels tab** — redirects straight to Home. Same reasoning as Explore:
  there's no per-tile follow signal to filter by, so the whole endless-scroll
  surface is blocked at the door instead. The sidebar's Reels icon is hidden
  everywhere on the site as the visible half of that.

## How it works

Instagram always shows a "Follow" (or "Follow Back") button, or a
screen-reader-only "Suggested for you" label, next to a post's or reel's
author when you don't already follow them, and never shows either for
accounts you follow or your own content. On Home, `home.js` watches the page
for post/reel permalink links, checks each one's container for those
signals, and blanks out any match — the real content is hidden and replaced
with a placeholder, rather than removed from the page. Everything runs
locally in the browser — nothing is scraped, stored remotely, or automated.

The extension is split into a few files:

- `common.js` — shared state (loaded from `chrome.storage`), the generic
  hide/re-sync helpers the other files call, the sidebar Reels icon (visible
  on every page), and the scan/navigation machinery that keeps everything in
  sync as Instagram's client-side router swaps pages in and out.
- `home.js`, `explore.js`, `reels.js` — one per surface, each registering
  its own handler with `common.js` and checking the current page itself
  before doing anything.

All four are injected on every instagram.com page load. Instagram is a
single-page app — after the first load, moving between Home/Reels/Explore
never triggers a new page load — so a script gated to only run on, say,
`/explore/*` would simply never load if you arrived there by clicking a tab
rather than a fresh page load. Splitting by *behavior* rather than by
browser-level URL matching is what makes each surface's logic live in its
own file while still working correctly however you navigate there.

Because Instagram's markup changes over time, the CSS selectors and text
patterns each filter looks for are kept together near the top of their
respective files so they're easy to update if the filter stops catching
what it should.

## Install (unpacked)

1. Open `chrome://extensions`.
2. Enable **Developer mode** (top right).
3. Click **Load unpacked** and select this folder.
4. Visit [instagram.com](https://www.instagram.com/) — the extension icon
   opens a popup to turn filtering on/off, and its options page lets you
   pick which surfaces (Home feed / Reels tab / Explore) are filtered.

## Debugging

Set `DEBUG = true` near the top of `common.js` and reload the extension to
log scan/hide counts to the console — useful for telling whether
Instagram's markup has drifted out from under the selectors.
