import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { execSync } from "node:child_process";
import { pathToFileURL } from "node:url";
import {
  buildHybridAureelIco,
  renderAureelFaviconSvg,
  renderAureelIconPng,
  renderTrayMonochromePng,
} from "./icon-renderer.mjs";

const ROOT = fs.realpathSync.native("d:\\播放器 - 副本");
const RHINELAB = path.join(ROOT, "rhinelab");
const ELECTRON_DIST = path.join(ROOT, "node_modules", ".pnpm", "electron@44.8.0", "node_modules", "electron", "dist");
const BUILDER_DIR = path.join(ROOT, "desktop-builder");
const APP_META_PATH = path.join(BUILDER_DIR, "app-meta.json");
const APP_META = JSON.parse(fs.readFileSync(APP_META_PATH, "utf8"));
const APP_VERSION = String(APP_META.version || "1.0.0").trim();
const RELEASE_DIR = path.join(ROOT, "release");
const APP_OUT = path.join(RELEASE_DIR, "Aureel-win-x64");
const SETUP_EXE = path.join(RELEASE_DIR, `Aureel-Setup-v${APP_VERSION}.exe`);
const PATCH_ZIP = path.join(RELEASE_DIR, `Aureel-Patch-v${APP_VERSION}.zip`);
const UPDATE_MANIFEST_OUT = path.join(RELEASE_DIR, "update-manifest.json");
const PORTABLE_ZIP = path.join(RELEASE_DIR, `Aureel-v${APP_VERSION}-Portable-win-x64.zip`);
const SHA_OUT = path.join(RELEASE_DIR, "SHA256SUMS.txt");
const MANIFEST_PATH = path.join(BUILDER_DIR, "app.manifest");
const CSC_EXE = "C:\\Windows\\Microsoft.NET\\Framework64\\v4.0.30319\\csc.exe";
const WPF_DIR = "C:\\Windows\\Microsoft.NET\\Framework64\\v4.0.30319\\WPF";

function readElectronVersion(distDir) {
  try {
    const verFile = path.join(distDir, "version");
    if (fs.existsSync(verFile)) {
      const v = fs.readFileSync(verFile, "utf8").trim().replace(/^v/i, "");
      if (v) return v;
    }
  } catch {}
  const m = String(distDir || "").match(/electron@([0-9]+\.[0-9]+\.[0-9]+)/i);
  return m ? m[1] : "";
}

function computeDirTreeHash(rootDir) {
  if (!fs.existsSync(rootDir)) return "";
  const relFiles = [];
  const walk = (dir) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (entry.isFile()) {
        relFiles.push(path.relative(rootDir, full).replaceAll("\\", "/"));
      }
    }
  };
  walk(rootDir);
  relFiles.sort();
  const h = crypto.createHash("sha256");
  for (const rel of relFiles) {
    const full = path.join(rootDir, rel);
    const data = fs.readFileSync(full);
    const fh = crypto.createHash("sha256").update(data).digest("hex");
    h.update(`${rel}\t${data.length}\t${fh}\n`);
  }
  return h.digest("hex").slice(0, 16);
}

const ELECTRON_VERSION = readElectronVersion(ELECTRON_DIST);
const SAFE_ASM_VER = /^\d+\.\d+\.\d+$/.test(APP_VERSION) ? `${APP_VERSION}.0` : "1.0.0.0";

const STRIP_NODE_DIR_NAMES = new Set([
  ".git",
  ".pnpm",
  ".bin",
  ".github",
  ".vscode",
  "node-windows",
  "test",
  "tests",
  "__tests__",
  "testdata",
  "docs",
  "examples",
]);

const STRIP_NODE_FILE_NAMES = new Set([
  ".modules.yaml",
  ".pnpm-workspace-state-v1.json",
  ".npmignore",
  ".eslintrc",
  ".eslintrc.json",
  ".eslintrc.js",
  ".prettierrc",
  ".travis.yml",
  ".editorconfig",
  ".gitignore",
  ".DS_Store",
  "Thumbs.db",
]);

