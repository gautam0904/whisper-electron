const { spawn } = require('child_process');
const path = require('path');
const { applyTechnicalDictionary } = require('./technicalDictionary');

let pythonProcess = null;

function startWhisper(mainWindow, deviceName = null) {
  if (pythonProcess) {
    stopWhisper();
  }

  const scriptPath = path.join(__dirname, 'voskEngine.py');
  
  const args = [scriptPath];
  if (deviceName) {
      args.push(deviceName);
  }

  console.log('[STT] Starting native Python Vosk engine:', args.join(' '));
  
  // Use python3, which we just installed vosk into.
  pythonProcess = spawn('python3', args);

  pythonProcess.stdout.on('data', (data) => {
      const output = data.toString('utf8');
      const lines = output.split('\n');

      for (const line of lines) {
          if (!line.trim()) continue;

          if (line.startsWith('PARTIAL: ')) {
              let text = line.substring(9).trim();
              text = applyTechnicalDictionary(text);
              if (text && mainWindow && !mainWindow.isDestroyed()) {
                  mainWindow.webContents.send('speech-partial', text);
              }
          } else if (line.startsWith('FINAL: ')) {
              let text = line.substring(7).trim();
              text = applyTechnicalDictionary(text);
              if (text && mainWindow && !mainWindow.isDestroyed()) {
                  mainWindow.webContents.send('speech-final', text);
              }
          }
      }
  });

  pythonProcess.stderr.on('data', (data) => {
    console.log('[STT STDERR]', data.toString('utf8'));
  });

  pythonProcess.on('close', (code) => {
    console.log(`[STT] Python process exited with code ${code}`);
    pythonProcess = null;
  });
}

function stopWhisper() {
  if (pythonProcess) {
    console.log('[STT] Stopping Python Vosk process...');
    pythonProcess.kill('SIGINT');
    pythonProcess = null;
  }
}

module.exports = { startWhisper, stopWhisper };
