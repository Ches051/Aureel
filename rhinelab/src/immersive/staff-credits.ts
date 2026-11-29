/**
 * 开场歌曲信息与制作人员块（Staff Credits）结构化识别与前奏时间预算引擎（对标 Folia staffCredits 管线）：
 * 1) 严格锚定核心职衔词表（只用于起头立锚，绝不允许词后接中文正文，免疫「鼓起勇气：向前走」误杀）；
 * 2) 容忍跳过开头标题头行（如「晴天 - 周杰伦」），核心词表命中后靠「字段名 + 冒号 + 内容」结构续接吃下所有冷门乐器与双语职衔；
 * 3) 块尾孤立 1 条结构行自动回退（免疫「他说：我爱你」误杀），整首无正文歌词时原样保留不白屏；
 * 4) 支持 smart（默认：按前奏时间预算决定整块去留，够长则均匀重排、不够长则整块隐藏）/ hide / keep 三档策略。
 */
import type { Lrc } from "../player";

export type LyricStaffPolicy = "smart" | "hide" | "keep";

export const DEFAULT_LYRIC_STAFF_POLICY: LyricStaffPolicy = "smart";
const DEFAULT_MIN_DWELL_SEC = 1.5;
const MAX_DWELL_SEC = 2.8;
const MAX_STAFF_BLOCK_SPAN_SEC = 24;
const MAX_NORMAL_INTRO_SEC = 60;
const TAIL_MARGIN_SEC = 1.0;

export type StaffTrackMeta = {
  title?: string;
  artist?: string;
};

export interface StaffCreditBlock {
  /** 词表或结构规则直接判定的署名行下标（升序） */
  staffIndexes: number[];
  /** 署名块正前方关联的标题头行下标（升序） */
  headerIndexes: number[];
  /** 整块实际覆盖的全部行下标（含标题头、署名行、块内与块尾分隔符行，升序） */
  memberIndexes: number[];
  /** 块后第一句真正人声歌词下标；若整首无正文则为 null */
  firstLyricIndex: number | null;
}

const STAFF_ROLE_KEYWORDS = [
  "作词", "填词", "作曲", "词", "曲", "编曲", "制作人", "制作", "配唱制作人", "配唱",
  "演唱", "歌手", "原唱", "翻唱", "主唱", "人声", "和声编写", "和声", "合音", "伴唱",
  "吉他", "木吉他", "电吉他", "贝斯", "贝司", "鼓", "架子鼓", "打击乐", "钢琴", "键盘",
  "合成器", "弦乐编写", "弦乐监制", "弦乐团", "弦乐", "大提琴", "小提琴", "管乐",
  "录音师", "录音棚", "录音室", "录音", "混音师", "混音棚", "混音室", "混音",
  "母带工程", "母带师", "母带", "人声后期", "人声编辑", "音频编辑", "修音",
  "监制", "总监制", "出品人", "联合出品", "出品", "发行", "策划", "总策划", "企划",
  "统筹", "艺人统筹", "制作统筹", "项目总统筹", "视觉统筹", "音乐总监", "制作总监", "总监",
  "宣传", "宣发", "营销", "媒介", "运营", "战略", "顾问", "设计", "平面设计", "视觉",
  "封面", "单曲封面", "海报", "画师", "美工", "题字", "视频", "歌词字幕", "鸣谢", "特别鸣谢",
  "工作室", "版权", "音乐版权", "授权", "专辑", "歌曲", "歌名", "OP", "SP", "ISRC",
  "Producer", "Executive Producer", "Composer", "Lyricist", "Arranger", "Arrangement",
  "Vocal", "Vocals", "Backing Vocals", "Choir", "Guitar", "Bass", "Drums", "Piano",
  "Keyboard", "Strings", "Synthesizer", "Mixing", "Mix", "Mastering", "Master",
  "Recording", "Recorded", "Engineer", "Studio", "Lyrics", "Music", "Written",
  "Performed", "Translated", "Translation", "Publisher", "Label", "Copyright",
];

const escapeRegExp = (v: string) => v.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

