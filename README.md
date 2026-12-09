<div align="center">
  <img src="./rhinelab/public/favicon.svg" width="76" height="76" alt="Aureel Logo" />
  <h1>Aureel</h1>
  <p><strong>一款面向 Windows 的高颜值桌面音乐播放器</strong></p>
  <p>三维透明磁带阵列交互 · 多源在线听歌 · 全屏沉浸动态歌词 · 封面实时光学配色 · 内置一键自动更新</p>

  <p>
    <a href="https://github.com/Ches051/Aureel/releases/latest"><img src="https://img.shields.io/github/v/release/Ches051/Aureel?style=flat-square&color=b18454&label=Download" alt="Latest Release" /></a>
    <img src="https://img.shields.io/badge/Platform-Windows%20x64-1f2937?style=flat-square" alt="Windows x64" />
    <a href="./LICENSE"><img src="https://img.shields.io/badge/License-MIT-2f8b5d?style=flat-square" alt="MIT License" /></a>
    <a href="https://github.com/LBEILC/RhineLabUI"><img src="https://img.shields.io/badge/Based%20on-LBEILC%2FRhineLabUI-6366f1?style=flat-square" alt="Based on LBEILC/RhineLabUI" /></a>
  </p>

  <p>
    <a href="https://github.com/Ches051/Aureel/releases/latest"><strong>立即下载 Windows 安装包 (Releases)</strong></a>
    &nbsp;·&nbsp;
    <a href="#核心特性">核心特性</a>
    &nbsp;·&nbsp;
    <a href="#本地开发与打包">本地开发与打包</a>
    &nbsp;·&nbsp;
    <a href="#致谢与开源渊源credits">原项目致谢</a>
  </p>
</div>

---

## 这是什么软件？

