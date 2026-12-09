using System;
using System.Collections.Generic;
using System.ComponentModel;
using System.Diagnostics;
using System.IO;
using System.IO.Compression;
using System.Reflection;
using System.Runtime.InteropServices;
using System.Runtime.InteropServices.ComTypes;
using System.Text;
using System.Threading;
using System.Threading.Tasks;
using System.Windows;
using System.Windows.Controls;
using System.Windows.Controls.Primitives;
using System.Windows.Input;
using System.Windows.Media;
using System.Windows.Media.Animation;
using System.Windows.Media.Effects;
using System.Windows.Shapes;
using Microsoft.Win32;

[assembly: AssemblyTitle("Aureel Setup")]
[assembly: AssemblyProduct("Aureel")]
[assembly: AssemblyCompany("Aureel")]
[assembly: AssemblyVersion("__APP_VERSION_ASM__")]
[assembly: AssemblyFileVersion("__APP_VERSION_ASM__")]

namespace AureelSetup {
  internal static class BuildMeta {
    public const string Version = "__APP_VERSION__";
  }
  internal sealed class SubReadStream : Stream {
    private readonly Stream _inner;
    private readonly long _offset;
    private readonly long _length;
    private long _pos;

    public SubReadStream(Stream inner, long offset, long length) {
      _inner = inner;
      _offset = offset;
      _length = length;
      _pos = 0;
      _inner.Seek(_offset, SeekOrigin.Begin);
    }

    public override bool CanRead { get { return true; } }
    public override bool CanSeek { get { return true; } }
    public override bool CanWrite { get { return false; } }
    public override long Length { get { return _length; } }
    public override long Position {
      get { return _pos; }
      set { Seek(value, SeekOrigin.Begin); }
    }

    public override void Flush() {}
    public override int Read(byte[] buffer, int offset, int count) {
      long remain = _length - _pos;
      if (remain <= 0) return 0;
      if (count > remain) count = (int)remain;
      _inner.Seek(_offset + _pos, SeekOrigin.Begin);
      int n = _inner.Read(buffer, offset, count);
      _pos += n;
      return n;
    }

    public override long Seek(long offset, SeekOrigin origin) {
      long target = origin == SeekOrigin.Begin ? offset
        : origin == SeekOrigin.Current ? _pos + offset
        : _length + offset;
      if (target < 0) target = 0;
      if (target > _length) target = _length;
      _pos = target;
      return _pos;
    }

    public override void SetLength(long value) { throw new NotSupportedException(); }
    public override void Write(byte[] buffer, int offset, int count) { throw new NotSupportedException(); }
  }

