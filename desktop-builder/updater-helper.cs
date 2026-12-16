using System;
using System.Collections.Generic;
using System.ComponentModel;
using System.Diagnostics;
using System.IO;
using System.IO.Compression;
using System.Reflection;
using System.Text;
using System.Threading;
using System.Threading.Tasks;
using System.Windows;
using System.Windows.Controls;
using System.Windows.Input;
using System.Windows.Media;
using System.Windows.Media.Effects;
using System.Windows.Shapes;
using Microsoft.Win32;

[assembly: AssemblyTitle("Aureel Updater")]
[assembly: AssemblyProduct("Aureel")]
[assembly: AssemblyCompany("Aureel")]
[assembly: AssemblyVersion("__APP_VERSION_ASM__")]
[assembly: AssemblyFileVersion("__APP_VERSION_ASM__")]

namespace AureelUpdater {
  internal static class BuildMeta {
    public const string Version = "__APP_VERSION__";
  }

  internal sealed class PatchOptions {
    public string PatchZipPath = "";
    public string InstallDir = "";
    public string TargetVersion = "";
    public int ParentPid = 0;
    public bool AutoLaunch = true;
    public bool Silent = false;
    public bool UpdateRegistry = true;
    public bool SimulateSwapFailure = false;
    public List<string> PreserveDirs = new List<string> { "bundled-mods", "web/fonts" };
  }

  internal sealed class ThemePalette {
    public readonly bool IsLight;
    public readonly SolidColorBrush CardBg;
    public readonly SolidColorBrush CardBorder;
    public readonly SolidColorBrush SurfaceBg;
    public readonly SolidColorBrush SurfaceBorder;
    public readonly SolidColorBrush InkPrimary;
    public readonly SolidColorBrush InkSecondary;
    public readonly SolidColorBrush TrackBg;
    public readonly SolidColorBrush TrackFill;
    public readonly SolidColorBrush PrimaryBtnBg;
    public readonly SolidColorBrush PrimaryBtnHover;
    public readonly SolidColorBrush PrimaryBtnFg;

    private static SolidColorBrush B(byte a, byte r, byte g, byte b) {
      var br = new SolidColorBrush(Color.FromArgb(a, r, g, b));
      br.Freeze();
      return br;
    }

    public static bool DetectLightTheme() {
      try {
        using (var key = Registry.CurrentUser.OpenSubKey(@"Software\Microsoft\Windows\CurrentVersion\Themes\Personalize")) {
          if (key != null) {
            object val = key.GetValue("AppsUseLightTheme");
            if (val is int) return ((int)val) == 1;
          }
        }
      } catch {}
      return false;
    }

    public ThemePalette(bool isLight) {
      IsLight = isLight;
      if (isLight) {
        CardBg          = B(255, 255, 255, 255);
        CardBorder      = B(28,  0,   0,   0);
        SurfaceBg       = B(255, 244, 245, 247);
        SurfaceBorder   = B(20,  0,   0,   0);
        InkPrimary      = B(255, 17,  18,  20);
        InkSecondary    = B(255, 100, 104, 114);
        TrackBg         = B(255, 229, 231, 235);
        TrackFill       = B(255, 17,  18,  20);
        PrimaryBtnBg    = B(255, 17,  18,  20);
        PrimaryBtnHover = B(255, 38,  40,  46);
        PrimaryBtnFg    = B(255, 255, 255, 255);
      } else {
        CardBg          = B(255, 22,  23,  27);
        CardBorder      = B(30,  255, 255, 255);
        SurfaceBg       = B(255, 31,  32,  37);
        SurfaceBorder   = B(20,  255, 255, 255);
        InkPrimary      = B(255, 244, 245, 247);
        InkSecondary    = B(255, 148, 152, 162);
        TrackBg         = B(255, 44,  46,  54);
        TrackFill       = B(255, 244, 245, 247);
        PrimaryBtnBg    = B(255, 244, 245, 247);
        PrimaryBtnHover = B(255, 255, 255, 255);
        PrimaryBtnFg    = B(255, 15,  16,  19);
      }
    }
  }