const STRIP_NODE_EXTS = new Set([
  ".ps1",
  ".psm1",
  ".psd1",
  ".cmd",
  ".bat",
  ".vbs",
  ".vbe",
  ".wsf",
  ".wsh",
  ".hta",
  ".reg",
  ".sh",
  ".bash",
  ".exe",
  ".dll",
  ".com",
  ".msi",
  ".so",
  ".dylib",
  ".map",
  ".md",
  ".markdown",
  ".rs",
  ".c",
  ".cc",
  ".cpp",
  ".h",
  ".hpp",
  ".gyp",
  ".gypi",
  ".lock",
  ".toml",
]);

const NON_WIN64_PLATFORM_RE = /^(darwin|linux|android|freebsd|openbsd|sunos|aix|alpine)-|(?:^|[-_])(ia32|arm64|armv7|armv6|ppc64|s390x|riscv64|musl)(?:$|[-_])/i;

function shouldKeepNodePayloadEntry(baseDir, srcP, entry) {
  const rel = path.relative(baseDir, srcP).replaceAll("\\", "/");
  const segs = rel.split("/");
  for (const seg of segs) {
    if (STRIP_NODE_DIR_NAMES.has(seg)) return false;
  }
  if (segs.includes("prebuilds")) {
    for (const seg of segs) {
      if (NON_WIN64_PLATFORM_RE.test(seg)) return false;
    }
  }
  if (STRIP_NODE_FILE_NAMES.has(entry.name)) return false;
  if (!entry.isDirectory()) {
    const lower = entry.name.toLowerCase();
    if (lower.endsWith(".d.ts") || lower.endsWith(".d.mts") || lower.endsWith(".d.cts") || lower.endsWith(".test-d.ts")) {
      return false;
    }
    const ext = path.extname(lower);
    if (STRIP_NODE_EXTS.has(ext)) return false;
  }
  return true;
}

const KEEP_LOCALES = new Set(["zh-CN.pak", "en-US.pak"]);
const PRUNE_WEB_REL = new Set([
  "assets/cassette-tape3d.glb",
  "assets/cassette-tape3d.glb.bak",
  "assets/cassette-tape3d.glb.bak2",
  "audio/reminder.mp3",
  "lyrics/reminder.json",
]);
const PRUNE_WEB_PREFIXES = ["_font_lab/"];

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

console.log("[2/6] Generating 4x4 SSAA Aureel hybrid BMP+PNG .ico & monochrome tray icons...");
const iconSizes = [16, 24, 32, 48, 64, 128, 256];
const icoBuf = buildHybridAureelIco(iconSizes);
const png256Buf = renderAureelIconPng(256);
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

console.log("[4/6] Copying web bundle + Source Mod Engine + compiling Uninstall Aureel.exe...");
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
fs.copyFileSync(path.join(BUILDER_DIR, "local-library.cjs"), path.join(appDir, "local-library.cjs"));
fs.copyFileSync(path.join(BUILDER_DIR, "mod-manager.cjs"), path.join(appDir, "mod-manager.cjs"));
fs.copyFileSync(path.join(BUILDER_DIR, "updater-core.cjs"), path.join(appDir, "updater-core.cjs"));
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

// 编译内置图形化卸载器 Uninstall Aureel.exe（附带标准 Win32 清单，不触发旧版 UAC 启发式误判）
const uninstallerCs = path.join(BUILDER_DIR, "uninstaller.cs");
const uninstallerExe = path.join(APP_OUT, "Uninstall Aureel.exe");
execSync(
  `"${CSC_EXE}" /nologo /target:winexe /optimize+ /utf8output "/win32icon:${tmpIcon}" "/win32manifest:${MANIFEST_PATH}" "/out:${uninstallerExe}" "/lib:${WPF_DIR}" /r:PresentationFramework.dll /r:PresentationCore.dll /r:WindowsBase.dll /r:System.Xaml.dll "${uninstallerCs}"`,
  { stdio: "inherit" },
);

