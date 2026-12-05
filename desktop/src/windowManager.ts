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

export interface InGameHudPayload {
  playlist: string;
  mode: string;
  matchFormat: "long" | "short";
  arena?: string;
  blueScore: number;
  orangeScore: number;
  gameTimeRemaining: number;
  activePlaySeconds: number;
  isOvertime: boolean;
  isPaused: boolean;
  matchPhase?: number;
  kickoffLabel?: string;
  forfeitUnlocked: boolean;
  forfeitUnlockInSec: number;
  isSpectator?: boolean;
  spectatingFriendName?: string;
}

export interface NativeWindowController {
  minimize: () => void;
  restore: () => void;
  close: () => void;
  toggleFullscreen: () => boolean;
  isFullscreen: () => boolean;
  showMercyWarning?: (payload: MercyPopupPayload) => void;
  hideMercyWarning?: () => void;
  updateInGameHud?: (payload: InGameHudPayload) => void;
  hideInGameHud?: () => void;
}

let trackedHubPid: number | null = null;
let nativeWindowController: NativeWindowController | null = null;
let inGameForfeitHandler: (() => Promise<{ ok: boolean; message?: string }>) | null = null;
let leaveSpectateHandler: (() => Promise<{ ok: boolean; message?: string }>) | null = null;

export function registerInGameForfeitHandler(
  handler: (() => Promise<{ ok: boolean; message?: string }>) | null
) {
  inGameForfeitHandler = handler;
}

export async function invokeInGameForfeit(): Promise<{ ok: boolean; message?: string }> {
  if (!inGameForfeitHandler) return { ok: false, message: "No active match." };
  return inGameForfeitHandler();
}

export function registerLeaveSpectateHandler(
  handler: (() => Promise<{ ok: boolean; message?: string }>) | null
) {
  leaveSpectateHandler = handler;
}

export async function invokeLeaveSpectate(): Promise<{ ok: boolean; message?: string }> {
  if (!leaveSpectateHandler) return { ok: false, message: "Not currently spectating." };
  return leaveSpectateHandler();
}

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

export function updateInGameHud(payload: InGameHudPayload): void {
  if (nativeWindowController?.updateInGameHud) {
    try {
      nativeWindowController.updateInGameHud(payload);
    } catch {
      // ignore HUD error
    }
  }
}

export function hideInGameHud(): void {
  if (nativeWindowController?.hideInGameHud) {
    try {
      nativeWindowController.hideInGameHud();
    } catch {
      // ignore HUD error
    }
  }
}

/**
 * Reliably brings RocketLeague.exe to the active Windows foreground using AttachThreadInput
 * + BringWindowToTop + SetForegroundWindow so controller & keyboard input immediately go to the game!
 */
async function focusRocketLeagueWindow(): Promise<void> {
  const ps = `
Add-Type @"
using System;
using System.Runtime.InteropServices;
public class KHWin32RL {
  [DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr hWnd, int nCmdShow);
  [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr hWnd);
  [DllImport("user32.dll")] public static extern bool BringWindowToTop(IntPtr hWnd);
  [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr hWnd, IntPtr lpdwProcessId);
  [DllImport("user32.dll")] public static extern bool AttachThreadInput(uint idAttach, uint idAttachTo, bool fAttach);
  [DllImport("user32.dll")] public static extern bool IsIconic(IntPtr hWnd);
  [DllImport("user32.dll")] public static extern bool AllowSetForegroundWindow(int dwProcessId);
  [DllImport("user32.dll")] public static extern void keybd_event(byte bVk, byte bScan, uint dwFlags, UIntPtr dwExtraInfo);
}
"@
$rl = Get-Process -Name RocketLeague -ErrorAction SilentlyContinue | Where-Object { $_.MainWindowHandle -ne 0 } | Select-Object -First 1
if ($rl) {
  $target = $rl.MainWindowHandle
  $fg = [KHWin32RL]::GetForegroundWindow()
  if ($fg -ne $target) {
    [KHWin32RL]::AllowSetForegroundWindow(-1) | Out-Null
    if ([KHWin32RL]::IsIconic($target)) {
      [KHWin32RL]::ShowWindow($target, 9) | Out-Null
    }
    $fgThread = [KHWin32RL]::GetWindowThreadProcessId($fg, [IntPtr]::Zero)
    $rlThread = [KHWin32RL]::GetWindowThreadProcessId($target, [IntPtr]::Zero)
    if ($fgThread -ne 0 -and $rlThread -ne 0 -and $fgThread -ne $rlThread) {
      [KHWin32RL]::AttachThreadInput($fgThread, $rlThread, $true) | Out-Null
    }
    # Tap synthetic Alt release so Windows permits SetForegroundWindow without merely flashing taskbar
    [KHWin32RL]::keybd_event(0x12, 0, 0x0002, [UIntPtr]::Zero)
    [KHWin32RL]::BringWindowToTop($target) | Out-Null
    [KHWin32RL]::SetForegroundWindow($target) | Out-Null
    if ($fgThread -ne 0 -and $rlThread -ne 0 -and $fgThread -ne $rlThread) {
      [KHWin32RL]::AttachThreadInput($fgThread, $rlThread, $false) | Out-Null
    }
  }
}
`;
  await execFileAsync("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command", ps], {
    windowsHide: true,
    timeout: 4500,
  }).catch(() => {});
}

/**
 * Minimizes Kickoff Hub's native fullscreen window to the background and brings RocketLeague.exe
 * to the foreground (with a follow-up pulse 1.6s later) so your controller works instantly in-game!
 */
export async function minimizeHubAndFocusRocketLeague(): Promise<void> {
  if (nativeWindowController) {
    try {
      nativeWindowController.minimize();
    } catch {
      // ignore native minimize error
    }
    await focusRocketLeagueWindow();
    setTimeout(() => {
      focusRocketLeagueWindow().catch(() => {});
    }, 1600);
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