  internal sealed class UpdaterWindow : Window {
    private readonly ThemePalette _t;
    private readonly PatchOptions _opts;
    private readonly TextBlock _statusText;
    private readonly TextBlock _pctText;
    private readonly Border _progressTrack;
    private readonly Border _progressFill;
    private readonly Button _closeBtn;

    public UpdaterWindow(PatchOptions opts) {
      _opts = opts;
      _t = new ThemePalette(ThemePalette.DetectLightTheme());

      string verDisplay = !string.IsNullOrWhiteSpace(opts.TargetVersion) ? opts.TargetVersion.Trim() : BuildMeta.Version;
      Title = "正在更新 Aureel v" + verDisplay;
      Width = 460;
      SizeToContent = SizeToContent.Height;
      WindowStartupLocation = WindowStartupLocation.CenterScreen;
      WindowStyle = WindowStyle.None;
      AllowsTransparency = true;
      ResizeMode = ResizeMode.NoResize;
      Background = Brushes.Transparent;
      FontFamily = new FontFamily("MiSans, Microsoft YaHei UI, Segoe UI");
      SnapsToDevicePixels = true;
      UseLayoutRounding = true;
      TextOptions.SetTextFormattingMode(this, TextFormattingMode.Display);
      TextOptions.SetTextRenderingMode(this, TextRenderingMode.ClearType);

      var outerHost = new Grid { Margin = new Thickness(24) };
      var card = new Border {
        CornerRadius = new CornerRadius(18),
        Background = _t.CardBg,
        BorderBrush = _t.CardBorder,
        BorderThickness = new Thickness(1),
        Effect = new DropShadowEffect {
          Color = Colors.Black,
          BlurRadius = 28,
          ShadowDepth = 8,
          Direction = 270,
          Opacity = _t.IsLight ? 0.16 : 0.52,
        },
      };

      var content = new StackPanel { Margin = new Thickness(24, 20, 24, 22) };

      var hero = new Grid { Margin = new Thickness(0, 0, 0, 18) };
      hero.ColumnDefinitions.Add(new ColumnDefinition { Width = GridLength.Auto });
      hero.ColumnDefinitions.Add(new ColumnDefinition { Width = new GridLength(1, GridUnitType.Star) });

      var badge = BuildAureelBadge();
      badge.Margin = new Thickness(0, 0, 14, 0);
      hero.Children.Add(badge);

      var titleCol = new StackPanel { VerticalAlignment = VerticalAlignment.Center };
      var titleRow = new StackPanel { Orientation = Orientation.Horizontal, VerticalAlignment = VerticalAlignment.Center };
      titleRow.Children.Add(new TextBlock {
        Text = "正在更新 Aureel",
        FontSize = 17,
        FontWeight = FontWeights.Bold,
        Foreground = _t.InkPrimary,
        VerticalAlignment = VerticalAlignment.Center,
      });
      titleRow.Children.Add(new Border {
        CornerRadius = new CornerRadius(6),
        Background = _t.SurfaceBg,
        BorderBrush = _t.SurfaceBorder,
        BorderThickness = new Thickness(1),
        Padding = new Thickness(6, 2, 6, 2),
        Margin = new Thickness(9, 1, 0, 0),
        VerticalAlignment = VerticalAlignment.Center,
        Child = new TextBlock {
          Text = "v" + verDisplay,
          FontFamily = new FontFamily("Consolas"),
          FontSize = 10.5,
          FontWeight = FontWeights.SemiBold,
          Foreground = _t.InkSecondary,
        },
      });
      titleCol.Children.Add(titleRow);
      titleCol.Children.Add(new TextBlock {
        Text = "增量应用更新，完成后自动启动",
        FontSize = 11.5,
        Foreground = _t.InkSecondary,
        Margin = new Thickness(0, 4, 0, 0),
      });
      Grid.SetColumn(titleCol, 1);
      hero.Children.Add(titleCol);
      content.Children.Add(hero);

      var statusGrid = new Grid { MinHeight = 20, Margin = new Thickness(2, 0, 2, 8) };
      statusGrid.ColumnDefinitions.Add(new ColumnDefinition { Width = new GridLength(1, GridUnitType.Star) });
      statusGrid.ColumnDefinitions.Add(new ColumnDefinition { Width = GridLength.Auto });

      _statusText = new TextBlock {
        Text = "正在准备更新…",
        FontSize = 12,
        Foreground = _t.InkSecondary,
        VerticalAlignment = VerticalAlignment.Center,
        TextTrimming = TextTrimming.CharacterEllipsis,
        Margin = new Thickness(0, 0, 10, 0),
      };
      _pctText = new TextBlock {
        Text = "",
        FontFamily = new FontFamily("Consolas"),
        FontSize = 12,
        FontWeight = FontWeights.SemiBold,
        Foreground = _t.InkPrimary,
        MinWidth = 34,
        TextAlignment = TextAlignment.Right,
        VerticalAlignment = VerticalAlignment.Center,
      };
      Grid.SetColumn(_pctText, 1);
      statusGrid.Children.Add(_statusText);
      statusGrid.Children.Add(_pctText);
      content.Children.Add(statusGrid);

      _progressTrack = new Border {
        Height = 5,
        CornerRadius = new CornerRadius(2.5),
        Background = _t.TrackBg,
        ClipToBounds = true,
      };
      _progressFill = new Border {
        Width = 0,
        HorizontalAlignment = HorizontalAlignment.Left,
        CornerRadius = new CornerRadius(2.5),
        Background = _t.TrackFill,
      };
      _progressTrack.Child = _progressFill;
      content.Children.Add(_progressTrack);

      _closeBtn = CreatePrimaryButton("关闭");
      _closeBtn.Margin = new Thickness(0, 14, 0, 0);
      _closeBtn.Visibility = Visibility.Collapsed;
      _closeBtn.Click += (s, e) => Close();
      content.Children.Add(_closeBtn);

      card.Child = content;
      outerHost.Children.Add(card);
      Content = outerHost;

      MouseLeftButtonDown += (s, e) => {
        if (e.ButtonState == MouseButtonState.Pressed) {
          try { DragMove(); } catch {}
        }
      };

      Loaded += async (s, e) => {
        await RunPatchAsync();
      };
    }