// 编译内置原生增量更新应用器 Aureel Updater.exe（~40KB WPF，支持暂存解压、保留目录、NTFS 原子替换与异常回滚）
const updaterCsSrc = path.join(BUILDER_DIR, "updater-helper.cs");
const updaterCsTmp = path.join(RELEASE_DIR, "_updater_helper.tmp.cs");
const updaterExe = path.join(APP_OUT, "Aureel Updater.exe");
if (fs.existsSync(updaterCsTmp)) fs.rmSync(updaterCsTmp, { force: true });
fs.writeFileSync(
  updaterCsTmp,
  fs
    .readFileSync(updaterCsSrc, "utf8")
    .replaceAll("__APP_VERSION_ASM__", SAFE_ASM_VER)
    .replaceAll("__APP_VERSION__", APP_VERSION),
  "utf8",
);
try {
  execSync(
    `"${CSC_EXE}" /nologo /target:winexe /optimize+ /utf8output "/win32icon:${tmpIcon}" "/win32manifest:${MANIFEST_PATH}" "/out:${updaterExe}" "/lib:${WPF_DIR}" /r:PresentationFramework.dll /r:PresentationCore.dll /r:WindowsBase.dll /r:System.Xaml.dll /r:System.IO.Compression.dll /r:System.IO.Compression.FileSystem.dll "${updaterCsTmp}"`,
    { stdio: "inherit" },
  );
} finally {
  if (fs.existsSync(updaterCsTmp)) fs.rmSync(updaterCsTmp, { force: true });
}

