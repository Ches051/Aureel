# 队列 / 磁带墙 重构报告

> 基线：2026-10-20 晚的 `src/main.ts`（13:59 快照 + 分页队列层 + 双 id 镜像 + 点击快照）
> 目标：**点击哪盘就播哪盘，任何操作都不出现"回退/闪成空槽"**
> 本报告只描述方案，不含实现改动。

---

## 0. 一句话结论

现在的问题是：**队列、游标、40 格窗口三套状态都可写，且互相用索引换算**。
重构方向：**一个队列 store（纯数据）+ 一组纯函数操作 + 只读投影视图**。视图不再保存任何"位置"，所有位置都是 `findIndex(id)` 的派生值。

---

## 1. 现有实现与故障根因（均有今天的实测证据）

### 1.1 三套可写索引

| 状态 | 含义 | 谁在改 |
|---|---|---|
| `queueCursor` | 播放位置（队列下标） | select/playRecord/jump/insert/move/remove |
| `selected` | 选中格（0–39 槽位） | select、jump、插入时的 ±1 补偿 |
| `queueWindow` | 40 格窗口起点 | syncQueueWindow（按 cursor 算） |

三者之间靠 **±1、取整、clamp** 维持一致。任何一次补偿算错，选中卡就指向另一首歌 —— 用户看到的就是"这盘磁带变成别的歌 / 点一下又变回来"。

### 1.2 点击路径有"两次读取"

```
canvas 点击 → fileAtCell(cell) → select(index)
           → 260ms 防抖 → playRecord(index) → 再次读 records[index] → 播放
```

两次读取之间，只要发生任何重建（异步补详情、封面回调、会话同步），播放的就是**另一首**。今天已加"点击快照"缓解，但这是补丁，不是结构。

### 1.3 异步回调会整页重建

`ensureTrackMeta` 原来在拿到详情后调 `applyQueueWindow()`，整页 40 格重写。网络回来的瞬间，用户正在看的卡可能被换掉（今天已改为只补那一格，但同类路径还有：封面批量、来源同步、会话恢复）。

### 1.4 队列里可能有重复 id

插入/移动只 `splice`，不查重；`findIndex` 永远命中第一份。于是点击可能跳到队列很靠后的那一份 → 页面跳到尾页 → **整页空槽 + 闪**（今天你看到的现象）。

### 1.5 页尾天然有空槽

分页模型下最后一页不足 40 首，剩余槽位是"空槽"（这是正确的），但如果**页面因为错误的 `at` 跳到尾页**，用户看到的就是"点一下全变空槽"。

### 1.6 40 格是重复格阵，不是顺序排布

阵列是多行多列、40 条记录循环铺满的格阵。任何插入都会让 `records[at..39]` 整体后移，**屏幕上一大片格子同时换内容**。所以"位移"不可避免（你已同意），但"点击结果"和"看到的内容"必须严格一致。

---

## 2. 行为规格（验收标准，逐条可测）

| # | 动作 | 必须满足 |
|---|---|---|
| B1 | 点击任意可见磁带 | 播放的 id === 该槽 `queue[page*40+slot].id`；点击后 `nowId` 等于它 |
| B2 | 连续点同一盘两次 | 第二次不改变任何状态（不重播、不换页） |
| B3 | 收藏点一首歌（已在队列） | `nowId`、`selectedId` 不变；该歌移到 `now` 后一位；总长不变 |
| B4 | 收藏点一首歌（不在队列） | 同上，但总长 +1；新歌在 `now` 后一位 |
| B5 | 删除当前播放 | 播下一首，`nowId` 变为下一首；页面不跳 |
| B6 | 删除播放位置之前的歌 | `nowId` 不变；页面不跳 |
| B7 | 点击空槽 | 无任何状态变化、无提示 |
| B8 | 尾页 | 空槽必须静止可见（不是闪出来的），点击无效 |
| B9 | 任意时刻 | `records[i].id === queue[page*40+i].id`（越界两边都空） |
| B10 | 任意时刻 | 控制台无 `[queue] MISMATCH` / 漂移告警 |
| B11 | 单次操作的重绘 | 只重绘内容变化的槽（用计数器断言，防止整页闪） |

