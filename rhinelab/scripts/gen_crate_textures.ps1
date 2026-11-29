Add-Type -AssemblyName System.Drawing

$outDir = "d:\播放器 - 副本\rhinelab\scripts\_gen_tex"
New-Item -ItemType Directory -Force -Path $outDir | Out-Null

function New-Canvas($w, $h) {
  $bmp = New-Object System.Drawing.Bitmap($w, $h, [System.Drawing.Imaging.PixelFormat]::Format32bppArgb)
  $g = [System.Drawing.Graphics]::FromImage($bmp)
  $g.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::AntiAlias
  $g.TextRenderingHint = [System.Drawing.Text.TextRenderingHint]::AntiAliasGridFit
  return @($bmp, $g)
}

# 1) 真实老式高密度 VFD/OLED 琥珀橙点阵仪器屏 (720x320)
$bmp, $g = New-Canvas 720 320
$g.Clear([System.Drawing.Color]::FromArgb(255, 11, 8, 5))

# 细微暗底点阵孔板
$gridBrush = New-Object System.Drawing.SolidBrush([System.Drawing.Color]::FromArgb(255, 22, 15, 8))
for ($y = 8; $y -lt 312; $y += 4) {
  for ($x = 8; $x -lt 712; $x += 4) {
    $g.FillRectangle($gridBrush, $x, $y, 2, 2)
  }
}

$amberDim  = New-Object System.Drawing.SolidBrush([System.Drawing.Color]::FromArgb(255, 185, 96, 22))
$amberMain = New-Object System.Drawing.SolidBrush([System.Drawing.Color]::FromArgb(255, 255, 162, 42))
$amberHot  = New-Object System.Drawing.SolidBrush([System.Drawing.Color]::FromArgb(255, 255, 214, 115))
$amberPen  = New-Object System.Drawing.Pen([System.Drawing.Color]::FromArgb(145, 235, 130, 28), 2)

$fTop   = New-Object System.Drawing.Font("Consolas", 22, [System.Drawing.FontStyle]::Bold)
$fBig   = New-Object System.Drawing.Font("Consolas", 64, [System.Drawing.FontStyle]::Bold)
$fSub   = New-Object System.Drawing.Font("Consolas", 19, [System.Drawing.FontStyle]::Bold)
$fTiny  = New-Object System.Drawing.Font("Consolas", 15, [System.Drawing.FontStyle]::Regular)

$g.DrawString("CH-01 // NCM", $fTop, $amberDim, 34, 24)
$g.DrawString("SYNC · 24BIT", $fTiny, $amberHot, 540, 30)
$g.DrawLine($amberPen, 34, 68, 686, 68)

# 主仪器大读数（略微暖光重影模拟荧光粉微晕）
$amberGlow = New-Object System.Drawing.SolidBrush([System.Drawing.Color]::FromArgb(65, 255, 145, 20))
$g.DrawString("TOP·01", $fBig, $amberGlow, 31, 88)
$g.DrawString("TOP·01", $fBig, $amberHot, 28, 86)

$g.DrawString("DAILY CHART", $fSub, $amberMain, 36, 186)
$g.DrawString("ARCHIVE BAY 01-18", $fTiny, $amberDim, 36, 224)

# 14 段精细 VFD 荧光电平表
$levels = @(4, 7, 9, 11, 8, 12, 10, 6, 9, 11, 7, 5, 8, 4)
for ($i = 0; $i -lt $levels.Length; $i++) {
  $bx = 382 + $i * 22
  for ($seg = 0; $seg -lt 12; $seg++) {
    $by = 266 - $seg * 13
    if ($seg -lt $levels[$i]) {
      $b = if ($seg -ge 9) { $amberHot } elseif ($seg -ge 5) { $amberMain } else { $amberDim }
      $g.FillRectangle($b, $bx, $by, 15, 8)
    } else {
      $g.FillRectangle($gridBrush, $bx, $by, 15, 8)
    }
  }
}

