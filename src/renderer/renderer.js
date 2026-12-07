'use strict';

const dropzone            = document.getElementById('dropzone');
const queueSection        = document.getElementById('queue-section');
const itemList            = document.getElementById('item-list');
const itemCountEl         = document.getElementById('item-count');
const clearAllBtn         = document.getElementById('clear-all-btn');
const filenameInput       = document.getElementById('filename-input');
const destinationInput    = document.getElementById('destination-input');
const browseDestBtn       = document.getElementById('browse-destination-btn');
const createBtn           = document.getElementById('create-btn');
const cancelBtn           = document.getElementById('cancel-btn');
const btnText             = document.getElementById('btn-text');
const btnSpinner          = document.getElementById('btn-spinner');
const statusEl            = document.getElementById('status');
const statusIcon          = document.getElementById('status-icon');
const statusMsg           = document.getElementById('status-message');
const consoleOutput       = document.getElementById('console-output');
const topbarEl            = document.querySelector('.topbar');
const mainEl              = document.querySelector('main');

// ── Auto-grow the window to fit content, so the item list doesn't scroll ──────

let resizeQueued = false;
function syncWindowHeight() {
  if (resizeQueued) return;
  resizeQueued = true;
  requestAnimationFrame(() => {
    resizeQueued = false;
    const desired = topbarEl.offsetHeight + mainEl.scrollHeight;
    window.api.resizeWindow(desired);
  });
}

new ResizeObserver(syncWindowHeight).observe(itemList);

// Ordered list of { path, name, isDirectory, parentDir }
let items = [];
let filenameManual = false;
let destinationManual = false;
let processing = false;

// ── Add / remove items ────────────────────────────────────────────────────────

async function addPaths(paths) {
  const newPaths = paths.filter((p) => !items.some((i) => i.path === p));
  if (newPaths.length === 0) return;

  const inspected = await window.api.inspectPaths(newPaths);
  items.push(...inspected);
  hideStatus();
  updateDefaults();
  render();
}

function removeItem(p) {
  items = items.filter((i) => i.path !== p);
  if (items.length === 0) resetForm();
  render();
}

function resetForm() {
  filenameManual = false;
  destinationManual = false;
  filenameInput.value = '';
  destinationInput.value = '';
}

// ── Default computation ───────────────────────────────────────────────────────

function stripExt(name) {
  const idx = name.lastIndexOf('.');
  return idx > 0 ? name.slice(0, idx) : name;
}

function computeDefaultName() {
  if (items.length === 0) return '';
  if (items.length === 1 && items[0].isDirectory) {
    return `${items[0].name}.zip`;
  }
  return `${stripExt(items[0].name)}.zip`;
}

function computeDefaultDestination() {
  if (items.length === 0) return '';
  return items[0].parentDir;
}

function updateDefaults() {
  if (!filenameManual) filenameInput.value = computeDefaultName();
  if (!destinationManual) destinationInput.value = computeDefaultDestination();
}

// ── Render ─────────────────────────────────────────────────────────────────────

function render() {
  const count = items.length;
  queueSection.classList.toggle('hidden', count === 0);
  itemCountEl.textContent = `${count} item${count === 1 ? '' : 's'}`;

  itemList.innerHTML = '';
  for (const item of items) {
    itemList.appendChild(buildRow(item));
  }

  createBtn.disabled = processing || count === 0;
  createBtn.classList.toggle('hidden', processing);
  cancelBtn.classList.toggle('hidden', !processing);
}

function buildRow(item) {
  const row = document.createElement('div');
  row.className = 'file-item';

  const iconPath = item.isDirectory
    ? '<path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7z"/>'
    : '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/>';

  row.innerHTML = `
    <svg class="file-item-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor"
         stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">
      ${iconPath}
    </svg>
    <div class="file-item-info">
      <span class="file-item-name">${escHtml(item.name)}</span>
      <span class="file-item-path">${escHtml(item.path)}</span>
    </div>
    <div class="file-item-right"></div>
  `;

  const right = row.querySelector('.file-item-right');
  const removeBtn = document.createElement('button');
  removeBtn.className = 'clear-btn';
  removeBtn.textContent = '✕';
  removeBtn.setAttribute('aria-label', 'Remove');
  removeBtn.addEventListener('click', () => removeItem(item.path));
  right.appendChild(removeBtn);

  return row;
}

