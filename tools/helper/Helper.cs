// BBR Monitor Helper: a small program for the GAMING PC. It asks the streaming PC (BBR Viewer Cards) "should the monitor be off?"
// and turns it off and on. It only ever calls out: nothing on the gaming PC listens for anyone.
// It ALWAYS brings the monitor back: when the time is up (its own clock), when the streaming PC goes quiet, when it's closed,
// and if it crashes (a second copy, "--guard", watches over it while the monitor is off).
// Build: tools/helper/build.sh (Linux) or the Windows workflow. Plain .NET Framework 4, which every Windows 10 and 11 PC has.
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.Linq;
using System.Net;
using System.Reflection;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading;
using System.Web.Script.Serialization;
using System.Windows.Forms;
[assembly: AssemblyTitle("BBR Monitor Helper")]
[assembly: AssemblyProduct("BBR Viewer Cards")]
[assembly: AssemblyCompany("bigbossrobinson")]
[assembly: AssemblyDescription("Turns the gaming monitor off and back on for Lights out")]
[assembly: AssemblyVersion("1.0.0.0")]
[assembly: AssemblyFileVersion("1.0.0.0")]

static class J {
  static JavaScriptSerializer S() { return new JavaScriptSerializer { MaxJsonLength = 1 << 20 }; }
  public static Dictionary<string, object> Parse(string s) { try { return S().DeserializeObject(s) as Dictionary<string, object>; } catch { return null; } }
  public static string Text(object o) { return S().Serialize(o); }
  public static string Str(Dictionary<string, object> d, string k) { object v; return d != null && d.TryGetValue(k, out v) && v != null ? Convert.ToString(v, System.Globalization.CultureInfo.InvariantCulture) : ""; }
  public static long Num(Dictionary<string, object> d, string k, long no) { double n; return double.TryParse(Str(d, k), System.Globalization.NumberStyles.Any, System.Globalization.CultureInfo.InvariantCulture, out n) ? (long)n : no; }
}