# 叠加细微 VFD 像素黑网格线（真实荧光点阵质感，绝不卡通）
$scanPen = New-Object System.Drawing.Pen([System.Drawing.Color]::FromArgb(115, 6, 4, 2), 1)
for ($y = 0; $y -lt 320; $y += 3) { $g.DrawLine($scanPen, 0, $y, 720, $y) }
for ($x = 0; $x -lt 720; $x += 3) { $g.DrawLine($scanPen, $x, 0, $x, 320) }

$bmp.Save("$outDir\oled_vfd.png", [System.Drawing.Imaging.ImageFormat]::Png)
$g.Dispose(); $bmp.Dispose()

# 2) 超清现代光学全息投影 HUD 卡片 (1400x560，真中英文锐利排版 + 极细光学刻度)
$bmp, $g = New-Canvas 1400 560
$g.Clear([System.Drawing.Color]::FromArgb(0, 0, 0, 0))

# 半透明极克制光学深海玻璃底
$rect = New-Object System.Drawing.Rectangle(12, 12, 1376, 536)
$bgGrad = New-Object System.Drawing.Drawing2D.LinearGradientBrush(
  $rect,
  [System.Drawing.Color]::FromArgb(128, 12, 24, 38),
  [System.Drawing.Color]::FromArgb(92, 18, 36, 54),
  22
)
$g.FillRectangle($bgGrad, $rect)

# 极细 1.5px 全息边框与四角光学取景折线
$framePen = New-Object System.Drawing.Pen([System.Drawing.Color]::FromArgb(95, 165, 215, 248), 1.5)
$g.DrawRectangle($framePen, 12, 12, 1376, 536)
$cornerPen = New-Object System.Drawing.Pen([System.Drawing.Color]::FromArgb(225, 210, 238, 255), 3)
$L = 34
$g.DrawLine($cornerPen, 12, 12, 12 + $L, 12); $g.DrawLine($cornerPen, 12, 12, 12, 12 + $L)
$g.DrawLine($cornerPen, 1388 - $L, 12, 1388, 12); $g.DrawLine($cornerPen, 1388, 12, 1388, 12 + $L)
$g.DrawLine($cornerPen, 12, 548, 12 + $L, 548); $g.DrawLine($cornerPen, 12, 548 - $L, 12, 548)
$g.DrawLine($cornerPen, 1388 - $L, 548, 1388, 548); $g.DrawLine($cornerPen, 1388, 548 - $L, 1388, 548)

# 顶栏标题与频道标签
$accentBar = New-Object System.Drawing.SolidBrush([System.Drawing.Color]::FromArgb(245, 232, 164, 72))
$g.FillRectangle($accentBar, 52, 46, 5, 42)
$fHTitle = New-Object System.Drawing.Font("Microsoft YaHei UI", 30, [System.Drawing.FontStyle]::Bold)
$fHMeta  = New-Object System.Drawing.Font("Consolas", 16, [System.Drawing.FontStyle]::Regular)
$fHNum   = New-Object System.Drawing.Font("Consolas", 23, [System.Drawing.FontStyle]::Bold)
$fHSong  = New-Object System.Drawing.Font("Microsoft YaHei UI", 24, [System.Drawing.FontStyle]::Regular)
$fHArt   = New-Object System.Drawing.Font("Microsoft YaHei UI", 18, [System.Drawing.FontStyle]::Regular)
$fHFoot  = New-Object System.Drawing.Font("Consolas", 15, [System.Drawing.FontStyle]::Regular)

$wBright = New-Object System.Drawing.SolidBrush([System.Drawing.Color]::FromArgb(245, 242, 248, 255))
$wMid    = New-Object System.Drawing.SolidBrush([System.Drawing.Color]::FromArgb(185, 195, 220, 242))
$wDim    = New-Object System.Drawing.SolidBrush([System.Drawing.Color]::FromArgb(135, 168, 204, 234))
$goldTxt = New-Object System.Drawing.SolidBrush([System.Drawing.Color]::FromArgb(245, 242, 186, 98))

$g.DrawString("热歌榜", $fHTitle, $wBright, 72, 42)
$g.DrawString("NETEASE · OFFICIAL TOPLIST  //  DAILY UPDATE", $fHMeta, $wDim, 232, 57)

$divPen = New-Object System.Drawing.Pen([System.Drawing.Color]::FromArgb(65, 170, 215, 250), 1)
$g.DrawLine($divPen, 52, 114, 1348, 114)

