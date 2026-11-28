const DEFAULTS = {
  filterEnabled: true,
  scopeHome: true,
  scopeReels: true,
  scopeExplore: true,
  allowlistEnabled: false,
  allowedSites: [],
  blocklistEnabled: false,
  blockedSites: [],
  taskEnabled: true,
  taskText: '',
  taskSize: 20,
  taskPos: null,
};

const ALLOWLIST_RULE_ID = 1;
const BLOCKLIST_RULE_ID = 2;

// Two independent features, each a redirect rule to blocked.html:
//  - allowlist mode: every http(s) page EXCEPT the listed domains is blocked
//  - blocklist mode: ONLY the listed domains are blocked
// Both can be on at once (a blocked site stays blocked even if also allowed).
// Domains match their subdomains too. Dynamic rules persist across restarts.
async function syncRules() {
  const s = await chrome.storage.local.get(DEFAULTS);
  const redirect = { type: 'redirect', redirect: { extensionPath: '/blocked/blocked.html' } };
  const addRules = [];

  if (s.allowlistEnabled) {
    addRules.push({
      id: ALLOWLIST_RULE_ID,
      priority: 1,
      action: redirect,
      condition: {
        regexFilter: '^https?://',
        resourceTypes: ['main_frame'],
        excludedRequestDomains: s.allowedSites,
      },
    });
  }
  // requestDomains must be non-empty, so skip the rule for an empty list.
  if (s.blocklistEnabled && s.blockedSites.length > 0) {
    addRules.push({
      id: BLOCKLIST_RULE_ID,
      priority: 2,
      action: redirect,
      condition: { requestDomains: s.blockedSites, resourceTypes: ['main_frame'] },
    });
  }

  await chrome.declarativeNetRequest.updateDynamicRules({
    removeRuleIds: [ALLOWLIST_RULE_ID, BLOCKLIST_RULE_ID],
    addRules,
  });
}

// Chrome only adds content scripts to pages loaded after the extension, so put
// the task label into tabs that were already open. Some tabs refuse injection
// (Web Store, error pages, discarded tabs); those are skipped.
async function injectOverlayIntoOpenTabs() {
  const tabs = await chrome.tabs.query({ url: ['http://*/*', 'https://*/*'] });
  await Promise.allSettled(
    tabs.map((tab) =>
      chrome.scripting.executeScript({ target: { tabId: tab.id }, files: ['overlay.js'] })
    )
  );
}

chrome.runtime.onInstalled.addListener(async () => {
  // Only fill in missing keys so updates don't reset the user's settings.
  const existing = await chrome.storage.local.get(Object.keys(DEFAULTS));
  const missing = Object.fromEntries(
    Object.entries(DEFAULTS).filter(([key]) => !(key in existing))
  );
  await chrome.storage.local.set(missing);
  syncRules();
  injectOverlayIntoOpenTabs();
});

chrome.runtime.onStartup.addListener(syncRules);

chrome.storage.onChanged.addListener((changes, area) => {
  if (area === 'local' && ['allowlistEnabled', 'allowedSites', 'blocklistEnabled', 'blockedSites'].some((k) => k in changes)) {
    syncRules();
  }
});
