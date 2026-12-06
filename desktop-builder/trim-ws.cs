using System;
using System.Reflection;
using System.Runtime.InteropServices;
using System.Text;
using Microsoft.Win32;

[assembly: AssemblyTitle("Aureel System Helper")]
[assembly: AssemblyProduct("Aureel")]
[assembly: AssemblyCompany("Aureel")]
[assembly: AssemblyVersion("1.2.0.0")]
[assembly: AssemblyFileVersion("1.2.0.0")]

internal static class TrimWs {
  [StructLayout(LayoutKind.Sequential)]
  private struct RECT {
    public int Left;
    public int Top;
    public int Right;
    public int Bottom;
  }

  [StructLayout(LayoutKind.Sequential)]
  private struct MONITORINFO {
    public int cbSize;
    public RECT rcMonitor;
    public RECT rcWork;
    public uint dwFlags;
  }

  [DllImport("kernel32.dll", SetLastError = true)]
  private static extern IntPtr OpenProcess(uint access, bool inherit, int pid);

  [DllImport("kernel32.dll", SetLastError = true)]
  private static extern bool SetProcessWorkingSetSize(IntPtr hProcess, IntPtr minSize, IntPtr maxSize);

  [DllImport("kernel32.dll", SetLastError = true)]
  private static extern bool CloseHandle(IntPtr hObject);

  [DllImport("user32.dll")]
  private static extern IntPtr GetForegroundWindow();

  [DllImport("user32.dll")]
  private static extern bool IsWindowVisible(IntPtr hWnd);

  [DllImport("user32.dll")]
  private static extern bool IsIconic(IntPtr hWnd);

  [DllImport("user32.dll")]
  private static extern bool GetWindowRect(IntPtr hWnd, out RECT rect);

  [DllImport("user32.dll")]
  private static extern uint GetWindowThreadProcessId(IntPtr hWnd, out uint lpdwProcessId);

  [DllImport("user32.dll", CharSet = CharSet.Unicode)]
  private static extern int GetClassName(IntPtr hWnd, StringBuilder lpClassName, int nMaxCount);

  [DllImport("user32.dll")]
  private static extern IntPtr MonitorFromWindow(IntPtr hwnd, uint dwFlags);

  [DllImport("user32.dll")]
  private static extern bool GetMonitorInfo(IntPtr hMonitor, ref MONITORINFO lpmi);

  [DllImport("shell32.dll")]
  private static extern int SHQueryUserNotificationState(out int pquns);

  private const uint PROCESS_SET_QUOTA = 0x0100;
  private const uint PROCESS_QUERY_LIMITED_INFORMATION = 0x1000;
  private const uint MONITOR_DEFAULTTONEAREST = 2;

  private static bool IsDesktopShellClass(string cls) {
    return cls == "Progman" ||
      cls == "WorkerW" ||
      cls == "Shell_TrayWnd" ||
      cls == "Shell_SecondaryTrayWnd" ||
      cls == "NotifyIconOverflowWindow" ||
      cls == "TaskListThumbnailWnd" ||
      cls == "Windows.UI.Core.CoreWindow";
  }

  private static int CheckOtherFullscreen(string hwndArg, string pidArg) {
    ulong hwndVal;
    if (!ulong.TryParse(hwndArg, out hwndVal) || hwndVal == 0) return 0;
    uint ourPid = 0;
    if (!string.IsNullOrEmpty(pidArg)) uint.TryParse(pidArg, out ourPid);

    IntPtr ourHwnd = new IntPtr(unchecked((long)hwndVal));
    if (!IsWindowVisible(ourHwnd) || IsIconic(ourHwnd)) return 1;

    IntPtr fg = GetForegroundWindow();
    if (fg == IntPtr.Zero || fg == ourHwnd) return 0;

    uint fgPid = 0;
    GetWindowThreadProcessId(fg, out fgPid);
    if (ourPid > 0 && fgPid == ourPid) return 0;

    StringBuilder clsBuf = new StringBuilder(64);
    GetClassName(fg, clsBuf, clsBuf.Capacity);
    if (IsDesktopShellClass(clsBuf.ToString())) return 0;

    IntPtr ourMon = MonitorFromWindow(ourHwnd, MONITOR_DEFAULTTONEAREST);
    IntPtr fgMon = MonitorFromWindow(fg, MONITOR_DEFAULTTONEAREST);
    if (ourMon == IntPtr.Zero || ourMon != fgMon) return 0;

    // 1. 系统级全屏检测（D3D 独占全屏游戏 / 全屏播放器 / 演示模式）
    int quns = 0;
    if (SHQueryUserNotificationState(out quns) == 0) {
      if (quns == 2 || quns == 3 || quns == 4) {
        return 1;
      }
    }

    // 2. 无边框全屏检测（如浏览器 F11 / 全屏视频 / 无边框全屏游戏，覆盖整块显示器含任务栏；普通最大化或窗口遮挡不触发）
    if (!IsWindowVisible(fg) || IsIconic(fg)) return 0;
    RECT fgR;
    MONITORINFO mi = new MONITORINFO();
    mi.cbSize = Marshal.SizeOf(typeof(MONITORINFO));
    if (!GetWindowRect(fg, out fgR) || !GetMonitorInfo(fgMon, ref mi)) return 0;
    RECT mon = mi.rcMonitor;
    if (fgR.Left <= mon.Left + 2 &&
        fgR.Top <= mon.Top + 2 &&
        fgR.Right >= mon.Right - 2 &&
        fgR.Bottom >= mon.Bottom - 2) {
      return 1;
    }
    return 0;
  }

  private static int RegisterAumid(string aumid, string displayName, string iconPath) {
    if (string.IsNullOrEmpty(aumid)) return 1;
    try {
      string keyPath = @"HKEY_CURRENT_USER\Software\Classes\AppUserModelId\" + aumid;
      Registry.SetValue(keyPath, "DisplayName", string.IsNullOrEmpty(displayName) ? "Aureel" : displayName, RegistryValueKind.String);
      if (!string.IsNullOrEmpty(iconPath)) {
        Registry.SetValue(keyPath, "IconUri", iconPath, RegistryValueKind.String);
        Registry.SetValue(keyPath, "IconBackgroundColor", "0", RegistryValueKind.String);
      }
      return 0;
    } catch {
      return 1;
    }
  }

  private static int Main(string[] args) {
    if (args.Length >= 2 && args[0] == "--check-occluded") {
      return CheckOtherFullscreen(args[1], args.Length >= 3 ? args[2] : "");
    }
    if (args.Length >= 3 && args[0] == "--register-aumid") {
      return RegisterAumid(args[1], args[2], args.Length >= 4 ? args[3] : "");
    }
    foreach (string raw in args) {
      int pid;
      if (!int.TryParse(raw, out pid) || pid <= 0) continue;
      IntPtr h = OpenProcess(PROCESS_SET_QUOTA | PROCESS_QUERY_LIMITED_INFORMATION, false, pid);
      if (h == IntPtr.Zero) continue;
      try {
        SetProcessWorkingSetSize(h, (IntPtr)(-1), (IntPtr)(-1));
      } finally {
        CloseHandle(h);
      }
    }
    return 0;
  }
}
