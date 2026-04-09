"use strict";
const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("wxapi", {
  openDirectoryDialog: () => ipcRenderer.invoke("dialog:openDirectory"),
  startPipeline: (opts) => ipcRenderer.invoke("pipeline:start", opts),
  onLog: (cb) => ipcRenderer.on("pipeline:log", (_, msg) => cb(msg)),
  onDone: (cb) => ipcRenderer.once("pipeline:done", (_, result) => cb(result)),
  onNeedMainDir: (cb) =>
    ipcRenderer.once("pipeline:needMainDir", (_, info) => cb(info)),
  replyMainDir: (mainDir) => ipcRenderer.send("pipeline:mainDirReply", mainDir),
  clearListeners: () => {
    ipcRenderer.removeAllListeners("pipeline:log");
    ipcRenderer.removeAllListeners("pipeline:done");
    ipcRenderer.removeAllListeners("pipeline:needMainDir");
  },
  showInFinder: (p) => ipcRenderer.invoke("shell:showInFinder", p),
});
