const statusText = document.getElementById('status-text');
const toggleButton = document.getElementById('toggle-button');
const optionsButton = document.getElementById('options-button');

async function getCurrentState() {
  const stored = await chrome.storage.local.get('filterEnabled');
  return stored.filterEnabled !== false;
}

function updateUI(isEnabled) {
  statusText.textContent = isEnabled
    ? "Blocking posts and reels from accounts you don't follow."
    : 'Filter is off — all posts and reels are shown.';
  toggleButton.textContent = isEnabled ? 'Turn filter off' : 'Turn filter on';
}

async function toggleFilter() {
  const isEnabled = await getCurrentState();
  const nextState = !isEnabled;

  await chrome.storage.local.set({ filterEnabled: nextState });
  updateUI(nextState);
}

async function init() {
  const isEnabled = await getCurrentState();
  updateUI(isEnabled);
}

toggleButton.addEventListener('click', toggleFilter);
optionsButton.addEventListener('click', () => {
  chrome.runtime.openOptionsPage();
});

init();

// ---- Current-task label ----
const taskEnabled = document.getElementById('task-enabled');
const taskText = document.getElementById('task-text');
const taskSize = document.getElementById('task-size');
const taskSizeValue = document.getElementById('task-size-value');

chrome.storage.local.get({ taskEnabled: true, taskText: '', taskSize: 20 }, (s) => {
  taskEnabled.checked = s.taskEnabled;
  taskText.value = s.taskText;
  taskSize.value = s.taskSize;
  taskSizeValue.textContent = s.taskSize + 'px';
});

taskEnabled.addEventListener('change', () => chrome.storage.local.set({ taskEnabled: taskEnabled.checked }));
taskText.addEventListener('input', () => chrome.storage.local.set({ taskText: taskText.value }));
taskSize.addEventListener('input', () => {
  taskSizeValue.textContent = taskSize.value + 'px';
  chrome.storage.local.set({ taskSize: Number(taskSize.value) });
});
document.getElementById('task-reset').addEventListener('click', () => chrome.storage.local.set({ taskPos: null }));
