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
  getAppVersion: () => ipcRenderer.invoke("kickoff:get-app-version"),
  checkForUpdates: (autoInstall = true) => ipcRenderer.invoke("kickoff:check-updates", autoInstall),
  openWindowsSecurity: (section = "smartappcontrol") =>
    ipcRenderer.invoke("kickoff:open-windows-security", section),
  onUpdateStatus: (cb) => {
    if (typeof cb !== "function") return () => {};
    const handler = (_evt, payload) => cb(payload);
    ipcRenderer.on("kickoff:update-status", handler);
    return () => ipcRenderer.removeListener("kickoff:update-status", handler);
  },
});
