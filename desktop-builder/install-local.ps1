$ErrorActionPreference = "Stop"

$srcDir = "d:\播放器 - 副本\release\WalnutArchive-win-x64"
$installDir = Join-Path $env:LOCALAPPDATA "Programs\WalnutArchive"
$exePath = Join-Path $installDir "WalnutArchive.exe"
$iconPath = Join-Path $installDir "resources\app\icon.ico"

# 若正在运行旧实例则先关闭，防止文件被占用
Get-Process -Name "WalnutArchive" -ErrorAction SilentlyContinue | Stop-Process -Force -ErrorAction SilentlyContinue
Start-Sleep -Milliseconds 300

Write-Output "[1/4] Installing to $installDir ..."
if (Test-Path $installDir) {
  Remove-Item -Path $installDir -Recurse -Force
}
New-Item -ItemType Directory -Path $installDir -Force | Out-Null
Copy-Item -Path "$srcDir\*" -Destination $installDir -Recurse -Force

# 写入干净的卸载脚本（删除程序目录、桌面与开始菜单快捷方式、以及注册表卸载项）
$uninstallCmd = Join-Path $installDir "Uninstall.cmd"
@"
@echo off
chcp 65001 >nul
taskkill /F /IM WalnutArchive.exe >nul 2>&1
del /F /Q "%USERPROFILE%\Desktop\Walnut Archive.lnk" >nul 2>&1
rmdir /S /Q "%APPDATA%\Microsoft\Windows\Start Menu\Programs\Walnut Archive" >nul 2>&1
reg delete "HKCU\Software\Microsoft\Windows\CurrentVersion\Uninstall\WalnutArchive" /f >nul 2>&1
start "" /b cmd /c "timeout /t 1 /nobreak >nul & rmdir /S /Q ""$installDir"""
exit
"@ | Set-Content -Path $uninstallCmd -Encoding UTF8

Write-Output "[2/4] Creating Desktop & Start Menu shortcuts..."
$wsh = New-Object -ComObject WScript.Shell

$desktopLink = Join-Path ([Environment]::GetFolderPath("Desktop")) "Walnut Archive.lnk"
$sc1 = $wsh.CreateShortcut($desktopLink)
$sc1.TargetPath = $exePath
$sc1.WorkingDirectory = $installDir
$sc1.IconLocation = "$iconPath,0"
$sc1.Description = "WALNUT ARCHIVE · 3D Cassette Music Player"
$sc1.Save()

$startMenuDir = Join-Path ([Environment]::GetFolderPath("Programs")) "Walnut Archive"
New-Item -ItemType Directory -Path $startMenuDir -Force | Out-Null
$startMenuLink = Join-Path $startMenuDir "Walnut Archive.lnk"
$sc2 = $wsh.CreateShortcut($startMenuLink)
$sc2.TargetPath = $exePath
$sc2.WorkingDirectory = $installDir
$sc2.IconLocation = "$iconPath,0"
$sc2.Description = "WALNUT ARCHIVE · 3D Cassette Music Player"
$sc2.Save()

Write-Output "[3/4] Registering Windows Apps & Features entry..."
$regPath = "HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall\WalnutArchive"
New-Item -Path $regPath -Force | Out-Null
$sizeKb = [math]::Round(((Get-ChildItem $installDir -Recurse -File | Measure-Object Length -Sum).Sum) / 1KB)
Set-ItemProperty -Path $regPath -Name "DisplayName" -Value "Walnut Archive 磁带播放器"
Set-ItemProperty -Path $regPath -Name "DisplayVersion" -Value "1.0.0"
Set-ItemProperty -Path $regPath -Name "Publisher" -Value "Walnut Archive"
Set-ItemProperty -Path $regPath -Name "DisplayIcon" -Value $iconPath
Set-ItemProperty -Path $regPath -Name "InstallLocation" -Value $installDir
Set-ItemProperty -Path $regPath -Name "UninstallString" -Value "`"$uninstallCmd`""
Set-ItemProperty -Path $regPath -Name "EstimatedSize" -Value $sizeKb -Type DWord
Set-ItemProperty -Path $regPath -Name "NoModify" -Value 1 -Type DWord
Set-ItemProperty -Path $regPath -Name "NoRepair" -Value 1 -Type DWord

Write-Output "[4/4] Live smoke-testing installed WalnutArchive.exe..."
$env:WALNUT_SMOKE_CHECK = "1"
$p = Start-Process -FilePath $exePath -PassThru
$ok = $false
for ($i = 0; $i -lt 15; $i++) {
  Start-Sleep -Milliseconds 350
  try {
    $r1 = Invoke-WebRequest -Uri "http://127.0.0.1:15289/" -UseBasicParsing -TimeoutSec 2
    $r2 = Invoke-WebRequest -Uri "http://127.0.0.1:15289/assets/real-cassette-lod.glb" -Method Head -UseBasicParsing -TimeoutSec 2
    $r3 = Invoke-WebRequest -Uri "http://127.0.0.1:15289/ne/search?keywords=%E6%B5%AE%E5%85%89&limit=1" -UseBasicParsing -TimeoutSec 4
    Write-Output ("SMOKE_OK: WEB=" + $r1.StatusCode + " GLB=" + $r2.StatusCode + " API=" + $r3.StatusCode + " API_LEN=" + $r3.Content.Length)
    $ok = $true
    break
  } catch {
    # Wait for embedded servers to finish binding
  }
}
$p.WaitForExit(4000) | Out-Null
if (!$p.HasExited) { $p.Kill() }
$env:WALNUT_SMOKE_CHECK = $null
if (-not $ok) {
  throw "Smoke test did not receive 200 OK from http://127.0.0.1:15289/"
}
Write-Output "INSTALL_COMPLETE: $exePath"
