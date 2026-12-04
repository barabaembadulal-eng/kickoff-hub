import { execFile } from "node:child_process";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);

export interface MercyPopupPayload {
  blueScore: number;
  orangeScore: number;
  diff: number;
  humanLeading: boolean;
  message: string;
}

export interface NativeWindowController {
  minimize: () => void;
  restore: () => void;
  close: () => void;
  toggleFullscreen: () => boolean;
  isFullscreen: () => boolean;
  showMercyWarning?: (payload: MercyPopupPayload) => void;
  hideMercyWarning?: () => void;
}

let trackedHubPid: number | null = null;
let nativeWindowController: NativeWindowController | null = null;

export function setTrackedHubWindowPid(pid: number | null) {
  trackedHubPid = pid;
}

export function registerNativeWindowController(controller: NativeWindowController | null) {
  nativeWindowController = controller;
}

export function toggleHubFullscreen(): boolean {
  if (nativeWindowController) {
    return nativeWindowController.toggleFullscreen();
  }
  return false;
}

export function showMercyWarningPopup(payload: MercyPopupPayload): void {
  if (nativeWindowController?.showMercyWarning) {
    try {
      nativeWindowController.showMercyWarning(payload);
    } catch {
      // ignore overlay error
    }
  }
}

export function hideMercyWarningPopup(): void {
  if (nativeWindowController?.hideMercyWarning) {
    try {
      nativeWindowController.hideMercyWarning();
    } catch {
      // ignore overlay error
    }
  }
}

/**
 * Brings RocketLeague.exe to the foreground via Win32 SetForegroundWindow.
 */
async function focusRocketLeagueWindow(): Promise<void> {
  const ps = `
Add-Type @"
using System;
using System.Runtime.InteropServices;
public class KHWin32RL {
  [DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr hWnd, int nCmdShow);
  [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr hWnd);
}
"@
$rl = Get-Process -Name RocketLeague -ErrorAction SilentlyContinue | Where-Object { $_.MainWindowHandle -ne 0 } | Select-Object -First 1
if ($rl) {
  [KHWin32RL]::ShowWindow($rl.MainWindowHandle, 9) | Out-Null
  [KHWin32RL]::SetForegroundWindow($rl.MainWindowHandle) | Out-Null
}
`;
  await execFileAsync("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command", ps], {
    windowsHide: true,
    timeout: 4000,
  }).catch(() => {});
}

/**
 * Minimizes Kickoff Hub's native fullscreen window to the background and brings RocketLeague.exe
 * to the foreground so Kickoff Hub NEVER covers Rocket League during a match.
 */
export async function minimizeHubAndFocusRocketLeague(): Promise<void> {
  if (nativeWindowController) {
    try {
      nativeWindowController.minimize();
    } catch {
      // ignore native minimize error
    }
    await focusRocketLeagueWindow();
    return;
  }

  const pidFilter = trackedHubPid ? `$hubPid = ${trackedHubPid};` : `$hubPid = 0;`;
  const ps = `
Add-Type @"
using System;
using System.Runtime.InteropServices;
public class KHWin32 {
  [DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr hWnd, int nCmdShow);
  [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr hWnd);
}
"@
${pidFilter}
$hubProcs = Get-Process -ErrorAction SilentlyContinue | Where-Object {
  $_.MainWindowHandle -ne 0 -and ($_.MainWindowTitle -like '*Kickoff Hub*' -or ($hubPid -gt 0 -and $_.Id -eq $hubPid))
}
foreach ($p in $hubProcs) {
  [KHWin32]::ShowWindow($p.MainWindowHandle, 6) | Out-Null
}
$rl = Get-Process -Name RocketLeague -ErrorAction SilentlyContinue | Where-Object { $_.MainWindowHandle -ne 0 } | Select-Object -First 1
if ($rl) {
  [KHWin32]::ShowWindow($rl.MainWindowHandle, 9) | Out-Null
  [KHWin32]::SetForegroundWindow($rl.MainWindowHandle) | Out-Null
}
`;
  await execFileAsync("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command", ps], {
    windowsHide: true,
    timeout: 4000,
  }).catch(() => {});
}

/**
 * Restores Kickoff Hub's native fullscreen window to the foreground when a match finishes.
 */
export async function restoreHubWindow(): Promise<void> {
  if (nativeWindowController) {
    try {
      nativeWindowController.restore();
    } catch {
      // ignore native restore error
    }
    return;
  }

  const pidFilter = trackedHubPid ? `$hubPid = ${trackedHubPid};` : `$hubPid = 0;`;
  const ps = `
Add-Type @"
using System;
using System.Runtime.InteropServices;
public class KHWin32R {
  [DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr hWnd, int nCmdShow);
  [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr hWnd);
}
"@
${pidFilter}
$hub = Get-Process -ErrorAction SilentlyContinue | Where-Object {
  $_.MainWindowHandle -ne 0 -and ($_.MainWindowTitle -like '*Kickoff Hub*' -or ($hubPid -gt 0 -and $_.Id -eq $hubPid))
} | Select-Object -First 1
if ($hub) {
  [KHWin32R]::ShowWindow($hub.MainWindowHandle, 9) | Out-Null
  [KHWin32R]::SetForegroundWindow($hub.MainWindowHandle) | Out-Null
}
`;
  await execFileAsync("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command", ps], {
    windowsHide: true,
    timeout: 4000,
  }).catch(() => {});
}

/**
 * Cleanly closes Kickoff Hub's native window when the user clicks EXIT.
 */
export async function closeHubWindow(): Promise<void> {
  if (nativeWindowController) {
    try {
      nativeWindowController.close();
    } catch {
      // ignore native close error
    }
    return;
  }

  const pidFilter = trackedHubPid ? `$hubPid = ${trackedHubPid};` : `$hubPid = 0;`;
  const ps = `
${pidFilter}
$hubs = Get-Process -ErrorAction SilentlyContinue | Where-Object {
  $_.MainWindowTitle -like '*Kickoff Hub*' -or ($hubPid -gt 0 -and $_.Id -eq $hubPid)
}
foreach ($p in $hubs) {
  try { $p.CloseMainWindow() | Out-Null } catch {}
}
`;
  await execFileAsync("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command", ps], {
    windowsHide: true,
    timeout: 3000,
  }).catch(() => {});
}