// ---------- the monitors ----------
class Mon { public IntPtr h; public string id = "", name = ""; public List<string> ids = new List<string>(); public int x, y, w, hgt; public bool primary; }
static class Screens {
  public static readonly string Fake = Environment.GetEnvironmentVariable("BBR_HELPER_FAKE");   // tests: a file that gets a line for each order
  [StructLayout(LayoutKind.Sequential)] struct RECT { public int L, T, R, B; }
  [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)] struct MI { public int cb; public RECT m; public RECT w; public uint f; [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 32)] public string dev; }
  [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)] struct DD { public int cb; [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 32)] public string name; [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 128)] public string str; public uint flags; [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 128)] public string id; [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 128)] public string key; }
  [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)] struct PM { public IntPtr h; [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 128)] public string d; }
  delegate bool EnumProc(IntPtr h, IntPtr dc, IntPtr r, IntPtr p);
  [DllImport("user32.dll")] static extern bool EnumDisplayMonitors(IntPtr dc, IntPtr clip, EnumProc f, IntPtr p);
  [DllImport("user32.dll", CharSet = CharSet.Unicode, EntryPoint = "GetMonitorInfoW")] static extern bool GetMonitorInfo(IntPtr h, ref MI i);
  [DllImport("user32.dll", CharSet = CharSet.Unicode, EntryPoint = "EnumDisplayDevicesW")] static extern bool EnumDisplayDevices(string d, uint i, ref DD o, uint f);
  [DllImport("user32.dll")] static extern bool SetProcessDPIAware();
  [DllImport("user32.dll")] static extern void mouse_event(uint f, int x, int y, uint d, UIntPtr e);
  [DllImport("user32.dll")] static extern bool SetWindowDisplayAffinity(IntPtr h, uint a);
  [DllImport("dxva2.dll")] static extern bool GetNumberOfPhysicalMonitorsFromHMONITOR(IntPtr h, out uint n);
  [DllImport("dxva2.dll", CharSet = CharSet.Unicode)] static extern bool GetPhysicalMonitorsFromHMONITOR(IntPtr h, uint n, [Out] PM[] a);
  [DllImport("dxva2.dll")] static extern bool DestroyPhysicalMonitors(uint n, PM[] a);
  [DllImport("dxva2.dll")] static extern bool SetVCPFeature(IntPtr h, byte c, uint v);
  [DllImport("dxva2.dll")] static extern bool GetVCPFeatureAndVCPFeatureReply(IntPtr h, byte c, IntPtr t, out uint cur, out uint max);

  static void Note(string s) { lock (typeof(Screens)) File.AppendAllText(Fake, s + "\n"); }
  public static void Dpi() { if (Fake == null) try { SetProcessDPIAware(); } catch { } }
  public static void Nudge() { if (Fake == null) try { mouse_event(1, 0, 0, 0, UIntPtr.Zero); } catch { } }
  public static void HideFromCapture(IntPtr h) { if (Fake == null) try { SetWindowDisplayAffinity(h, 0x11); } catch { } }   // Windows 10 2004 and later: OBS / NDI on this PC don't see the black window
  public static List<Mon> All() {
    var L = new List<Mon>();
    if (Fake != null) { L.Add(new Mon { h = new IntPtr(1), id = @"\\?\DISPLAY#FAKE1#1", ids = { @"\\?\DISPLAY#FAKE1#1" }, name = "FAKE GAMING 27", w = 320, hgt = 200, primary = true }); return L; }
    EnumProc f = delegate (IntPtr h, IntPtr dc, IntPtr r, IntPtr p) {
      var i = new MI(); i.cb = Marshal.SizeOf(typeof(MI)); if (!GetMonitorInfo(h, ref i)) return true;
      var m = new Mon { h = h, x = i.m.L, y = i.m.T, w = i.m.R - i.m.L, hgt = i.m.B - i.m.T, primary = (i.f & 1) == 1 };
      // a duplicated screen (monitor + capture card) is one picture with two devices behind it
      for (uint n = 0; n < 8; n++) { var d = new DD(); d.cb = Marshal.SizeOf(typeof(DD)); if (!EnumDisplayDevices(i.dev, n, ref d, 1)) break; if ((d.flags & 1) == 1 && !String.IsNullOrEmpty(d.id)) m.ids.Add(d.id); }
      if (m.ids.Count == 0) m.ids.Add(i.dev); m.id = m.ids[0]; L.Add(m); return true; };
    EnumDisplayMonitors(IntPtr.Zero, IntPtr.Zero, f, IntPtr.Zero); GC.KeepAlive(f); return L;
  }
  public static Mon Find(string id) { return All().FirstOrDefault(m => m.ids.Contains(id)); }
  static void Each(IntPtr h, Func<IntPtr, bool> f) {
    uint n; if (!GetNumberOfPhysicalMonitorsFromHMONITOR(h, out n) || n == 0) return; var a = new PM[n]; if (!GetPhysicalMonitorsFromHMONITOR(h, n, a)) return;
    try { foreach (var p in a) if (!f(p.h)) break; } finally { DestroyPhysicalMonitors(n, a); }
  }
  // every real monitor behind this picture; true if one of them answered
  public static bool Set(IntPtr h, byte code, uint val) {
    if (Fake != null) { Note("set " + code.ToString("X2") + " " + val); return Environment.GetEnvironmentVariable("BBR_HELPER_DEAF") == null; }
    bool ok = false; Each(h, p => { if (SetVCPFeature(p, code, val)) ok = true; return true; }); return ok;
  }
  public static int Get(IntPtr h, byte code) {
    if (Fake != null) return Environment.GetEnvironmentVariable("BBR_HELPER_DEAF") == null ? (code == 0x10 ? 70 : 50) : -1;
    int v = -1; Each(h, p => { uint c, m; if (!GetVCPFeatureAndVCPFeatureReply(p, code, IntPtr.Zero, out c, out m)) return true; v = (int)c; return false; }); return v;
  }
  public static bool Retry(int n, Func<bool> f) { for (int i = 0; i < n; i++) { try { if (f()) return true; } catch { } if (i == 5) Nudge(); Thread.Sleep(400); } return false; }
  static Dictionary<string, string> Names() {
    var h = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase); if (Fake != null) return h;
    try { using (var s = new System.Management.ManagementObjectSearcher(@"root\wmi", "SELECT * FROM WmiMonitorID")) foreach (System.Management.ManagementObject o in s.Get()) {
      var u = o["UserFriendlyName"] as ushort[]; if (u == null) continue; var k = Convert.ToString(o["InstanceName"]); int c = k.LastIndexOf('_'); if (c > 0) k = k.Substring(0, c); h[k] = new string(u.Where(x => x > 0).Select(x => (char)x).ToArray()).Trim(); } } catch { }
    return h;
  }
  public static object[] List() {
    var names = Names(); return All().Select(m => {
      var n = m.ids.Select(id => { var p = id.Split('#'); string v = ""; if (p.Length >= 3) names.TryGetValue(@"DISPLAY\" + p[1] + @"\" + p[2], out v); return v; }).Where(v => !String.IsNullOrEmpty(v)).Distinct().ToArray();
      return (object)new Dictionary<string, object> { { "id", m.id }, { "name", n.Length > 0 ? String.Join(" + ", n) : m.name }, { "w", m.w }, { "h", m.hgt }, { "x", m.x }, { "y", m.y }, { "primary", m.primary }, { "ddc", Get(m.h, 0x10) >= 0 } }; }).ToArray();
  }
}

// ---------- what's off right now, on disk, so that another copy can put it right ----------
class Off {
  public static string F { get { return Path.Combine(Conf.Dir, "off.json"); } }
  public string id, how; public int contrast = -1, brightness = -1; public long until;
  public static long Now() { return (long)(DateTime.UtcNow - new DateTime(1970, 1, 1, 0, 0, 0, DateTimeKind.Utc)).TotalMilliseconds; }
  public void Save() { Conf.Write(F, J.Text(new Dictionary<string, object> { { "id", id }, { "how", how }, { "contrast", contrast }, { "brightness", brightness }, { "until", until } })); }
  public static Off Load() { try { var d = J.Parse(File.ReadAllText(F)); if (d == null) return null; return new Off { id = J.Str(d, "id"), how = J.Str(d, "how"), contrast = (int)J.Num(d, "contrast", -1), brightness = (int)J.Num(d, "brightness", -1), until = J.Num(d, "until", 0) }; } catch { return null; } }
  public static void Clear() { try { File.Delete(F); } catch { } }
  public bool Back(int tries = 50) {
    if (how == "cover") return true;
    if (how == "dark") {
      bool a = contrast < 0 || Screens.Retry(Math.Min(25, tries), () => { var m = Screens.Find(id); return m != null && Screens.Set(m.h, 0x12, (uint)contrast); });
      bool b = brightness < 0 || Screens.Retry(Math.Min(25, tries), () => { var m = Screens.Find(id); return m != null && Screens.Set(m.h, 0x10, (uint)brightness); }); return a && b;
    }
    return Screens.Retry(tries, () => { var m = Screens.Find(id); return m != null && Screens.Set(m.h, 0xD6, 1); });
  }
}

// ---------- settings ----------
static class Conf {
  public static readonly string Dir = Environment.GetEnvironmentVariable("BBR_HELPER_HOME") ?? Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ApplicationData), "BBR Monitor Helper");
  public static string Key = "", Tail = ""; public static int Port = 3002; public static List<string> Hosts = new List<string>(); public static bool Fresh;
  static string F { get { return Path.Combine(Dir, "settings.json"); } }
  public static void Write(string f, string s) { Directory.CreateDirectory(Dir); var t = f + "." + Process.GetCurrentProcess().Id + ".tmp"; File.WriteAllText(t, s); if (File.Exists(f)) File.Delete(f); File.Move(t, f); }
  public static void Load() {
    Dictionary<string, object> d = null; try { d = J.Parse(File.ReadAllText(F)); } catch { }
    Fresh = d == null; if (d != null) { Take(d); Tail = J.Str(d, "tail"); }
    // the file the streaming PC hands out has its address and key on the end, so there's nothing to type
    var t = ReadTail(); if (t != null && t != Tail) { var x = J.Parse(Encoding.UTF8.GetString(Convert.FromBase64String(t))); if (x != null && J.Str(x, "key") != "") { Take(x); Tail = t; Fresh = true; Save(); } }
  }
  public static void Take(Dictionary<string, object> d) {
    Key = J.Str(d, "key"); Port = (int)J.Num(d, "port", 3002); object h; Hosts = d.TryGetValue("hosts", out h) && h is object[] ? ((object[])h).Select(x => Convert.ToString(x)).Where(x => x != "").ToList() : new List<string>();
  }
  public static void Save() { try { Write(F, J.Text(new Dictionary<string, object> { { "key", Key }, { "port", Port }, { "hosts", Hosts.ToArray() }, { "tail", Tail } })); } catch { } }
  static string ReadTail() {
    try { using (var s = new FileStream(Application.ExecutablePath, FileMode.Open, FileAccess.Read, FileShare.ReadWrite)) { int n = (int)Math.Min(8192, s.Length); s.Seek(-n, SeekOrigin.End); var b = new byte[n]; int g = 0, r; while (g < n && (r = s.Read(b, g, n - g)) > 0) g += r;
      var t = Encoding.ASCII.GetString(b); int i = t.LastIndexOf("\nBBR" + "PAIR:"), e = t.LastIndexOf(":BBR" + "END"); return i >= 0 && e > i ? t.Substring(i + 9, e - i - 9) : null; } } catch { return null; }
  }
  const string Run = @"Software\Microsoft\Windows\CurrentVersion\Run", RunName = "BBR Monitor Helper";
  public static bool Auto {
    get { try { using (var k = Microsoft.Win32.Registry.CurrentUser.OpenSubKey(Run)) return k != null && k.GetValue(RunName) != null; } catch { return false; } }
    set { try { using (var k = Microsoft.Win32.Registry.CurrentUser.CreateSubKey(Run)) { if (value) k.SetValue(RunName, "\"" + Application.ExecutablePath + "\" --tray"); else k.DeleteValue(RunName, false); } } catch { } }
  }
}

