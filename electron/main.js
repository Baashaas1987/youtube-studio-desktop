const { app, BrowserWindow, ipcMain, dialog, shell } = require('electron');
const path = require('path');
const fs = require('fs');
const { spawn, execFileSync } = require('child_process');

const isDev = process.env.ELECTRON_DEV === '1';
const API_PORT = 8765;
const API_URL = `http://127.0.0.1:${API_PORT}`;

let mainWindow = null;
let backendProcess = null;

function resolvePythonExecutable() {
  const venvPython = path.join(__dirname, '..', 'backend', '.venv', 'Scripts', 'python.exe');
  if (fs.existsSync(venvPython)) {
    return venvPython;
  }
  return 'python';
}

function startBackendIfNeeded() {
  if (isDev) {
    // In dev mode, npm run dev starts uvicorn separately
    return;
  }

  const env = {
    ...process.env,
    STUDIO_DATA_DIR: app.getPath('userData'),
    STUDIO_API_PORT: String(API_PORT),
  };

  if (app.isPackaged) {
    const exePath = path.join(process.resourcesPath, 'backend', 'studio-api.exe');
    if (fs.existsSync(exePath)) {
      backendProcess = spawn(exePath, [], {
        cwd: path.dirname(exePath),
        env,
        windowsHide: true,
        stdio: 'pipe',
      });
    } else {
      console.error('Bundled studio-api.exe not found at:', exePath);
      return;
    }
  } else {
    const pythonExe = resolvePythonExecutable();
    const appRoot = path.join(__dirname, '..');
    backendProcess = spawn(
      pythonExe,
      ['-m', 'uvicorn', 'backend.main:app', '--host', '127.0.0.1', '--port', String(API_PORT)],
      {
        cwd: appRoot,
        env,
        windowsHide: true,
        stdio: 'pipe',
      }
    );
  }

  if (backendProcess) {
    backendProcess.stdout?.on('data', (d) => process.stdout.write(`[API] ${d}`));
    backendProcess.stderr?.on('data', (d) => process.stderr.write(`[API] ${d}`));
  }
}

function stopBackend() {
  if (!backendProcess || !backendProcess.pid) return;
  try {
    if (process.platform === 'win32') {
      execFileSync('taskkill', ['/F', '/T', '/PID', String(backendProcess.pid)], {
        stdio: 'ignore',
      });
    } else {
      backendProcess.kill();
    }
  } catch {
    try {
      backendProcess.kill();
    } catch {
      // ignore
    }
  }
  backendProcess = null;
}

async function waitForBackend(timeoutMs = 20000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(`${API_URL}/api/health/ping`);
      if (res.ok) return true;
    } catch {
      // retry
    }
    await new Promise((r) => setTimeout(r, 300));
  }
  return false;
}

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1480,
    height: 920,
    minWidth: 1120,
    minHeight: 720,
    backgroundColor: '#0B0D12',
    title: 'Multi-Channel YouTube Studio',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      webSecurity: false,
    },
  });

  mainWindow.setMenuBarVisibility(false);

  if (isDev) {
    mainWindow.loadURL('http://127.0.0.1:5173');
  } else {
    mainWindow.loadFile(path.join(__dirname, '..', 'frontend', 'dist', 'index.html'));
  }

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

ipcMain.handle('studio:open-folder', async (_event, targetPath) => {
  if (!targetPath || typeof targetPath !== 'string') {
    return { ok: false, error: 'Invalid path' };
  }
  const normalized = path.normalize(targetPath);
  if (!fs.existsSync(normalized)) {
    return { ok: false, error: `Path does not exist: ${normalized}` };
  }
  const err = await shell.openPath(normalized);
  if (err) {
    return { ok: false, error: err };
  }
  return { ok: true };
});

ipcMain.handle('studio:select-folder', async (_event, defaultPath) => {
  const result = await dialog.showOpenDialog(mainWindow, {
    title: 'Select Folder',
    defaultPath: defaultPath && fs.existsSync(defaultPath) ? defaultPath : undefined,
    properties: ['openDirectory', 'createDirectory'],
  });
  if (result.canceled || !result.filePaths.length) {
    return { canceled: true, path: null };
  }
  return { canceled: false, path: result.filePaths[0] };
});

app.whenReady().then(async () => {
  startBackendIfNeeded();
  await waitForBackend();
  createWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('before-quit', () => {
  stopBackend();
});

app.on('window-all-closed', () => {
  stopBackend();
  if (process.platform !== 'darwin') {
    app.quit();
  }
});
