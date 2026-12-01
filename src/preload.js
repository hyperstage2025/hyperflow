const { contextBridge, ipcRenderer, webUtils } = require("electron");

contextBridge.exposeInMainWorld("api", {
  invoke: (channel, payload) => ipcRenderer.invoke(channel, payload),
  // real disk path of a file the user dragged into the window
  pathForFile: (file) => webUtils.getPathForFile(file),
  onProgress: (fn) => ipcRenderer.on("progress", (_e, msg) => fn(msg)),
});