// ---------- the link to the streaming PC, and the work ----------
class Want { public long job; public string id, how; public long left; public Stopwatch at = Stopwatch.StartNew(); public bool Live { get { return at.ElapsedMilliseconds < left; } } public long Left { get { return Math.Max(0, left - at.ElapsedMilliseconds); } } }
class Engine {
  public const int QUIET = 8000;   // nothing heard for this long = bring it back
  readonly object L = new object(); readonly Form ui; readonly string me = Guid.NewGuid().ToString("N");
  Want want; Off cur; long job, bad = -1, skip = -1, backN = -1; Form black; object[] mons; string rev = ""; string host;
  readonly Stopwatch heard = new Stopwatch(); public volatile bool Stop; public volatile string Is = "on", Err = "", Net = ""; volatile bool dirty, localBack; Thread work;
  public Engine(Form f) { ui = f; }
  public bool Up { get { lock (L) return heard.IsRunning && heard.ElapsedMilliseconds < QUIET; } }
  public string Host { get { return host ?? ""; } }
  public void Start() { work = Go(Work); Go(Poll); }
  static Thread Go(ThreadStart f) { var t = new Thread(f) { IsBackground = true }; t.Start(); return t; }
  public void BringBack() { lock (L) { skip = want != null ? want.job : job; localBack = true; } }
  public void Forget() { lock (L) { host = null; rev = ""; heard.Reset(); Net = ""; } }

