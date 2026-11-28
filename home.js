'use strict';

// Home-page-specific detection: per-post Follow/Suggested-for-you filtering
// on the feed (posts and reels mixed inline), plus the "Suggested for you"
// people-to-follow carousel Instagram interleaves between posts. Runs on
// every page (see common.js for why) but only does anything when
// FocusBuddy.surfaceForPath says we're actually on Home.
(function (FocusBuddy) {
  // Instagram's class names are obfuscated and change often, so detection
  // leans on signals that are unlikely to change: a post/reel permalink
  // link, the `article[data-interactable="|click|"]` wrapper Instagram uses
  // for feed items (found via live inspection), the visible "Follow" text
  // Instagram shows for accounts you don't already follow, and the
  // "Suggested for you" screen-reader text Instagram attaches to
  // recommended posts that don't get a Follow button at all (e.g. some
  // suggested reels).
  // Tweak here first if the filter stops working.
  const SELECTORS = {
    // Coarse pre-filter for querySelectorAll — cheap to run broadly, then
    // narrowed precisely by CONTENT_LINK_PATTERN below. Needed because
    // Instagram also uses "/reel(s)/" and "/p/" for non-permalink links,
    // e.g. /reels/audio/<id>/.
    contentLinkCoarse: 'a[href*="/reel"], a[href*="/p/"]',
    articleContainer: 'article[data-interactable="|click|"]',
    // Fallback container guess, used only if an article doesn't match the
    // precise selector above.
    containerCandidates: ['article', 'div[role="presentation"]', 'section'],
    // Home interleaves a horizontal "Suggested for you" people-to-follow
    // carousel between posts — not a post/reel itself, so decideContainer
    // never sees it. Its one stable, non-obfuscated hook is the "See all"
    // link's fixed destination (see findSuggestedAccountsWidget).
    suggestedAccountsSeeAll: 'a[href="/explore/people/"]',
  };

  // An actual post/reel permalink is /p/<code>/, /reel/<code>/ or
  // /reels/<code>/ (Instagram has used both singular and plural for reels
  // over time). This excludes the bare /reels/ tab link and multi-segment
  // links like /reels/audio/<id>/. The capture group tells posts and reels
  // apart so the placeholder can say which one was blocked.
  const CONTENT_LINK_PATTERN = /^\/(p|reels?)\/[^/?#]+\/?(?:[?#].*)?$/;

  // Word-boundary match so "Follow" / "Follow Back" hit but "Following" and
  // "Requested" (already following / request pending) don't — a plain
  // substring check would false-positive on "Following" since it literally
  // contains the characters "follow".
  const FOLLOW_TEXT_PATTERN = /\bfollow\b/i;

  // Instagram renders "Suggested for you" as visually-hidden screen-reader
  // text (visibility: hidden, height: 0) rather than visible copy, so it
  // won't show up in innerText — see hasSuggestedForYouText below.
  const SUGGESTED_TEXT_PATTERN = /suggested for you/i;

  const stats = { scanned: 0, hidden: 0 };

  function findFallbackContainer(anchor) {
    const container = anchor.closest(SELECTORS.containerCandidates.join(', '));
    return container || anchor.parentElement;
  }

  function hasFollowText(container) {
    // innerText (not textContent) so adjacent block-level text gets a real
    // separator — textContent concatenates with nothing between elements
    // (e.g. "...Slow LifeFollow"), which can swallow the word boundary
    // \bfollow\b relies on to avoid matching inside "Following".
    const text = container.innerText || container.textContent;
    return FOLLOW_TEXT_PATTERN.test(text);
  }

  // Some recommended posts/reels don't get a Follow button at all (e.g. IG
  // occasionally omits it on suggested reels) — the only signal left is the
  // "Suggested for you" label, which IG renders as visually-hidden
  // screen-reader-only text. That rules out innerText (it skips hidden
  // content) and plain textContent (concatenating across elements can glue
  // unrelated text directly onto the phrase, e.g. "...1dSuggested for you",
  // which would sneak past a naive \b boundary check). Walking individual
  // text nodes sidesteps both: each node's own data is tested in isolation,
  // never merged with a neighboring element's text.
  function hasSuggestedForYouText(container) {
    const walker = document.createTreeWalker(container, NodeFilter.SHOW_TEXT);
    let node;
    while ((node = walker.nextNode())) {
      if (SUGGESTED_TEXT_PATTERN.test(node.nodeValue)) return true;
    }
    return false;
  }

  // Returns 'post' / 'reel' for an actual permalink href, or null for
  // anything else (the /reels/ tab link, /reels/audio/<id>/, etc).
  function contentTypeForHref(href) {
    const match = CONTENT_LINK_PATTERN.exec(href || '');
    if (!match) return null;
    return match[1] === 'p' ? 'post' : 'reel';
  }

  function isContentLink(anchor) {
    return Boolean(contentTypeForHref(anchor.getAttribute('href')));
  }

  function findContentLink(container) {
    const candidates = container.querySelectorAll(SELECTORS.contentLinkCoarse);
    for (const anchor of candidates) {
      if (isContentLink(anchor)) return anchor;
    }
    return null;
  }

  // Instagram's feeds are virtualized: it reuses the same article and anchor
  // DOM nodes as you scroll, just swapping their content/href for the next
  // post or reel. So containers can't be marked "done" once and skipped —
  // instead each is keyed by its *current* content link, and re-evaluated
  // whenever that key changes (i.e. the node got recycled for new content).
  function decideContainer(container) {
    if (!container) return;

    const contentLink = findContentLink(container);
    if (!contentLink) return; // not a post or reel — leave it alone

    const key = contentLink.getAttribute('href');
    if (!key || container.dataset.focusbuddyKey === key) {
      FocusBuddy.applyVisibilityTo(container); // unchanged content, just sync class to state
      return;
    }

    container.dataset.focusbuddyKey = key;
    container.dataset.focusbuddyLabel =
      contentTypeForHref(key) === 'post' ? 'Post blocked' : 'Reel blocked';
    stats.scanned += 1;

    const shouldHide = hasFollowText(container) || hasSuggestedForYouText(container);
    container.dataset.focusbuddyHide = shouldHide ? '1' : '0';
    if (shouldHide) {
      stats.hidden += 1;
      FocusBuddy.log('flagged for hiding:', key);
    }

    FocusBuddy.applyVisibilityTo(container);
  }

  // Walks up from the "Suggested for you" widget's "See all" link
  // (SELECTORS.suggestedAccountsSeeAll — the one stable, non-obfuscated hook
  // available) to the widget's outer wrapper. The level count below matches
  // the nesting depth found by live inspection; if this stops matching, it's
  // likely Instagram changed that nesting and it needs recounting from a
  // fresh page inspection (turn on FocusBuddy.DEBUG and check the console).
  const SUGGESTED_ACCOUNTS_ANCESTOR_LEVELS = 4;

  function findSuggestedAccountsWidget() {
    const seeAllLink = document.querySelector(SELECTORS.suggestedAccountsSeeAll);
    if (!seeAllLink) return null;

    let node = seeAllLink;
    for (let i = 0; i < SUGGESTED_ACCOUNTS_ANCESTOR_LEVELS && node.parentElement; i++) {
      node = node.parentElement;
    }
    return node;
  }

  function decideSuggestedAccountsWidget() {
    const widget = findSuggestedAccountsWidget();
    if (widget) FocusBuddy.markWholeBlock(widget);
  }

  function homeScan() {
    if (FocusBuddy.surfaceForPath(location.pathname) !== 'scopeHome') return;

    decideSuggestedAccountsWidget();

    // Primary: the precise container Instagram actually uses.
    document.querySelectorAll(SELECTORS.articleContainer).forEach(decideContainer);

    // Fallback: walk up from any post/reel link, in case Instagram renders
    // one outside that exact article shape. decideContainer is idempotent
    // per key, so re-checking containers already handled above is harmless.
    document.querySelectorAll(SELECTORS.contentLinkCoarse).forEach((anchor) => {
      if (!isContentLink(anchor)) return;
      decideContainer(findFallbackContainer(anchor));
    });

    FocusBuddy.log(`home scan complete — decided so far: ${stats.scanned}, hidden so far: ${stats.hidden}`);
  }

  FocusBuddy.scanHandlers.push(homeScan);
})(window.FocusBuddy);