// 按长度降序排列避免短词抢先匹配长词（例如 "作词" 先于 "词"）
const SORTED_KEYWORDS = [...STAFF_ROLE_KEYWORDS].sort((a, b) => b.length - a.length);
const KEYWORD_GROUP = `(?:${SORTED_KEYWORDS.map(escapeRegExp).join("|")})`;
const LATIN_ALIAS = `(?:\\s*[A-Za-z][A-Za-z0-9 .&'/-]*)?`;

// 严格锚定行首：词表项后只允许接同属词表的并列项或英文别名，不允许接任意中文正文
const BUILTIN_STAFF_RE = new RegExp(
  `^\\s*[\\[（(【]?\\s*${KEYWORD_GROUP}(?:\\s*[/、&+,，·・和]?\\s*${KEYWORD_GROUP})*${LATIN_ALIAS}\\s*[\\]）)】]?\\s*[:：]\\s*\\S`,
  "i",
);

// 明确的英文无冒号署名句式
const STAFF_BY_PREFIX_RE =
  /^\s*(?:produced|written|composed|arranged|mixed|mastered|recorded|performed|lyrics|music)\s+by\s+\S/i;

// 明确的平台/版权声明与纯音乐占位提示
const PLATFORM_BOILERPLATE_RE =
  /(?:未经.{0,12}(?:著作权人|版权方)?(?:书面)?许可|不得.{0,8}翻唱|版权所有|著作权归|TME\s*制作|腾讯音乐娱乐|QQ音乐|酷狗音乐|网易云音乐|歌词贡献者|LRC\s*by|此歌曲为没有填词的纯音乐|纯音乐[，,\s]*请欣赏)/i;

// 只有符号/标点/装饰字符的短行（"//"、"---"、"#"、"~"）
const FILLER_RE = /^[^\p{L}\p{N}]+$/u;

// 结构续接：字段名 1~60 字符（不含句读标点）+ 冒号 + 非空内容
const COLON_SHAPED_RE = /^[^:：，。！？；…!?]{1,60}[:：]\s*\S/;

export function isFillerLyricText(text: string): boolean {
  const s = text.trim();
  return !s || (s.length <= 8 && FILLER_RE.test(s));
}

export function isStaffRoleText(text: string): boolean {
  const s = text.trim();
  if (!s) return false;
  return BUILTIN_STAFF_RE.test(s) || STAFF_BY_PREFIX_RE.test(s) || PLATFORM_BOILERPLATE_RE.test(s);
}

export function isColonShapedText(text: string): boolean {
  return COLON_SHAPED_RE.test(text.trim());
}

function normalizeCmp(raw: string): string {
  return (raw || "")
    .replace(/\s*[\(（\[【][^\)）\]】]*[\)）\]】]/g, "")
    .toLowerCase()
    .replace(/[\s\p{P}\p{S}]+/gu, "");
}

function isHeaderLikeLine(text: string, meta?: StaffTrackMeta): boolean {
  const s = text.trim();
  if (!s) return true;
  if (s.length <= 80 && /\s[-–—]\s/.test(s) && !/[。！？!?]$/.test(s)) return true;
  if (s.length > 48 || /[。！？!?]$/.test(s)) return false;
  const normLine = normalizeCmp(s);
  if (!normLine) return true;
  const normTitle = normalizeCmp(meta?.title || "");
  const primaryArtist = (meta?.artist || "").split(/[\/、,&]/)[0]?.trim() || "";
  const normArtist = normalizeCmp(primaryArtist);
  const maxRefLen = Math.max(normTitle.length, normArtist.length);
  if (normLine.length > maxRefLen + 18) return false;
  if (normTitle.length >= 2 && normLine.includes(normTitle)) return true;
  if (normArtist.length >= 2 && normLine.includes(normArtist)) return true;
  return false;
}