  public static string Http(string h, int port, string path, string body, int ms) {
    var q = (HttpWebRequest)WebRequest.Create("http://" + h + ":" + port + path); q.Proxy = null; q.Method = "POST"; q.ContentType = "application/json"; q.Timeout = ms; q.ReadWriteTimeout = ms; q.KeepAlive = true; q.AllowAutoRedirect = false; q.ServicePoint.Expect100Continue = false; q.ServicePoint.ConnectionLimit = 6;
    q.Headers["X-BBR-Key"] = Conf.Key; var b = Encoding.UTF8.GetBytes(body); using (var s = q.GetRequestStream()) s.Write(b, 0, b.Length);
    using (var r = (HttpWebResponse)q.GetResponse()) using (var t = new StreamReader(r.GetResponseStream(), Encoding.UTF8)) return t.ReadToEnd();
  }
  bool Ask(string h, bool now) {
    Dictionary<string, object> m; lock (L) { m = new Dictionary<string, object> { { "v", 1 }, { "me", me }, { "pc", Environment.MachineName }, { "is", Is }, { "err", Err }, { "job", job }, { "skip", skip }, { "rev", rev }, { "now", now } }; if (mons != null) m["mons"] = mons; }
    var r = J.Parse(Http(h, Conf.Port, "/poll", J.Text(m), 7000)); if (r == null) throw new Exception("Strange answer");
    lock (L) {
      host = h; heard.Reset(); heard.Start(); Net = ""; if (now) return true; rev = J.Str(r, "rev"); object w; var d = r.TryGetValue("want", out w) ? w as Dictionary<string, object> : null;
      want = d == null ? null : new Want { job = J.Num(d, "job", 0), id = J.Str(d, "id"), how = J.Str(d, "how"), left = Math.Min(3600000, J.Num(d, "left", 0)) };
      long n = J.Num(r, "back", 0); if (backN >= 0 && n != backN) { localBack = true; var o = r.TryGetValue("mon", out w) ? w as Dictionary<string, object> : null; if (o != null && J.Str(o, "id") != "") last = new Want { id = J.Str(o, "id"), how = J.Str(o, "how") }; } backN = n;
      if (J.Str(r, "list") == "True") mons = null;
    }
    return true;
  }
  void Poll() {
    while (!Stop) {
      if (Conf.Key == "" || Conf.Hosts.Count == 0) { Thread.Sleep(300); continue; }
      if (mons == null) try { mons = Screens.List(); } catch (Exception e) { mons = new object[0]; Say(Is, "Couldn't read the monitors: " + e.Message); }
      var L2 = new List<string>(); if (host != null) L2.Add(host); L2.AddRange(Conf.Hosts.ToArray().Where(x => x != host)); bool ok = false;
      foreach (var h in L2) { if (Stop) return; try { ok = Ask(h, false); break; } catch (WebException e) { var r = e.Response as HttpWebResponse; if (r != null && r.StatusCode == HttpStatusCode.Forbidden) { Net = "key"; break; } } catch { } }
      if (!ok) Thread.Sleep(1000);
    }
  }
  void Tell() { if (dirty && host != null) { dirty = false; var h = host; ThreadPool.QueueUserWorkItem(x => { try { Ask(h, true); } catch { } }); } }
  void Say(string s, string e) { Is = s; Err = e ?? ""; dirty = true; Tell(); }

