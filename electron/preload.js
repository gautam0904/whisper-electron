const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('electronAPI', {
  invoke: (channel, args) => ipcRenderer.invoke(channel, args),
  on: (channel, listener) => {
    ipcRenderer.on(channel, (event, ...args) => listener(...args));
  },
  removeListener: (channel, listener) => {
    // In a real implementation we'd need to map the wrapped listener, 
    // but for simple React hooks we can just remove all listeners for the channel.
    ipcRenderer.removeAllListeners(channel);
  }
});