/** 精准识别孤立的第 0 行「歌名 - 歌手」标题头（无后续署名块时仅当同时命中歌名与歌手才剥离，零误杀） */
function isExactTitleArtistHeader(text: string, meta?: StaffTrackMeta): boolean {
  const s = text.trim();
  if (!s || s.length > 96 || /[。！？!?]$/.test(s)) return false;
  const normLine = normalizeCmp(s);
  const normTitle = normalizeCmp(meta?.title || "");
  const primaryArtist = (meta?.artist || "").split(/[\/、,&]/)[0]?.trim() || "";
  const normArtist = normalizeCmp(primaryArtist);
  if (normTitle.length < 1 || normArtist.length < 1) return false;
  if (!normLine.includes(normTitle) || !normLine.includes(normArtist)) return false;
  // 去掉歌名与歌手后剩下的残余字数极少（只是括号版本信息/多歌手名），确认不是巧合包含歌名的真歌词
  const residual = normLine.replace(normTitle, "").replace(normArtist, "");
  return residual.length <= Math.max(12, normLine.length * 0.45);
}

interface AcceptedStaff {
  index: number;
  fromDictionary: boolean;
  leadingFiller: number[];
}

export function detectLeadingStaffBlock(
  lines: Lrc[],
  meta?: StaffTrackMeta,
): StaffCreditBlock | null {
  if (lines.length < 2) return null;

  const maxHeaderLines = 2;
  const minDictionaryHitsForStruct = 2;
  const minTrailingStructRun = 2;

  let cursor = 0;
  const headerIndexes: number[] = [];
  const leadingFillers: number[] = [];

  while (cursor < lines.length && !isStaffRoleText(lines[cursor].text)) {
    if (isFillerLyricText(lines[cursor].text)) {
      leadingFillers.push(cursor);
      cursor += 1;
      continue;
    }
    if (headerIndexes.length >= maxHeaderLines || !isHeaderLikeLine(lines[cursor].text, meta)) {
      // 开头没有紧接署名块：检查是否仅有孤立第 0 行「歌名 - 歌手」标题头
      if (headerIndexes.length === 1 && lines[headerIndexes[0]].t <= 14 && isExactTitleArtistHeader(lines[headerIndexes[0]].text, meta)) {
        const members = [...leadingFillers, ...headerIndexes].sort((a, b) => a - b);
        let firstLyricIndex: number | null = null;
        for (let i = members[members.length - 1] + 1; i < lines.length; i += 1) {
          if (!isFillerLyricText(lines[i].text)) {
            firstLyricIndex = i;
            break;
          }
        }
        return firstLyricIndex !== null
          ? { staffIndexes: [], headerIndexes, memberIndexes: members, firstLyricIndex }
          : null;
      }
      return null;
    }
    headerIndexes.push(cursor);
    cursor += 1;
  }

  if (cursor >= lines.length) {
    // 整首扫描完仍无署名块；若是单标题头后紧跟真歌词已由上面处理，这里直接返回 null
    return null;
  }

  const accepted: AcceptedStaff[] = [];
  let dictHits = 0;
  let pendingFiller: number[] = [];
  let scan = cursor;

  while (scan < lines.length) {
    const txt = lines[scan].text;
    if (isFillerLyricText(txt)) {
      pendingFiller.push(scan);
      scan += 1;
      continue;
    }
    const fromDictionary = isStaffRoleText(txt);
    const prevAcceptedTime = accepted.length ? lines[accepted[accepted.length - 1].index].t : lines[cursor].t;
    // 结构续接仅在紧邻前一条署名（时间间隔 < 4s 且整块跨度 <= 32s）时生效，防止跨过前奏长留白把主歌首句「他说：我爱你」吃进署名块；
    // 严格词表命中的连续开场职衔行不受间隔打断，确保异常拉长的开场署名块能被完整归组并交由前奏预算策略整体隐藏
    const isStructural =
      dictHits >= minDictionaryHitsForStruct &&
      isColonShapedText(txt) &&
      lines[scan].t - prevAcceptedTime < 4.0 &&
      lines[scan].t - lines[cursor].t <= 32;
    if (!fromDictionary && !isStructural) break;
    if (fromDictionary) dictHits += 1;
    accepted.push({ index: scan, fromDictionary, leadingFiller: pendingFiller });
    pendingFiller = [];
    scan += 1;
  }

  // 块尾安全回退：孤零零 1 条靠结构续接进来的冒号行（如「他说：我爱你」）退回为正文歌词
  let trailingStruct = 0;
  while (
    trailingStruct < accepted.length &&
    !accepted[accepted.length - 1 - trailingStruct].fromDictionary
  ) {
    trailingStruct += 1;
  }
  if (trailingStruct > 0 && trailingStruct < minTrailingStructRun) {
    accepted.length -= trailingStruct;
    pendingFiller = [];
  }

  // 至少 2 条署名，或「1 条标题头（歌名-歌手）+ 1 条核心署名（词/曲：xxx）」才确立开场署名块
  const validBlock = accepted.length >= 2 || (accepted.length >= 1 && headerIndexes.length >= 1);
  if (!validBlock) return null;

  const staffIndexes = accepted.map((a) => a.index);
  const memberSet = new Set<number>([
    ...leadingFillers,
    ...headerIndexes,
    ...accepted.flatMap((a) => [...a.leadingFiller, a.index]),
    ...pendingFiller,
  ]);
  const memberIndexes = [...memberSet].sort((a, b) => a - b);

  const lastMember = memberIndexes[memberIndexes.length - 1];
  let firstLyricIndex: number | null = null;
  for (let i = lastMember + 1; i < lines.length; i += 1) {
    if (!isFillerLyricText(lines[i].text)) {
      firstLyricIndex = i;
      break;
    }
  }

  return { staffIndexes, headerIndexes, memberIndexes, firstLyricIndex };
}