  void Work() {
    var old = Off.Load(); if (old != null) { if (old.Back()) Off.Clear(); else Say("stuck", "Couldn't bring the monitor back. Use its power button."); }
    while (!Stop) {
      Want w; bool lb; lock (L) { w = want; lb = localBack; localBack = false; }
      bool on = w != null && w.Live && Up && w.job != skip && w.job != bad;
      try {
        if (cur != null && (!on || w.job != job || lb)) TurnOn();
        else if (lb) { bool left = Off.Load() != null; var m = Any(); if (m != null && m.Back(left ? 50 : 3)) { Off.Clear(); Say("on", ""); } }
        else if (cur == null && on) TurnOff(w);
        else if (cur != null) { long u = Off.Now() + w.Left; if (Math.Abs(u - cur.until) > 1500) { cur.until = u; cur.Save(); } }
      } catch (Exception e) { Say(Is, e.Message); if (on) bad = w.job; if (cur != null) TurnOn(); }
      Thread.Sleep(100);
    }
    if (cur != null) TurnOn();
  }
  // "bring it back" when we don't think it's off: try anyway
  Off Any() { var o = Off.Load(); if (o != null) return o; Want w; lock (L) w = last; return w == null || w.how != "off" ? null : new Off { id = w.id, how = "off" }; }
  Want last;
  const string DEAF = "This monitor doesn't take orders from the PC. Switch on DDC/CI in the monitor's own menu, or try another way";
  void TurnOff(Want w) {
    job = w.job; lock (L) last = w; var m = Screens.Find(w.id); if (m == null) { bad = w.job; Say("on", "That monitor isn't connected to the gaming PC right now"); return; }
    var o = new Off { id = w.id, how = w.how, until = Off.Now() + w.Left };
    if (w.how == "cover") { ui.Invoke((Action)(() => Cover(m))); cur = o; Say("off", ""); return; }
    if (w.how == "dark") { var was = Off.Load(); if (was != null && was.how == "dark" && was.id == w.id) { o.contrast = was.contrast; o.brightness = was.brightness; } else { o.contrast = Screens.Get(m.h, 0x12); o.brightness = Screens.Get(m.h, 0x10); } if (o.brightness < 0 && o.contrast < 0) { bad = w.job; Say("on", DEAF); return; } }
    o.Save(); cur = o; Guard();
    bool ok = w.how == "dark" ? Screens.Retry(4, () => o.contrast < 0 || Screens.Set(m.h, 0x12, 0)) & Screens.Retry(4, () => o.brightness < 0 || Screens.Set(m.h, 0x10, 0)) : Screens.Retry(4, () => Screens.Set(m.h, 0xD6, 4));
    if (ok) { Say("off", ""); return; }
    bad = w.job; cur = null; o.Back1(); Off.Clear(); Say("on", DEAF);
  }
  void TurnOn() {
    var o = cur; if (o.how == "cover") { try { ui.Invoke((Action)(() => { if (black != null) { black.Close(); black.Dispose(); black = null; } })); } catch { } cur = null; Say("on", ""); return; }
    bool ok = o.Back(); cur = null; if (ok) { Off.Clear(); Say("on", ""); } else Say("stuck", "The monitor didn't come back by itself. Use its own power button.");
  }
  void Cover(Mon m) {
    black = new Form { FormBorderStyle = FormBorderStyle.None, BackColor = Color.Black, StartPosition = FormStartPosition.Manual, ShowInTaskbar = false, TopMost = true, Bounds = new Rectangle(m.x, m.y, m.w, m.hgt) };
    black.Show(); black.Bounds = new Rectangle(m.x, m.y, m.w, m.hgt); Screens.HideFromCapture(black.Handle);
  }
  public void Top() { if (black != null) { black.TopMost = false; black.TopMost = true; } }
  static void Guard() { try { Process.Start(new ProcessStartInfo(Application.ExecutablePath, "--guard " + Process.GetCurrentProcess().Id) { UseShellExecute = false, CreateNoWindow = true }); } catch { } }
  // closing: put it back first
  public void End() { Stop = true; if (work != null) work.Join(22000); }
}
static class More { public static void Back1(this Off o) { try { var m = Screens.Find(o.id); if (m == null) return; if (o.how == "off") Screens.Set(m.h, 0xD6, 1); else { if (o.contrast >= 0) Screens.Set(m.h, 0x12, (uint)o.contrast); if (o.brightness >= 0) Screens.Set(m.h, 0x10, (uint)o.brightness); } } catch { } } }

