# Turns one monitor off (or black) for a while and ALWAYS brings it back, even if the app closes in the middle.
#  -Action list | off | on     -How off (standby) | dark (contrast and brightness to 0) | cover (black window on it)
param([string]$Action = 'list', [string]$Id = '', [string]$How = 'off', [long]$Until = 0, [string]$Stop = '', [string]$State = '')
$ErrorActionPreference = 'Stop'
function Say($o) { try { [Console]::Out.WriteLine(($o | ConvertTo-Json -Compress -Depth 5)); [Console]::Out.Flush() } catch { } }
function NowMs { [long]([DateTime]::UtcNow - (New-Object DateTime 1970, 1, 1, 0, 0, 0, ([DateTimeKind]::Utc))).TotalMilliseconds }
Add-Type -TypeDefinition @'
using System; using System.Collections.Generic; using System.Runtime.InteropServices;
public class BbrMon {
  [StructLayout(LayoutKind.Sequential)] public struct RECT { public int L, T, R, B; }
  [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)] public struct MI { public int cb; public RECT m; public RECT w; public uint f; [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 32)] public string dev; }
  [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)] public struct DD { public int cb; [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 32)] public string name; [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 128)] public string str; public uint flags; [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 128)] public string id; [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 128)] public string key; }
  [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)] public struct PM { public IntPtr h; [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 128)] public string d; }
  public delegate bool EnumProc(IntPtr h, IntPtr dc, IntPtr r, IntPtr p);
  [DllImport("user32.dll")] static extern bool EnumDisplayMonitors(IntPtr dc, IntPtr clip, EnumProc f, IntPtr p);
  [DllImport("user32.dll", CharSet = CharSet.Unicode, EntryPoint = "GetMonitorInfoW")] static extern bool GetMonitorInfo(IntPtr h, ref MI i);
  [DllImport("user32.dll", CharSet = CharSet.Unicode, EntryPoint = "EnumDisplayDevicesW")] static extern bool EnumDisplayDevices(string d, uint i, ref DD o, uint f);
  [DllImport("user32.dll")] static extern bool SetProcessDPIAware();
  [DllImport("dxva2.dll")] static extern bool GetNumberOfPhysicalMonitorsFromHMONITOR(IntPtr h, out uint n);
  [DllImport("dxva2.dll", CharSet = CharSet.Unicode)] static extern bool GetPhysicalMonitorsFromHMONITOR(IntPtr h, uint n, [Out] PM[] a);
  [DllImport("dxva2.dll")] static extern bool DestroyPhysicalMonitors(uint n, PM[] a);
  [DllImport("dxva2.dll")] static extern bool SetVCPFeature(IntPtr h, byte c, uint v);
  [DllImport("dxva2.dll")] static extern bool GetVCPFeatureAndVCPFeatureReply(IntPtr h, byte c, IntPtr t, out uint cur, out uint max);
  public class Mon { public IntPtr h; public string dev = ""; public string id = ""; public int x, y, w, hgt; public bool primary; }
  public static void Dpi() { try { SetProcessDPIAware(); } catch { } }
  public static List<Mon> All() {
    List<Mon> L = new List<Mon>();
    EnumProc f = delegate (IntPtr h, IntPtr dc, IntPtr r, IntPtr p) {
      MI i = new MI(); i.cb = Marshal.SizeOf(typeof(MI)); if (!GetMonitorInfo(h, ref i)) return true;
      Mon m = new Mon(); m.h = h; m.dev = i.dev; m.x = i.m.L; m.y = i.m.T; m.w = i.m.R - i.m.L; m.hgt = i.m.B - i.m.T; m.primary = (i.f & 1) == 1;
      DD d = new DD(); d.cb = Marshal.SizeOf(typeof(DD)); if (EnumDisplayDevices(i.dev, 0, ref d, 1)) m.id = d.id; if (String.IsNullOrEmpty(m.id)) m.id = i.dev;
      L.Add(m); return true; };
    EnumDisplayMonitors(IntPtr.Zero, IntPtr.Zero, f, IntPtr.Zero); GC.KeepAlive(f); return L;
  }
  // every real monitor behind this picture; true if one of them answered
  public static bool Set(IntPtr h, byte code, uint val) {
    uint n; if (!GetNumberOfPhysicalMonitorsFromHMONITOR(h, out n) || n == 0) return false; PM[] a = new PM[n]; if (!GetPhysicalMonitorsFromHMONITOR(h, n, a)) return false;
    bool ok = false; foreach (PM p in a) { if (SetVCPFeature(p.h, code, val)) ok = true; } DestroyPhysicalMonitors(n, a); return ok;
  }
  public static int Get(IntPtr h, byte code) {
    uint n; if (!GetNumberOfPhysicalMonitorsFromHMONITOR(h, out n) || n == 0) return -1; PM[] a = new PM[n]; if (!GetPhysicalMonitorsFromHMONITOR(h, n, a)) return -1;
    int v = -1; uint c, m; foreach (PM p in a) { if (GetVCPFeatureAndVCPFeatureReply(p.h, code, IntPtr.Zero, out c, out m)) { v = (int)c; break; } } DestroyPhysicalMonitors(n, a); return v;
  }
}
'@
[BbrMon]::Dpi()
function Find { [BbrMon]::All() | Where-Object { $_.id -eq $Id } | Select-Object -First 1 }
function Retry($f, $n) { for ($i = 0; $i -lt $n; $i++) { try { if (& $f) { return $true } } catch { } ; Start-Sleep -Milliseconds 400 }; return $false }
function Names {
  $h = @{}
  try { Get-WmiObject -Namespace root\wmi -Class WmiMonitorID | ForEach-Object { $n = -join ($_.UserFriendlyName | Where-Object { $_ -gt 0 } | ForEach-Object { [char]$_ }); $k = ($_.InstanceName -replace '_\d+$', '').ToUpper(); $h[$k] = $n } } catch { }
  return $h
}
function BringBack {
  if ($How -eq 'cover') { return $true }
  if ($How -eq 'dark') {
    $s = $script:saved; if (-not $s) { try { $s = Get-Content -LiteralPath $State -Raw | ConvertFrom-Json } catch { } }
    if (-not $s) { return $true }
    $a = Retry { $m = Find; $m -and [BbrMon]::Set($m.h, 0x12, [uint32]$s.contrast) } 25
    $b = Retry { $m = Find; $m -and [BbrMon]::Set($m.h, 0x10, [uint32]$s.brightness) } 25
    return ($a -and $b)
  }
  return (Retry { $m = Find; $m -and [BbrMon]::Set($m.h, 0xD6, 1) } 50)
}
# the app can move the end by writing a new time in the file (1 = now)
function Ended {
  if ($Stop -and (Test-Path -LiteralPath $Stop)) { try { $t = [long]((Get-Content -LiteralPath $Stop -Raw).Trim()); if ($t -gt 0) { $script:Until = [Math]::Min($t, $max) } } catch { } }
  return ((NowMs) -ge $script:Until)
}