    private Border BuildAureelBadge() {
      var bg = new SolidColorBrush(Color.FromRgb(17, 24, 36));
      bg.Freeze();
      var badge = new Border {
        Width = 44,
        Height = 44,
        CornerRadius = new CornerRadius(12),
        Background = bg,
      };
      var canvas = new Canvas { Width = 64, Height = 64 };
      canvas.Children.Add(new System.Windows.Shapes.Path {
        Data = Geometry.Parse(
          "M 11.77 48.51 L 22.74 21.35 A 9.98 9.98 0 0 1 41.26 21.35 L 52.23 48.51 " +
          "L 51.17 48.51 A 8.45 8.45 0 0 1 43.33 43.23 L 35.44 23.70 A 3.71 3.71 0 0 0 28.56 23.70 " +
          "L 20.67 43.23 A 8.45 8.45 0 0 1 12.83 48.51 Z"),
        Fill = Brushes.White,
      });
      var dot = new Ellipse { Width = 8.70, Height = 8.70, Fill = Brushes.White };
      Canvas.SetLeft(dot, 32.0 - 4.35);
      Canvas.SetTop(dot, 36.61 - 4.35);
      canvas.Children.Add(dot);
      badge.Child = new Viewbox {
        Width = 44,
        Height = 44,
        Stretch = Stretch.Uniform,
        Child = canvas,
      };
      return badge;
    }

