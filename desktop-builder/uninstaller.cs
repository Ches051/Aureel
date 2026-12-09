using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.Reflection;
using System.Threading;
using System.Threading.Tasks;
using System.Windows;
using System.Windows.Controls;
using System.Windows.Controls.Primitives;
using System.Windows.Input;
using System.Windows.Media;
using System.Windows.Media.Effects;
using System.Windows.Shapes;
using Microsoft.Win32;

[assembly: AssemblyTitle("Aureel Uninstaller")]
[assembly: AssemblyProduct("Aureel")]
[assembly: AssemblyCompany("Aureel")]
[assembly: AssemblyVersion("1.3.0.0")]
[assembly: AssemblyFileVersion("1.3.0.0")]

namespace AureelUninstaller {
  internal sealed class ThemePalette {
    public readonly bool IsLight;
    public readonly SolidColorBrush CardBg;
    public readonly SolidColorBrush CardBorder;
    public readonly SolidColorBrush SurfaceBg;
    public readonly SolidColorBrush SurfaceBorder;
    public readonly SolidColorBrush InkPrimary;
    public readonly SolidColorBrush InkSecondary;
    public readonly SolidColorBrush DangerBg;
    public readonly SolidColorBrush DangerHover;
    public readonly SolidColorBrush DangerFg;
    public readonly SolidColorBrush DoneBg;
    public readonly SolidColorBrush DoneHover;
    public readonly SolidColorBrush DoneFg;
    public readonly SolidColorBrush TrackBg;
    public readonly SolidColorBrush TrackFill;
    public readonly SolidColorBrush SwitchOff;
    public readonly SolidColorBrush SwitchOn;
    public readonly SolidColorBrush SwitchKnobOff;
    public readonly SolidColorBrush SwitchKnobOn;
    public readonly SolidColorBrush CloseHover;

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
        CardBg        = B(255, 255, 255, 255);
        CardBorder    = B(28,  0,   0,   0);
        SurfaceBg     = B(255, 244, 245, 247);
        SurfaceBorder = B(20,  0,   0,   0);
        InkPrimary    = B(255, 17,  18,  20);
        InkSecondary  = B(255, 100, 104, 114);
        DangerBg      = B(255, 204, 54,  54);
        DangerHover   = B(255, 184, 42,  42);
        DangerFg      = B(255, 255, 255, 255);
        DoneBg        = B(255, 17,  18,  20);
        DoneHover     = B(255, 38,  40,  46);
        DoneFg        = B(255, 255, 255, 255);
        TrackBg       = B(255, 229, 231, 235);
        TrackFill     = B(255, 204, 54,  54);
        SwitchOff     = B(255, 209, 213, 219);
        SwitchOn      = B(255, 17,  18,  20);
        SwitchKnobOff = B(255, 255, 255, 255);
        SwitchKnobOn  = B(255, 255, 255, 255);
        CloseHover    = B(18,  0,   0,   0);
      } else {
        CardBg        = B(255, 22,  23,  27);
        CardBorder    = B(30,  255, 255, 255);
        SurfaceBg     = B(255, 31,  32,  37);
        SurfaceBorder = B(20,  255, 255, 255);
        InkPrimary    = B(255, 244, 245, 247);
        InkSecondary  = B(255, 148, 152, 162);
        DangerBg      = B(255, 214, 66,  66);
        DangerHover   = B(255, 232, 82,  82);
        DangerFg      = B(255, 255, 255, 255);
        DoneBg        = B(255, 244, 245, 247);
        DoneHover     = B(255, 255, 255, 255);
        DoneFg        = B(255, 15,  16,  19);
        TrackBg       = B(255, 44,  46,  54);
        TrackFill     = B(255, 214, 66,  66);
        SwitchOff     = B(255, 62,  65,  75);
        SwitchOn      = B(255, 244, 245, 247);
        SwitchKnobOff = B(255, 235, 237, 242);
        SwitchKnobOn  = B(255, 17,  18,  20);
        CloseHover    = B(24,  255, 255, 255);
      }
    }
  }

  internal sealed class UninstallWindow : Window {
    private readonly ThemePalette _t;
    private readonly string _installDir;
    private readonly ToggleButton _swUserData;
    private readonly Button _actionBtn;
    private readonly Button _closeBtn;
    private readonly TextBlock _statusText;
    private readonly TextBlock _pctText;
    private readonly Border _progressFill;
    private readonly Border _progressTrack;
    private bool _running;
    private bool _done;

    public UninstallWindow(string installDir) {
      _t = new ThemePalette(ThemePalette.DetectLightTheme());
      _installDir = installDir;

      Title = "卸载 Aureel";
      Width = 536;
      SizeToContent = SizeToContent.Height;
      MinHeight = 412;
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

      var outerHost = new Grid { Margin = new Thickness(26) };

      var card = new Border {
        CornerRadius = new CornerRadius(20),
        Background = _t.CardBg,
        BorderBrush = _t.CardBorder,
        BorderThickness = new Thickness(1),
        Effect = new DropShadowEffect {
          Color = Colors.Black,
          BlurRadius = 30,
          ShadowDepth = 10,
          Direction = 270,
          Opacity = _t.IsLight ? 0.18 : 0.55,
        },
      };

      var content = new StackPanel {
        Margin = new Thickness(28, 22, 28, 24),
      };

      // 1) 顶部栏
      var headerBar = new Grid { Margin = new Thickness(0, 0, 0, 16) };
      headerBar.ColumnDefinitions.Add(new ColumnDefinition { Width = new GridLength(1, GridUnitType.Star) });
      headerBar.ColumnDefinitions.Add(new ColumnDefinition { Width = GridLength.Auto });

      headerBar.Children.Add(new TextBlock {
        Text = "AUREEL UNINSTALL  ·  WINDOWS X64",
        FontFamily = new FontFamily("Consolas, Segoe UI"),
        FontSize = 10.5,
        FontWeight = FontWeights.SemiBold,
        Foreground = _t.InkSecondary,
        VerticalAlignment = VerticalAlignment.Center,
      });

      _closeBtn = CreateCloseButton();
      _closeBtn.Click += (s, e) => { if (!_running) Close(); };
      Grid.SetColumn(_closeBtn, 1);
      headerBar.Children.Add(_closeBtn);
      content.Children.Add(headerBar);

      // 2) Hero 区
      var heroGrid = new Grid { Margin = new Thickness(0, 0, 0, 18) };
      heroGrid.ColumnDefinitions.Add(new ColumnDefinition { Width = GridLength.Auto });
      heroGrid.ColumnDefinitions.Add(new ColumnDefinition { Width = new GridLength(1, GridUnitType.Star) });

      var badge = BuildAureelBadge();
      badge.Margin = new Thickness(0, 0, 15, 0);
      heroGrid.Children.Add(badge);

      var titleCol = new StackPanel { VerticalAlignment = VerticalAlignment.Center };
      titleCol.Children.Add(new TextBlock {
        Text = "卸载 Aureel",
        FontSize = 21,
        FontWeight = FontWeights.Bold,
        Foreground = _t.InkPrimary,
      });
      titleCol.Children.Add(new TextBlock {
        Text = "将从本机移除程序文件、桌面与开始菜单快捷方式",
        FontSize = 11.8,
        Foreground = _t.InkSecondary,
        Margin = new Thickness(0, 5, 0, 0),
      });
      Grid.SetColumn(titleCol, 1);
      heroGrid.Children.Add(titleCol);
      content.Children.Add(heroGrid);

      // 3) 安装目录信息 + 是否删除用户数据（默认关闭，与 Folia 一致保护重装不丢登录）
      var pathCard = new Border {
        CornerRadius = new CornerRadius(11),
        Background = _t.SurfaceBg,
        BorderBrush = _t.SurfaceBorder,
        BorderThickness = new Thickness(1),
        Padding = new Thickness(13, 9, 13, 9),
        Margin = new Thickness(0, 0, 0, 10),
        Child = new TextBlock {
          Text = "目录：" + _installDir,
          FontFamily = new FontFamily("Consolas, Microsoft YaHei UI"),
          FontSize = 11.5,
          Foreground = _t.InkSecondary,
          TextTrimming = TextTrimming.CharacterEllipsis,
        },
      };
      content.Children.Add(pathCard);

      _swUserData = CreateToggleSwitch(false);
      var dataCard = CreateSwitchCard("同时删除用户数据", "清除四平台登录凭证与本地偏好（默认保留）", _swUserData);
      dataCard.Margin = new Thickness(0, 0, 0, 16);
      content.Children.Add(dataCard);

      // 4) 进度与卸载按钮（留足文字行高与左右间距，绝不裁切状态文字）
      var bottomStack = new StackPanel { Margin = new Thickness(0, 4, 0, 0) };

      var statusGrid = new Grid { MinHeight = 22, Margin = new Thickness(2, 0, 2, 8) };
      statusGrid.ColumnDefinitions.Add(new ColumnDefinition { Width = new GridLength(1, GridUnitType.Star) });
      statusGrid.ColumnDefinitions.Add(new ColumnDefinition { Width = GridLength.Auto });

      _statusText = new TextBlock {
        Text = "准备就绪，确认后开始卸载",
        FontSize = 12,
        LineHeight = 19,
        Padding = new Thickness(0, 1, 0, 1),
        Margin = new Thickness(0, 0, 12, 0),
        VerticalAlignment = VerticalAlignment.Center,
        Foreground = _t.InkSecondary,
        TextTrimming = TextTrimming.CharacterEllipsis,
      };
      _pctText = new TextBlock {
        Text = "",
        FontFamily = new FontFamily("Consolas"),
        FontSize = 12,
        FontWeight = FontWeights.SemiBold,
        Padding = new Thickness(0, 1, 0, 1),
        MinWidth = 36,
        TextAlignment = TextAlignment.Right,
        VerticalAlignment = VerticalAlignment.Center,
        Foreground = _t.InkPrimary,
      };
      Grid.SetColumn(_pctText, 1);
      statusGrid.Children.Add(_statusText);
      statusGrid.Children.Add(_pctText);
      bottomStack.Children.Add(statusGrid);

      _progressTrack = new Border {
        Height = 5,
        CornerRadius = new CornerRadius(2.5),
        Background = _t.TrackBg,
        Margin = new Thickness(0, 0, 0, 14),
        ClipToBounds = true,
      };
      _progressFill = new Border {
        Width = 0,
        HorizontalAlignment = HorizontalAlignment.Left,
        CornerRadius = new CornerRadius(2.5),
        Background = _t.TrackFill,
      };
      _progressTrack.Child = _progressFill;
      bottomStack.Children.Add(_progressTrack);

      _actionBtn = CreateActionButton("卸载 Aureel", _t.DangerBg, _t.DangerHover, _t.DangerFg);
      _actionBtn.Click += async (s, e) => await OnActionClickAsync();
      bottomStack.Children.Add(_actionBtn);

      content.Children.Add(bottomStack);
      card.Child = content;
      outerHost.Children.Add(card);
      Content = outerHost;

      MouseLeftButtonDown += (s, e) => {
        if (e.ButtonState == MouseButtonState.Pressed) {
          try { DragMove(); } catch {}
        }
      };
      KeyDown += (s, e) => {
        if (e.Key == Key.Escape && !_running) Close();
      };
      Closed += (s, e) => {
        if (_done) UninstallCore.ScheduleSelfCleanup(_installDir);
      };
    }

    private Border BuildAureelBadge() {
      var bg = new SolidColorBrush(Color.FromRgb(17, 24, 36));
      bg.Freeze();
      var badge = new Border {
        Width = 48,
        Height = 48,
        CornerRadius = new CornerRadius(13),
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
      var dot = new Ellipse {
        Width = 8.70,
        Height = 8.70,
        Fill = Brushes.White,
      };
      Canvas.SetLeft(dot, 32.0 - 4.35);
      Canvas.SetTop(dot, 36.61 - 4.35);
      canvas.Children.Add(dot);
      badge.Child = new Viewbox {
        Width = 48,
        Height = 48,
        Stretch = Stretch.Uniform,
        Child = canvas,
      };
      return badge;
    }

    private Button CreateCloseButton() {
      var btn = new Button {
        Width = 28,
        Height = 28,
        Content = "×",
        FontSize = 16,
        Foreground = _t.InkSecondary,
        Cursor = Cursors.Hand,
      };
      var tpl = new ControlTemplate(typeof(Button));
      var bd = new FrameworkElementFactory(typeof(Border));
      bd.Name = "bd";
      bd.SetValue(Border.CornerRadiusProperty, new CornerRadius(14));
      bd.SetValue(Border.BackgroundProperty, Brushes.Transparent);
      var cp = new FrameworkElementFactory(typeof(ContentPresenter));
      cp.SetValue(ContentPresenter.HorizontalAlignmentProperty, HorizontalAlignment.Center);
      cp.SetValue(ContentPresenter.VerticalAlignmentProperty, VerticalAlignment.Center);
      cp.SetValue(FrameworkElement.MarginProperty, new Thickness(0, -1, 0, 0));
      bd.AppendChild(cp);
      tpl.VisualTree = bd;
      var hover = new Trigger { Property = UIElement.IsMouseOverProperty, Value = true };
      hover.Setters.Add(new Setter(Border.BackgroundProperty, _t.CloseHover, "bd"));
      hover.Setters.Add(new Setter(Control.ForegroundProperty, _t.InkPrimary));
      tpl.Triggers.Add(hover);
      btn.Template = tpl;
      return btn;
    }

    private Button CreateActionButton(string text, SolidColorBrush normalBg, SolidColorBrush hoverBg, SolidColorBrush fg) {
      var btn = new Button {
        Content = text,
        Height = 40,
        Cursor = Cursors.Hand,
        FontSize = 13.2,
        FontWeight = FontWeights.SemiBold,
        Foreground = fg,
      };
      var tpl = new ControlTemplate(typeof(Button));
      var bd = new FrameworkElementFactory(typeof(Border));
      bd.Name = "bd";
      bd.SetValue(Border.CornerRadiusProperty, new CornerRadius(11));
      bd.SetValue(Border.BackgroundProperty, normalBg);
      var cp = new FrameworkElementFactory(typeof(ContentPresenter));
      cp.SetValue(ContentPresenter.HorizontalAlignmentProperty, HorizontalAlignment.Center);
      cp.SetValue(ContentPresenter.VerticalAlignmentProperty, VerticalAlignment.Center);
      bd.AppendChild(cp);
      tpl.VisualTree = bd;
      var hover = new Trigger { Property = UIElement.IsMouseOverProperty, Value = true };
      hover.Setters.Add(new Setter(Border.BackgroundProperty, hoverBg, "bd"));
      tpl.Triggers.Add(hover);
      var dis = new Trigger { Property = UIElement.IsEnabledProperty, Value = false };
      dis.Setters.Add(new Setter(UIElement.OpacityProperty, 0.65));
      tpl.Triggers.Add(dis);
      btn.Template = tpl;
      return btn;
    }

    private ToggleButton CreateToggleSwitch(bool initial) {
      var sw = new ToggleButton {
        IsChecked = initial,
        Width = 38,
        Height = 21,
        Cursor = Cursors.Hand,
        VerticalAlignment = VerticalAlignment.Center,
      };
      var tpl = new ControlTemplate(typeof(ToggleButton));
      var track = new FrameworkElementFactory(typeof(Border));
      track.Name = "track";
      track.SetValue(Border.CornerRadiusProperty, new CornerRadius(10.5));
      track.SetValue(Border.BackgroundProperty, _t.SwitchOff);
      track.SetValue(Border.PaddingProperty, new Thickness(2.5));
      var knob = new FrameworkElementFactory(typeof(Border));
      knob.Name = "knob";
      knob.SetValue(Border.WidthProperty, 16.0);
      knob.SetValue(Border.HeightProperty, 16.0);
      knob.SetValue(Border.CornerRadiusProperty, new CornerRadius(8));
      knob.SetValue(Border.BackgroundProperty, _t.SwitchKnobOff);
      knob.SetValue(Border.HorizontalAlignmentProperty, HorizontalAlignment.Left);
      knob.SetValue(UIElement.RenderTransformProperty, new TranslateTransform(0, 0));
      track.AppendChild(knob);
      tpl.VisualTree = track;
      var chk = new Trigger { Property = ToggleButton.IsCheckedProperty, Value = true };
      chk.Setters.Add(new Setter(Border.BackgroundProperty, _t.SwitchOn, "track"));
      chk.Setters.Add(new Setter(Border.BackgroundProperty, _t.SwitchKnobOn, "knob"));
      chk.Setters.Add(new Setter(UIElement.RenderTransformProperty, new TranslateTransform(17, 0), "knob"));
      tpl.Triggers.Add(chk);
      sw.Template = tpl;
      return sw;
    }

    private Border CreateSwitchCard(string title, string sub, ToggleButton sw) {
      var box = new Border {
        CornerRadius = new CornerRadius(11),
        Background = _t.SurfaceBg,
        BorderBrush = _t.SurfaceBorder,
        BorderThickness = new Thickness(1),
        Padding = new Thickness(13, 10, 12, 10),
        Cursor = Cursors.Hand,
      };
      var g = new Grid();
      g.ColumnDefinitions.Add(new ColumnDefinition { Width = new GridLength(1, GridUnitType.Star) });
      g.ColumnDefinitions.Add(new ColumnDefinition { Width = GridLength.Auto });
      var textCol = new StackPanel { VerticalAlignment = VerticalAlignment.Center };
      textCol.Children.Add(new TextBlock {
        Text = title,
        FontSize = 12.2,
        FontWeight = FontWeights.SemiBold,
        Foreground = _t.InkPrimary,
      });
      textCol.Children.Add(new TextBlock {
        Text = sub,
        FontSize = 10.5,
        Foreground = _t.InkSecondary,
        Margin = new Thickness(0, 2, 0, 0),
      });
      g.Children.Add(textCol);
      Grid.SetColumn(sw, 1);
      g.Children.Add(sw);
      box.Child = g;
      box.MouseLeftButtonUp += (s, e) => {
        if (!_running && sw.IsEnabled && !sw.IsMouseOver) sw.IsChecked = !(sw.IsChecked ?? false);
      };
      return box;
    }

    private void SetUiState(string status, float pct) {
      Dispatcher.BeginInvoke(new Action(() => {
        _statusText.Text = status;
        float clamped = Math.Max(0f, Math.Min(1f, pct));
        double trackW = _progressTrack.ActualWidth > 0 ? _progressTrack.ActualWidth : 428;
        _progressFill.Width = Math.Round(trackW * clamped);
        _pctText.Text = clamped > 0 ? string.Format("{0:0}%", clamped * 100f) : "";
      }));
    }

    private async Task OnActionClickAsync() {
      if (_done) {
        Close();
        return;
      }
      if (_running) return;

      _running = true;
      _actionBtn.IsEnabled = false;
      _actionBtn.Content = "正在卸载…";
      _swUserData.IsEnabled = false;
      _closeBtn.IsEnabled = false;

      bool deleteData = _swUserData.IsChecked == true;
      try {
        await Task.Run(() => UninstallCore.PerformUninstall(_installDir, deleteData, SetUiState));
        _done = true;
        _running = false;
        SetUiState("Aureel 已卸载完成", 1f);
        _actionBtn.Foreground = _t.DoneFg;
        _actionBtn.Template = CreateActionButton("完成", _t.DoneBg, _t.DoneHover, _t.DoneFg).Template;
        _actionBtn.Content = "完成";
        _actionBtn.IsEnabled = true;
        _closeBtn.IsEnabled = true;
      } catch (Exception ex) {
        _running = false;
        _actionBtn.IsEnabled = true;
        _actionBtn.Content = "重试卸载";
        _swUserData.IsEnabled = true;
        _closeBtn.IsEnabled = true;
        SetUiState("卸载出错：" + ex.Message, 0f);
      }
    }
  }

  internal static class UninstallCore {
    public static string ResolveInstallDir() {
      try {
        using (var key = Registry.CurrentUser.OpenSubKey(@"Software\Microsoft\Windows\CurrentVersion\Uninstall\Aureel")) {
          if (key != null) {
            string regDir = key.GetValue("InstallLocation") as string;
            if (!string.IsNullOrWhiteSpace(regDir) && Directory.Exists(regDir)) return regDir;
          }
        }
      } catch {}
      string exeDir = System.IO.Path.GetDirectoryName(Assembly.GetExecutingAssembly().Location) ?? "";
      return exeDir;
    }

    public static void PerformUninstall(string installDir, bool deleteUserData, Action<string, float> onProgress) {
      onProgress("正在关闭运行中的 Aureel…", 0.08f);
      foreach (var p in Process.GetProcessesByName("Aureel")) {
        try { p.Kill(); p.WaitForExit(2500); } catch {}
      }
      Thread.Sleep(260);

      onProgress("正在移除快捷方式与注册表信息…", 0.20f);
      try {
        string desktopLnk = System.IO.Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.DesktopDirectory), "Aureel.lnk");
        if (File.Exists(desktopLnk)) File.Delete(desktopLnk);
      } catch {}
      try {
        string startDir = System.IO.Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.Programs), "Aureel");
        if (Directory.Exists(startDir)) Directory.Delete(startDir, true);
      } catch {}
      try {
        Registry.CurrentUser.DeleteSubKeyTree(@"Software\Microsoft\Windows\CurrentVersion\Uninstall\Aureel", false);
      } catch {}
      try {
        Registry.CurrentUser.DeleteSubKeyTree(@"Software\Classes\AppUserModelId\com.aureel.music", false);
      } catch {}

      if (deleteUserData) {
        onProgress("正在清理用户凭证与配置数据…", 0.34f);
        string appData = Environment.GetFolderPath(Environment.SpecialFolder.ApplicationData);
        foreach (var name in new[] { "Aureel", "aureel-desktop", "WalnutArchive" }) {
          try {
            string p = System.IO.Path.Combine(appData, name);
            if (Directory.Exists(p)) Directory.Delete(p, true);
          } catch {}
        }
      }

      string selfPath = System.IO.Path.GetFullPath(Assembly.GetExecutingAssembly().Location);
      if (!string.IsNullOrWhiteSpace(installDir) && Directory.Exists(installDir)) {
        // 安全校验：确保目录内包含 Aureel 标记文件或自身，绝不误删根目录
        string fullInstall = System.IO.Path.GetFullPath(installDir);
        if (fullInstall.Length > 6 && (File.Exists(System.IO.Path.Combine(fullInstall, "Aureel.exe")) || selfPath.StartsWith(fullInstall, StringComparison.OrdinalIgnoreCase))) {
          var files = new List<string>();
          try {
            files.AddRange(Directory.EnumerateFiles(fullInstall, "*", SearchOption.AllDirectories));
          } catch {}
          int total = Math.Max(1, files.Count);
          int done = 0;
          foreach (var f in files) {
            done++;
            if (string.Equals(System.IO.Path.GetFullPath(f), selfPath, StringComparison.OrdinalIgnoreCase)) continue;
            try {
              File.SetAttributes(f, FileAttributes.Normal);
              File.Delete(f);
            } catch {}
            if (done % 16 == 0 || done == total) {
              float p = 0.38f + 0.54f * ((float)done / total);
              onProgress(string.Format("正在移除程序文件 ({0}/{1})…", done, total), p);
            }
          }
          // 清理空子目录
          try {
            var dirs = new List<string>(Directory.EnumerateDirectories(fullInstall, "*", SearchOption.AllDirectories));
            dirs.Sort((a, b) => b.Length.CompareTo(a.Length));
            foreach (var d in dirs) {
              try { Directory.Delete(d, true); } catch {}
            }
          } catch {}
        }
      }
      onProgress("卸载完成", 1f);
    }

    public static void ScheduleSelfCleanup(string installDir) {
      try {
        string selfPath = System.IO.Path.GetFullPath(Assembly.GetExecutingAssembly().Location);
        string fullInstall = string.IsNullOrWhiteSpace(installDir) ? "" : System.IO.Path.GetFullPath(installDir);
        string cmdArgs = "/c ping 127.0.0.1 -n 2 >nul & del /f /q \"" + selfPath + "\"";
        if (fullInstall.Length > 6 && selfPath.StartsWith(fullInstall, StringComparison.OrdinalIgnoreCase)) {
          cmdArgs += " & rmdir /s /q \"" + fullInstall + "\"";
        }
        Process.Start(new ProcessStartInfo {
          FileName = "cmd.exe",
          Arguments = cmdArgs,
          UseShellExecute = false,
          CreateNoWindow = true,
          WindowStyle = ProcessWindowStyle.Hidden,
        });
      } catch {}
    }
  }

  internal static class Program {
    [STAThread]
    private static void Main(string[] args) {
      string installDir = UninstallCore.ResolveInstallDir();
      if (args != null && args.Length > 0 && string.Equals(args[0], "--silent", StringComparison.OrdinalIgnoreCase)) {
        UninstallCore.PerformUninstall(installDir, false, (s, p) => {});
        UninstallCore.ScheduleSelfCleanup(installDir);
        return;
      }
      var app = new Application();
      app.Run(new UninstallWindow(installDir));
    }
  }
}
