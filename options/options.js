const SCOPES = [
  { id: 'scope-home', key: 'scopeHome' },
  { id: 'scope-reels', key: 'scopeReels' },
  { id: 'scope-explore', key: 'scopeExplore' },
];

const defaults = Object.fromEntries(SCOPES.map(({ key }) => [key, true]));

chrome.storage.local.get(defaults, (stored) => {
  SCOPES.forEach(({ id, key }) => {
    document.getElementById(id).checked = Boolean(stored[key]);
  });
});

SCOPES.forEach(({ id, key }) => {
  document.getElementById(id).addEventListener('change', (event) => {
    chrome.storage.local.set({ [key]: event.target.checked });
  });
});

// ---- Site lists (allowed-only mode and blocked sites) ----
function normalizeDomain(raw) {
  let value = raw.trim().toLowerCase();
  if (!value) return null;
  if (!/^[a-z][a-z0-9+.-]*:\/\//.test(value)) value = 'https://' + value;
  try {
    const host = new URL(value).hostname.replace(/^www\./, '');
    const valid = /^[a-z0-9.-]+$/.test(host) && (host.includes('.') || host === 'localhost');
    return valid ? host : null;
  } catch {
    return null;
  }
}

function setupSiteList({ prefix, enabledKey, listKey }) {
  const toggle = document.getElementById(`${prefix}-enabled`);
  const form = document.getElementById(`${prefix}-form`);
  const input = document.getElementById(`${prefix}-input`);
  const error = document.getElementById(`${prefix}-error`);
  const listEl = document.getElementById(`${prefix}-list`);
  let sites = [];

  function showError(message) {
    error.textContent = message || '';
    error.hidden = !message;
  }

  function save(next) {
    sites = [...new Set(next)].sort();
    chrome.storage.local.set({ [listKey]: sites });
    render();
  }

  function makeButton(label, onClick) {
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = label;
    button.addEventListener('click', onClick);
    return button;
  }

  function render() {
    listEl.textContent = '';
    if (sites.length === 0) {
      const empty = document.createElement('li');
      empty.textContent = 'No sites added yet.';
      listEl.append(empty);
      return;
    }
    sites.forEach((site) => {
      const li = document.createElement('li');
      const name = document.createElement('span');
      name.textContent = site;
      const actions = document.createElement('span');
      actions.className = 'actions';
      actions.append(
        makeButton('Edit', () => {
          const edited = window.prompt('Edit site', site);
          if (edited === null) return;
          const domain = normalizeDomain(edited);
          if (!domain) return showError('Enter a valid domain, e.g. example.com');
          showError('');
          save(sites.map((s) => (s === site ? domain : s)));
        }),
        makeButton('Remove', () => save(sites.filter((s) => s !== site)))
      );
      li.append(name, actions);
      listEl.append(li);
    });
  }

  chrome.storage.local.get({ [enabledKey]: false, [listKey]: [] }, (stored) => {
    toggle.checked = Boolean(stored[enabledKey]);
    sites = stored[listKey];
    render();
  });

  // Keep the list in sync if it changes elsewhere (e.g. another options tab).
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === 'local' && listKey in changes) {
      sites = changes[listKey].newValue || [];
      render();
    }
  });

  toggle.addEventListener('change', (event) => {
    chrome.storage.local.set({ [enabledKey]: event.target.checked });
  });

  form.addEventListener('submit', (event) => {
    event.preventDefault();
    const domain = normalizeDomain(input.value);
    if (!domain) return showError('Enter a valid domain, e.g. example.com');
    showError('');
    save([...sites, domain]);
    input.value = '';
  });
}

setupSiteList({ prefix: 'allow', enabledKey: 'allowlistEnabled', listKey: 'allowedSites' });
setupSiteList({ prefix: 'block', enabledKey: 'blocklistEnabled', listKey: 'blockedSites' });
