# Aureel Source Mod Specification (`schemaVersion: 1`)

Aureel 核心本体是一款纯净的本地无损音乐播放器与开放音源模组宿主，不包含任何第三方在线平台私有接口。用户可通过「设置 → 音源模组」或直接拖拽 `.aureel-mod.zip` 包按需热插拔扩展在线音源。

## 1. 模组包结构（`.aureel-mod.zip`）

模组为标准 UTF-8 ZIP 压缩包，根目录（或唯一顶层目录）必须包含 `manifest.json` 与入口脚本 `entry.cjs`：

```text
my-source.aureel-mod.zip
├── manifest.json
├── entry.cjs
└── ... (模组私有依赖，与主程序完全隔离)
```

### `manifest.json` 字段规范

```json
{
  "schemaVersion": 1,
  "id": "my-navidrome",
  "name": "Navidrome",
  "shortName": "Navidrome",
  "version": "1.0.0",
  "author": "Community",
  "description": "连接自建 Navidrome / Subsonic 音乐库",
  "adapter": "standard-v1",
  "routePrefix": "/mod/my-navidrome",
  "accentRgb": "124, 186, 170",
  "entry": "entry.cjs",
  "capabilities": ["search", "playlist", "lyrics", "discover"],
  "minAppVersion": "1.3.0"
}
```

- `id`：唯一小写标识（`/^[a-z0-9][a-z0-9_-]{0,31}$/`）。
- `adapter`：
  - 内置高完成度适配器：`"netease" | "kugou" | "qq" | "spotify"`
  - 通用开放扩展协议：`"standard-v1"`（挂载至 `http://127.0.0.1:<webPort>/mod/<id>/*`）
- `entry`：CommonJS 入口路径，须导出 `async function start(ctx)`。

## 2. 入口合约（`entry.cjs`）

```js
"use strict";
const http = require("node:http");

exports.start = async function start(ctx) {
  // ctx = { port, host, modDir, dataDir, userDataDir, netFetch, openExternal, appMeta, manifest }
  const server = http.createServer((req, res) => {
    if (req.url === "/health") {
      res.writeHead(200, { "Content-Type": "application/json; charset=utf-8" });
      res.end(JSON.stringify({ ok: true, id: ctx.manifest.id }));
      return;
    }
    res.writeHead(404);
    res.end("Not Found");
  });
  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(ctx.port, ctx.host || "127.0.0.1", resolve);
  });
  return {
    server,
    dispose: async () => { /* 可选资源释放 */ },
  };
};
```

## 3. 自定义订阅清单（`registry.json`）

用户可在「设置 → 音源模组」粘贴任意 HTTPS 模组清单 JSON，实现应用内一键安装与版本更新：

```json
{
  "schemaVersion": 1,
  "name": "我的音源订阅",
  "updatedAt": "2026-12-09",
  "mods": [
    {
      "id": "my-navidrome",
      "name": "Navidrome",
      "shortName": "Navidrome",
      "version": "1.0.0",
      "author": "Community",
      "description": "自建 Subsonic 曲库",
      "adapter": "standard-v1",
      "accentRgb": "124, 186, 170",
      "capabilities": ["search", "playlist", "lyrics"],
      "downloadUrl": "my-navidrome-v1.0.0.aureel-mod.zip",
      "sha256": "<optional-zip-sha256>",
      "sizeBytes": 524288
    }
  ]
}
```

## 4. 安全与完整性机制

- 解压前严格防御 **Zip Slip** 路径穿越，并校验体积与文件数上限；
- 首次安装或磁盘内容变更时弹出主进程原生信任确认对话框，持久化记录 **SHA-256** 摘要；若磁盘文件被外部篡改将自动拦截运行；
- 停用或卸载模组时即时关闭监听端口并清理对应模块 `require.cache`，无需重启 Aureel。

## 5. 知情同意门控与免责声明

- **先确认后激活**：面向预置内置音源模组的发行版，首次启动时默认处于 `consent-required` 待确认状态，未经用户明确点击同意不会启动内置模组服务或发起第三方平台请求；用户拒绝后可全程以纯净本地无损播放器运行。
- **责任边界**：Aureel 本体为中立的本地播放器与通用模组宿主，不托管、不分发任何受版权保护的音频内容。全部内置或第三方社区音源模组仅用于技术学习与个人账号互联，严禁用于商业盈利、会员破解或违规下载；由用户自主确认启用并自行承担相应使用与合规责任，与播放器本体及开发者无关。
