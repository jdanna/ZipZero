const { app, BrowserWindow, ipcMain, dialog, screen } = require('electron');
const path = require('path');
const fs = require('fs');
const { spawn } = require('child_process');

let mainWindow = null;

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 720,
    height: 680,
    resizable: true,
    minWidth: 720,
    minHeight: 680,
    title: 'ZipZero',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  mainWindow.on('closed', () => {
    mainWindow = null;
  });

  mainWindow.loadFile(path.join(__dirname, 'renderer/index.html'));
}

// ── Files dragged onto the Dock icon (app running or being launched by it) ──
// macOS delivers one 'open-file' per file, all in the same tick, so we
// buffer them briefly and flush as a single batch to the renderer.
let openFileBuffer = [];
let openFileFlushTimer = null;

function flushOpenFiles() {
  const paths = openFileBuffer;
  openFileBuffer = [];
  if (paths.length === 0) return;

  const send = () => {
    mainWindow.webContents.send('open-files', paths);
    mainWindow.show();
    mainWindow.focus();
  };

  if (mainWindow && !mainWindow.webContents.isLoading()) {
    send();
  } else if (mainWindow) {
    mainWindow.webContents.once('did-finish-load', send);
  }
}

app.on('open-file', (event, filePath) => {
  event.preventDefault();
  openFileBuffer.push(filePath);
  clearTimeout(openFileFlushTimer);
  if (app.isReady() && mainWindow) {
    openFileFlushTimer = setTimeout(flushOpenFiles, 50);
  }
  // If the app is still launching, app.whenReady() below flushes once ready.
});

app.whenReady().then(() => {
  createWindow();
  flushOpenFiles();
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});

// ── IPC: grow/shrink the window to fit content ────────────────────────────────
const MIN_WINDOW_HEIGHT = 680;

ipcMain.handle('resize-window', (event, desiredContentHeight) => {
  const win = BrowserWindow.fromWebContents(event.sender);
  if (!win) return;

  const display = screen.getDisplayMatching(win.getBounds());
  const maxHeight = Math.floor(display.workAreaSize.height * 0.9);
  const targetHeight = Math.max(MIN_WINDOW_HEIGHT, Math.min(Math.ceil(desiredContentHeight), maxHeight));

  const [width, currentHeight] = win.getContentSize();
  if (targetHeight !== currentHeight) {
    win.setContentSize(width, targetHeight, true);
  }
});

// ── IPC: browse for files/folders to add ─────────────────────────────────────
ipcMain.handle('browse-items', async () => {
  const result = await dialog.showOpenDialog({
    title: 'Select files or folders',
    properties: ['openFile', 'openDirectory', 'multiSelections'],
  });
  if (result.canceled || result.filePaths.length === 0) return null;
  return result.filePaths;
});

// ── IPC: browse for destination folder ───────────────────────────────────────
ipcMain.handle('browse-destination', async (_event, defaultPath) => {
  const result = await dialog.showOpenDialog({
    title: 'Select destination folder',
    defaultPath: defaultPath || undefined,
    properties: ['openDirectory', 'createDirectory'],
  });
  if (result.canceled || result.filePaths.length === 0) return null;
  return result.filePaths[0];
});

// ── IPC: inspect dropped/browsed paths (renderer has no fs access) ───────────
ipcMain.handle('inspect-paths', async (_event, paths) => {
  return paths.map((p) => {
    const stat = fs.statSync(p);
    return {
      path: p,
      name: path.basename(p),
      isDirectory: stat.isDirectory(),
      parentDir: path.dirname(p),
    };
  });
});

// ── IPC: create the zip (cancellable) ────────────────────────────────────────
let activeZipProc = null;
let zipWasCancelled = false;
let killTimer = null;

ipcMain.handle('create-zip', async (event, { items, filename, destination }) => {
  if (!items || items.length === 0) {
    return { success: false, error: 'No files or folders selected.' };
  }
  if (!filename || !filename.trim()) {
    return { success: false, error: 'Filename is required.' };
  }
  if (!destination || !fs.existsSync(destination)) {
    return { success: false, error: 'Destination folder does not exist.' };
  }

  let name = filename.trim();
  if (!name.toLowerCase().endsWith('.zip')) name += '.zip';
  const outputPath = path.join(destination, name);

  if (fs.existsSync(outputPath)) {
    try {
      fs.unlinkSync(outputPath);
    } catch (err) {
      return { success: false, error: `Could not overwrite existing file: ${err.message}` };
    }
  }

  const baseDir = path.dirname(items[0]);
  const relItems = items.map((p) => path.relative(baseDir, p) || '.');

  return new Promise((resolve) => {
    zipWasCancelled = false;
    const proc = spawn('zip', ['-r', '-0', outputPath, ...relItems], { cwd: baseDir });
    activeZipProc = proc;

    // zip prints a line per file; forwarding every chunk as its own IPC message
    // floods the renderer (and queues the Cancel click behind the backlog), so
    // coalesce output and flush at most every 100ms.
    let outBuf = '';
    let flushTimer = null;
    const flush = () => {
      flushTimer = null;
      if (!outBuf || event.sender.isDestroyed()) { outBuf = ''; return; }
      event.sender.send('zip-output', outBuf);
      outBuf = '';
    };
    const onData = (data) => {
      if (zipWasCancelled) return;
      outBuf += data.toString();
      if (!flushTimer) flushTimer = setTimeout(flush, 100);
    };
    proc.stdout.on('data', onData);
    proc.stderr.on('data', onData);

    const finish = () => {
      activeZipProc = null;
      clearTimeout(flushTimer);
      clearTimeout(killTimer);
      flush();
    };

    proc.on('error', (err) => {
      finish();
      resolve({ success: false, error: err.message });
    });

    proc.on('close', (code) => {
      finish();
      if (zipWasCancelled) {
        fs.rmSync(outputPath, { force: true });
        resolve({ success: false, cancelled: true, error: 'Cancelled.' });
      } else if (code === 0) {
        resolve({ success: true, outputPath });
      } else {
        resolve({ success: false, error: `zip exited with code ${code}` });
      }
    });
  });
});

// ── IPC: cancel the in-flight zip ─────────────────────────────────────────────
ipcMain.handle('cancel-zip', () => {
  if (activeZipProc) {
    zipWasCancelled = true;
    const proc = activeZipProc;
    proc.kill('SIGTERM');
    // Escalate if zip doesn't exit promptly.
    killTimer = setTimeout(() => {
      if (proc.exitCode === null && proc.signalCode === null) proc.kill('SIGKILL');
    }, 2000);
  }
});