function needsRetime(displayLines: Lrc[], windowEnd: number, minDwell: number): boolean {
  for (let i = 0; i < displayLines.length; i += 1) {
    const nextStart = i + 1 < displayLines.length ? displayLines[i + 1].t : windowEnd;
    const dwell = nextStart - displayLines[i].t;
    if (dwell < minDwell) return true;
    // 中间某条署名异常拉长（>4s）时也触发重排，避免一条职衔占着屏幕不动
    if (i + 1 < displayLines.length && dwell > MAX_DWELL_SEC + 1.2) return true;
  }
  return false;
}

/** 识别纯文本均分生成的伪等步长时间戳（所有行间隔几乎一致且 >=2s），防止把伪时间署名块当成正常前奏 */
function hasSyntheticUniformSpacing(lines: Lrc[]): boolean {
  if (lines.length < 6) return false;
  const diffs: number[] = [];
  for (let i = 1; i < lines.length; i += 1) {
    const d = lines[i].t - lines[i - 1].t;
    if (d > 0.05) diffs.push(d);
  }
  if (diffs.length < Math.max(5, Math.floor((lines.length - 1) * 0.8))) return false;
  const minD = Math.min(...diffs);
  const maxD = Math.max(...diffs);
  const avgD = diffs.reduce((a, b) => a + b, 0) / diffs.length;
  return avgD >= 2.0 && maxD - minD <= 0.12;
}