# Top 3 预览行
$hiRow = New-Object System.Drawing.SolidBrush([System.Drawing.Color]::FromArgb(36, 128, 196, 255))
$g.FillRectangle($hiRow, 48, 140, 1304, 84)
$tracks = @(
  @("01", "晴天", "周杰伦", "04:29"),
  @("02", "夜曲", "周杰伦", "03:46"),
  @("03", "七里香", "周杰伦", "04:59")
)
for ($i = 0; $i -lt 3; $i++) {
  $ry = 160 + $i * 102
  $t = $tracks[$i]
  $g.DrawString($t[0], $fHNum, $(if ($i -eq 0) { $goldTxt } else { $wDim }), 68, $ry + 3)
  $g.DrawString($t[1], $fHSong, $wBright, 152, $ry)
  $g.DrawString($t[2], $fHArt, $wMid, 760, $ry + 6)
  $g.DrawString($t[3], $fHMeta, $wDim, 1245, $ry + 10)
  if ($i -lt 2) {
    $g.DrawLine($divPen, 52, $ry + 72, 1348, $ry + 72)
  }
}

$g.DrawLine($divPen, 52, 476, 1348, 476)
$g.DrawString("OPTICAL PROJECTION  ·  HOVER TO INSPECT", $fHFoot, $wDim, 54, 496)
$g.DrawString("CLICK TO LOAD TAPE WALL  ->", $fHFoot, $goldTxt, 1058, 496)

$bmp.Save("$outDir\holo_hud.png", [System.Drawing.Imaging.ImageFormat]::Png)
$g.Dispose(); $bmp.Dispose()

# 3) 写实磁带 J-Card 纸标脊侧纹理图集 (18 列 x 1 行, 1800x512)
$bmp, $g = New-Canvas 1800 512
$palettes = @(
  @([System.Drawing.Color]::FromArgb(255,216,208,194), [System.Drawing.Color]::FromArgb(255,34,34,34),   [System.Drawing.Color]::FromArgb(255,172,72,56),  "A-01", "TDK SA-90"),
  @([System.Drawing.Color]::FromArgb(255,36,39,44),    [System.Drawing.Color]::FromArgb(255,222,216,204),[System.Drawing.Color]::FromArgb(255,204,154,76), "A-02", "MAXELL XLII"),
  @([System.Drawing.Color]::FromArgb(255,198,186,168), [System.Drawing.Color]::FromArgb(255,38,34,30),   [System.Drawing.Color]::FromArgb(255,58,98,128),  "A-03", "SONY UX-PRO"),
  @([System.Drawing.Color]::FromArgb(255,48,54,62),    [System.Drawing.Color]::FromArgb(255,212,208,200),[System.Drawing.Color]::FromArgb(255,190,118,62), "A-04", "DENON HD8"),
  @([System.Drawing.Color]::FromArgb(255,224,218,208), [System.Drawing.Color]::FromArgb(255,40,36,32),   [System.Drawing.Color]::FromArgb(255,48,116,102), "A-05", "FUJI ZII-90"),
  @([System.Drawing.Color]::FromArgb(255,112,68,52),   [System.Drawing.Color]::FromArgb(255,235,226,210),[System.Drawing.Color]::FromArgb(255,212,174,108),"A-06", "WALNUT REC"),
  @([System.Drawing.Color]::FromArgb(255,30,32,36),    [System.Drawing.Color]::FromArgb(255,214,210,202),[System.Drawing.Color]::FromArgb(255,168,66,58),  "A-07", "BASF CHROME"),
  @([System.Drawing.Color]::FromArgb(255,206,198,184), [System.Drawing.Color]::FromArgb(255,34,32,30),   [System.Drawing.Color]::FromArgb(255,66,86,112),  "A-08", "TDK MA-XG"),
  @([System.Drawing.Color]::FromArgb(255,54,72,88),    [System.Drawing.Color]::FromArgb(255,228,224,216),[System.Drawing.Color]::FromArgb(255,214,168,84), "A-09", "AXIA PS-II"),
  @([System.Drawing.Color]::FromArgb(255,228,222,212), [System.Drawing.Color]::FromArgb(255,32,30,28),   [System.Drawing.Color]::FromArgb(255,146,96,52),  "A-10", "SONY METAL"),
  @([System.Drawing.Color]::FromArgb(255,42,46,50),    [System.Drawing.Color]::FromArgb(255,218,212,202),[System.Drawing.Color]::FromArgb(255,78,136,124), "A-11", "MAXELL MX"),
  @([System.Drawing.Color]::FromArgb(255,184,168,144), [System.Drawing.Color]::FromArgb(255,34,30,26),   [System.Drawing.Color]::FromArgb(255,156,64,54),  "A-12", "THAT'S SUONO"),
  @([System.Drawing.Color]::FromArgb(255,28,34,42),    [System.Drawing.Color]::FromArgb(255,224,218,208),[System.Drawing.Color]::FromArgb(255,196,148,72), "A-13", "TEAC O-CASS"),
  @([System.Drawing.Color]::FromArgb(255,218,210,198), [System.Drawing.Color]::FromArgb(255,36,34,32),   [System.Drawing.Color]::FromArgb(255,62,102,134), "A-14", "TDK D-90"),
  @([System.Drawing.Color]::FromArgb(255,76,64,54),    [System.Drawing.Color]::FromArgb(255,232,224,210),[System.Drawing.Color]::FromArgb(255,204,158,82), "A-15", "ARCHIVE 90"),
  @([System.Drawing.Color]::FromArgb(255,44,48,54),    [System.Drawing.Color]::FromArgb(255,220,216,208),[System.Drawing.Color]::FromArgb(255,176,78,62),  "A-16", "SONY HF-S"),
  @([System.Drawing.Color]::FromArgb(255,212,204,190), [System.Drawing.Color]::FromArgb(255,32,30,28),   [System.Drawing.Color]::FromArgb(255,58,108,96),  "A-17", "MAXELL UDII"),
  @([System.Drawing.Color]::FromArgb(255,34,36,40),    [System.Drawing.Color]::FromArgb(255,222,216,204),[System.Drawing.Color]::FromArgb(255,208,162,78), "A-18", "WALNUT PRO")
)