// 编译极简进程内原生 N-API 模块 aureel-win-mem.node（MSVC 2022 原生 x64 DLL，0 独立 .exe、0 子进程创建、强制仅操作自身 Aureel.exe 进程树）
function compileWinMemAddon(outDir, appVersion) {
  const srcC = path.join(BUILDER_DIR, "win-mem-addon.c");
  if (!fs.existsSync(srcC)) {
    throw new Error(`Missing native addon source: ${srcC}`);
  }
  const vsRoots = [
    "C:\\Program Files (x86)\\Microsoft Visual Studio\\2022",
    "C:\\Program Files\\Microsoft Visual Studio\\2022",
  ];
  let msvcRoot = "";
  for (const vsBase of vsRoots) {
    if (!fs.existsSync(vsBase)) continue;
    for (const ed of ["BuildTools", "Community", "Professional", "Enterprise"]) {
      const vcTools = path.join(vsBase, ed, "VC", "Tools", "MSVC");
      if (!fs.existsSync(vcTools)) continue;
      const vers = fs.readdirSync(vcTools).sort().reverse();
      for (const v of vers) {
        const cand = path.join(vcTools, v);
        if (fs.existsSync(path.join(cand, "bin", "Hostx64", "x64", "cl.exe"))) {
          msvcRoot = cand;
          break;
        }
      }
      if (msvcRoot) break;
    }
    if (msvcRoot) break;
  }
  const sdkIncRoot = "C:\\Program Files (x86)\\Windows Kits\\10\\Include";
  let sdkVer = "";
  if (fs.existsSync(sdkIncRoot)) {
    const vers = fs.readdirSync(sdkIncRoot).filter((v) => /^\d+\.\d+\.\d+\.\d+$/.test(v)).sort().reverse();
    if (vers.length > 0) sdkVer = vers[0];
  }
  if (!msvcRoot || !sdkVer) {
    throw new Error(`MSVC 2022 or Windows 10/11 SDK not found (msvc=${msvcRoot}, sdk=${sdkVer})`);
  }

  const clExe = path.join(msvcRoot, "bin", "Hostx64", "x64", "cl.exe");
  const rcExe = `C:\\Program Files (x86)\\Windows Kits\\10\\bin\\${sdkVer}\\x64\\rc.exe`;
  const tmpDir = path.join(RELEASE_DIR, "_win_mem_build.tmp");
  if (fs.existsSync(tmpDir)) fs.rmSync(tmpDir, { recursive: true, force: true });
  fs.mkdirSync(tmpDir, { recursive: true });

  const outNode = path.join(outDir, "aureel-win-mem.node");
  const verParts = String(appVersion || "1.0.0").split(".").map((n) => Number.parseInt(n, 10) || 0);
  while (verParts.length < 4) verParts.push(0);
  const rcPath = path.join(tmpDir, "win-mem-addon.rc");
  const resPath = path.join(tmpDir, "win-mem-addon.res");
  const objPath = path.join(tmpDir, "win-mem-addon.obj");
  const rcText = [
    "#include <winver.h>",
    "VS_VERSION_INFO VERSIONINFO",
    ` FILEVERSION ${verParts[0]},${verParts[1]},${verParts[2]},${verParts[3]}`,
    ` PRODUCTVERSION ${verParts[0]},${verParts[1]},${verParts[2]},${verParts[3]}`,
    " FILEFLAGSMASK 0x3fL",
    " FILEFLAGS 0x0L",
    " FILEOS 0x40004L",
    " FILETYPE 0x2L",
    " FILESUBTYPE 0x0L",
    "BEGIN",
    '  BLOCK "StringFileInfo"',
    "  BEGIN",
    '    BLOCK "040904b0"',
    "    BEGIN",
    '      VALUE "CompanyName", "Aureel"',
    '      VALUE "FileDescription", "Aureel Native Memory Helper"',
    `      VALUE "FileVersion", "${verParts.join(".")}"`,
    '      VALUE "InternalName", "aureel-win-mem.node"',
    '      VALUE "OriginalFilename", "aureel-win-mem.node"',
    '      VALUE "ProductName", "Aureel"',
    `      VALUE "ProductVersion", "${appVersion}"`,
    "    END",
    "  END",
    '  BLOCK "VarFileInfo"',
    "  BEGIN",
    '    VALUE "Translation", 0x0409, 1200',
    "  END",
    "END",
    "",
  ].join("\r\n");
  fs.writeFileSync(rcPath, rcText, "utf8");

  const env = {
    ...process.env,
    INCLUDE: [
      path.join(msvcRoot, "include"),
      `C:\\Program Files (x86)\\Windows Kits\\10\\Include\\${sdkVer}\\ucrt`,
      `C:\\Program Files (x86)\\Windows Kits\\10\\Include\\${sdkVer}\\um`,
      `C:\\Program Files (x86)\\Windows Kits\\10\\Include\\${sdkVer}\\shared`,
    ].join(";"),
    LIB: [
      path.join(msvcRoot, "lib", "x64"),
      `C:\\Program Files (x86)\\Windows Kits\\10\\Lib\\${sdkVer}\\ucrt\\x64`,
      `C:\\Program Files (x86)\\Windows Kits\\10\\Lib\\${sdkVer}\\um\\x64`,
    ].join(";"),
    PATH: `${path.join(msvcRoot, "bin", "Hostx64", "x64")};${process.env.PATH || ""}`,
  };

  try {
    let resArg = "";
    if (fs.existsSync(rcExe)) {
      execSync(`"${rcExe}" /nologo /fo "${resPath}" "${rcPath}"`, { env, stdio: "inherit" });
      resArg = `"${resPath}"`;
    }
    execSync(
      `"${clExe}" /nologo /O2 /MT /LD /W3 /GS /guard:cf /Fo"${objPath}" "${srcC}" ${resArg} /Fe"${outNode}" /link /NOLOGO /DYNAMICBASE /NXCOMPAT /HIGHENTROPYVA /GUARD:CF kernel32.lib user32.lib shell32.lib`,
      { env, stdio: "inherit" },
    );
    const kb = (fs.statSync(outNode).size / 1024).toFixed(1);
    console.log(`COMPILED_WIN_MEM_ADDON_OK path=${outNode} size=${kb}KB`);
  } finally {
    if (fs.existsSync(tmpDir)) fs.rmSync(tmpDir, { recursive: true, force: true });
    for (const extra of [".exp", ".lib"]) {
      const p = outNode.replace(/\.node$/i, extra);
      if (fs.existsSync(p)) fs.rmSync(p, { force: true });
    }
  }
}

compileWinMemAddon(appDir, APP_VERSION);

// Folia 同款构建期音源模组开关：
// - 默认若本机存在独立打包模块且未设 AUREEL_BUNDLED_SOURCES=none，则把指定模组预置进 resources/app/bundled-mods/（开箱即用、可单源开关与热覆盖）；
// - 设置 AUREEL_BUNDLED_SOURCES=none 时产出 100% 纯净无源版；设置逗号列表（如 netease,kugou）可按需裁剪。
const bundledSpecRaw = String(process.env.AUREEL_BUNDLED_SOURCES ?? "netease,kugou,qq,spotify").trim().toLowerCase();
let bundledIds = [];
if (bundledSpecRaw && bundledSpecRaw !== "none" && bundledSpecRaw !== "0" && bundledSpecRaw !== "false") {
  const localPackager = path.join(BUILDER_DIR, "build-source-mods.mjs");
  if (fs.existsSync(localPackager)) {
    const modPackager = await import(pathToFileURL(localPackager).href);
    if (typeof modPackager.assembleBundledMods === "function") {
      const requested = bundledSpecRaw.split(",").map((s) => s.trim()).filter(Boolean);
      bundledIds = modPackager.assembleBundledMods(path.join(appDir, "bundled-mods"), requested);
    }
  }
}
console.log(`[4/6] Bundled source mods: ${bundledIds.length ? bundledIds.join(", ") : "(none - pure core edition)"}`);