    private Button CreatePrimaryButton(string text) {
      var btn = new Button {
        Content = text,
        Height = 36,
        Cursor = Cursors.Hand,
        FontSize = 12.5,
        FontWeight = FontWeights.SemiBold,
        Foreground = _t.PrimaryBtnFg,
      };
      var tpl = new ControlTemplate(typeof(Button));
      var bd = new FrameworkElementFactory(typeof(Border));
      bd.Name = "bd";
      bd.SetValue(Border.CornerRadiusProperty, new CornerRadius(10));
      bd.SetValue(Border.BackgroundProperty, _t.PrimaryBtnBg);
      var cp = new FrameworkElementFactory(typeof(ContentPresenter));
      cp.SetValue(ContentPresenter.HorizontalAlignmentProperty, HorizontalAlignment.Center);
      cp.SetValue(ContentPresenter.VerticalAlignmentProperty, VerticalAlignment.Center);
      bd.AppendChild(cp);
      tpl.VisualTree = bd;

      var hover = new Trigger { Property = UIElement.IsMouseOverProperty, Value = true };
      hover.Setters.Add(new Setter(Border.BackgroundProperty, _t.PrimaryBtnHover, "bd"));
      tpl.Triggers.Add(hover);

      btn.Template = tpl;
      return btn;
    }

    private void SetProgress(string status, float pct) {
      Dispatcher.BeginInvoke(new Action(() => {
        _statusText.Text = status;
        float clamped = Math.Max(0f, Math.Min(1f, pct));
        double trackW = _progressTrack.ActualWidth > 0 ? _progressTrack.ActualWidth : 360;
        _progressFill.Width = Math.Round(trackW * clamped);
        _pctText.Text = clamped > 0 ? string.Format("{0:0}%", clamped * 100f) : "";
      }));
    }

    private async Task RunPatchAsync() {
      try {
        string exePath = await Task.Run(() => PatchCore.ApplyPatch(_opts, SetProgress));
        SetProgress("更新完成，正在启动 Aureel…", 1f);
        if (_opts.AutoLaunch && !string.IsNullOrEmpty(exePath) && File.Exists(exePath)) {
          PatchCore.LaunchApp(exePath);
        }
        await Task.Delay(320);
        Close();
      } catch (Exception ex) {
        SetProgress("更新未完成（已自动恢复原版本）：" + ex.Message, 0f);
        _closeBtn.Visibility = Visibility.Visible;
        MessageBox.Show(
          this,
          "增量更新未能完成，已自动恢复原版本以保证正常使用。\n\n原因：" + ex.Message + "\n\n建议重新尝试更新，或在 GitHub Release 页面下载完整安装包覆盖安装。",
          "Aureel 更新未完成",
          MessageBoxButton.OK,
          MessageBoxImage.Warning);
      }
    }
  }

  internal static class PatchCore {
    private static readonly int[] RetryDelaysMs = new[] { 150, 300, 450, 650, 850, 1000, 1200 };

    private sealed class PreservedMove {
      public string SourceInBackup;
      public string DestInStaging;
    }

