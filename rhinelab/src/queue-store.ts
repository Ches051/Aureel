/**
 * 队列账本（P1：先与旧逻辑并行跑，不接管 UI）
 *
 * 设计原则（对应 docs/QUEUE-REFACTOR.md）：
 * - 唯一真相是 tracks 数组；nowId / selectedId 是 id，不是下标；
 * - 所有下标都是选择器现算的派生值，state 里不存；
 * - 每个操作都是纯函数，返回新 state，不就地改数组；
 * - 入口统一按 id 去重，杜绝“点一首歌跳到尾页”的重复项问题。
 */

export const PAGE_SIZE = 40;

export type QueueTrack = { id: number };

export type QueueState<T extends QueueTrack> = {
  tracks: T[];
  nowId: number | null;
  selectedId: number | null;
  page: number;
  version: number;
};

export type QueueOp<T extends QueueTrack> =
  | { type: "setQueue"; tracks: T[]; nowId: number | null; page?: number }
  | { type: "play"; id: number }
  | { type: "select"; id: number | null }
  | { type: "setPage"; page: number }
  | { type: "insertNext"; track: T }
  | { type: "moveToNext"; id: number }
  | { type: "remove"; id: number }
  | { type: "insertAt"; track: T; index: number }
  | { type: "reorder"; from: number; to: number }
  | { type: "append"; tracks: T[] };

export const emptyQueueState = <T extends QueueTrack>(): QueueState<T> => ({
  tracks: [],
  nowId: null,
  selectedId: null,
  page: 0,
  version: 0,
});

const indexOfId = <T extends QueueTrack>(tracks: T[], id: number | null): number =>
  id === null ? -1 : tracks.findIndex((track) => track.id === id);

const dedupe = <T extends QueueTrack>(tracks: T[]): T[] => {
  const seen = new Set<number>();
  const out: T[] = [];
  for (const track of tracks) {
    if (seen.has(track.id)) continue;
    seen.add(track.id);
    out.push(track);
  }
  return out;
};

const clampPage = (page: number, length: number): number => {
  if (length <= 0) return 0;
  const last = Math.floor((length - 1) / PAGE_SIZE);
  return Math.min(Math.max(0, page), last);
};

const pageOf = (index: number): number => (index < 0 ? 0 : Math.floor(index / PAGE_SIZE));

/** 把目标移到 now 的后面：先剔除，再在剔除后的队列里按 nowId 找锚点 */
function moveAfterNow<T extends QueueTrack>(
  tracks: T[],
  target: T,
  nowId: number | null,
): T[] {
  const withoutTarget = tracks.filter((track) => track.id !== target.id);
  const anchor = indexOfId(withoutTarget, nowId);
  const at = anchor < 0 ? 0 : anchor + 1;
  const next = withoutTarget.slice();
  next.splice(at, 0, target);
  return next;
}

export function reduce<T extends QueueTrack>(
  state: QueueState<T>,
  op: QueueOp<T>,
): QueueState<T> {
  switch (op.type) {
    case "setQueue": {
      const tracks = dedupe(op.tracks);
      const nowId = op.nowId !== null && indexOfId(tracks, op.nowId) >= 0
        ? op.nowId
        : (tracks[0]?.id ?? null);
      return {
        tracks,
        nowId,
        selectedId: nowId,
        page: clampPage(op.page ?? pageOf(indexOfId(tracks, nowId)), tracks.length),
        version: state.version + 1,
      };
    }
    case "play": {
      const index = indexOfId(state.tracks, op.id);
      if (index < 0) return state;
      return {
        ...state,
        nowId: op.id,
        selectedId: op.id,
        page: pageOf(index),
        version: state.version + 1,
      };
    }
    case "select": {
      if (op.id !== null && indexOfId(state.tracks, op.id) < 0) return state;
      return { ...state, selectedId: op.id, version: state.version + 1 };
    }
    case "setPage": {
      return {
        ...state,
        page: clampPage(op.page, state.tracks.length),
        version: state.version + 1,
      };
    }
    case "insertNext": {
      const tracks = moveAfterNow(state.tracks, op.track, state.nowId);
      return {
        ...state,
        tracks,
        page: clampPage(state.page, tracks.length),
        version: state.version + 1,
      };
    }
    case "moveToNext": {
      const index = indexOfId(state.tracks, op.id);
      if (index < 0 || op.id === state.nowId) return state;
      const target = state.tracks[index];
      const tracks = moveAfterNow(state.tracks, target, state.nowId);
      return {
        ...state,
        tracks,
        page: clampPage(state.page, tracks.length),
        version: state.version + 1,
      };
    }
    case "append": {
      const tracks = dedupe([...state.tracks, ...op.tracks]);
      return {
        ...state,
        tracks,
        page: clampPage(state.page, tracks.length),
        version: state.version + 1,
      };
    }
    case "remove": {
      const index = indexOfId(state.tracks, op.id);
      if (index < 0) return state;
      const tracks = state.tracks.filter((track) => track.id !== op.id);
      let nowId = state.nowId;
      if (nowId === op.id) {
        nowId = tracks[Math.min(index, tracks.length - 1)]?.id ?? null;
      }
      let selectedId = state.selectedId;
      if (selectedId === op.id) {
        selectedId = tracks[Math.min(index, tracks.length - 1)]?.id ?? nowId;
      }
      return {
        tracks,
        nowId,
        selectedId,
        page: clampPage(state.page, tracks.length),
        version: state.version + 1,
      };
    }
    case "insertAt": {
      const without = state.tracks.filter((track) => track.id !== op.track.id);
      const at = Math.max(0, Math.min(without.length, op.index));
      const tracks = without.slice();
      tracks.splice(at, 0, op.track);
      const nowId = state.nowId ?? op.track.id;
      return {
        ...state,
        tracks,
        nowId,
        page: clampPage(state.page, tracks.length),
        version: state.version + 1,
      };
    }
    case "reorder": {
      const len = state.tracks.length;
      if (len < 2) return state;
      const from = Math.max(0, Math.min(len - 1, Math.trunc(op.from)));
      const to = Math.max(0, Math.min(len - 1, Math.trunc(op.to)));
      if (from === to) return state;
      const tracks = state.tracks.slice();
      const [moved] = tracks.splice(from, 1);
      if (!moved) return state;
      tracks.splice(to, 0, moved);
      return {
        ...state,
        tracks,
        page: clampPage(state.page, tracks.length),
        version: state.version + 1,
      };
    }
    default:
      return state;
  }
}

/* ---------------- 选择器：位置全部现算，不存 ---------------- */

export const currentIndex = <T extends QueueTrack>(state: QueueState<T>): number =>
  indexOfId(state.tracks, state.nowId);

export const pageStart = <T extends QueueTrack>(state: QueueState<T>): number =>
  state.page * PAGE_SIZE;

export const slotOfId = <T extends QueueTrack>(state: QueueState<T>, id: number | null): number => {
  const index = indexOfId(state.tracks, id);
  return index < 0 ? -1 : index - pageStart(state);
};

export const slotTrack = <T extends QueueTrack>(
  state: QueueState<T>,
  slot: number,
): T | null => state.tracks[pageStart(state) + slot] ?? null;

export const wallSlots = <T extends QueueTrack>(
  state: QueueState<T>,
): Array<{ slot: number; track: T | null }> =>
  Array.from({ length: PAGE_SIZE }, (_, slot) => ({ slot, track: slotTrack(state, slot) }));
