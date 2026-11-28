'use strict';

// Floating "current task" label, injected on every http(s) page. Lives in a
// shadow root so page CSS can't restyle it. Text, size, visibility and
// position are stored in chrome.storage.local (edited from the popup; the
// position is set by dragging the label) and synced live across tabs.
(function () {
  if (window.top !== window) return; // top frame only, not iframes

  const DEFAULTS = {
    taskEnabled: true,
    taskText: '',
    taskSize: 20,
    taskPos: null, // { right, bottom } in px from the viewport edges
  };
  const MARGIN = 16;

  let state = { ...DEFAULTS };
  let dragging = false;

  const host = document.createElement('div');
  host.style.cssText = 'all: initial; position: fixed; z-index: 2147483647; right: 0; bottom: 0; width: 0; height: 0;';
  const shadow = host.attachShadow({ mode: 'closed' });
  const label = document.createElement('div');
  const style = document.createElement('style');
  style.textContent = `
    div {
      position: fixed;
      max-width: 60vw;
      padding: 6px 12px;
      border-radius: 8px;
      background: rgba(17, 24, 39, 0.85);
      color: #fff;
      font-family: Arial, sans-serif;
      font-weight: 600;
      line-height: 1.3;
      white-space: pre-wrap;
      overflow-wrap: anywhere;
      cursor: grab;
      user-select: none;
      touch-action: none;
      box-shadow: 0 2px 10px rgba(0, 0, 0, 0.3);
    }
    div.dragging { cursor: grabbing; }
  `;
  shadow.append(style, label);

  function clamp(pos) {
    const maxRight = Math.max(0, window.innerWidth - label.offsetWidth);
    const maxBottom = Math.max(0, window.innerHeight - label.offsetHeight);
    return {
      right: Math.min(Math.max(0, pos.right), maxRight),
      bottom: Math.min(Math.max(0, pos.bottom), maxBottom),
    };
  }

  function applyPosition(pos) {
    const p = clamp(pos || { right: MARGIN, bottom: MARGIN });
    label.style.right = p.right + 'px';
    label.style.bottom = p.bottom + 'px';
    return p;
  }

  function render() {
    const text = (state.taskText || '').trim();
    const visible = state.taskEnabled && text;
    if (!visible) {
      host.remove();
      return;
    }
    label.textContent = text;
    label.style.fontSize = state.taskSize + 'px';
    if (!host.isConnected) (document.documentElement || document.body).append(host);
    if (!dragging) applyPosition(state.taskPos);
  }

  label.addEventListener('pointerdown', (event) => {
    if (event.button !== 0) return;
    event.preventDefault();
    dragging = true;
    label.classList.add('dragging');
    label.setPointerCapture(event.pointerId);
    const start = {
      x: event.clientX,
      y: event.clientY,
      right: parseFloat(label.style.right) || 0,
      bottom: parseFloat(label.style.bottom) || 0,
    };
    let last = { right: start.right, bottom: start.bottom };

    const move = (e) => {
      last = applyPosition({
        right: start.right - (e.clientX - start.x),
        bottom: start.bottom - (e.clientY - start.y),
      });
    };
    const up = () => {
      label.removeEventListener('pointermove', move);
      label.removeEventListener('pointerup', up);
      label.removeEventListener('pointercancel', up);
      label.classList.remove('dragging');
      dragging = false;
      state.taskPos = last;
      try { chrome.storage.local.set({ taskPos: last }); } catch (_) { /* extension reloaded */ }
    };
    label.addEventListener('pointermove', move);
    label.addEventListener('pointerup', up);
    label.addEventListener('pointercancel', up);
  });

  // After the extension is reloaded or updated, scripts already running in
  // open tabs are cut off from it and never hear about changes again. The
  // background worker injects a fresh copy into those tabs, and the old copy
  // has to remove itself so there's only ever one label.
  const REPLACE_EVENT = 'focusbuddy-overlay-replace';
  const alive = () => Boolean(chrome.runtime?.id);

  function onResize() {
    if (host.isConnected && !dragging) applyPosition(state.taskPos);
  }

  function refresh() {
    if (!alive()) return destroy();
    chrome.storage.local.get(DEFAULTS, (stored) => {
      if (destroyed) return;
      state = { ...DEFAULTS, ...stored };
      render();
    });
  }

  function onStorageChanged(changes, area) {
    if (area !== 'local') return;
    for (const key of Object.keys(DEFAULTS)) {
      if (key in changes) state[key] = changes[key].newValue ?? DEFAULTS[key];
    }
    render();
  }

  // Some pages (SPAs) rebuild the DOM and drop our host; put it back.
  const observer = new MutationObserver(() => {
    if (!alive()) return destroy();
    const text = (state.taskText || '').trim();
    if (state.taskEnabled && text && !host.isConnected) render();
  });

  let destroyed = false;
  function destroy() {
    destroyed = true;
    observer.disconnect();
    host.remove();
    window.removeEventListener('resize', onResize);
    window.removeEventListener('pageshow', refresh);
    document.removeEventListener('visibilitychange', refresh);
    document.removeEventListener(REPLACE_EVENT, destroy);
    try { chrome.storage.onChanged.removeListener(onStorageChanged); } catch (_) { /* cut off */ }
  }

  document.dispatchEvent(new CustomEvent(REPLACE_EVENT)); // retire older copies
  document.addEventListener(REPLACE_EVENT, destroy);
  chrome.storage.onChanged.addListener(onStorageChanged);
  observer.observe(document.documentElement, { childList: true });
  window.addEventListener('resize', onResize);
  // Re-read when a tab comes back into view or is restored by back/forward,
  // in case a change was missed while it was frozen.
  window.addEventListener('pageshow', refresh);
  document.addEventListener('visibilitychange', refresh);
  refresh();
})();