---

## 3. 目标架构

### 3.1 分层

```
UI 事件（点击磁带/点收藏/队列行按钮/键盘）
        │  dispatch(op)
        ▼
QueueStore（纯数据 + 纯 reducer）  ← 唯一可写处
        │  state
        ▼
选择器（派生：currentIndex / page / slots / 空槽）
        │
        ├──▶ TapeWall 渲染器（只读投影，按 id diff）
        ├──▶ 队列面板（只读投影）
        └──▶ 播放器（按 id 播放，不读渲染文本）
```

### 3.2 状态（唯一）

```ts
interface QueueState {
  tracks: Track[];          // 队列，无重复 id
  nowId: number | null;     // 正在播放的 id（不存索引）
  selectedId: number | null;// 正在看的卡对应 id（不存槽位）
  page: number;             // 仅作为"视图页码"，可由 now 推导，也可被翻页显式设置
  version: number;          // 每次变更 +1，供 diff
}
```

**不存**：`queueCursor`、`selected`、`queueWindow`、任何 ±1 补偿。

### 3.3 纯函数操作（reducer）

```ts
type QueueOp =
  | { type: 'setQueue'; tracks: Track[]; nowId: number | null; page?: number }
  | { type: 'play'; id: number }
  | { type: 'select'; id: number }
  | { type: 'insertNext'; track: Track }   // 已存在则移动，不存在则插入
  | { type: 'moveToNext'; id: number }
  | { type: 'remove'; id: number }
  | { type: 'setPage'; page: number };

function reduce(state: QueueState, op: QueueOp): QueueState;
```

关键实现规则：

- `insertNext/moveToNext` 的锚点：**先按 id 剔除目标**，再在剔除后的数组里 `findIndex(nowId)`，插到 `anchor+1`；`nowId` 不存在时插到队首。
- `remove`：删除后 `nowId` 若被删则取下一位，否则保持不变（不重算索引）。
- 所有操作返回**新数组**（不就地 splice），reducer 内部做一次 `dedupeById`。

### 3.4 选择器（派生，不存储）

```ts
const currentIndex = (s) => s.nowId == null ? -1 : s.tracks.findIndex(t => t.id === s.nowId);
const pageStart = (s) => s.page * 40;
const slotOf = (s, id) => { const i = s.tracks.findIndex(t => t.id === id); return i < 0 ? -1 : i - pageStart(s); };
const slotTrack = (s, slot) => s.tracks[pageStart(s) + slot] ?? null;
```

### 3.5 渲染契约

- `renderWall(state)`：对 40 个槽 **按 id diff**；只对变化的槽写贴纸/标题；空槽写占位。
- 选中环与播放标记分开画：`selectedId` → 高亮；`nowId` → 播放指示（两者可以不是同一盘）。
- 任何异步回调（封面/详情/歌词）只能 `patchTrack(id, patch)`，**不得**调用整页 render，也不得改 `nowId/selectedId/page`。

### 3.6 事件时序

| 事件 | 时序 |
|---|---|
| 点击磁带 | 读 `slotTrack(state, slot)` → 若空返回 → `dispatch(play id)` → 播放器按 id 播放（一次读取，无防抖二次读） |
| 收藏点歌 | `dispatch(insertNext track)` → 播放器不动 → toast「已设为下一首」 |
| 播放失败 | 仅提示；`nowId` 保持不变（不回退、不改选中） |
| 网络详情返回 | `patchTrack(id, {album,duration})`；若该 id 在当前页则重绘那一格 |

---

## 4. 接口草案