    public static string ApplyPatch(PatchOptions opts, Action<string, float> onProgress) {
      if (opts == null) throw new ArgumentNullException("opts");
      if (string.IsNullOrWhiteSpace(opts.PatchZipPath) || !File.Exists(opts.PatchZipPath)) {
        throw new FileNotFoundException("未找到已下载的更新包。");
      }
      if (string.IsNullOrWhiteSpace(opts.InstallDir) || !Directory.Exists(opts.InstallDir)) {
        throw new DirectoryNotFoundException("未找到 Aureel 安装目录。");
      }

      string installDir = System.IO.Path.GetFullPath(opts.InstallDir);
      string resourcesDir = System.IO.Path.Combine(installDir, "resources");
      string appDir = System.IO.Path.Combine(resourcesDir, "app");
      string stagingDir = System.IO.Path.Combine(resourcesDir, "app.__staging__");
      string backupDir = System.IO.Path.Combine(resourcesDir, "app.__backup__");
      string exePath = System.IO.Path.Combine(installDir, "Aureel.exe");

      if (!Directory.Exists(appDir)) {
        throw new DirectoryNotFoundException("安装目录结构异常，缺少 resources\\app。");
      }

      // 1) 等待当前安装目录下的 Aureel.exe 退出，释放 aureel-win-mem.node 等文件句柄
      onProgress("正在等待 Aureel 退出…", 0.08f);
      WaitForInstallProcessesToExit(installDir, opts.ParentPid);

      // 2) 清理旧残留的暂存/备份目录
      onProgress("正在准备更新目录…", 0.14f);
      DeleteDirectoryWithRetry(stagingDir, true);
      DeleteDirectoryWithRetry(backupDir, true);
      Directory.CreateDirectory(stagingDir);

      // 3) 解压增量补丁到 stagingDir（严格防路径穿越）
      try {
        ExtractPatchZip(opts.PatchZipPath, stagingDir, onProgress);

        // 4) 校验新版本核心入口文件齐全
        onProgress("正在校验核心文件…", 0.74f);
        VerifyStagingApp(stagingDir);

        // 5) 原子目录替换 + 无损保留目录 + 异常回滚保护
        onProgress("正在应用新版本…", 0.84f);
        var movedPreserved = new List<PreservedMove>();
        bool movedAppToBackup = false;
        bool committed = false;

        try {
          MoveDirectoryWithRetry(appDir, backupDir);
          movedAppToBackup = true;

          if (opts.PreserveDirs != null) {
            foreach (string rawRel in opts.PreserveDirs) {
              string cleanRel = NormalizeRelativePath(rawRel);
              if (string.IsNullOrEmpty(cleanRel)) continue;
              string srcInBackup = System.IO.Path.Combine(backupDir, cleanRel);
              string dstInStaging = System.IO.Path.Combine(stagingDir, cleanRel);
              if (!Directory.Exists(srcInBackup)) continue;
              if (Directory.Exists(dstInStaging)) continue;

              string dstParent = System.IO.Path.GetDirectoryName(dstInStaging);
              if (!string.IsNullOrEmpty(dstParent)) Directory.CreateDirectory(dstParent);
              MoveDirectoryWithRetry(srcInBackup, dstInStaging);
              movedPreserved.Add(new PreservedMove {
                SourceInBackup = srcInBackup,
                DestInStaging = dstInStaging,
              });
            }
          }

          if (opts.SimulateSwapFailure) {
            throw new IOException("Simulated swap failure for rollback verification");
          }

          MoveDirectoryWithRetry(stagingDir, appDir);
          committed = true;
        } catch {
          if (!committed && movedAppToBackup) {
            // 逆序把已迁移的保留目录归位，再把旧 appDir 完整还原
            for (int i = movedPreserved.Count - 1; i >= 0; i--) {
              var item = movedPreserved[i];
              try {
                if (Directory.Exists(item.DestInStaging) && !Directory.Exists(item.SourceInBackup)) {
                  string backParent = System.IO.Path.GetDirectoryName(item.SourceInBackup);
                  if (!string.IsNullOrEmpty(backParent)) Directory.CreateDirectory(backParent);
                  MoveDirectoryWithRetry(item.DestInStaging, item.SourceInBackup);
                }
              } catch {}
            }
            try {
              if (!Directory.Exists(appDir) && Directory.Exists(backupDir)) {
                MoveDirectoryWithRetry(backupDir, appDir);
              }
            } catch {}
          }
          throw;
        }

        // 6) 更新系统卸载注册表中的版本号（仅在已注册且路径匹配时）
        if (opts.UpdateRegistry && !string.IsNullOrWhiteSpace(opts.TargetVersion)) {
          onProgress("正在同步版本信息…", 0.92f);
          UpdateUninstallRegistryVersion(installDir, opts.TargetVersion.Trim());
        }

        // 7) 清理旧备份与临时补丁文件
        onProgress("正在清理临时文件…", 0.96f);
        DeleteDirectoryWithRetry(backupDir, true);
        TryDeleteFile(opts.PatchZipPath);
        TryDeleteFile(opts.PatchZipPath + ".meta.json");

        return exePath;
      } finally {
        DeleteDirectoryWithRetry(stagingDir, true);
      }
    }

