'use strict';

// Reels-specific behavior: there's no per-post filtering left to do here —
// the whole surface is redirected away from instead (see below), so there's
// nothing left on the page by the time a scan would run. Runs on every page
// (see common.js for why) but only does anything when
// FocusBuddy.surfaceForPath says we're actually under /reels/.
(function (FocusBuddy) {
  // Covers the bare Reels tab and every path under it — individual reel
  // permalinks (/reels/<code>/, reached via a direct share link) included —
  // so there's no way into the surface at all, not just its entry point. A
  // real navigation (not a history.pushState) is used so it works regardless
  // of whether Instagram's own router notices a raw history call.
  function redirectAwayFromReelsTab() {
    if (!FocusBuddy.reelsTabBlockingEnabled()) return;
    if (FocusBuddy.surfaceForPath(location.pathname) !== 'scopeReels') return;

    FocusBuddy.log('redirecting away from Reels to Home:', location.pathname);
    location.replace('/');
  }

  // Registered twice deliberately: immediateNavigateHandlers gives a fast,
  // synchronous bounce right when a navigation is observed; scanHandlers is
  // a debounced safety net for any path that reaches scan() without going
  // through the navigation hooks (e.g. the MutationObserver alone). Both
  // calls are cheap no-ops when not on the Reels surface.
  FocusBuddy.immediateNavigateHandlers.push(redirectAwayFromReelsTab);
  FocusBuddy.scanHandlers.push(redirectAwayFromReelsTab);
})(window.FocusBuddy);