const distDir = path.join(RHINELAB, "dist");
copyDirClean(distDir, path.join(appDir, "web"), (srcP) => {
  const rel = path.relative(distDir, srcP).replaceAll("\\", "/");
  if (PRUNE_WEB_REL.has(rel)) return false;
  if (rel === "_font_lab" || PRUNE_WEB_PREFIXES.some((p) => rel.startsWith(p))) return false;
  return true;
});

// 写入运行期构建指纹到打包产物 resources/app/app-meta.json（用于增量更新自动判定 Electron 与字体兼容性）
const FONTS_HASH = computeDirTreeHash(path.join(appDir, "web", "fonts"));
const runtimeAppMeta = {
  ...APP_META,
  electronVersion: ELECTRON_VERSION,
  fontsHash: FONTS_HASH,
  patchFormat: 1,
};
fs.writeFileSync(path.join(appDir, "app-meta.json"), JSON.stringify(runtimeAppMeta, null, 2) + "\n", "utf8");
console.log(`[4/6] Build fingerprint: electron=${ELECTRON_VERSION || "unknown"}, fontsHash=${FONTS_HASH || "none"}`);

const readmeText = [
  `AUREEL (Windows x64 独立版 v${APP_VERSION})`,
  "================================================================",
  "",
  "【直接运行】",
  "  解压整个文件夹后，双击 Aureel.exe 即可直接启动使用，",
  "  无需安装 Node.js 或任何运行环境，内置本地无损曲库与音源模组引擎。",
  "",
  "【音源模组管理】",
  "  打开「设置 → 音源模组」可随时按需开关任意音源、拖入新版 .aureel-mod.zip",
  "  进行单源热覆盖更新，或粘贴自定义模组订阅链接扩展更多音源（无需重启）。",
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
const stubSource = fs
  .readFileSync(stubCsSrc, "utf8")
  .replaceAll("__APP_VERSION_ASM__", SAFE_ASM_VER)
  .replaceAll("__APP_VERSION__", APP_VERSION);
fs.writeFileSync(stubCsTmp, stubSource, "utf8");

execSync(
  `powershell -NoProfile -Command "Add-Type -AssemblyName System.IO.Compression.FileSystem; [System.IO.Compression.ZipFile]::CreateFromDirectory('${APP_OUT}', '${payloadZip}', [System.IO.Compression.CompressionLevel]::Optimal, $false)"`,
  { stdio: "inherit" },
);

execSync(
  `"${CSC_EXE}" /nologo /target:winexe /optimize+ /utf8output "/win32icon:${tmpIcon}" "/win32manifest:${MANIFEST_PATH}" "/out:${stubExe}" "/lib:${WPF_DIR}" /r:PresentationFramework.dll /r:PresentationCore.dll /r:WindowsBase.dll /r:System.Xaml.dll /r:System.Windows.Forms.dll /r:System.IO.Compression.dll /r:System.IO.Compression.FileSystem.dll "${stubCsTmp}"`,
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

console.log(`[6/6] Building Core Patch ZIP (~16 MB), update-manifest.json, Portable ZIP & SHA256SUMS.txt (v${APP_VERSION})...`);
const includeFontsInPatch = String(process.env.AUREEL_PATCH_INCLUDE_FONTS || "").trim() === "1";
const requireFullSetup = String(process.env.AUREEL_REQUIRE_FULL_SETUP || "").trim() === "1";
const preserveDirs = includeFontsInPatch ? ["bundled-mods"] : ["bundled-mods", "web/fonts"];
const patchStageDir = path.join(RELEASE_DIR, "_patch_stage.tmp");
if (fs.existsSync(patchStageDir)) fs.rmSync(patchStageDir, { recursive: true, force: true });
if (fs.existsSync(PATCH_ZIP)) fs.rmSync(PATCH_ZIP, { force: true });

copyDirClean(appDir, patchStageDir, (srcP) => {
  const rel = path.relative(appDir, srcP).replaceAll("\\", "/");
  if (rel === "bundled-mods" || rel.startsWith("bundled-mods/")) return false;
  if (!includeFontsInPatch && (rel === "web/fonts" || rel.startsWith("web/fonts/"))) return false;
  return true;
});
try {
  execSync(
    `powershell -NoProfile -Command "Add-Type -AssemblyName System.IO.Compression.FileSystem; [System.IO.Compression.ZipFile]::CreateFromDirectory('${patchStageDir}', '${PATCH_ZIP}', [System.IO.Compression.CompressionLevel]::Optimal, $false)"`,
    { stdio: "inherit" },
  );
} finally {
  if (fs.existsSync(patchStageDir)) fs.rmSync(patchStageDir, { recursive: true, force: true });
}

if (fs.existsSync(PORTABLE_ZIP)) fs.rmSync(PORTABLE_ZIP, { force: true });
execSync(
  `powershell -NoProfile -Command "Add-Type -AssemblyName System.IO.Compression.FileSystem; [System.IO.Compression.ZipFile]::CreateFromDirectory('${APP_OUT}', '${PORTABLE_ZIP}', [System.IO.Compression.CompressionLevel]::Optimal, $true)"`,
  { stdio: "inherit" },
);

const setupHash = crypto.createHash("sha256").update(fs.readFileSync(SETUP_EXE)).digest("hex");
const patchHash = crypto.createHash("sha256").update(fs.readFileSync(PATCH_ZIP)).digest("hex");
const setupSize = fs.statSync(SETUP_EXE).size;
const patchSize = fs.statSync(PATCH_ZIP).size;

const updateManifest = {
  schemaVersion: 1,
  version: APP_VERSION,
  publishedAt: new Date().toISOString(),
  electronVersion: ELECTRON_VERSION,
  fontsHash: FONTS_HASH,
  patchFormat: 1,
  requiresFullSetup: requireFullSetup,
  patch: {
    fileName: path.basename(PATCH_ZIP),
    size: patchSize,
    sha256: patchHash,
    preserveDirs,
  },
  setup: {
    fileName: path.basename(SETUP_EXE),
    size: setupSize,
    sha256: setupHash,
  },
  releaseNotes: String(process.env.AUREEL_RELEASE_NOTES || "").trim(),
};
fs.writeFileSync(UPDATE_MANIFEST_OUT, JSON.stringify(updateManifest, null, 2) + "\n", "utf8");
const manifestHash = crypto.createHash("sha256").update(fs.readFileSync(UPDATE_MANIFEST_OUT)).digest("hex");

// Generate SHA256SUMS.txt matching the exact GitHub Release assets (Setup + Patch + update-manifest.json)
fs.writeFileSync(
  SHA_OUT,
  [
    `${setupHash}  ${path.basename(SETUP_EXE)}`,
    `${patchHash}  ${path.basename(PATCH_ZIP)}`,
    `${manifestHash}  ${path.basename(UPDATE_MANIFEST_OUT)}`,
  ].join("\n") + "\n",
  "utf8",
);

const exeMb = (setupSize / 1024 / 1024).toFixed(1);
const patchMb = (patchSize / 1024 / 1024).toFixed(2);
const zipMb = (fs.statSync(PORTABLE_ZIP).size / 1024 / 1024).toFixed(1);
console.log(`DONE! Portable folder: ${APP_OUT}`);
console.log(`DONE! One-click Setup: ${SETUP_EXE} (${exeMb} MB)`);
console.log(`DONE! Core Patch ZIP:  ${PATCH_ZIP} (${patchMb} MB, preserves: ${preserveDirs.join(", ")})`);
console.log(`DONE! Update Manifest: ${UPDATE_MANIFEST_OUT}`);
console.log(`DONE! Portable ZIP:    ${PORTABLE_ZIP} (${zipMb} MB, local backup only)`);
console.log(`DONE! Release SHA-256: ${SHA_OUT} (Setup=${setupHash.slice(0, 12)}..., Patch=${patchHash.slice(0, 12)}...)`);