    public static void LaunchApp(string exePath) {
      try {
        Process.Start(new ProcessStartInfo {
          FileName = exePath,
          WorkingDirectory = System.IO.Path.GetDirectoryName(exePath) ?? "",
          UseShellExecute = true,
        });
      } catch {}
    }

    private static string NormalizeRelativePath(string raw) {
      if (string.IsNullOrWhiteSpace(raw)) return "";
      string norm = raw.Trim().Replace('/', System.IO.Path.DirectorySeparatorChar).TrimStart(System.IO.Path.DirectorySeparatorChar);
      if (norm.Contains("..") || System.IO.Path.IsPathRooted(norm)) return "";
      return norm;
    }

    private static void WaitForInstallProcessesToExit(string installDir, int parentPid) {
      string normalizedRoot = System.IO.Path.GetFullPath(installDir);
      if (!normalizedRoot.EndsWith(System.IO.Path.DirectorySeparatorChar.ToString())) {
        normalizedRoot += System.IO.Path.DirectorySeparatorChar;
      }

      if (parentPid > 0) {
        try {
          using (var parentProc = Process.GetProcessById(parentPid)) {
            if (!parentProc.HasExited) {
              parentProc.WaitForExit(5000);
            }
          }
        } catch {}
      }

      for (int round = 0; round < 17; round++) {
        var matching = FindAureelProcessesInDir(normalizedRoot);
        if (matching.Count == 0) break;
        DisposeProcessList(matching);
        Thread.Sleep(300);
      }

      var stubborn = FindAureelProcessesInDir(normalizedRoot);
      foreach (var p in stubborn) {
        try {
          if (!p.HasExited) {
            p.Kill();
            p.WaitForExit(2500);
          }
        } catch {}
      }
      DisposeProcessList(stubborn);
      Thread.Sleep(260);
    }

    private static List<Process> FindAureelProcessesInDir(string normalizedRoot) {
      var list = new List<Process>();
      Process[] procs;
      try {
        procs = Process.GetProcessesByName("Aureel");
      } catch {
        return list;
      }
      foreach (var p in procs) {
        bool keep = false;
        try {
          if (!p.HasExited) {
            string exePath = p.MainModule != null ? p.MainModule.FileName : "";
            if (!string.IsNullOrEmpty(exePath)) {
              string fullExe = System.IO.Path.GetFullPath(exePath);
              if (fullExe.StartsWith(normalizedRoot, StringComparison.OrdinalIgnoreCase)) {
                keep = true;
              }
            }
          }
        } catch {}
        if (keep) list.Add(p);
        else {
          try { p.Dispose(); } catch {}
        }
      }
      return list;
    }

    private static void DisposeProcessList(List<Process> list) {
      foreach (var p in list) {
        try { p.Dispose(); } catch {}
      }
    }

