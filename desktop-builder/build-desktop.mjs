import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { execSync } from "node:child_process";
import {
  buildIco,
  renderAureelFaviconSvg,
  renderAureelIconPng,
  renderTrayMonochromePng,
} from "./icon-renderer.mjs";

const ROOT = fs.realpathSync.native("d:\\播放器 - 副本");
const RHINELAB = path.join(ROOT, "rhinelab");
const ELECTRON_DIST = path.join(ROOT, "node_modules", ".pnpm", "electron@44.8.0", "node_modules", "electron", "dist");
const API_NODE_MODULES = path.join(ROOT, "_api", "node_modules");
const BUILDER_DIR = path.join(ROOT, "desktop-builder");
const APP_META_PATH = path.join(BUILDER_DIR, "app-meta.json");
const APP_META = JSON.parse(fs.readFileSync(APP_META_PATH, "utf8"));
const APP_VERSION = String(APP_META.version || "1.0.0").trim();
const RELEASE_DIR = path.join(ROOT, "release");
const APP_OUT = path.join(RELEASE_DIR, "Aureel-win-x64");
const SETUP_EXE = path.join(RELEASE_DIR, `Aureel-Setup-v${APP_VERSION}.exe`);
const ZIP_OUT = path.join(RELEASE_DIR, `Aureel-v${APP_VERSION}-win-x64.zip`);
const SHA_OUT = path.join(RELEASE_DIR, "SHA256SUMS.txt");
const CSC_EXE = "C:\\Windows\\Microsoft.NET\\Framework64\\v4.0.30319\\csc.exe";
const WPF_DIR = "C:\\Windows\\Microsoft.NET\\Framework64\\v4.0.30319\\WPF";

const KEEP_LOCALES = new Set(["zh-CN.pak", "en-US.pak"]);
const PRUNE_WEB_REL = new Set([
  "assets/cassette-tape3d.glb",
  "assets/cassette-tape3d.glb.bak",
  "assets/cassette-tape3d.glb.bak2",
  "audio/reminder.mp3",
]);

function copyDirClean(src, dest, filterFn) {
  fs.mkdirSync(dest, { recursive: true });
  for (const entry of fs.readdirSync(src, { withFileTypes: true })) {
    const srcP = path.join(src, entry.name);
    const destP = path.join(dest, entry.name);
    if (filterFn && !filterFn(srcP, entry)) continue;
    if (entry.isSymbolicLink()) {
      const real = fs.realpathSync(srcP);
      const st = fs.statSync(real);
      if (st.isDirectory()) copyDirClean(real, destP, filterFn);
      else fs.copyFileSync(real, destP);
    } else if (entry.isDirectory()) {
      copyDirClean(srcP, destP, filterFn);
    } else {
      fs.copyFileSync(srcP, destP);
    }
  }
}

console.log("[1/6] Syncing brand SVG + building production frontend (rhinelab)...");
fs.writeFileSync(path.join(RHINELAB, "public", "favicon.svg"), renderAureelFaviconSvg(), "utf8");
execSync("npx vite build", { cwd: RHINELAB, stdio: "inherit" });

console.log("[2/6] Generating 4x4 SSAA Aureel app & monochrome tray icons (.ico + .png)...");
const iconSizes = [16, 24, 32, 48, 64, 128, 256];
const iconPngs = iconSizes.map((s) => renderAureelIconPng(s));
const icoBuf = buildIco(iconPngs, iconSizes);
const png256Buf = iconPngs[iconPngs.length - 1];
const trayDarkPng = renderTrayMonochromePng(32, true);
const trayLightPng = renderTrayMonochromePng(32, false);

console.log("[3/6] Assembling standalone Electron Windows x64 runtime...");
fs.mkdirSync(RELEASE_DIR, { recursive: true });
if (fs.existsSync(APP_OUT)) fs.rmSync(APP_OUT, { recursive: true, force: true });
fs.mkdirSync(APP_OUT, { recursive: true });