// ---------- the window ----------
class Win : Form {
  [DllImport("user32.dll")] static extern bool RegisterHotKey(IntPtr h, int id, uint mod, uint vk);
  readonly Engine E; readonly NotifyIcon tray = new NotifyIcon(); readonly Label big = new Label(), sub = new Label(), tip = new Label(); readonly TextBox addr = new TextBox(), code = new TextBox(); readonly Panel pair = new Panel(); readonly Button back = new Button(), link = new Button(); readonly CheckBox auto = new CheckBox(); readonly System.Windows.Forms.Timer t = new System.Windows.Forms.Timer();
  bool quit, hide, told; static readonly Color Bg = Color.FromArgb(11, 15, 20), Fg = Color.FromArgb(232, 238, 245), Dim = Color.FromArgb(154, 168, 184), Gold = Color.FromArgb(255, 176, 32), Green = Color.FromArgb(61, 255, 154), Red = Color.FromArgb(255, 107, 125);
  public Win(bool toTray) {
    hide = toTray; Text = "BBR Monitor Helper"; AutoScaleMode = AutoScaleMode.Dpi; AutoScaleDimensions = new SizeF(96, 96); ClientSize = new Size(440, 330); FormBorderStyle = FormBorderStyle.FixedSingle; MaximizeBox = false; StartPosition = FormStartPosition.CenterScreen; BackColor = Bg; ForeColor = Fg; Font = new Font("Segoe UI", 10);
    try { Icon = Icon.ExtractAssociatedIcon(Application.ExecutablePath); } catch { Icon = SystemIcons.Application; }
    Put(big, 20, 16, 400, 34); big.Font = new Font("Segoe UI", 16, FontStyle.Bold); Put(sub, 20, 54, 400, 66); sub.ForeColor = Dim;
    Put(pair, 20, 122, 400, 76); var a = new Label { Text = "Streaming PC address" }; var c = new Label { Text = "Code" }; pair.Controls.AddRange(new Control[] { a, c, addr, code, link }); a.SetBounds(0, 0, 180, 22); c.SetBounds(190, 0, 80, 22); addr.SetBounds(0, 26, 180, 28); code.SetBounds(190, 26, 90, 28); link.SetBounds(292, 24, 108, 32); link.Text = "Connect"; Skin(link); link.Click += (s, e) => Pair();
    Put(back, 20, 206, 400, 40); back.Text = "Bring my monitor back now"; Skin(back); back.Click += (s, e) => E.BringBack();
    Put(auto, 20, 254, 400, 24); auto.Text = "Start with Windows (keep this file where it is)"; if (Conf.Fresh) Conf.Auto = true; else if (Conf.Auto) Conf.Auto = true; auto.Checked = Conf.Auto; auto.CheckedChanged += (s, e) => { Conf.Auto = auto.Checked; };
    Put(tip, 20, 282, 400, 40); tip.ForeColor = Dim; tip.Font = new Font("Segoe UI", 9); tip.Text = "Ctrl + Alt + B brings the monitor back too. Closing this window leaves the helper running by the clock.";
    tray.Icon = Icon; tray.Text = "BBR Monitor Helper"; tray.Visible = true; tray.DoubleClick += (s, e) => Open(); var m = new ContextMenuStrip(); m.Items.Add("Open", null, (s, e) => Open()); m.Items.Add("Bring my monitor back now", null, (s, e) => E.BringBack()); m.Items.Add("Quit", null, (s, e) => { quit = true; Close(); }); tray.ContextMenuStrip = m;
    addr.Text = Conf.Hosts.FirstOrDefault() ?? ""; var hnd = Handle; GC.KeepAlive(hnd); if (Screens.Fake == null) try { RegisterHotKey(Handle, 1, 0x4003, 0x42); } catch { }
    E = new Engine(this); E.Start(); t.Interval = 300; t.Tick += (s, e) => Draw(); t.Start(); Draw();
  }
  void Put(Control c, int x, int y, int w, int h) { c.SetBounds(x, y, w, h); Controls.Add(c); }
  void Skin(Button b) { b.FlatStyle = FlatStyle.Flat; b.BackColor = Color.FromArgb(28, 36, 46); b.ForeColor = Fg; b.FlatAppearance.BorderColor = Gold; }
  void Open() { hide = false; Show(); WindowState = FormWindowState.Normal; Activate(); }
  string msg = "";
  void Draw() {
    bool paired = Conf.Key != "", up = paired && E.Up; E.Top(); string a, b; Color c = Gold;
    if (!paired) { a = "Not connected yet"; b = "On the streaming PC, open Game night > Timed power-ups in BBR Viewer Cards. Type the address and code it shows."; }
    else if (E.Net == "key") { a = "Needs connecting again"; b = "The streaming PC doesn't know this helper any more. Type the address and the new code it shows."; c = Red; }
    else if (!up) { a = "Looking for the streaming PC"; b = "Check BBR Viewer Cards is open there and both PCs are on the same network. If Windows asked about the firewall on the streaming PC, it needs Allow."; }
    else if (E.Is == "off") { a = "Monitor is off"; b = "It comes back by itself when the time is up."; }
    else { a = "Connected"; b = "Ready for Lights out. Choose the monitor and test it from the streaming PC."; c = Green; }
    if (msg != "") b = msg; else if (E.Err != "") { b = E.Err; c = Red; }
    if (big.Text != a) { big.Text = a; tray.Text = "BBR Monitor Helper: " + a; } if (sub.Text != b) sub.Text = b; big.ForeColor = c; pair.Visible = !up;
  }
  void Pair() {
    var h = addr.Text.Trim(); int port = Conf.Port; h = h.Replace("http://", "").Trim('/'); int i = h.LastIndexOf(':'); if (i > 0) { int.TryParse(h.Substring(i + 1), out port); h = h.Substring(0, i); } var k = new string(code.Text.Where(Char.IsDigit).ToArray());
    if (h == "" || k.Length != 6 || port < 1 || port > 65535) { msg = "Type the address and the 6 numbers from the streaming PC."; Draw(); return; }
    link.Enabled = false; msg = "Connecting..."; Draw();
    ThreadPool.QueueUserWorkItem(x => { string m = ""; try { var r = J.Parse(Engine.Http(h, port, "/pair", J.Text(new Dictionary<string, object> { { "code", k } }), 6000)); if (r == null || J.Str(r, "key") == "") m = J.Str(r, "error") != "" ? J.Str(r, "error") : "That didn't work. Try again."; else { Conf.Take(r); if (!Conf.Hosts.Contains(h)) Conf.Hosts.Insert(0, h); Conf.Port = port; Conf.Save(); E.Forget(); } } catch { m = "Can't reach " + h + ". Check the address, and that the streaming PC's firewall allows BBR Viewer Cards."; }
      try { BeginInvoke((Action)(() => { msg = m; link.Enabled = true; if (m == "") code.Text = ""; Draw(); })); } catch { } });
  }
  protected override void SetVisibleCore(bool v) { base.SetVisibleCore(v && !hide); }
  protected override void WndProc(ref Message m) { if (m.Msg == 0x312 && E != null) E.BringBack(); else if (m.Msg == Program.ShowMsg && Program.ShowMsg != 0) Open(); base.WndProc(ref m); }
  protected override void OnFormClosing(FormClosingEventArgs e) {
    if (e.CloseReason == CloseReason.UserClosing && !quit) { e.Cancel = true; Hide(); if (!told) { told = true; tray.ShowBalloonTip(4000, "Still running", "The helper is down here by the clock. Right-click it to quit.", ToolTipIcon.Info); } return; }
    t.Stop(); var th = new Thread(() => E.End()); th.Start(); while (th.IsAlive) { Application.DoEvents(); Thread.Sleep(20); } tray.Visible = false; base.OnFormClosing(e);
  }
}

