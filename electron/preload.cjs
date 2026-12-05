const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("kickoffNative", {
  isNativeApp: true,
  toggleFullscreen: () => ipcRenderer.invoke("kickoff:toggle-fullscreen"),
  isFullscreen: () => ipcRenderer.invoke("kickoff:is-fullscreen"),
  minimize: () => ipcRenderer.invoke("kickoff:minimize"),
  exitApp: () => ipcRenderer.invoke("kickoff:exit"),
  triggerInGameForfeit: () => ipcRenderer.invoke("kickoff:hud-forfeit"),
  leaveSpectate: () => ipcRenderer.invoke("kickoff:hud-leave-spectate"),
  closePauseOverlay: () => ipcRenderer.invoke("kickoff:hud-close-pause"),
});
