const { ipcMain, WebContentsView, shell, globalShortcut } = require('electron');
const { exec } = require('child_process');
const Store = require('electron-store').default;
const { startWhisper, stopWhisper } = require('./whisperEngine');

const store = new Store();
let browserView = null;

function setupIpcHandlers(mainWindow) {
  // Store integration for renderer
  ipcMain.handle('store_get', (event, key) => {
    return store.get(key);
  });
  
  ipcMain.handle('store_set', (event, { key, value }) => {
    store.set(key, value);
    return true;
  });

  ipcMain.handle('store_save', () => {
    // electron-store saves automatically on set
    return true;
  });

  ipcMain.handle('get_platform', () => {
    return process.platform;
  });

  ipcMain.handle('hide_window', () => {
    mainWindow.hide();
  });

  ipcMain.handle('show_window', () => {
    mainWindow.show();
    mainWindow.focus();
  });

  ipcMain.handle('save_shortcut', (event, { shortcut }) => {
    // Clean up old shortcuts and register new one
    globalShortcut.unregisterAll();
    // Assuming shortcut is in a standard Electron format (e.g. CommandOrControl+Shift+Space)
    if (shortcut) {
      try {
        globalShortcut.register(shortcut, () => {
          if (mainWindow.isVisible()) {
            mainWindow.hide();
          } else {
            mainWindow.show();
            mainWindow.focus();
          }
        });
      } catch (err) {
        console.error("Shortcut registration failed:", err);
      }
    }
  });

  ipcMain.handle('open_browser', (event, { url, yOffset, providerId }) => {
    if (browserView) {
      mainWindow.contentView.removeChildView(browserView);
      browserView = null;
    }

    browserView = new WebContentsView({
      webPreferences: {
        nodeIntegration: false,
        contextIsolation: true,
      }
    });
    
    browserView.setBackgroundColor('#ffffff');
    
    browserView.webContents.setUserAgent(
      browserView.webContents.getUserAgent().replace(/Electron\/\S+/, '').replace(/whisper-electron\/\S+/, '')
    );

    mainWindow.contentView.addChildView(browserView);
    
    const bounds = mainWindow.getContentBounds();
    browserView.setBounds({ x: 0, y: yOffset, width: bounds.width, height: bounds.height - yOffset });

    // Open devtools to debug why it's not visible
    // browserView.webContents.openDevTools({ mode: 'detach' });

    browserView.webContents.loadURL(url);
  });

  ipcMain.handle('close_browser', () => {
    if (browserView) {
      mainWindow.contentView.removeChildView(browserView);
      browserView = null;
    }
  });

  ipcMain.handle('navigate_browser', (event, { url, yOffset, providerId }) => {
    if (browserView) {
      browserView.webContents.loadURL(url);
    }
  });

  ipcMain.handle('resize_browser', (event, { yOffset }) => {
    if (browserView) {
      const bounds = mainWindow.getContentBounds();
      browserView.setBounds({ x: 0, y: yOffset, width: bounds.width, height: bounds.height - yOffset });
    }
  });

  ipcMain.handle('inject_javascript', (event, { script }) => {
    if (browserView) {
      browserView.webContents.executeJavaScript(script);
    }
  });

  ipcMain.handle('inject_text', async (event, { text, inputSelector, submitSelector, autoSubmit }) => {
    if (!browserView) return;
    
    // JS Injection script ported from Tauri (window.rs inject_text command)
    const escapedText = text.replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/\n/g, '\\n');
    const defaultInput = "#prompt-textarea, [contenteditable='true'], textarea, .ql-editor";
    const defaultSubmit = "button[data-testid='send-button'], button[type='submit'], .absolute.p-1.rounded-md.text-white.bottom-1\\.5.right-1\\.5";
    
    const selector = inputSelector || defaultInput;
    const btnSelector = submitSelector || defaultSubmit;

    const jsCode = `
      (function() {
        try {
          const el = document.querySelector("${selector}");
          if (!el) return false;
          
          if (el.isContentEditable) {
            el.focus();
            document.execCommand('insertText', false, "${escapedText}");
          } else {
            const nativeInputValueSetter = Object.getOwnPropertyDescriptor(window.HTMLTextAreaElement.prototype, "value").set;
            if (nativeInputValueSetter) {
              nativeInputValueSetter.call(el, "${escapedText}");
            } else {
              el.value = "${escapedText}";
            }
            el.dispatchEvent(new Event('input', { bubbles: true }));
            el.dispatchEvent(new Event('change', { bubbles: true }));
          }
          
          if (${autoSubmit}) {
            setTimeout(() => {
              const btn = document.querySelector("${btnSelector}");
              if (btn && !btn.disabled) {
                btn.click();
              } else {
                const enterEvent = new KeyboardEvent('keydown', {
                  bubbles: true, cancelable: true, key: 'Enter', code: 'Enter', keyCode: 13
                });
                el.dispatchEvent(enterEvent);
              }
            }, 150);
          }
          return true;
        } catch (e) {
          return false;
        }
      })();
    `;

    return browserView.webContents.executeJavaScript(jsCode);
  });

  ipcMain.handle('check_permissions', async () => {
    if (process.platform === 'darwin') {
      const { systemPreferences } = require('electron');
      const micAccess = systemPreferences.getMediaAccessStatus('microphone') === 'granted';
      // Electron doesn't have a direct API to check accessibility permissions on macOS.
      // Usually, apps use a native module like node-mac-permissions for this.
      // For now, we'll mock accessibility as true since we're using Electron's setContentProtection
      // which doesn't explicitly require accessibility permissions like the Tauri ObjC hack did.
      return { accessibility: true, microphone: micAccess };
    }
    return { accessibility: true, microphone: true };
  });

  ipcMain.handle('open_microphone_settings', () => {
    if (process.platform === 'darwin') {
      shell.openExternal('x-apple.systempreferences:com.apple.preference.security?Privacy_Microphone');
    }
  });

  ipcMain.handle('open_accessibility_settings', () => {
    if (process.platform === 'darwin') {
      shell.openExternal('x-apple.systempreferences:com.apple.preference.security?Privacy_Accessibility');
    }
  });

  ipcMain.handle('check_audio_driver', () => {
    return new Promise((resolve) => {
      if (process.platform === 'darwin') {
        exec('brew list blackhole-2ch', (error) => {
          resolve(!error);
        });
      } else {
        resolve(false); // Implement windows logic if needed
      }
    });
  });

  ipcMain.handle('install_audio_driver', () => {
    return new Promise((resolve, reject) => {
      if (process.platform === 'darwin') {
        exec('PATH=$PATH:/opt/homebrew/bin:/usr/local/bin brew install blackhole-2ch switchaudio-osx', (error, stdout, stderr) => {
          if (error) {
            reject(stderr || error.message);
          } else {
            resolve();
          }
        });
      } else {
        reject('Unsupported platform');
      }
    });
  });

  ipcMain.handle('auto_configure_audio', () => {
    return new Promise((resolve, reject) => {
      if (process.platform === 'darwin') {
        const cmd = 'PATH=$PATH:/opt/homebrew/bin:/usr/local/bin SwitchAudioSource -s "BlackHole 2ch" && PATH=$PATH:/opt/homebrew/bin:/usr/local/bin SwitchAudioSource -t input -s "BlackHole 2ch"';
        exec(cmd, (error, stdout, stderr) => {
          if (error) {
            reject(stderr || error.message);
          } else {
            resolve();
          }
        });
      } else {
        reject('Unsupported platform');
      }
    });
  });

  ipcMain.handle('restore_audio_device', async () => {
    return new Promise((resolve, reject) => {
      if (process.platform === 'darwin') {
        const setMic = (name) => {
          exec(`PATH=$PATH:/opt/homebrew/bin:/usr/local/bin SwitchAudioSource -t input -s "${name}"`, (err, stdout, stderr) => {
            if (err) reject(stderr || err.message);
            else resolve();
          });
        };
        
        exec('PATH=$PATH:/opt/homebrew/bin:/usr/local/bin SwitchAudioSource -a -t input', (error, stdout) => {
            if (!error) {
                const devices = stdout.split('\n').map(d => d.trim()).filter(Boolean);
                // Find the first input device that isn't BlackHole or VB-Cable
                const defaultMic = devices.find(d => !d.includes('BlackHole') && !d.includes('VB-Cable'));
                if (defaultMic) {
                    setMic(defaultMic);
                } else {
                    resolve();
                }
            } else {
                resolve();
            }
        });
      } else {
        resolve();
      }
    });
  });

  // Start window drag natively
  ipcMain.handle('start_drag', (event) => {
    // This isn't needed if we use CSS -webkit-app-region: drag
    // But we implement it for completeness if needed.
  });

  ipcMain.handle('start_speech', (event, { captureDeviceIndex } = {}) => {
    startWhisper(mainWindow, captureDeviceIndex);
    return true;
  });

  ipcMain.handle('stop_speech', () => {
    stopWhisper();
    return true;
  });
}

module.exports = { setupIpcHandlers };