  internal sealed class ThemePalette {
    public readonly bool IsLight;
    public readonly SolidColorBrush CardBg;
    public readonly SolidColorBrush CardBorder;
    public readonly SolidColorBrush SurfaceBg;
    public readonly SolidColorBrush SurfaceBorder;
    public readonly SolidColorBrush InkPrimary;
    public readonly SolidColorBrush InkSecondary;
    public readonly SolidColorBrush PrimaryBtnBg;
    public readonly SolidColorBrush PrimaryBtnHover;
    public readonly SolidColorBrush PrimaryBtnFg;
    public readonly SolidColorBrush SecBtnBg;
    public readonly SolidColorBrush SecBtnHover;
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
        PrimaryBtnBg  = B(255, 17,  18,  20);
        PrimaryBtnHover = B(255, 38, 40, 46);
        PrimaryBtnFg  = B(255, 255, 255, 255);
        SecBtnBg      = B(255, 255, 255, 255);
        SecBtnHover   = B(255, 236, 238, 242);
        TrackBg       = B(255, 229, 231, 235);
        TrackFill     = B(255, 17,  18,  20);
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
        PrimaryBtnBg  = B(255, 244, 245, 247);
        PrimaryBtnHover = B(255, 255, 255, 255);
        PrimaryBtnFg  = B(255, 15,  16,  19);
        SecBtnBg      = B(255, 42,  44,  51);
        SecBtnHover   = B(255, 54,  56,  65);
        TrackBg       = B(255, 44,  46,  54);
        TrackFill     = B(255, 244, 245, 247);
        SwitchOff     = B(255, 62,  65,  75);
        SwitchOn      = B(255, 244, 245, 247);
        SwitchKnobOff = B(255, 235, 237, 242);
        SwitchKnobOn  = B(255, 17,  18,  20);
        CloseHover    = B(24,  255, 255, 255);
      }
    }
  }

  internal sealed class InstallerWindow : Window {
    private readonly ThemePalette _t;
    private readonly TextBox _pathBox;
    private readonly Button _browseBtn;
    private readonly ToggleButton _swDesktop;
    private readonly ToggleButton _swLaunch;
    private readonly Button _installBtn;
    private readonly Button _closeBtn;
    private readonly TextBlock _statusText;
    private readonly TextBlock _pctText;
    private readonly Border _progressFill;
    private readonly Border _progressTrack;
    private readonly RotateTransform _orbitRot = new RotateTransform(0, 26, 26);
    private bool _installing;
    private bool _done;
    private string _installedExe = "";

    public InstallerWindow(string autoUpdateDir = null, bool autoLaunchOnUpdate = true) {
      _t = new ThemePalette(ThemePalette.DetectLightTheme());
      bool isAutoUpdate = !string.IsNullOrWhiteSpace(autoUpdateDir);
      Title = isAutoUpdate ? ("正在更新 Aureel v" + BuildMeta.Version) : ("Aureel v" + BuildMeta.Version + " 安装程序");
      Width = 588;
      SizeToContent = SizeToContent.Height;
      MinHeight = 488;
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
          BlurRadius = 32,
          ShadowDepth = 10,
          Direction = 270,
          Opacity = _t.IsLight ? 0.18 : 0.55,
        },
      };

      // 使用纵向 StackPanel + SizeToContent.Height，任何 Windows DPI 缩放与中文字体下绝不挤压裁切底部状态文字
      var content = new StackPanel {
        Margin = new Thickness(28, 22, 28, 24),
      };

      // 1) 顶部栏
      var headerBar = new Grid { Margin = new Thickness(0, 0, 0, 18) };
      headerBar.ColumnDefinitions.Add(new ColumnDefinition { Width = new GridLength(1, GridUnitType.Star) });
      headerBar.ColumnDefinitions.Add(new ColumnDefinition { Width = GridLength.Auto });

      var topMeta = new TextBlock {
        Text = "AUREEL SETUP  ·  WINDOWS X64",
        FontFamily = new FontFamily("Consolas, Segoe UI"),
        FontSize = 10.5,
        FontWeight = FontWeights.SemiBold,
        Foreground = _t.InkSecondary,
        VerticalAlignment = VerticalAlignment.Center,
      };
      headerBar.Children.Add(topMeta);

      _closeBtn = CreateCloseButton();
      _closeBtn.Click += (s, e) => { if (!_installing) Close(); };
      Grid.SetColumn(_closeBtn, 1);
      headerBar.Children.Add(_closeBtn);
      content.Children.Add(headerBar);

      // 2) Hero 区：全新原创极简 Aureel 折拱 A 徽标
      var heroGrid = new Grid { Margin = new Thickness(0, 0, 0, 22) };
      heroGrid.ColumnDefinitions.Add(new ColumnDefinition { Width = GridLength.Auto });
      heroGrid.ColumnDefinitions.Add(new ColumnDefinition { Width = new GridLength(1, GridUnitType.Star) });

      var badge = BuildAureelBadge();
      badge.Margin = new Thickness(0, 0, 16, 0);
      heroGrid.Children.Add(badge);

      var titleCol = new StackPanel { VerticalAlignment = VerticalAlignment.Center };
      var titleRow = new StackPanel { Orientation = Orientation.Horizontal, VerticalAlignment = VerticalAlignment.Center };
      titleRow.Children.Add(new TextBlock {
        Text = "Aureel",
        FontSize = 23,
        FontWeight = FontWeights.Bold,
        Foreground = _t.InkPrimary,
        VerticalAlignment = VerticalAlignment.Center,
      });
      titleRow.Children.Add(new Border {
        CornerRadius = new CornerRadius(6),
        Background = _t.SurfaceBg,
        BorderBrush = _t.SurfaceBorder,
        BorderThickness = new Thickness(1),
        Padding = new Thickness(7, 2, 7, 2),
        Margin = new Thickness(10, 2, 0, 0),
        VerticalAlignment = VerticalAlignment.Center,
        Child = new TextBlock {
          Text = "v" + BuildMeta.Version,
          FontFamily = new FontFamily("Consolas"),
          FontSize = 10.5,
          FontWeight = FontWeights.SemiBold,
          Foreground = _t.InkSecondary,
        },
      });
      titleCol.Children.Add(titleRow);

      titleCol.Children.Add(new TextBlock {
        Text = "多源沉浸声学终端 · 独立零依赖 · 支持系统标准卸载",
        FontSize = 12,
        Foreground = _t.InkSecondary,
        Margin = new Thickness(0, 6, 0, 0),
      });

      Grid.SetColumn(titleCol, 1);
      heroGrid.Children.Add(titleCol);
      content.Children.Add(heroGrid);

      // 3) 安装目录选择
      var pathLabel = new TextBlock {
        Text = "安装位置",
        FontSize = 11.5,
        FontWeight = FontWeights.Medium,
        Foreground = _t.InkSecondary,
        Margin = new Thickness(2, 0, 0, 7),
      };
      content.Children.Add(pathLabel);

      string defaultDir = System.IO.Path.Combine(
        Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
        "Programs",
        "Aureel");

      var pathShell = new Border {
        CornerRadius = new CornerRadius(11),
        Background = _t.SurfaceBg,
        BorderBrush = _t.SurfaceBorder,
        BorderThickness = new Thickness(1),
        Padding = new Thickness(12, 4, 5, 4),
        Margin = new Thickness(0, 0, 0, 14),
      };
      var pathGrid = new Grid();
      pathGrid.ColumnDefinitions.Add(new ColumnDefinition { Width = new GridLength(1, GridUnitType.Star) });
      pathGrid.ColumnDefinitions.Add(new ColumnDefinition { Width = GridLength.Auto });

      _pathBox = new TextBox {
        Text = defaultDir,
        FontFamily = new FontFamily("Consolas, Microsoft YaHei UI"),
        FontSize = 12,
        Foreground = _t.InkPrimary,
        CaretBrush = _t.InkPrimary,
        Background = Brushes.Transparent,
        BorderThickness = new Thickness(0),
        VerticalContentAlignment = VerticalAlignment.Center,
        Padding = new Thickness(0, 6, 8, 6),
      };
      pathGrid.Children.Add(_pathBox);

      _browseBtn = CreateSecondaryButton("浏览…");
      _browseBtn.Click += OnBrowseClick;
      Grid.SetColumn(_browseBtn, 1);
      pathGrid.Children.Add(_browseBtn);
      pathShell.Child = pathGrid;
      content.Children.Add(pathShell);

      // 4) 开关选项行
      var optsGrid = new Grid { Margin = new Thickness(0, 0, 0, 18) };
      optsGrid.ColumnDefinitions.Add(new ColumnDefinition { Width = new GridLength(1, GridUnitType.Star) });
      optsGrid.ColumnDefinitions.Add(new ColumnDefinition { Width = new GridLength(10) });
      optsGrid.ColumnDefinitions.Add(new ColumnDefinition { Width = new GridLength(1, GridUnitType.Star) });

      _swDesktop = CreateToggleSwitch(true);
      _swLaunch = CreateToggleSwitch(true);
      var cardOpt1 = CreateSwitchCard("桌面快捷方式", "在桌面创建 Aureel 图标", _swDesktop);
      var cardOpt2 = CreateSwitchCard("安装后启动", "安装完毕自动打开应用", _swLaunch);
      Grid.SetColumn(cardOpt1, 0);
      Grid.SetColumn(cardOpt2, 2);
      optsGrid.Children.Add(cardOpt1);
      optsGrid.Children.Add(cardOpt2);
      content.Children.Add(optsGrid);

      // 5) 底部进度区与安装按钮（留足文字行高与左右间距，彻底杜绝上下半截裁切或挤压百分比）
      var bottomStack = new StackPanel { Margin = new Thickness(0, 4, 0, 0) };

      var statusGrid = new Grid { MinHeight = 22, Margin = new Thickness(2, 0, 2, 8) };
      statusGrid.ColumnDefinitions.Add(new ColumnDefinition { Width = new GridLength(1, GridUnitType.Star) });
      statusGrid.ColumnDefinitions.Add(new ColumnDefinition { Width = GridLength.Auto });

      _statusText = new TextBlock {
        Text = "准备就绪，点击下方按钮开始安装",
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
        Margin = new Thickness(0, 0, 0, 16),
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

      _installBtn = CreatePrimaryButton("安装 Aureel");
      _installBtn.Click += async (s, e) => await OnPrimaryClickAsync();
      bottomStack.Children.Add(_installBtn);

      content.Children.Add(bottomStack);
      card.Child = content;
      outerHost.Children.Add(card);
      Content = outerHost;

      MouseLeftButtonDown += (s, e) => {
        if (e.ButtonState == MouseButtonState.Pressed && !(e.OriginalSource is TextBox)) {
          try { DragMove(); } catch {}
        }
      };
      KeyDown += (s, e) => {
        if (e.Key == Key.Escape && !_installing) Close();
      };

      if (isAutoUpdate) {
        _pathBox.Text = autoUpdateDir.Trim();
        _swLaunch.IsChecked = autoLaunchOnUpdate;
        _statusText.Text = "准备自动更新至 Aureel v" + BuildMeta.Version + "…";
        Loaded += async (s, e) => {
          await Task.Delay(320);
          await OnPrimaryClickAsync();
        };
      }
    }

    private Border BuildAureelBadge() {
      var bg = new SolidColorBrush(Color.FromRgb(17, 24, 36));
      bg.Freeze();

      var badge = new Border {
        Width = 54,
        Height = 54,
        CornerRadius = new CornerRadius(15),
        Background = bg,
      };

      var canvas = new Canvas { Width = 64, Height = 64 };

      // 流畅纯白圆拱 A（与 Aureel 主应用图标 1:1 几何同源）
      canvas.Children.Add(new System.Windows.Shapes.Path {
        Data = Geometry.Parse(
          "M 11.77 48.51 L 22.74 21.35 A 9.98 9.98 0 0 1 41.26 21.35 L 52.23 48.51 " +
          "L 51.17 48.51 A 8.45 8.45 0 0 1 43.33 43.23 L 35.44 23.70 A 3.71 3.71 0 0 0 28.56 23.70 " +
          "L 20.67 43.23 A 8.45 8.45 0 0 1 12.83 48.51 Z"),
        Fill = Brushes.White,
      });

      // 中心声核圆点
      var dot = new Ellipse {
        Width = 8.70,
        Height = 8.70,
        Fill = Brushes.White,
      };
      Canvas.SetLeft(dot, 32.0 - 4.35);
      Canvas.SetTop(dot, 36.61 - 4.35);
      canvas.Children.Add(dot);

      badge.Child = new Viewbox {
        Width = 54,
        Height = 54,
        Stretch = Stretch.Uniform,
        Child = canvas,
      };
      return badge;
    }

    private void SetOrbitSpinning(bool spin) {
      if (spin) {
        var anim = new DoubleAnimation(0, 360, new Duration(TimeSpan.FromSeconds(2.4))) {
          RepeatBehavior = RepeatBehavior.Forever,
        };
        _orbitRot.BeginAnimation(RotateTransform.AngleProperty, anim);
      } else {
        _orbitRot.BeginAnimation(RotateTransform.AngleProperty, null);
      }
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

      var dis = new Trigger { Property = UIElement.IsEnabledProperty, Value = false };
      dis.Setters.Add(new Setter(UIElement.OpacityProperty, 0.35));
      tpl.Triggers.Add(dis);

      btn.Template = tpl;
      return btn;
    }

    private Button CreateSecondaryButton(string text) {
      var btn = new Button {
        Content = text,
        Height = 30,
        Padding = new Thickness(12, 0, 12, 0),
        Cursor = Cursors.Hand,
        FontSize = 11.5,
        FontWeight = FontWeights.Medium,
        Foreground = _t.InkPrimary,
      };
      var tpl = new ControlTemplate(typeof(Button));
      var bd = new FrameworkElementFactory(typeof(Border));
      bd.Name = "bd";
      bd.SetValue(Border.CornerRadiusProperty, new CornerRadius(8));
      bd.SetValue(Border.BackgroundProperty, _t.SecBtnBg);
      bd.SetValue(Border.BorderBrushProperty, _t.SurfaceBorder);
      bd.SetValue(Border.BorderThicknessProperty, new Thickness(1));
      bd.SetValue(Border.PaddingProperty, new Thickness(12, 0, 12, 0));
      var cp = new FrameworkElementFactory(typeof(ContentPresenter));
      cp.SetValue(ContentPresenter.HorizontalAlignmentProperty, HorizontalAlignment.Center);
      cp.SetValue(ContentPresenter.VerticalAlignmentProperty, VerticalAlignment.Center);
      bd.AppendChild(cp);
      tpl.VisualTree = bd;

      var hover = new Trigger { Property = UIElement.IsMouseOverProperty, Value = true };
      hover.Setters.Add(new Setter(Border.BackgroundProperty, _t.SecBtnHover, "bd"));
      tpl.Triggers.Add(hover);

      var dis = new Trigger { Property = UIElement.IsEnabledProperty, Value = false };
      dis.Setters.Add(new Setter(UIElement.OpacityProperty, 0.45));
      tpl.Triggers.Add(dis);

      btn.Template = tpl;
      return btn;
    }

    private Button CreatePrimaryButton(string text) {
      var btn = new Button {
        Content = text,
        Height = 42,
        Cursor = Cursors.Hand,
        FontSize = 13.5,
        FontWeight = FontWeights.SemiBold,
        Foreground = _t.PrimaryBtnFg,
      };
      var tpl = new ControlTemplate(typeof(Button));
      var bd = new FrameworkElementFactory(typeof(Border));
      bd.Name = "bd";
      bd.SetValue(Border.CornerRadiusProperty, new CornerRadius(11));
      bd.SetValue(Border.BackgroundProperty, _t.PrimaryBtnBg);
      var cp = new FrameworkElementFactory(typeof(ContentPresenter));
      cp.SetValue(ContentPresenter.HorizontalAlignmentProperty, HorizontalAlignment.Center);
      cp.SetValue(ContentPresenter.VerticalAlignmentProperty, VerticalAlignment.Center);
      bd.AppendChild(cp);
      tpl.VisualTree = bd;

      var hover = new Trigger { Property = UIElement.IsMouseOverProperty, Value = true };
      hover.Setters.Add(new Setter(Border.BackgroundProperty, _t.PrimaryBtnHover, "bd"));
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
        if (!_installing && sw.IsEnabled && !sw.IsMouseOver) {
          sw.IsChecked = !(sw.IsChecked ?? false);
        }
      };
      return box;
    }

    private void OnBrowseClick(object sender, RoutedEventArgs e) {
      if (_installing) return;
      using (var dlg = new System.Windows.Forms.FolderBrowserDialog()) {
        dlg.Description = "选择 Aureel 安装目录";
        dlg.SelectedPath = Directory.Exists(_pathBox.Text)
          ? _pathBox.Text
          : Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData);
        if (dlg.ShowDialog() == System.Windows.Forms.DialogResult.OK) {
          string p = dlg.SelectedPath;
          if (!p.EndsWith("Aureel", StringComparison.OrdinalIgnoreCase)) {
            p = System.IO.Path.Combine(p, "Aureel");
          }
          _pathBox.Text = p;
        }
      }
    }

    private void SetUiState(string status, float pct) {
      Dispatcher.BeginInvoke(new Action(() => {
        _statusText.Text = status;
        float clamped = Math.Max(0f, Math.Min(1f, pct));
        double trackW = _progressTrack.ActualWidth > 0 ? _progressTrack.ActualWidth : 480;
        _progressFill.Width = Math.Round(trackW * clamped);
        _pctText.Text = clamped > 0 ? string.Format("{0:0}%", clamped * 100f) : "";
      }));
    }

    private async Task OnPrimaryClickAsync() {
      if (_done) {
        LaunchInstalledApp();
        Close();
        return;
      }
      if (_installing) return;

      string targetDir = (_pathBox.Text ?? "").Trim();
      if (string.IsNullOrEmpty(targetDir)) {
        MessageBox.Show(this, "请选择有效的安装目录。", "Aureel", MessageBoxButton.OK, MessageBoxImage.Warning);
        return;
      }

      _installing = true;
      _installBtn.IsEnabled = false;
      _installBtn.Content = "正在安装…";
      _pathBox.IsEnabled = false;
      _browseBtn.IsEnabled = false;
      _swDesktop.IsEnabled = false;
      _swLaunch.IsEnabled = false;
      _closeBtn.IsEnabled = false;
      SetOrbitSpinning(true);

      bool makeDesktop = _swDesktop.IsChecked == true;
      bool autoLaunch = _swLaunch.IsChecked == true;

      try {
        string exePath = await Task.Run(() => InstallerCore.PerformInstall(targetDir, makeDesktop, SetUiState));
        _installedExe = exePath;
        _done = true;
        _installing = false;
        SetOrbitSpinning(false);
        SetUiState("安装完成，可在系统「已安装的应用」中随时卸载", 1f);
        _installBtn.Content = "立即启动 Aureel";
        _installBtn.IsEnabled = true;
        _closeBtn.IsEnabled = true;

        if (autoLaunch && File.Exists(exePath)) {
          if (LaunchInstalledApp()) {
            await Task.Delay(420);
            Close();
          }
        }
      } catch (InstallIntegrityException iex) {
        _installing = false;
        SetOrbitSpinning(false);
        _installBtn.IsEnabled = true;
        _installBtn.Content = "重试安装";
        _pathBox.IsEnabled = true;
        _browseBtn.IsEnabled = true;
        _swDesktop.IsEnabled = true;
        _swLaunch.IsEnabled = true;
        _closeBtn.IsEnabled = true;
        SetUiState("核心文件可能被安全软件拦截，已中止创建快捷方式", 0f);
        string msg =
          "核心程序未能完整写入或已被安全软件拦截（缺失：" + iex.MissingSummary + "），已中止创建桌面快捷方式。\n\n" +
          "建议处理方式：\n" +
          "1. 打开安全软件（Windows 安全中心 / 360 / 火绒 / 电脑管家）的「隔离区」，将 Aureel 恢复并加入信任；\n" +
          "2. 也可在发布页下载免安装绿色版（Portable ZIP），解压后直接双击 Aureel.exe。\n\n" +
          "是否现在打开安装目录查看？";
        var res = MessageBox.Show(this, msg, "安装被拦截", MessageBoxButton.YesNo, MessageBoxImage.Warning);
        if (res == MessageBoxResult.Yes && Directory.Exists(iex.InstallDir)) {
          try { Process.Start("explorer.exe", "\"" + iex.InstallDir + "\""); } catch {}
        }
      } catch (Exception ex) {
        _installing = false;
        SetOrbitSpinning(false);
        _installBtn.IsEnabled = true;
        _installBtn.Content = "重试安装";
        _pathBox.IsEnabled = true;
        _browseBtn.IsEnabled = true;
        _swDesktop.IsEnabled = true;
        _swLaunch.IsEnabled = true;
        _closeBtn.IsEnabled = true;
        SetUiState("安装失败：" + ex.Message, 0f);
        MessageBox.Show(this, "安装过程中发生错误：\n" + ex.Message, "安装失败", MessageBoxButton.OK, MessageBoxImage.Error);
      }
    }

    private bool LaunchInstalledApp() {
      if (string.IsNullOrEmpty(_installedExe) || !File.Exists(_installedExe)) {
        MessageBox.Show(
          this,
          "未找到主程序 Aureel.exe，可能已被安全软件移入隔离区。\n请在安全软件隔离区中恢复并加入信任，或改用免安装绿色版。",
          "无法启动 Aureel",
          MessageBoxButton.OK,
          MessageBoxImage.Warning);
        return false;
      }
      try {
        Process.Start(new ProcessStartInfo {
          FileName = _installedExe,
          WorkingDirectory = System.IO.Path.GetDirectoryName(_installedExe) ?? "",
          UseShellExecute = true,
        });
        return true;
      } catch (Win32Exception wex) {
        string hint;
        if (wex.NativeErrorCode == 225 || wex.NativeErrorCode == 226 || wex.NativeErrorCode == 5) {
          hint = "系统或安全软件拦截了 Aureel.exe 的运行。\n请将其加入信任列表后重试，或右键安装目录中的 Aureel.exe 手动启动。";
        } else if (wex.NativeErrorCode == 2) {
          hint = "主程序 Aureel.exe 已被移除，请检查安全软件隔离区。";
        } else {
          hint = "无法启动 Aureel.exe：" + wex.Message;
        }
        MessageBox.Show(this, hint, "无法启动 Aureel", MessageBoxButton.OK, MessageBoxImage.Warning);
        return false;
      } catch (Exception ex) {
        MessageBox.Show(this, "无法启动 Aureel.exe：" + ex.Message, "无法启动 Aureel", MessageBoxButton.OK, MessageBoxImage.Warning);
        return false;
      }
    }
  }

  internal sealed class InstallIntegrityException : Exception {
    public readonly string InstallDir;
    public readonly string MissingSummary;
    public InstallIntegrityException(string installDir, string missingSummary)
      : base("核心文件完整性校验未通过：" + missingSummary) {
      InstallDir = installDir;
      MissingSummary = missingSummary;
    }
  }

  internal sealed class InstallOptions {
    public bool CreateDesktopShortcut = true;
    public bool RegisterSystem = true;
    public string CustomShortcutDir = null;
  }

  [ComImport]
  [Guid("00021401-0000-0000-C000-000000000046")]
  internal class ShellLink {}

  [ComImport]
  [InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  [Guid("000214F9-0000-0000-C000-000000000046")]
  internal interface IShellLinkW {
    void GetPath([Out, MarshalAs(UnmanagedType.LPWStr)] StringBuilder pszFile, int cchMaxPath, IntPtr pfd, int fFlags);
    void GetIDList(out IntPtr ppidl);
    void SetIDList(IntPtr pidl);
    void GetDescription([Out, MarshalAs(UnmanagedType.LPWStr)] StringBuilder pszName, int cchMaxName);
    void SetDescription([MarshalAs(UnmanagedType.LPWStr)] string pszName);
    void GetWorkingDirectory([Out, MarshalAs(UnmanagedType.LPWStr)] StringBuilder pszDir, int cchMaxPath);
    void SetWorkingDirectory([MarshalAs(UnmanagedType.LPWStr)] string pszDir);
    void GetArguments([Out, MarshalAs(UnmanagedType.LPWStr)] StringBuilder pszArgs, int cchMaxPath);
    void SetArguments([MarshalAs(UnmanagedType.LPWStr)] string pszArgs);
    void GetHotkey(out short pwHotkey);
    void SetHotkey(short wHotkey);
    void GetShowCmd(out int piShowCmd);
    void SetShowCmd(int iShowCmd);
    void GetIconLocation([Out, MarshalAs(UnmanagedType.LPWStr)] StringBuilder pszIconPath, int cchIconPath, out int piIcon);
    void SetIconLocation([MarshalAs(UnmanagedType.LPWStr)] string pszIconPath, int iIcon);
    void SetRelativePath([MarshalAs(UnmanagedType.LPWStr)] string pszPathRel, int dwReserved);
    void Resolve(IntPtr hwnd, int fFlags);
    void SetPath([MarshalAs(UnmanagedType.LPWStr)] string pszFile);
  }

  internal static class InstallerCore {
    private static readonly byte[] Magic = Encoding.ASCII.GetBytes("WNARCZIP");
    private static readonly int[] RetryDelaysMs = new[] { 150, 300, 450, 650, 850, 1000, 1100 };

    public static string PerformInstall(string installDir, bool createDesktopShortcut, Action<string, float> onProgress) {
      var opts = new InstallOptions {
        CreateDesktopShortcut = createDesktopShortcut,
        RegisterSystem = true,
        CustomShortcutDir = null,
      };
      return PerformInstall(installDir, opts, onProgress);
    }

    public static string PerformInstall(string installDir, InstallOptions opts, Action<string, float> onProgress) {
      if (opts == null) opts = new InstallOptions();

      if (opts.RegisterSystem) {
        onProgress("正在等待旧版本退出…", 0.03f);
        // Gracefully wait up to 4.5s for running Aureel to flush prefs and exit before forcing kill
        for (int waitRound = 0; waitRound < 15; waitRound++) {
          if (Process.GetProcessesByName("Aureel").Length == 0) break;
          Thread.Sleep(300);
        }
        foreach (var p in Process.GetProcessesByName("Aureel")) {
          try { p.Kill(); p.WaitForExit(2500); } catch {}
        }
        Thread.Sleep(260);
      }

      installDir = System.IO.Path.GetFullPath(installDir);
      onProgress("正在校验内置安装包载荷…", 0.06f);
      string selfPath = Assembly.GetExecutingAssembly().Location;
      long payloadOffset;
      long payloadLength;

      using (var fs = new FileStream(selfPath, FileMode.Open, FileAccess.Read, FileShare.Read)) {
        if (fs.Length < 32) throw new InvalidOperationException("安装包结构损坏。");
        fs.Seek(-16, SeekOrigin.End);
        byte[] trailer = new byte[16];
        fs.Read(trailer, 0, 16);
        for (int i = 0; i < 8; i++) {
          if (trailer[i] != Magic[i]) throw new InvalidOperationException("未检测到内置安装包载荷。");
        }
        payloadOffset = BitConverter.ToInt64(trailer, 8);
        payloadLength = (fs.Length - 16) - payloadOffset;
        if (payloadOffset <= 0 || payloadLength <= 0) throw new InvalidOperationException("内置载荷偏移无效。");

        Directory.CreateDirectory(installDir);

        using (var sub = new SubReadStream(fs, payloadOffset, payloadLength))
        using (var zip = new ZipArchive(sub, ZipArchiveMode.Read)) {
          int total = Math.Max(1, zip.Entries.Count);
          int done = 0;
          string fullDestRoot = System.IO.Path.GetFullPath(installDir);
          if (!fullDestRoot.EndsWith(System.IO.Path.DirectorySeparatorChar.ToString())) {
            fullDestRoot += System.IO.Path.DirectorySeparatorChar;
          }

          foreach (var entry in zip.Entries) {
            done++;
            string rel = entry.FullName.Replace('/', System.IO.Path.DirectorySeparatorChar);
            string destPath = System.IO.Path.GetFullPath(System.IO.Path.Combine(installDir, rel));
            if (!destPath.StartsWith(fullDestRoot, StringComparison.OrdinalIgnoreCase)) continue;

            if (string.IsNullOrEmpty(entry.Name) || rel.EndsWith(System.IO.Path.DirectorySeparatorChar.ToString())) {
              Directory.CreateDirectory(destPath);
            } else {
              string parent = System.IO.Path.GetDirectoryName(destPath);
              if (!string.IsNullOrEmpty(parent)) Directory.CreateDirectory(parent);
              for (int attempt = 0; attempt <= RetryDelaysMs.Length; attempt++) {
                try {
                  using (var src = entry.Open())
                  using (var dst = new FileStream(destPath, FileMode.Create, FileAccess.Write, FileShare.None)) {
                    src.CopyTo(dst, 65536);
                  }
                  break;
                } catch (IOException) {
                  if (attempt >= RetryDelaysMs.Length) throw;
                  Thread.Sleep(RetryDelaysMs[attempt]);
                } catch (UnauthorizedAccessException) {
                  if (attempt >= RetryDelaysMs.Length) throw;
                  Thread.Sleep(RetryDelaysMs[attempt]);
                }
              }
            }
            if (done % 12 == 0 || done == total) {
              float p = 0.08f + 0.80f * ((float)done / total);
              onProgress(string.Format("正在释放核心组件 ({0}/{1})…", done, total), p);
            }
          }
        }
      }

      string exePath = System.IO.Path.Combine(installDir, "Aureel.exe");
      string ffmpegPath = System.IO.Path.Combine(installDir, "ffmpeg.dll");
      string mainCjsPath = System.IO.Path.Combine(installDir, "resources", "app", "main.cjs");
      string uninstallExe = System.IO.Path.Combine(installDir, "Uninstall Aureel.exe");
      string iconPngPath = System.IO.Path.Combine(installDir, "resources", "app", "icon.png");
      string iconIcoPath = System.IO.Path.Combine(installDir, "resources", "app", "icon.ico");

      // 解压后安全自检：等待实时查杀扫描窗口后，确认核心可执行与入口文件真实存在再建快捷方式（杜绝空壳白快捷方式）
      onProgress("正在校验核心程序完整性…", 0.90f);
      Thread.Sleep(450);
      var missing = new List<string>();
      if (!File.Exists(exePath) || new FileInfo(exePath).Length < 10L * 1024L * 1024L) missing.Add("Aureel.exe");
      if (!File.Exists(ffmpegPath) || new FileInfo(ffmpegPath).Length < 100L * 1024L) missing.Add("ffmpeg.dll");
      if (!File.Exists(mainCjsPath) || new FileInfo(mainCjsPath).Length < 1024L) missing.Add("resources\\app\\main.cjs");
      if (missing.Count > 0) {
        throw new InstallIntegrityException(installDir, string.Join("、", missing.ToArray()));
      }

      // 清理旧版本可能残留的 Uninstall.cmd 与 trim-ws.exe
      try {
        string legacyCmd = System.IO.Path.Combine(installDir, "Uninstall.cmd");
        if (File.Exists(legacyCmd)) File.Delete(legacyCmd);
      } catch {}
      try {
        string legacyTrim = System.IO.Path.Combine(installDir, "resources", "app", "trim-ws.exe");
        if (File.Exists(legacyTrim)) File.Delete(legacyTrim);
      } catch {}

      onProgress("正在创建快捷方式…", 0.93f);
      if (!string.IsNullOrEmpty(opts.CustomShortcutDir)) {
        Directory.CreateDirectory(opts.CustomShortcutDir);
        string customLnk = System.IO.Path.Combine(opts.CustomShortcutDir, "Aureel.lnk");
        CreateShortcut(customLnk, exePath, installDir, exePath, 0, "Aureel");
      } else if (opts.CreateDesktopShortcut) {
        string desktopLnk = System.IO.Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.DesktopDirectory), "Aureel.lnk");
        CreateShortcut(desktopLnk, exePath, installDir, exePath, 0, "Aureel");
      }

      if (opts.RegisterSystem) {
        // 严格单图标：开始菜单仅创建唯一一个 Aureel 快捷方式，不建第二卸载图标，图标直接指向 Aureel.exe 内嵌资源
        string startMenuDir = System.IO.Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.Programs), "Aureel");
        Directory.CreateDirectory(startMenuDir);
        string startLnk = System.IO.Path.Combine(startMenuDir, "Aureel.lnk");
        CreateShortcut(startLnk, exePath, installDir, exePath, 0, "Aureel");
        try {
          string oldUninstallLnk = System.IO.Path.Combine(startMenuDir, "卸载 Aureel.lnk");
          if (File.Exists(oldUninstallLnk)) File.Delete(oldUninstallLnk);
        } catch {}

        onProgress("正在注册系统应用与卸载器…", 0.96f);
        long totalBytes = 0;
        try {
          foreach (var f in Directory.EnumerateFiles(installDir, "*", SearchOption.AllDirectories)) {
            try { totalBytes += new FileInfo(f).Length; } catch {}
          }
        } catch {}

        using (var key = Registry.CurrentUser.CreateSubKey(@"Software\Microsoft\Windows\CurrentVersion\Uninstall\Aureel")) {
          if (key != null) {
            key.SetValue("DisplayName", "Aureel", RegistryValueKind.String);
            key.SetValue("DisplayVersion", BuildMeta.Version, RegistryValueKind.String);
            key.SetValue("Publisher", "Aureel", RegistryValueKind.String);
            key.SetValue("DisplayIcon", exePath + ",0", RegistryValueKind.String);
            key.SetValue("InstallLocation", installDir, RegistryValueKind.String);
            key.SetValue("UninstallString", "\"" + uninstallExe + "\"", RegistryValueKind.String);
            key.SetValue("QuietUninstallString", "\"" + uninstallExe + "\" --silent", RegistryValueKind.String);
            key.SetValue("EstimatedSize", (int)Math.Max(1, totalBytes / 1024), RegistryValueKind.DWord);
            key.SetValue("NoModify", 1, RegistryValueKind.DWord);
            key.SetValue("NoRepair", 1, RegistryValueKind.DWord);
          }
        }

        // 一次性注册 Windows 通知中心 AppUserModelId（替代旧版运行期 trim-ws.exe）
        try {
          using (var aumidKey = Registry.CurrentUser.CreateSubKey(@"Software\Classes\AppUserModelId\com.aureel.music")) {
            if (aumidKey != null) {
              aumidKey.SetValue("DisplayName", "Aureel", RegistryValueKind.String);
              string aumidIcon = File.Exists(iconPngPath) ? iconPngPath : (File.Exists(iconIcoPath) ? iconIcoPath : "");
              if (!string.IsNullOrEmpty(aumidIcon)) {
                aumidKey.SetValue("IconUri", aumidIcon, RegistryValueKind.String);
              }
            }
          }
        } catch {}

        // 通知 Windows 资源管理器与任务栏立即刷新新应用图标缓存
        try { SHChangeNotify(0x08000000, 0x0000, IntPtr.Zero, IntPtr.Zero); } catch {}
      }

      return exePath;
    }

    [DllImport("shell32.dll")]
    private static extern void SHChangeNotify(int wEventId, uint uFlags, IntPtr dwItem1, IntPtr dwItem2);

    [DllImport("shell32.dll", CharSet = CharSet.Unicode)]
    private static extern void SHChangeNotify(int wEventId, uint uFlags, string dwItem1, string dwItem2);

    private static void CreateShortcutCore(string lnkPath, string targetPath, string workDir, string iconFilePath, int iconIndex, string desc) {
      var link = (IShellLinkW)new ShellLink();
      try {
        link.SetPath(targetPath);
        link.SetWorkingDirectory(workDir);
        link.SetDescription(desc);
        if (!string.IsNullOrEmpty(iconFilePath) && File.Exists(iconFilePath)) {
          link.SetIconLocation(iconFilePath, iconIndex);
        }
        var file = (IPersistFile)link;
        file.Save(lnkPath, false);
      } finally {
        try { Marshal.FinalReleaseComObject(link); } catch {}
      }
      try { SHChangeNotify(0x00002000, 0x0005, lnkPath, null); } catch {}
    }

    private static void CreateShortcut(string lnkPath, string targetPath, string workDir, string iconFilePath, int iconIndex, string desc) {
      if (Thread.CurrentThread.GetApartmentState() == ApartmentState.STA) {
        CreateShortcutCore(lnkPath, targetPath, workDir, iconFilePath, iconIndex, desc);
        return;
      }
      Exception captured = null;
      var t = new Thread(() => {
        try {
          CreateShortcutCore(lnkPath, targetPath, workDir, iconFilePath, iconIndex, desc);
        } catch (Exception ex) {
          captured = ex;
        }
      });
      t.SetApartmentState(ApartmentState.STA);
      t.Start();
      t.Join();
      if (captured != null) throw new InvalidOperationException("创建快捷方式失败：" + captured.Message, captured);
    }
  }

  internal static class Program {
    [STAThread]
    private static void Main(string[] args) {
      if (args != null && args.Length > 0 && string.Equals(args[0], "--silent", StringComparison.OrdinalIgnoreCase)) {
        string dir = args.Length > 1 && !args[1].StartsWith("--")
          ? args[1]
          : System.IO.Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "Programs", "Aureel");
        var opts = new InstallOptions {
          CreateDesktopShortcut = true,
          RegisterSystem = true,
          CustomShortcutDir = null,
        };
        for (int i = 1; i < args.Length; i++) {
          if (string.Equals(args[i], "--no-register", StringComparison.OrdinalIgnoreCase)) {
            opts.RegisterSystem = false;
          } else if (string.Equals(args[i], "--no-shortcuts", StringComparison.OrdinalIgnoreCase)) {
            opts.CreateDesktopShortcut = false;
          } else if (string.Equals(args[i], "--shortcut-dir", StringComparison.OrdinalIgnoreCase) && i + 1 < args.Length) {
            opts.CustomShortcutDir = args[++i];
          }
        }
        InstallerCore.PerformInstall(dir, opts, (s, p) => {});
        return;
      }
      if (args != null && args.Length > 0 && string.Equals(args[0], "--update", StringComparison.OrdinalIgnoreCase)) {
        string dir = args.Length > 1 && !args[1].StartsWith("--")
          ? args[1]
          : System.IO.Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "Programs", "Aureel");
        bool launch = true;
        foreach (var a in args) {
          if (string.Equals(a, "--no-launch", StringComparison.OrdinalIgnoreCase)) launch = false;
        }
        var appUp = new Application();
        appUp.Run(new InstallerWindow(dir, launch));
        return;
      }
      var app = new Application();
      app.Run(new InstallerWindow());
    }
  }
}