copyDirClean(ELECTRON_DIST, APP_OUT, (srcP, entry) => {
  const rel = path.relative(ELECTRON_DIST, srcP).replaceAll("\\", "/");
  if (rel.startsWith("locales/") && !KEEP_LOCALES.has(entry.name)) return false;
  if (rel === "resources/default_app.asar") return false;
  return true;
});

fs.renameSync(path.join(APP_OUT, "electron.exe"), path.join(APP_OUT, "Aureel.exe"));

console.log("[4/6] Copying web bundle + embedded 4-platform APIs + compiling Uninstall Aureel.exe...");
const appDir = path.join(APP_OUT, "resources", "app");
fs.mkdirSync(appDir, { recursive: true });

fs.writeFileSync(
  path.join(appDir, "package.json"),
  JSON.stringify(
    {
      name: "aureel-desktop",
      productName: "Aureel",
      version: APP_VERSION,
      private: true,
      main: "main.cjs",
    },
    null,
    2,
  ),
);
fs.copyFileSync(APP_META_PATH, path.join(appDir, "app-meta.json"));
fs.copyFileSync(path.join(BUILDER_DIR, "main.cjs"), path.join(appDir, "main.cjs"));
fs.copyFileSync(path.join(BUILDER_DIR, "preload.cjs"), path.join(appDir, "preload.cjs"));
fs.copyFileSync(path.join(BUILDER_DIR, "lyrics-preload.cjs"), path.join(appDir, "lyrics-preload.cjs"));
fs.copyFileSync(path.join(BUILDER_DIR, "desktop-lyrics.html"), path.join(appDir, "desktop-lyrics.html"));
fs.copyFileSync(path.join(BUILDER_DIR, "lyrics-color-preload.cjs"), path.join(appDir, "lyrics-color-preload.cjs"));
fs.copyFileSync(path.join(BUILDER_DIR, "desktop-lyrics-color.html"), path.join(appDir, "desktop-lyrics-color.html"));
fs.copyFileSync(path.join(BUILDER_DIR, "tray-preload.cjs"), path.join(appDir, "tray-preload.cjs"));
fs.copyFileSync(path.join(BUILDER_DIR, "tray-menu.html"), path.join(appDir, "tray-menu.html"));
fs.copyFileSync(path.join(BUILDER_DIR, "resize-preview-preload.cjs"), path.join(appDir, "resize-preview-preload.cjs"));
fs.copyFileSync(path.join(BUILDER_DIR, "resize-preview.html"), path.join(appDir, "resize-preview.html"));
fs.writeFileSync(path.join(appDir, "icon.ico"), icoBuf);
fs.writeFileSync(path.join(appDir, "icon.png"), png256Buf);
fs.writeFileSync(path.join(appDir, "tray-dark.png"), trayDarkPng);
fs.writeFileSync(path.join(appDir, "tray-light.png"), trayLightPng);

// 注入全新 7 档尺寸 icon.ico + 完整 Win32 PE 版本元数据（FileDescription=Aureel，让任务管理器直接显示 Aureel）
const tmpIcon = path.join(appDir, "icon.ico");
const patcherCs = path.join(BUILDER_DIR, "patch-exe-icon.cs");
const patcherExe = path.join(RELEASE_DIR, "_patch_icon.tmp.exe");
if (fs.existsSync(patcherExe)) fs.rmSync(patcherExe, { force: true });
execSync(`"${CSC_EXE}" /nologo /target:exe /optimize+ /utf8output "/out:${patcherExe}" "${patcherCs}"`, { stdio: "inherit" });
execSync(
  `"${patcherExe}" "${path.join(APP_OUT, "Aureel.exe")}" "${tmpIcon}" "${APP_VERSION}" "Aureel" "Aureel" "Aureel" "Aureel.exe"`,
  { stdio: "inherit" },
);
fs.rmSync(patcherExe, { force: true });

// 编译内置图形化卸载器 Uninstall Aureel.exe（位于安装目录，不在开始菜单创建第二图标，完整注册 Windows 卸载）
const uninstallerCs = path.join(BUILDER_DIR, "uninstaller.cs");
const uninstallerExe = path.join(APP_OUT, "Uninstall Aureel.exe");
execSync(
  `"${CSC_EXE}" /nologo /target:winexe /optimize+ /utf8output "/win32icon:${tmpIcon}" "/out:${uninstallerExe}" "/lib:${WPF_DIR}" /r:PresentationFramework.dll /r:PresentationCore.dll /r:WindowsBase.dll /r:System.Xaml.dll "${uninstallerCs}"`,
  { stdio: "inherit" },
);