    private static void ExtractPatchZip(string zipPath, string stagingDir, Action<string, float> onProgress) {
      string fullStagingRoot = System.IO.Path.GetFullPath(stagingDir);
      if (!fullStagingRoot.EndsWith(System.IO.Path.DirectorySeparatorChar.ToString())) {
        fullStagingRoot += System.IO.Path.DirectorySeparatorChar;
      }

      using (var fs = new FileStream(zipPath, FileMode.Open, FileAccess.Read, FileShare.Read))
      using (var zip = new ZipArchive(fs, ZipArchiveMode.Read)) {
        int total = Math.Max(1, zip.Entries.Count);
        int done = 0;

        foreach (var entry in zip.Entries) {
          done++;
          string rel = entry.FullName.Replace('/', System.IO.Path.DirectorySeparatorChar).TrimStart(System.IO.Path.DirectorySeparatorChar);
          if (string.IsNullOrEmpty(rel)) continue;

          string destPath = System.IO.Path.GetFullPath(System.IO.Path.Combine(stagingDir, rel));
          if (!destPath.StartsWith(fullStagingRoot, StringComparison.OrdinalIgnoreCase)) {
            throw new InvalidDataException("更新包包含非法路径：" + entry.FullName);
          }

          if (string.IsNullOrEmpty(entry.Name) || rel.EndsWith(System.IO.Path.DirectorySeparatorChar.ToString())) {
            Directory.CreateDirectory(destPath);
          } else {
            string parent = System.IO.Path.GetDirectoryName(destPath);
            if (!string.IsNullOrEmpty(parent)) Directory.CreateDirectory(parent);
            using (var src = entry.Open())
            using (var dst = new FileStream(destPath, FileMode.Create, FileAccess.Write, FileShare.None)) {
              src.CopyTo(dst, 65536);
            }
          }

          if (done % 10 == 0 || done == total) {
            float p = 0.16f + 0.56f * ((float)done / total);
            onProgress(string.Format("正在解压更新内容 ({0}/{1})…", done, total), p);
          }
        }
      }
    }

    private static void VerifyStagingApp(string stagingDir) {
      string[] required = new[] {
        "main.cjs",
        "app-meta.json",
        "package.json",
        System.IO.Path.Combine("web", "index.html"),
      };
      foreach (var rel in required) {
        string p = System.IO.Path.Combine(stagingDir, rel);
        if (!File.Exists(p) || new FileInfo(p).Length < 16) {
          throw new InvalidDataException("更新包核心文件缺失或损坏：" + rel);
        }
      }
      string mainCjs = System.IO.Path.Combine(stagingDir, "main.cjs");
      if (new FileInfo(mainCjs).Length < 1024) {
        throw new InvalidDataException("更新包主进程入口异常。");
      }
    }

    private static void MoveDirectoryWithRetry(string src, string dst) {
      for (int attempt = 0; attempt <= RetryDelaysMs.Length; attempt++) {
        try {
          Directory.Move(src, dst);
          return;
        } catch (IOException) {
          if (attempt >= RetryDelaysMs.Length) throw;
          Thread.Sleep(RetryDelaysMs[attempt]);
        } catch (UnauthorizedAccessException) {
          if (attempt >= RetryDelaysMs.Length) throw;
          Thread.Sleep(RetryDelaysMs[attempt]);
        }
      }
    }

    private static void DeleteDirectoryWithRetry(string dir, bool swallowErrors) {
      if (!Directory.Exists(dir)) return;
      for (int attempt = 0; attempt <= RetryDelaysMs.Length; attempt++) {
        try {
          Directory.Delete(dir, true);
          return;
        } catch (DirectoryNotFoundException) {
          return;
        } catch {
          if (attempt >= RetryDelaysMs.Length) {
            if (!swallowErrors) throw;
            return;
          }
          Thread.Sleep(RetryDelaysMs[attempt]);
        }
      }
    }

    private static void TryDeleteFile(string path) {
      try {
        if (!string.IsNullOrEmpty(path) && File.Exists(path)) File.Delete(path);
      } catch {}
    }

