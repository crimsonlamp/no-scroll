'use strict';

// Explore-page-specific detection: the algorithmic grid has no per-tile
// Follow/Suggested-for-you signal to check (see decideExploreGrid below),
// so the whole grid — and the spinner beneath it — is hidden wholesale.
// Runs on every page (see common.js for why) but only does anything when
// FocusBuddy.surfaceForPath says we're actually on Explore.
(function (FocusBuddy) {
  const SELECTORS = {
    // The Explore grid doesn't use the article wrapper at all — it's rows of
    // plain divs with no visible Follow/Suggested text anywhere in a tile, so
    // there's no per-tile signal to check. The one stable hook to find a row
    // at all is its inline `--x-gridTemplateColumns` custom property — not
    // one of Instagram's obfuscated class names, so it's unlikely to drift.
    exploreGridRow: '[style*="--x-gridTemplateColumns"]',
    // The infinite-scroll spinner Instagram shows below the grid while it
    // fetches the next page. Hooked the same way — a stable non-obfuscated
    // attribute pair rather than a class name.
    exploreLoadingSpinner: '[role="progressbar"][data-visualcompletion="loading-state"]',
  };

  // The Explore grid is virtualized (React swaps rows in/out as you scroll)
  // and its tiles have no Follow button or Suggested-for-you text to check —
  // it's algorithmic by definition, so there's no per-tile signal at all.
  // Blanking tiles one at a time also fought the virtualizer and made
  // scrolling glitchy, so instead find the single wrapper div all the grid
  // rows live in (its rows are identified by SELECTORS.exploreGridRow) and
  // hide that whole thing in one shot.
  function decideExploreGrid() {
    const row = document.querySelector(SELECTORS.exploreGridRow);
    const container = row && row.parentElement;
    if (container) FocusBuddy.markWholeBlock(container);

    // With the grid gone there's nothing left to show for the fetch this
    // spinner represents — left alone it just keeps spinning (and, since
    // it's still visible, can keep re-triggering "load more" as it scrolls
    // into view) — so hide it the same way as the grid itself.
    document.querySelectorAll(SELECTORS.exploreLoadingSpinner).forEach(FocusBuddy.markWholeBlock);
  }

  function exploreScan() {
    if (FocusBuddy.surfaceForPath(location.pathname) !== 'scopeExplore') return;
    decideExploreGrid();
  }

  FocusBuddy.scanHandlers.push(exploreScan);
})(window.FocusBuddy);