/** 按 Folia 策略处理开场歌曲信息/制作人员块：smart（前奏够长则均匀重排、不够长或异常拉长则整块隐藏）/ hide / keep */
export function applyLyricStaffPolicy(
  rawLines: Lrc[],
  opts?: { policy?: LyricStaffPolicy; meta?: StaffTrackMeta; minDwellSec?: number },
): Lrc[] {
  const nonEmpty = rawLines.filter((l) => Boolean(l.text?.trim()));
  if (!nonEmpty.length) return [];

  const policy = opts?.policy ?? DEFAULT_LYRIC_STAFF_POLICY;
  if (policy === "keep") {
    return nonEmpty.filter((l) => !isFillerLyricText(l.text));
  }

  const block = detectLeadingStaffBlock(nonEmpty, opts?.meta);

  // 顺手剥离歌曲末尾纯版权/OP/SP 尾注（仅检查最后 4 行且必须命中强词表/版权声明）
  const tailDrop = new Set<number>();
  if (nonEmpty.length >= 6) {
    for (let i = nonEmpty.length - 1; i >= Math.max(0, nonEmpty.length - 4); i -= 1) {
      if (isFillerLyricText(nonEmpty[i].text)) {
        tailDrop.add(i);
        continue;
      }
      if (isStaffRoleText(nonEmpty[i].text)) {
        tailDrop.add(i);
      } else {
        break;
      }
    }
  }

  const stripFillersAndTail = (list: Lrc[], skipSet?: Set<number>): Lrc[] =>
    list.filter((l, idx) => {
      if (skipSet?.has(idx)) return false;
      if (tailDrop.has(idx)) return false;
      return !isFillerLyricText(l.text);
    });

  if (!block || block.firstLyricIndex === null) {
    const cleaned = stripFillersAndTail(nonEmpty);
    return cleaned.length ? cleaned : nonEmpty.filter((l) => !isFillerLyricText(l.text));
  }

  const memberSet = new Set(block.memberIndexes);
  const isUntimedOrSynthetic = nonEmpty.some((l) => l.untimed) || hasSyntheticUniformSpacing(nonEmpty);

  if (policy === "hide" || isUntimedOrSynthetic) {
    const cleaned = stripFillersAndTail(nonEmpty, memberSet);
    return cleaned.length ? cleaned : nonEmpty.filter((l) => !isFillerLyricText(l.text));
  }

  // smart 策略：前奏时间预算评估（放得下就优雅均匀展示，放不下或前奏异常超过 60s 就整块隐藏）
  const minDwell = Math.max(0.8, Math.min(3.5, opts?.minDwellSec ?? DEFAULT_MIN_DWELL_SEC));
  const displayIndexes = [...block.headerIndexes, ...block.staffIndexes].sort((a, b) => a - b);
  const displayLines = displayIndexes.map((idx) => nonEmpty[idx]);
  const windowStart = Math.max(0, nonEmpty[block.memberIndexes[0]].t);
  const firstLyricStart = nonEmpty[block.firstLyricIndex].t;
  const windowSeconds = Math.max(0, firstLyricStart - windowStart);
  const requiredSeconds = displayLines.length * minDwell + TAIL_MARGIN_SEC;

  if (firstLyricStart > MAX_NORMAL_INTRO_SEC || windowSeconds < requiredSeconds) {
    const cleaned = stripFillersAndTail(nonEmpty, memberSet);
    return cleaned.length ? cleaned : nonEmpty.filter((l) => !isFillerLyricText(l.text));
  }

  const windowEnd = firstLyricStart - TAIL_MARGIN_SEC;
  const bodyLines = stripFillersAndTail(nonEmpty, memberSet);

  if (!needsRetime(displayLines, windowEnd, minDwell)) {
    // 原始时间间隔合理时保留原节奏，但收紧末条署名结束时间（≤ MAX_DWELL_SEC），避免长前奏里末条署名常驻死占屏幕
    const bounded = displayLines.map((line, i) => {
      const nextStart = i + 1 < displayLines.length ? displayLines[i + 1].t : windowEnd;
      const capEnd = Math.min(nextStart - 0.08, line.t + MAX_DWELL_SEC);
      return {
        ...line,
        end: Math.max(line.t + 0.4, typeof line.end === "number" ? Math.min(line.end, capEnd) : capEnd),
      };
    });
    return [...bounded, ...bodyLines];
  }

  // 前奏够长但原始时间戳挤在一起或拉扯不均：按前奏预算重排，且单条不超过 MAX_DWELL_SEC、整块不超过 MAX_STAFF_BLOCK_SPAN_SEC
  const availSpan = Math.max(displayLines.length * minDwell, windowEnd - windowStart);
  const cappedSpan = Math.min(availSpan, MAX_STAFF_BLOCK_SPAN_SEC, displayLines.length * MAX_DWELL_SEC);
  const step = Math.min(MAX_DWELL_SEC, Math.max(minDwell, cappedSpan / displayLines.length));
  const retimed: Lrc[] = displayLines.map((line, i) => {
    const t = Math.round((windowStart + i * step) * 1000) / 1000;
    const end = Math.round((windowStart + (i + 1) * step - 0.12) * 1000) / 1000;
    return {
      t,
      end: Math.max(t + 0.4, end),
      text: line.text.trim(),
      timingSource: "lrc",
    };
  });
  return [...retimed, ...bodyLines];
}