static class Program {
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int RegisterWindowMessage(string s);
  [DllImport("user32.dll")] static extern bool PostMessage(IntPtr h, int m, IntPtr w, IntPtr l);
  public static int ShowMsg;
  [STAThread] static int Main(string[] a) {
    Screens.Dpi();
    if (a.Length > 0 && a[0] == "--list") { var s = J.Text(Screens.List()); if (a.Length > 1) File.WriteAllText(a[1], s); else Console.WriteLine(s); return 0; }
    if (a.Length > 1 && a[0] == "--guard") return Guard(int.Parse(a[1]));
    if (Screens.Fake == null) try { ShowMsg = RegisterWindowMessage("BBR_MONITOR_HELPER_SHOW"); } catch { }
    bool first; using (var mx = new Mutex(true, "BBRMonitorHelper" + (Environment.GetEnvironmentVariable("BBR_HELPER_HOME") == null ? "" : "T" + Process.GetCurrentProcess().Id), out first)) {
      if (!first) { if (ShowMsg != 0) PostMessage(new IntPtr(0xffff), ShowMsg, IntPtr.Zero, IntPtr.Zero); return 0; }
      Conf.Load(); Application.EnableVisualStyles(); Application.SetCompatibleTextRenderingDefault(false);
      using (var w = new Win(a.Contains("--tray") && Conf.Key != "")) Application.Run(w);
    }
    return 0;
  }
  // waits beside the helper while the monitor is off. If the helper dies or hangs, this puts the monitor back.
  static int Guard(int pid) {
    Process p = null; try { p = Process.GetProcessById(pid); } catch { }
    for (;;) {
      var o = Off.Load(); if (o == null) { Thread.Sleep(300); o = Off.Load(); if (o == null) return 0; }   // all done (read twice: it may be mid-write)
      bool dead = true; try { dead = p == null || p.HasExited; } catch { }
      if (dead || Off.Now() > o.until + 30000) { if (o.Back()) Off.Clear(); return 0; }
      Thread.Sleep(300);
    }
  }
}