$fCode = New-Object System.Drawing.Font("Consolas", 13, [System.Drawing.FontStyle]::Bold)
$fVert = New-Object System.Drawing.Font("Consolas", 15, [System.Drawing.FontStyle]::Bold)
$fTinyS = New-Object System.Drawing.Font("Consolas", 10, [System.Drawing.FontStyle]::Regular)

for ($i = 0; $i -lt 18; $i++) {
  $p = $palettes[$i]
  $x0 = $i * 100
  $bgB = New-Object System.Drawing.SolidBrush($p[0])
  $fgB = New-Object System.Drawing.SolidBrush($p[1])
  $acB = New-Object System.Drawing.SolidBrush($p[2])
  $g.FillRectangle($bgB, $x0, 0, 100, 512)
  # 顶部编码色条 + 极细黑线
  $g.FillRectangle($acB, $x0 + 6, 18, 88, 34)
  $g.DrawString($p[3], $fCode, [System.Drawing.Brushes]::White, $x0 + 24, 24)
  # 竖排型号印刷文字（真实磁带脊印刷）
  $state = $g.Save()
  $g.TranslateTransform($x0 + 62, 92)
  $g.RotateTransform(90)
  $g.DrawString($p[4], $fVert, $fgB, 0, 0)
  $g.Restore($state)
  # 底部微细条形刻度与 CR-O2 标记
  $lineP = New-Object System.Drawing.Pen([System.Drawing.Color]::FromArgb(110, $p[1].R, $p[1].G, $p[1].B), 1.5)
  $g.DrawLine($lineP, $x0 + 16, 434, $x0 + 84, 434)
  $g.DrawLine($lineP, $x0 + 16, 442, $x0 + 64, 442)
  $g.DrawString("TYPE II", $fTinyS, $fgB, $x0 + 18, 458)
}

$bmp.Save("$outDir\spine_atlas.png", [System.Drawing.Imaging.ImageFormat]::Png)
$g.Dispose(); $bmp.Dispose()
Write-Output "Generated 3 photorealistic textures in $outDir"