function escHtml(s) {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

// ── Browse / drag-drop ────────────────────────────────────────────────────────

dropzone.addEventListener('click', async () => {
  const paths = await window.api.browseItems();
  if (paths) addPaths(paths);
});

dropzone.addEventListener('keydown', (e) => {
  if (e.key === 'Enter' || e.key === ' ') dropzone.click();
});

dropzone.addEventListener('dragover', (e) => {
  e.preventDefault();
  dropzone.classList.add('drag-over');
});

dropzone.addEventListener('dragleave', () => dropzone.classList.remove('drag-over'));

dropzone.addEventListener('drop', (e) => {
  e.preventDefault();
  dropzone.classList.remove('drag-over');
  const paths = Array.from(e.dataTransfer.files).map((f) => f.path).filter(Boolean);
  if (paths.length) {
    addPaths(paths);
  } else {
    showStatus('error', 'Error', 'Could not read the dropped items.');
  }
});

// Files dragged onto the Dock icon (app launching, or already running).
window.api.onFilesOpened((paths) => {
  if (paths.length) addPaths(paths);
});

clearAllBtn.addEventListener('click', () => {
  if (processing) return;
  items = [];
  resetForm();
  hideStatus();
  render();
});

// ── Manual edit tracking ───────────────────────────────────────────────────────

filenameInput.addEventListener('input', () => {
  filenameManual = true;
});

destinationInput.addEventListener('input', () => {
  destinationManual = true;
});

browseDestBtn.addEventListener('click', async () => {
  const chosen = await window.api.browseDestination(destinationInput.value || undefined);
  if (chosen) {
    destinationInput.value = chosen;
    destinationManual = true;
  }
});

// ── Console output ────────────────────────────────────────────────────────────

window.api.onZipOutput((data) => {
  appendConsole(data);
});

// Buffer writes and flush once per frame; keep only the tail so the textarea
// doesn't grow unbounded on zips with many files.
const CONSOLE_MAX_CHARS = 200_000;
let consolePending = '';
let consoleFlushQueued = false;

function appendConsole(text) {
  consolePending += text;
  if (consoleFlushQueued) return;
  consoleFlushQueued = true;
  requestAnimationFrame(() => {
    consoleFlushQueued = false;
    let next = consoleOutput.value + consolePending;
    consolePending = '';
    if (next.length > CONSOLE_MAX_CHARS) {
      next = next.slice(next.length - CONSOLE_MAX_CHARS);
      next = next.slice(next.indexOf('\n') + 1);
    }
    consoleOutput.value = next;
    consoleOutput.scrollTop = consoleOutput.scrollHeight;
  });
}

// ── Create zip ─────────────────────────────────────────────────────────────────

createBtn.addEventListener('click', async () => {
  if (processing || items.length === 0) return;

  processing = true;
  btnText.textContent = 'Zipping…';
  btnSpinner.classList.remove('hidden');
  hideStatus();
  render();

  const filename = filenameInput.value;
  const destination = destinationInput.value;

  appendConsole(`$ zip -r -0 "${filename}" ...\n`);

  const result = await window.api.createZip({
    items: items.map((i) => i.path),
    filename,
    destination,
  });

  if (result.success) {
    appendConsole(`\nDone: ${result.outputPath}\n`);
    showStatus('success', 'Done', `Created ${result.outputPath}`);
  } else if (result.cancelled) {
    appendConsole(`\nCancelled.\n`);
    showStatus('cancelled', 'Cancelled', 'Zip creation was cancelled.');
  } else {
    appendConsole(`\nError: ${result.error}\n`);
    showStatus('error', 'Error', result.error || 'Unknown error');
  }

  processing = false;
  cancelBtn.disabled = false;
  cancelBtn.textContent = 'Cancel';
  btnText.textContent = 'Create Zip';
  btnSpinner.classList.add('hidden');
  render();
});

cancelBtn.addEventListener('click', () => {
  if (!processing || cancelBtn.disabled) return;
  cancelBtn.disabled = true;
  cancelBtn.textContent = 'Cancelling…';
  window.api.cancelZip();
});

// ── Status helpers ────────────────────────────────────────────────────────────

function showStatus(type, icon, message) {
  statusEl.className = `status ${type}`;
  statusIcon.textContent = icon;
  statusMsg.textContent = message;
  syncWindowHeight();
}

function hideStatus() {
  statusEl.className = 'status hidden';
  syncWindowHeight();
}