// 编译超轻量 4 KB 托盘休眠工作集整理器 trim-ws.exe（仅在隐藏到托盘深度休眠释放 3D/缓存后对自身进程树调用 Win32 SetProcessWorkingSetSize）
const trimWsCs = path.join(BUILDER_DIR, "trim-ws.cs");
const trimWsExe = path.join(appDir, "trim-ws.exe");
execSync(
  `"${CSC_EXE}" /nologo /target:winexe /optimize+ /utf8output "/out:${trimWsExe}" "${trimWsCs}"`,
  { stdio: "inherit" },
);

for (const [srcName, dstName] of [
  ["_kugou_api", "kugou_api"],
  ["_qq_api", "qq_api"],
  ["_spotify_api", "spotify_api"],
]) {
  const srcDir = path.join(ROOT, srcName);
  if (fs.existsSync(srcDir)) {
    copyDirClean(srcDir, path.join(appDir, dstName), (srcP, entry) => {
      const rel = path.relative(srcDir, srcP).replaceAll("\\", "/");
      if (rel === ".git" || rel.startsWith(".git/")) return false;
      if (entry.name === ".modules.yaml" || entry.name === ".pnpm-workspace-state-v1.json") return false;
      return true;
    });
  }
}

const distDir = path.join(RHINELAB, "dist");
copyDirClean(distDir, path.join(appDir, "web"), (srcP) => {
  const rel = path.relative(distDir, srcP).replaceAll("\\", "/");
  return !PRUNE_WEB_REL.has(rel);
});

const apiDestNm = path.join(appDir, "api", "node_modules");
copyDirClean(API_NODE_MODULES, apiDestNm, (srcP, entry) => {
  const rel = path.relative(API_NODE_MODULES, srcP).replaceAll("\\", "/");
  if (rel === ".pnpm" || rel === ".bin" || rel.startsWith(".pnpm/") || rel.startsWith(".bin/")) return false;
  if (entry.name === ".modules.yaml" || entry.name === ".pnpm-workspace-state-v1.json") return false;
  return true;
});

const readmeText = [
  `AUREEL (Windows x64 独立版 v${APP_VERSION})`,
  "================================================================",
  "",
  "【直接运行】",
  "  解压整个文件夹后，双击 Aureel.exe 即可直接启动使用，",
  "  无需安装 Node.js 或任何运行环境，内置本地曲库服务会自动随软件启停。",
  "",
  "【卸载方法】",
  "  可在 Windows「设置 → 应用 → 已安装的应用」中找到 Aureel 点击卸载，",
  "  或直接运行安装目录内的 Uninstall Aureel.exe。",
  "",
  "【常用快捷键】",
  "  空格          播放 / 暂停",
  "  Ctrl + K      进入 / 退出沉浸式电影歌词",
  "  ESC           退出沉浸歌词 / 返回磁带矩阵",
  "  F11           切换全屏",
  "",
].join("\r\n");
fs.writeFileSync(path.join(APP_OUT, "使用说明.txt"), readmeText, "utf8");

console.log(`[5/6] Building single-file one-click Windows installer (Aureel-Setup-v${APP_VERSION}.exe)...`);
const payloadZip = path.join(RELEASE_DIR, "_payload.tmp.zip");
const stubExe = path.join(RELEASE_DIR, "_stub.tmp.exe");
const stubCsSrc = path.join(BUILDER_DIR, "installer-stub.cs");
const stubCsTmp = path.join(RELEASE_DIR, "_installer_stub.tmp.cs");

if (fs.existsSync(payloadZip)) fs.rmSync(payloadZip, { force: true });
if (fs.existsSync(stubExe)) fs.rmSync(stubExe, { force: true });
if (fs.existsSync(stubCsTmp)) fs.rmSync(stubCsTmp, { force: true });
if (fs.existsSync(SETUP_EXE)) fs.rmSync(SETUP_EXE, { force: true });