    private static void UpdateUninstallRegistryVersion(string installDir, string newVersion) {
      try {
        using (var key = Registry.CurrentUser.OpenSubKey(@"Software\Microsoft\Windows\CurrentVersion\Uninstall\Aureel", true)) {
          if (key == null) return;
          string regLoc = Convert.ToString(key.GetValue("InstallLocation") ?? "").Trim();
          if (string.IsNullOrEmpty(regLoc) || string.Equals(
            System.IO.Path.GetFullPath(regLoc).TrimEnd('\\'),
            System.IO.Path.GetFullPath(installDir).TrimEnd('\\'),
            StringComparison.OrdinalIgnoreCase)) {
            key.SetValue("DisplayVersion", newVersion, RegistryValueKind.String);
          }
        }
      } catch {}
    }
  }

  internal static class Program {
    private static PatchOptions ParseArgs(string[] args) {
      var opts = new PatchOptions();
      if (args == null) return opts;
      for (int i = 0; i < args.Length; i++) {
        string a = args[i] ?? "";
        if (string.Equals(a, "--apply-patch", StringComparison.OrdinalIgnoreCase) && i + 1 < args.Length) {
          opts.PatchZipPath = args[++i];
        } else if (string.Equals(a, "--install-dir", StringComparison.OrdinalIgnoreCase) && i + 1 < args.Length) {
          opts.InstallDir = args[++i];
        } else if (string.Equals(a, "--version", StringComparison.OrdinalIgnoreCase) && i + 1 < args.Length) {
          opts.TargetVersion = args[++i];
        } else if (string.Equals(a, "--pid", StringComparison.OrdinalIgnoreCase) && i + 1 < args.Length) {
          int pid;
          if (int.TryParse(args[++i], out pid)) opts.ParentPid = pid;
        } else if (string.Equals(a, "--preserve", StringComparison.OrdinalIgnoreCase) && i + 1 < args.Length) {
          opts.PreserveDirs = new List<string>();
          foreach (var seg in (args[++i] ?? "").Split(new[] { ',' }, StringSplitOptions.RemoveEmptyEntries)) {
            string s = seg.Trim();
            if (!string.IsNullOrEmpty(s)) opts.PreserveDirs.Add(s);
          }
        } else if (string.Equals(a, "--launch", StringComparison.OrdinalIgnoreCase)) {
          opts.AutoLaunch = true;
        } else if (string.Equals(a, "--no-launch", StringComparison.OrdinalIgnoreCase)) {
          opts.AutoLaunch = false;
        } else if (string.Equals(a, "--silent", StringComparison.OrdinalIgnoreCase)) {
          opts.Silent = true;
        } else if (string.Equals(a, "--no-registry", StringComparison.OrdinalIgnoreCase)) {
          opts.UpdateRegistry = false;
        } else if (string.Equals(a, "--simulate-swap-failure", StringComparison.OrdinalIgnoreCase)) {
          opts.SimulateSwapFailure = true;
        }
      }
      return opts;
    }

    [STAThread]
    private static int Main(string[] args) {
      var opts = ParseArgs(args);
      if (string.IsNullOrWhiteSpace(opts.PatchZipPath) || string.IsNullOrWhiteSpace(opts.InstallDir)) {
        if (!opts.Silent) {
          MessageBox.Show("此程序为 Aureel 内部增量更新组件，请通过 Aureel「设置 → 关于与更新」触发升级。", "Aureel Updater", MessageBoxButton.OK, MessageBoxImage.Information);
        }
        return 2;
      }

      if (opts.Silent) {
        try {
          string exePath = PatchCore.ApplyPatch(opts, (msg, pct) => {
            Console.WriteLine(string.Format("[{0:0}%] {1}", pct * 100f, msg));
          });
          if (opts.AutoLaunch && !string.IsNullOrEmpty(exePath) && File.Exists(exePath)) {
            PatchCore.LaunchApp(exePath);
          }
          return 0;
        } catch (Exception ex) {
          Console.Error.WriteLine("PATCH_FAILED: " + ex.Message);
          return 1;
        }
      }

      var app = new Application();
      app.Run(new UpdaterWindow(opts));
      return 0;
    }
  }
}