**Aureel** 是一款专为桌面端打造的 **Windows 音乐播放器**。它以开源项目 [**LBEILC / RhineLabUI**](https://github.com/LBEILC/RhineLabUI) 的三维透明磁带 / 档案盒界面为基础进行二次开发与功能扩展，将实体透明磁带的折射质感与现代音乐播放体验结合在一起：

- 支持多平台在线搜歌、歌单管理、无损/高品音质与本地音频播放
- 内置全屏沉浸动态歌词舞台、桌面悬浮歌词与自定义歌词工坊（Lyrics Studio）
- 随专辑封面四象限实时取色的光学背景与独立随封面歌词配色，支持「暖白沙滩 / 深海潮水」双主题
- 独立 Electron 桌面端，带系统托盘驻留、自定义安装/卸载器与 GitHub Releases 自动检测更新

---

## 界面预览

### 暖白沙滩 · 三维透明磁带阵列（浅色主题）
![Aureel 浅色主题主界面](./docs/aureel/home-light.png)

### 深海潮水 · 三维折射质感（深色主题）
![Aureel 深色主题主界面](./docs/aureel/home-dark.png)

### 设置 · 关于与自动更新（含原项目开源致谢）
![Aureel 关于与更新界面](./docs/aureel/about-dark.png)

---

## 核心特性

- **三维透明档案盒 / 磁带阵列**：基于 Three.js 实时渲染的透明壳体折射、景深与惯性浏览交互。
- **多源音乐播放与聚合**：支持主流音乐平台检索、扫码登录态持久保留、歌单同步与本地音乐播放。
- **全屏沉浸歌词与舞台系统**：支持逐字同步歌词、多套动效舞台、桌面置顶悬浮词以及可视化歌词工坊。
- **封面四象限实时光学配色**：对当前曲目封面做 32×32 色相聚类与四象限空间采样，支持「背景」与「歌词字色」分别独立开启「跟随封面」，切歌即刻随封面变色。
- **Windows 原生桌面体验**：无边框自绘标题栏、托盘菜单与最小化驻留、一键 WPF 安装程序与标准系统卸载器。
- **内置 GitHub 自动更新**：支持启动静默检测（6 小时节流）、手动检查更新、多节点加速回退下载、SHA-256 完整性校验与原地覆盖升级（升级过程自动保留登录态、歌单与全部设置）。

---

## 下载、安装与自动更新

普通用户无需配置开发环境，直接安装即可使用：

1. 前往 [**Releases 页面**](https://github.com/Ches051/Aureel/releases/latest) 下载 `Aureel-Setup-vX.Y.Z.exe`。
2. 双击运行安装程序，一键完成安装并自动创建桌面 / 开始菜单快捷方式。
3. **后续升级**：无需重新找链接下载，直接打开播放器 **设置 → 关于与更新 → 检查更新**，有新版时可一键下载、校验并自动覆盖重启。

---

## 仓库结构

```text
Aureel/
├── rhinelab/          # 前端核心应用（Vite + TypeScript + Three.js + 沉浸歌词与视觉系统）
├── desktop-builder/   # Windows 桌面端封装（Electron 主进程、自动更新引擎、WPF 安装器与卸载器）
├── docs/aureel/       # README 展示截图资源
├── LICENSE            # MIT 开源许可证（保留原作者 LBEILC 版权声明）
└── README.md
```

---

## 本地开发与打包

### 环境要求
- Node.js 20+（推荐 22+）与 pnpm / npm
- 打包 Windows 安装器需在 Windows 环境下运行（调用系统自带 `.NET Framework 4.0 csc.exe`）

### 启动前端开发服务

```bash
cd rhinelab
npm install
npm run dev
```

### 打包 Windows 桌面安装包

1. 按需编辑 `desktop-builder/app-meta.json` 中的 `version` 与 `githubRepo`（自动更新源仓库）。
2. 执行打包脚本：

```bash
node desktop-builder/build-desktop.mjs
```

脚本会自动完成前端生产构建、多尺寸矢量图标生成、Electron 运行时组装、一键安装包 `Aureel-Setup-vX.Y.Z.exe` 编译以及 `SHA256SUMS.txt` 校验文件生成。

---

## 致谢与开源渊源（Credits）

本项目的三维透明档案盒 / 磁带阵列、开场与解密交互框架修改自公开开源项目：

- **原源码仓库**：[**https://github.com/LBEILC/RhineLabUI**](https://github.com/LBEILC/RhineLabUI)
- **原作者版权**：**Copyright (c) 2026 LBEILC**
- **原仓库许可**：**MIT License**

依据原仓库的 MIT License 与许可说明，本项目在源码仓库与桌面端 **设置 → 关于与更新** 页面中均完整保留原版权声明与许可证全文，并明示原项目地址，向原作者致以诚挚感谢。

### 第三方素材与权利声明

- 原项目参考作品《明日方舟》特别映像及相关名称、标志、原片音频采样等权利归各自权利人所有，不在本项目 MIT 授权范围内。
- MiSans 字体、Rolling Number、Three.js、Electron 及其他第三方依赖均各自遵循其原有许可证。

---

## 免责声明与音源模组合规说明

1. **开源中立宿主**：Aureel 公开源码仓库仅包含纯净的本地无损音乐播放器界面、视觉渲染引擎与通用音源模组宿主框架，**不内置任何第三方在线音乐平台私有接口源码，不存储、不托管、不分发任何受版权保护的音视频内容**。
2. **用户知情自愿启用**：所有在线音源模组（含安装包预置组件及用户自行导入的 `.aureel-mod.zip` 扩展包）均仅在用户**阅读并明确同意软件内《音源模组使用协议与免责声明》**后方可激活；未确认前软件处于纯净本地模式，不主动发起第三方平台接口请求。
3. **学习交流与责任边界**：相关音源模组仅限个人技术学习与自有账号跨端互联体验，严禁用于商业盈利、会员破解或付费内容违规下载。所有在线曲库、歌词与会员权益均归原平台及版权方所有，因启用或使用第三方音源模组产生的一切合规责任由使用者自行承担，与 Aureel 播放器本体及开发者无关。
4. **随时可控**：用户可随时在「设置 → 音源模组」自由停用、替换任意模组或撤回同意并切回纯净本地模式。

---

## 开源许可

本项目代码与原创修改部分遵循 [MIT License](./LICENSE) 开源；原项目部分版权归属 `Copyright (c) 2026 LBEILC`。
