import { execFile } from "node:child_process";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);

let trackedHubPid: number | null = null;

export function setTrackedHubWindowPid(pid: number | null) {
  trackedHubPid = pid;
}

/**
 * Minimizes Kickoff Hub's fullscreen window to the background and brings RocketLeague.exe
 * to the foreground so Kickoff Hub NEVER covers Rocket League during a match.
 */
export async function minimizeHubAndFocusRocketLeague(): Promise<void> {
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
$edgeProcs = Get-Process -Name msedge -ErrorAction SilentlyContinue | Where-Object {
  $_.MainWindowHandle -ne 0 -and ($_.MainWindowTitle -like '*Kickoff Hub*' -or ($hubPid -gt 0 -and $_.Id -eq $hubPid))
}
foreach ($p in $edgeProcs) {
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
 * Restores Kickoff Hub's fullscreen window to the foreground when a match finishes.
 */
export async function restoreHubWindow(): Promise<void> {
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
$edge = Get-Process -Name msedge -ErrorAction SilentlyContinue | Where-Object {
  $_.MainWindowHandle -ne 0 -and ($_.MainWindowTitle -like '*Kickoff Hub*' -or ($hubPid -gt 0 -and $_.Id -eq $hubPid))
} | Select-Object -First 1
if ($edge) {
  [KHWin32R]::ShowWindow($edge.MainWindowHandle, 9) | Out-Null
  [KHWin32R]::SetForegroundWindow($edge.MainWindowHandle) | Out-Null
}
`;
  await execFileAsync("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command", ps], {
    windowsHide: true,
    timeout: 4000,
  }).catch(() => {});
}

/**
 * Cleanly closes Kickoff Hub's fullscreen Edge app window when the user clicks EXIT.
 */
export async function closeHubWindow(): Promise<void> {
  const pidFilter = trackedHubPid ? `$hubPid = ${trackedHubPid};` : `$hubPid = 0;`;
  const ps = `
${pidFilter}
$edges = Get-Process -Name msedge -ErrorAction SilentlyContinue | Where-Object {
  $_.MainWindowTitle -like '*Kickoff Hub*' -or ($hubPid -gt 0 -and $_.Id -eq $hubPid)
}
foreach ($p in $edges) {
  try { $p.CloseMainWindow() | Out-Null } catch {}
}
`;
  await execFileAsync("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command", ps], {
    windowsHide: true,
    timeout: 3000,
  }).catch(() => {});
}