// Inject current version cleanly into temp copy of installer-stub.cs
const safeAsmVer = /^\d+\.\d+\.\d+$/.test(APP_VERSION) ? `${APP_VERSION}.0` : "1.0.0.0";
const stubSource = fs
  .readFileSync(stubCsSrc, "utf8")
  .replaceAll("__APP_VERSION_ASM__", safeAsmVer)
  .replaceAll("__APP_VERSION__", APP_VERSION);
fs.writeFileSync(stubCsTmp, stubSource, "utf8");

execSync(
  `powershell -NoProfile -Command "Add-Type -AssemblyName System.IO.Compression.FileSystem; [System.IO.Compression.ZipFile]::CreateFromDirectory('${APP_OUT}', '${payloadZip}', [System.IO.Compression.CompressionLevel]::Optimal, $false)"`,
  { stdio: "inherit" },
);

execSync(
  `"${CSC_EXE}" /nologo /target:winexe /optimize+ /utf8output "/win32icon:${tmpIcon}" "/out:${stubExe}" "/lib:${WPF_DIR}" /r:PresentationFramework.dll /r:PresentationCore.dll /r:WindowsBase.dll /r:System.Xaml.dll /r:System.Windows.Forms.dll /r:System.IO.Compression.dll /r:System.IO.Compression.FileSystem.dll "${stubCsTmp}"`,
  { stdio: "inherit" },
);
fs.rmSync(stubCsTmp, { force: true });

const stubBytes = fs.readFileSync(stubExe);
const payloadOffset = BigInt(stubBytes.length);
const trailer = Buffer.alloc(16);
trailer.write("WNARCZIP", 0, 8, "ascii");
trailer.writeBigInt64LE(payloadOffset, 8);

const outFd = fs.openSync(SETUP_EXE, "w");
try {
  fs.writeSync(outFd, stubBytes, 0, stubBytes.length);
  const inFd = fs.openSync(payloadZip, "r");
  const chunk = Buffer.alloc(4 * 1024 * 1024);
  try {
    while (true) {
      const read = fs.readSync(inFd, chunk, 0, chunk.length, null);
      if (read <= 0) break;
      fs.writeSync(outFd, chunk, 0, read);
    }
  } finally {
    fs.closeSync(inFd);
  }
  fs.writeSync(outFd, trailer, 0, trailer.length);
} finally {
  fs.closeSync(outFd);
}

fs.rmSync(payloadZip, { force: true });
fs.rmSync(stubExe, { force: true });

console.log(`[6/6] Creating shareable single-file ZIP & SHA256SUMS.txt (v${APP_VERSION})...`);
if (fs.existsSync(ZIP_OUT)) fs.rmSync(ZIP_OUT, { force: true });
execSync(
  `powershell -NoProfile -Command "$ProgressPreference='SilentlyContinue'; Compress-Archive -Path '${SETUP_EXE}' -DestinationPath '${ZIP_OUT}' -CompressionLevel NoCompression -Force"`,
  { stdio: "inherit" },
);

// Generate SHA256SUMS.txt for GitHub Releases automatic integrity verification
const setupHash = crypto.createHash("sha256").update(fs.readFileSync(SETUP_EXE)).digest("hex");
fs.writeFileSync(SHA_OUT, `${setupHash}  ${path.basename(SETUP_EXE)}\n`, "utf8");

const exeMb = (fs.statSync(SETUP_EXE).size / 1024 / 1024).toFixed(1);
const zipMb = (fs.statSync(ZIP_OUT).size / 1024 / 1024).toFixed(1);
console.log(`DONE! Portable folder: ${APP_OUT}`);
console.log(`DONE! One-click Setup: ${SETUP_EXE} (${exeMb} MB)`);
console.log(`DONE! Single-file ZIP: ${ZIP_OUT} (${zipMb} MB)`);
console.log(`DONE! Release SHA-256: ${SHA_OUT} (${setupHash.slice(0, 16)}...)`);