```ts
// queue-store.ts
export const initialState: QueueState;
export function reduce(state: QueueState, op: QueueOp): QueueState;
export function selectWall(state: QueueState): Array<{ slot: number; track: Track | null }>;
export function selectNow(state: QueueState): Track | null;

// 视图层唯一入口
export function renderWall(state: QueueState): void;
export function renderQueuePanel(state: QueueState): void;

// 播放器唯一入口
export function playById(id: number): Promise<void>;  // 内部只查 store
```

---

## 5. 迁移路线（5 个阶段，每阶段可独立回退）

| 阶段 | 内容 | 验收 | 回退 |
|---|---|---|---|
| P0 | 冻结：备份 `src-<时间>`、建 `__queue.version` | tsc 0 错 | 还原备份 |
| P1 | 抽 `queue-store.ts`：state + reducer + 选择器；**旧代码继续跑**，双跑比对（旧 vs 新状态） | 每次操作两边 id 序列一致 | 删文件即可 |
| P2 | 点击/收藏/删除切到 `dispatch`；旧函数保留但不再被调用 | B1–B8 全绿 | 开关切回旧函数 |
| P3 | 渲染层改为 `renderWall` 只读投影 + diff；删除 `records` 写入路径 | B9–B11 全绿 | 保留旧渲染一个版本 |
| P4 | 删除 `queueCursor/selected/queueWindow` 及所有补偿代码；更新 `__queue` 调试钩子 | 全量回归 + 真实 374 首 | 回退 P3 备份 |

每阶段结束跑同一个验收脚本，输出表格存档。

---

## 6. 测试计划

脚本（无头 Edge + CDP，真实数据：`_tools/user_rhine-session.json`）：

1. `probe_click.mjs`：遍历当前页所有可见槽 → 逐个点击 → 断言 `nowId === slotTrack(slot).id`，连续点两次不变。
2. `probe_fav.mjs`：收藏点歌（在队列表 / 不在队列各一）→ 断言 B3/B4；长度、`nowId`、`selectedId`。
3. `probe_remove.mjs`：删当前 / 删前面 / 删最后一个 → 断言 B5/B6。
4. `probe_tail.mjs`：47 首（尾页 7 首）→ 断言空槽静止、点击无效、不闪（重绘计数 ≤ 1）。
5. `probe_dup.mjs`：人为塞重复 id → 断言 reducer 去重、点击不跳页。
6. `probe_mismatch.mjs`：全过程监听 `[queue]` 警告，必须 0 条。

---

## 7. 风险与对策

| 风险 | 对策 |
|---|---|
| `fileAtCell` 格阵映射与记录下标不一致 | 渲染与点击共用同一函数；每帧断言 `recordAt(cell)` 与 UV 来源相同 |
| 异步回调重建页面 | 只允许 `patchTrack(id)`；在 reducer 外禁止改 state |
| 重复 id | reducer 入口统一 `dedupeById`；`findIndex` 只在一处 |
| 尾页空槽被误认为故障 | 空槽样式明确（纸面 + 无 hover）；点击无响应 |
| 播放器与视图不同源 | 播放入口只接受 id，内部查 store，不接受渲染层文本 |
| 大改期间无法验证 | P1 双跑比对，任何一步不绿就停在上一阶段 |

---

## 8. 工作量与里程碑

| 阶段 | 预计 |
|---|---|
| P1 store + reducer + 双跑 | 1 次会话 |
| P2 事件切换 + 验收脚本 1–3 | 1 次会话 |
| P3 渲染投影 + diff + 验收 4–6 | 1 次会话 |
| P4 清理 + 全量回归 | 半次会话 |

每个阶段结束给：`tsc` 输出、验收脚本结果表、备份路径与哈希。

---

## 9. 如果只批准一小步（建议）

按收益排序，可以只做前三项，其余暂缓：

1. **队列去重**（消除"跳到尾页变空槽"的直接原因）；
2. **点击快照**（已实现，保留）；
3. **尾页空槽点击禁用 + 页码提示**（避免误判为故障）。

再往上就是 P1 起的分层重构。
