// Chrome doesn't inject content scripts into its built-in new tab page, so
// FocusBuddy replaces it with this minimal page, which shows the task label
// (overlay.js) and a search box that uses the default search engine.
document.getElementById('search-form').addEventListener('submit', (event) => {
  event.preventDefault();
  const text = document.getElementById('search').value.trim();
  if (!text) return;
  if (/^[a-z][a-z0-9+.-]*:\/\//i.test(text)) {
    location.href = text;
  } else if (/^[^\s]+\.[a-z]{2,}(\/\S*)?$/i.test(text)) {
    location.href = 'https://' + text;
  } else {
    chrome.search.query({ text, disposition: 'CURRENT_TAB' });
  }
});
