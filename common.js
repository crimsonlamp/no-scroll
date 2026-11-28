'use strict';

// Shared infrastructure for home.js / explore.js / reels.js: state loading
// and sync, the generic hide/re-sync helpers, the sidebar's Reels icon
// (present on every page), and the scan/navigation machinery those other
// files hook into.
//
// All four files are injected together on every instagram.com page (see
// manifest.json) — Instagram is a client-side router, so a real page load
// only happens once; Chrome has no way to inject a script later just
// because location.pathname changed via history.pushState. So instead of
// separate content scripts gated by URL (which would only run once, on
// whichever page happened to be loaded first), each page-specific file
// stays loaded the whole session and checks the current path itself before
// doing anything — see FocusBuddy.scanHandlers below.
window.FocusBuddy = window.FocusBuddy || {};

(function (FocusBuddy) {
  // Set to true (and reload the extension) to get scan/hide counts in the
  // console — useful for telling whether Instagram's markup has drifted out
  // from under the selectors in the other files.
  FocusBuddy.DEBUG = true;

  FocusBuddy.log = function (...args) {
    if (FocusBuddy.DEBUG) console.log('[FocusBuddy]', ...args);
  };

  FocusBuddy.DEFAULT_STATE = {
    filterEnabled: true,
    scopeHome: true,
    scopeReels: true,
    scopeExplore: true,
  };

  FocusBuddy.state = { ...FocusBuddy.DEFAULT_STATE };

  FocusBuddy.surfaceForPath = function (pathname) {
    if (pathname === '/') return 'scopeHome';
    if (pathname === '/reels' || pathname.startsWith('/reels/')) return 'scopeReels';
    if (pathname.startsWith('/explore/')) return 'scopeExplore';
    return null; // profile pages and everything else are out of scope for now
  };

  FocusBuddy.currentSurfaceEnabled = function () {
    const surfaceKey = FocusBuddy.surfaceForPath(location.pathname);
    if (!surfaceKey) return false;
    return Boolean(FocusBuddy.state.filterEnabled && FocusBuddy.state[surfaceKey]);
  };

  // Shared by reels.js (the redirect) and the sidebar icon below — the
  // sidebar link is the only way back into the surface the redirect
  // blocks, so tying them to the same toggle keeps them consistent (both
  // on together, both off together).
  FocusBuddy.reelsTabBlockingEnabled = function () {
    return Boolean(FocusBuddy.state.filterEnabled && FocusBuddy.state.scopeReels);
  };

  // --- Generic hide/re-sync helpers shared by every page script ---

  // Hiding a container with CSS (visibility/display) doesn't pause a
  // <video> inside it — the element keeps decoding and playing audio in the
  // background regardless. Worse, pausing it once isn't enough either:
  // Instagram's own scroll-triggered autoplay doesn't know the tile is
  // "blocked" — the placeholder keeps its layout slot deliberately, so it
  // still looks in-viewport to Instagram's own logic — and can call play()
  // on it again later. So pause it immediately, and install a standing
  // guard (once per video, tracked via a data attribute) that re-pauses it
  // the instant anything tries to play it again while its container is
  // still blocked. The guard is inert once the container is unblocked —
  // `.closest()` on the blocked classes just won't match — so Instagram's
  // own autoplay resumes working normally with no extra handling from us.
  function guardVideo(video) {
    if (video.dataset.focusbuddyGuarded === '1') return;
    video.dataset.focusbuddyGuarded = '1';
    video.addEventListener('play', () => {
      if (video.closest('.focusbuddy-blocked, .focusbuddy-blocked-block')) video.pause();
    });
  }

  function pauseHiddenMedia(container) {
    container.querySelectorAll('video').forEach((video) => {
      guardVideo(video);
      if (!video.paused) video.pause();
    });
  }

  // Toggles the per-post blank-and-label placeholder set up by decideContainer
  // in home.js.
  FocusBuddy.applyVisibilityTo = function (container) {
    const enabled = FocusBuddy.currentSurfaceEnabled();
    const shouldHide = enabled && container.dataset.focusbuddyHide === '1';
    container.classList.toggle('focusbuddy-blocked', shouldHide);
    if (shouldHide) pauseHiddenMedia(container);
  };

  // Marks an element for wholesale hiding (display: none, no placeholder
  // label) — for widgets that aren't a single post/reel, so there's nothing
  // sensible to key by href or explain with a label. Used by home.js (the
  // suggested-accounts widget) and explore.js (the grid + its spinner).
  FocusBuddy.markWholeBlock = function (el) {
    el.dataset.focusbuddyBlock = '1';
    FocusBuddy.applyWholeBlockVisibility(el);
  };

  FocusBuddy.applyWholeBlockVisibility = function (el) {
    const shouldHide = FocusBuddy.currentSurfaceEnabled();
    el.classList.toggle('focusbuddy-blocked-block', shouldHide);
    if (shouldHide) pauseHiddenMedia(el);
  };

  // --- Sidebar Reels icon (present on every page) ---

  // The sidebar's Reels nav link — a simpler, more stable hook than finding
  // and climbing up from the icon inside it. An earlier attempt at that
  // (walking up a fixed number of levels from svg[aria-label="Reels"])
  // landed one level too shallow: inside the <a> rather than at it, which
  // left the anchor itself sized and hoverable with nothing visible inside
  // it — a hover glitch. Hiding the link directly avoids that entirely.
  const SIDEBAR_REELS_LINK_SELECTOR = 'a[href="/reels/"]';

  function updateSidebarReelsVisibility() {
    const link = document.querySelector(SIDEBAR_REELS_LINK_SELECTOR);
    if (!link) return;

    // Also hide the tooltip-trigger span wrapping the link, if present —
    // otherwise that wrapper's own hover handling can still fire even with
    // the link inside it hidden. Falls back to the link itself if IG's
    // markup doesn't wrap it in one.
    const node = link.closest('span[aria-describedby]') || link;
    node.dataset.focusbuddySidebar = '1';
    applySidebarReelsVisibility(node);
  }

  function applySidebarReelsVisibility(node) {
    node.classList.toggle('focusbuddy-blocked-block', FocusBuddy.reelsTabBlockingEnabled());
  }

  // --- Re-sync everything when a toggle changes ---
  // (Not when new posts/reels load in — that goes through scan() below.)
  function applyVisibility() {
    document.querySelectorAll('[data-focusbuddy-key]').forEach(FocusBuddy.applyVisibilityTo);
    document.querySelectorAll('[data-focusbuddy-block]').forEach(FocusBuddy.applyWholeBlockVisibility);
    document.querySelectorAll('[data-focusbuddy-sidebar]').forEach(applySidebarReelsVisibility);
  }

  // --- Shared style tag ---
  function ensureStyleTag() {
    const id = 'focusbuddy-style';
    if (document.getElementById(id)) return;

    const style = document.createElement('style');
    style.id = id;
    // Rather than collapsing a post/reel away, keep its slot in the layout
    // but blank it out to a plain square with a label — hide its real
    // content and use ::after (fed by data-focusbuddy-label) to draw the
    // placeholder over the top.
    style.textContent = `
      .focusbuddy-blocked {
        position: relative;
        aspect-ratio: 1 / 1;
        overflow: hidden;
        background: #262626;
        margin-bottom: 12px;
      }
      .focusbuddy-blocked > * {
        visibility: hidden !important;
      }
      .focusbuddy-blocked::after {
        content: attr(data-focusbuddy-label);
        position: absolute;
        inset: 0;
        display: flex;
        align-items: center;
        justify-content: center;
        padding: 12px;
        box-sizing: border-box;
        text-align: center;
        font: 600 14px/1.4 -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif;
        color: #a8a8a8;
      }
      .focusbuddy-blocked-block {
        display: none !important;
      }
    `;
    document.head.appendChild(style);
  }

  // --- Scan dispatcher ---

  // Each page-specific file (home.js / explore.js / reels.js) pushes its own
  // handler here at load time and checks FocusBuddy.surfaceForPath itself
  // before doing anything — since their surfaces don't overlap, at most one
  // does real work per page. Left empty on pages that are none of
  // Home/Reels/Explore (e.g. a profile page).
  FocusBuddy.scanHandlers = FocusBuddy.scanHandlers || [];

  // Handlers that must run synchronously on a navigation event rather than
  // waiting for scan()'s debounce — currently just reels.js's redirect, so
  // clicking into the Reels tab bounces back to Home immediately rather
  // than after scheduleScan's 150ms delay.
  FocusBuddy.immediateNavigateHandlers = FocusBuddy.immediateNavigateHandlers || [];

  function runImmediateNavigateHandlers() {
    FocusBuddy.immediateNavigateHandlers.forEach((handler) => handler());
  }

  function scan() {
    // Present on every page (profile pages included), so this runs before
    // any page-specific handler, none of which apply there.
    updateSidebarReelsVisibility();

    FocusBuddy.scanHandlers.forEach((handler) => handler());
  }

  let scanTimer = null;
  function scheduleScan() {
    if (scanTimer) return;
    scanTimer = setTimeout(() => {
      scanTimer = null;
      scan();
    }, 150);
  }

  // Instagram is a client-side router — it never does a full page load when
  // moving between Home, Reels and Explore, so patch history + popstate to
  // notice those transitions and re-evaluate scope immediately.
  function watchForNavigation(onChange) {
    const wrapHistoryMethod = (methodName) => {
      const original = history[methodName];
      history[methodName] = function (...args) {
        const result = original.apply(this, args);
        onChange();
        return result;
      };
    };

    wrapHistoryMethod('pushState');
    wrapHistoryMethod('replaceState');
    window.addEventListener('popstate', onChange);
  }

  function init() {
    FocusBuddy.log('content scripts loaded');
    ensureStyleTag();

    chrome.storage.local.get(FocusBuddy.DEFAULT_STATE, (stored) => {
      FocusBuddy.state = { ...FocusBuddy.DEFAULT_STATE, ...stored };
      runImmediateNavigateHandlers();
      scan();
    });

    chrome.storage.onChanged.addListener((changes, area) => {
      if (area !== 'local') return;

      let relevant = false;
      for (const key of Object.keys(changes)) {
        if (key in FocusBuddy.DEFAULT_STATE) {
          FocusBuddy.state[key] = changes[key].newValue;
          relevant = true;
        }
      }
      if (relevant) {
        // Covers turning the Reels toggle on while already sitting on the tab.
        runImmediateNavigateHandlers();
        applyVisibility();
      }
    });

    // attributes+characterData catch the recycled-node case: Instagram often
    // swaps a reused article's href/text in place for the next post/reel
    // rather than adding/removing DOM nodes, which a childList-only observer
    // misses.
    new MutationObserver(scheduleScan).observe(document.body, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ['href'],
      characterData: true,
    });

    watchForNavigation(() => {
      runImmediateNavigateHandlers();
      scheduleScan();
    });
  }

  init();
})(window.FocusBuddy);