if ($Action -eq 'list') {
  $n = Names; $L = @()
  foreach ($m in [BbrMon]::All()) {
    $p = $m.id -split '#'; $k = if ($p.Count -ge 3) { ('DISPLAY\' + $p[1] + '\' + $p[2]).ToUpper() } else { '' }
    $L += @{ id = $m.id; name = [string]$n[$k]; w = $m.w; h = $m.hgt; x = $m.x; y = $m.y; primary = $m.primary; ddc = ([BbrMon]::Get($m.h, 0x10) -ge 0) }
  }
  Say @{ ok = $true; list = @($L) }; exit 0
}
if ($Action -eq 'on') { $r = BringBack; if ($r -and $State) { Remove-Item -LiteralPath $State -Force -ErrorAction SilentlyContinue }; Say @{ ok = [bool]$r; at = 'back' }; exit 0 }

# ---- off
$max = (NowMs) + 3660000; if ($Until -gt $max) { $Until = $max }
$m = Find; if (-not $m) { Say @{ ok = $false; at = 'off'; error = 'That monitor is not connected to this PC right now' }; exit 0 }
$back = $true
try {
  if ($How -eq 'cover') {
    Add-Type -AssemblyName System.Windows.Forms; Add-Type -AssemblyName System.Drawing
    $f = New-Object System.Windows.Forms.Form; $f.FormBorderStyle = 'None'; $f.BackColor = [System.Drawing.Color]::Black; $f.StartPosition = 'Manual'; $f.ShowInTaskbar = $false; $f.TopMost = $true
    $f.Bounds = New-Object System.Drawing.Rectangle $m.x, $m.y, $m.w, $m.hgt; $f.Show(); Say @{ ok = $true; at = 'off' }
    while (-not (Ended)) { [System.Windows.Forms.Application]::DoEvents(); $f.TopMost = $true; Start-Sleep -Milliseconds 100 }
    $f.Close()
  } else {
    if ($How -eq 'dark') {
      if (-not (Test-Path -LiteralPath $State)) { $c = [BbrMon]::Get($m.h, 0x12); $b = [BbrMon]::Get($m.h, 0x10); if ($c -lt 0 -or $b -lt 0) { Say @{ ok = $false; at = 'off'; error = 'This monitor does not take orders from the PC. Try another way, or switch on DDC/CI in the monitor menu' }; exit 0 }; @{ contrast = $c; brightness = $b; id = $Id; how = 'dark' } | ConvertTo-Json -Compress | Set-Content -LiteralPath $State -Encoding ASCII }
      $script:saved = Get-Content -LiteralPath $State -Raw | ConvertFrom-Json
      $r1 = Retry { [BbrMon]::Set($m.h, 0x12, 0) } 4; $r2 = Retry { [BbrMon]::Set($m.h, 0x10, 0) } 4; $r = $r1 -or $r2
    } else { @{ id = $Id; how = 'off' } | ConvertTo-Json -Compress | Set-Content -LiteralPath $State -Encoding ASCII; $r = Retry { [BbrMon]::Set($m.h, 0xD6, 4) } 4 }
    if ($r) { Say @{ ok = $true; at = 'off' }; while (-not (Ended)) { Start-Sleep -Milliseconds 200 } }
    else { Say @{ ok = $false; at = 'off'; error = 'This monitor does not take orders from the PC. Try another way, or switch on DDC/CI in the monitor menu' } }
  }
} finally {
  $back = BringBack; if ($back -and $State) { Remove-Item -LiteralPath $State -Force -ErrorAction SilentlyContinue }
}
Say @{ ok = [bool]$back; at = 'back' }
