// ============================================================================
// 全平台评论表情 / 贴纸 / 头像防裂图统一渲染模块
// 支持：
//   - QQ 音乐 [em]eXXXXXX[/em] 官方高清表情图直连 + /img-proxy + Emoji 字符双层兜底
//   - 网易云 / 酷狗 / QQ 音乐 150+ 高频 [中文表情] 精准内联渲染
//   - QQ 音乐 EmoPic / Pic 贴纸微图展示与加载失败自动隐藏
//   - HTML 实体残留清理（&amp; / &quot; / &#39; / <br>）且全程防 XSS
//   - 评论头像 / 表情 / 贴纸统一捕获防裂图管线（直连 → /img-proxy → 首字/字符兜底）
// ============================================================================

const QQ_EMOJI_CDN = "https://y.gtimg.cn/mediastyle/global/emoji/img";

/** 常见 QQ [em]eXXXXXX[/em] 的字符级二次兜底（仅当直连与本地代理均不可达时生效） */
const QQ_EMOJI_FALLBACK: Record<string, string> = {
  e400800: "👍",
  e400801: "🎵",
  e400802: "✨",
  e400803: "🔥",
  e400804: "💔",
  e400805: "❤️",
  e400806: "😈",
  e400807: "😇",
  e400808: "😎",
  e400809: "😷",
  e400810: "😴",
  e400811: "😰",
  e400812: "😱",
  e400813: "😡",
  e400814: "😞",
  e400815: "😒",
  e400816: "😏",
  e400817: "😳",
  e400818: "😜",
  e400819: "😘",
  e400820: "😍",
  e400821: "😉",
  e400822: "😄",
  e400823: "😁",
  e400824: "😊",
  e400825: "😂",
  e400826: "😭",
  e400827: "😢",
  e400828: "😮",
  e400829: "😲",
  e400830: "😤",
  e400831: "😣",
  e400832: "😖",
  e400833: "😔",
  e400834: "😓",
  e400835: "😫",
  e400836: "😩",
  e400837: "😨",
  e400838: "😭",
  e400839: "🥺",
  e400840: "🤗",
  e400841: "🤔",
  e400842: "🤭",
  e400843: "🤫",
  e400846: "🙄",
  e400847: "😬",
  e400855: "🤯",
  e400857: "🥳",
  e400868: "🥺",
  e400874: "😢",
  e400875: "😭",
  e400876: "😱",
  e400885: "😡",
  e400900: "🫶",
  e400901: "🌹",
  e400905: "🌙",
  e400906: "⭐",
  e400907: "☀️",
  e400911: "☕",
  e400912: "🍺",
  e400914: "🎂",
  e400917: "🎧",
  e400921: "🐶",
  e400926: "👏",
  e400927: "🙏",
};

/** 网易云 / 酷狗 / QQ / 微信高频 [中文表情] 统一映射表（150+ 项） */
const CN_EMOJI_MAP: Record<string, string> = {
  // 笑与开心
  "大笑": "😄",
  "微笑": "🙂",
  "开心": "😊",
  "愉快": "😊",
  "哈哈": "😆",
  "笑哭": "😂",
  "破涕为笑": "😂",
  "呲牙": "😁",
  "龇牙": "😁",
  "偷笑": "🤭",
  "憨笑": "😅",
  "坏笑": "😏",
  "奸笑": "😏",
  "阴险": "😈",
  "得意": "😎",
  "酷": "😎",
  "酷拽": "😎",
  "可爱": "🥰",
  "调皮": "😜",
  "吐舌": "😛",
  "鬼脸": "🤪",
  "害羞": "😳",
  "脸红": "😳",
  "色": "😍",
  "色眯眯": "😍",
  "星星眼": "🤩",
  "花痴": "😍",
  "亲亲": "😘",
  "亲": "😘",
  "飞吻": "😘",
  "献吻": "😘",
  "爱心眼": "😍",
  "满足": "😌",
  "嘿哈": "😆",
  "机智": "🤓",
  "耶": "✌️",
  "哈哈大笑": "🤣",
  "大笑流泪": "🤣",

  // 哭、难过与情绪
  "大哭": "😭",
  "流泪": "😢",
  "哭": "😢",
  "哭泣": "😭",
  "快哭了": "🥹",
  "泪奔": "😭",
  "委屈": "🥺",
  "可怜": "🥺",
  "难过": "😔",
  "伤心": "😢",
  "悲伤": "😔",
  "哀": "😞",
  "失望": "😞",
  "心碎": "💔",
  "碎了": "💔",
  "裂开": "🤯",
  "崩溃": "😫",
  "抓狂": "😫",
  "苦涩": "🥲",
  "叹气": "😮‍💨",
  "emo": "🌧️",
  "EMO": "🌧️",
  "衰": "😵",
  "晕": "😵‍💫",
  "石化": "🗿",
  "吐血": "🩸",
  "社死": "🫠",
  "融化": "🫠",
  "尴尬": "😅",
  "汗": "😅",
  "流汗": "😅",
  "冷汗": "😰",
  "擦汗": "😅",
  "囧": "😖",
  "糗大了": "😖",
  "无语": "😑",
  "白眼": "🙄",
  "翻白眼": "🙄",
  "鄙视": "😒",
  "傲慢": "😒",
  "撇嘴": "😒",
  "皱眉": "😟",
  "左哼哼": "😤",
  "右哼哼": "😤",
  "哼": "😤",
  "生气": "😠",
  "怒": "😡",
  "发怒": "😡",
  "怄火": "🤬",
  "咒骂": "🤬",
  "惊恐": "😱",
  "惊吓": "😱",
  "吓": "😱",
  "惊哭": "😱",
  "惊讶": "😮",
  "震惊": "😲",
  "发呆": "😶",
  "呆": "😶",
  "闭嘴": "🤐",
  "嘘": "🤫",
  "疑问": "❓",
  "困惑": "😕",
  "思考": "🤔",
  "让我看看": "👀",
  "偷看": "👀",
  "捂脸": "🤦",
  "打脸": "🤦",
  "敲打": "🔨",
  "抠鼻": "🤏",
  "吐": "🤮",
  "生病": "🤒",
  "戴口罩": "😷",
  "口罩": "😷",
  "困": "😪",
  "哈欠": "🥱",
  "睡": "😴",
  "睡觉": "😴",
  "饥饿": "🤤",
  "馋": "🤤",
  "奋斗": "💪",
  "激动": "🤩",
  "发抖": "🥶",
  "跳跳": "🤸",
  "转圈": "🌀",
  "跳舞": "💃",
  "回头": "↩️",
  "磕头": "🙇",

  // 手势与互动
  "强": "👍",
  "赞": "👍",
  "点赞": "👍",
  "大拇指": "👍",
  "弱": "👎",
  "差劲": "👎",
  "鼓掌": "👏",
  "握手": "🤝",
  "抱拳": "🙏",
  "祈祷": "🙏",
  "合十": "🙏",
  "拜托": "🙏",
  "拥抱": "🤗",
  "抱抱": "🤗",
  "拜拜": "👋",
  "再见": "👋",
  "挥手": "👋",
  "比心": "🫶",
  "爱你": "🤟",
  "OK": "👌",
  "ok": "👌",
  "好的": "👌",
  "NO": "🙅",
  "no": "🙅",
  "加油": "💪",
  "加油鸭": "🦆",
  "打call": "📣",
  "666": "🔥",
  "勾引": "🫵",
  "拳头": "✊",
  "胜利": "✌️",
  "左太极": "☯️",
  "右太极": "☯️",

  // 动物、植物与高光物件
  "狗头": "🐶",
  "旺柴": "🐶",
  "狗狗": "🐶",
  "猫猫": "🐱",
  "猪头": "🐷",
  "幽灵": "👻",
  "骷髅": "💀",
  "便便": "💩",
  "外星人": "👽",
  "爱心": "❤️",
  "心": "❤️",
  "红心": "❤️",
  "爱情": "💕",
  "嘴唇": "💋",
  "玫瑰": "🌹",
  "花": "🌸",
  "樱花": "🌸",
  "凋谢": "🥀",
  "枯萎": "🥀",
  "向日葵": "🌻",
  "四叶草": "🍀",
  "枫叶": "🍁",
  "雪花": "❄️",
  "雨伞": "☂️",
  "太阳": "☀️",
  "月亮": "🌙",
  "星星": "⭐",
  "彩虹": "🌈",
  "闪电": "⚡",
  "火": "🔥",
  "炸弹": "💣",
  "菜刀": "🔪",
  "刀": "🔪",
  "音乐": "🎵",
  "听歌": "🎧",
  "耳机": "🎧",
  "吉他": "🎸",
  "麦克风": "🎤",
  "吃瓜": "🍉",
  "西瓜": "🍉",
  "柠檬": "🍋",
  "咖啡": "☕",
  "茶": "🍵",
  "啤酒": "🍺",
  "干杯": "🥂",
  "蛋糕": "🎂",
  "礼物": "🎁",
  "圣诞": "🎄",
  "红包": "🧧",
  "发财": "💰",
  "干饭": "🍚",
  "摸鱼": "🐟",
  "足球": "⚽",
  "篮球": "🏀",
  "瓢虫": "🐞",
  "纸飞机": "✈️",
  "时钟": "🕒",
  "烟花": "🎆",
  "庆祝": "🎉",
  "撒花": "🎉",
};

function escapeHtml(s: string): string {
  return String(s || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

/** 规范化评论头像 / 贴纸 URL（补全协议、升级 HTTPS、替换酷狗 {size} 占位符） */
export function normalizeCommentImageUrl(raw?: string | null): string | undefined {
  let s = String(raw || "").trim();
  if (!s) return undefined;
  s = s.replace(/\{size\}/gi, "150");
  if (s.startsWith("//")) s = `https:${s}`;
  else if (s.startsWith("http://")) s = `https://${s.slice(7)}`;
  if (!/^https:\/\/|^\/img-proxy\?/.test(s)) return undefined;
  return s;
}

/** 清理上游评论文本中的 HTML 实体与 <br> 换行标签（仅在转义前执行，保证防 XSS） */
export function decodeCommentEntities(raw: string): string {
  let text = String(raw || "");
  text = text.replace(/<br\s*\/?>/gi, "\n");
  for (let pass = 0; pass < 2; pass++) {
    const next = text
      .replace(/&amp;/g, "&")
      .replace(/&quot;/g, '"')
      .replace(/&#39;|&#x27;|&apos;/gi, "'")
      .replace(/&lt;/g, "<")
      .replace(/&gt;/g, ">")
      .replace(/&nbsp;/gi, " ");
    if (next === text) break;
    text = next;
  }
  return text;
}

/** 供复制金句使用的纯文本清洗（将 [em]eXXXXXX[/em] 转成可读 Emoji，无原始标签泄露） */
export function formatCommentTextForCopy(raw: string): string {
  return decodeCommentEntities(raw)
    .replace(/\[em\]\s*(e\d+)\s*\[\/em\]/gi, (_, code: string) => QQ_EMOJI_FALLBACK[code.toLowerCase()] || "")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

function normalizeMediaList(media?: string | string[]): string[] {
  if (!media) return [];
  const raw = Array.isArray(media) ? media : [media];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of raw) {
    const u = normalizeCommentImageUrl(item);
    if (u && !seen.has(u)) {
      seen.add(u);
      out.push(u);
      if (out.length >= 9) break;
    }
  }
  return out;
}

/** 渲染评论附带图片/贴纸微图（独立块，避免被卡片 -webkit-line-clamp 截断；支持单图与多图横排） */
export function renderCommentStickerHtml(media?: string | string[]): string {
  const urls = normalizeMediaList(media);
  if (!urls.length) return "";
  const cls = urls.length > 1 ? "eg-sticker-wrap is-multi" : "eg-sticker-wrap";
  const imgs = urls
    .map((url, idx) => {
      const safeUrl = escapeHtml(url);
      return `<img class="eg-sticker-img" src="${safeUrl}" data-orig-src="${safeUrl}" data-img-idx="${idx}" alt="" decoding="async" referrerpolicy="no-referrer" />`;
    })
    .join("");
  return `<div class="${cls}">${imgs}</div>`;
}

/** 将评论正文安全渲染为支持 QQ 高清表情图 + 全平台 [中文表情] + 图片/贴纸的富文本 HTML */
export function renderCommentRichHtml(
  rawText: string,
  media?: string | string[],
  opts?: { inlineOnly?: boolean },
): string {
  const decoded = decodeCommentEntities(rawText);
  let html = escapeHtml(decoded);

  // 1. QQ 音乐 [em]eXXXXXX[/em] → 官方高清 PNG（带 /img-proxy 与字符双层防裂兜底）
  html = html.replace(/\[em\]\s*(e\d+)\s*\[\/em\]/gi, (_, rawCode: string) => {
    const code = rawCode.toLowerCase();
    const fallback = QQ_EMOJI_FALLBACK[code] || "✨";
    const src = `${QQ_EMOJI_CDN}/${code}.png`;
    return `<img class="eg-emoji-img" src="${src}" data-orig-src="${src}" data-fallback="${escapeHtml(fallback)}" alt="" decoding="async" referrerpolicy="no-referrer" />`;
  });

  // 2. 网易云 / 酷狗 / QQ 通用 [中文表情] → 对齐内联 Emoji（未收录标签安全保留原文）
  html = html.replace(/\[([^\[\]\r\n]{1,10})\]/g, (full, label: string) => {
    const mapped = CN_EMOJI_MAP[label];
    if (!mapped) return full;
    return `<span class="eg-emoji-char" title="[${escapeHtml(label)}]" aria-label="${escapeHtml(label)}">${mapped}</span>`;
  });

  // 3. 评论附带图片/贴纸图（如酷狗配图 / QQ EmoPic），仅在非单行引文区域展示
  if (!opts?.inlineOnly && media) {
    html += renderCommentStickerHtml(media);
  }

  return html;
}

/** 渲染评论作者 / 当前发评人圆形头像 HTML（底衬首字徽标，图片就绪渐显，全程零空洞零裂图） */
export function renderCommentAvatarHtml(
  userName: string,
  avatar?: string,
  extraClass = "",
): string {
  const initial = (String(userName || "友").trim() || "友").slice(0, 1);
  const cls = extraClass ? `eg-av ${extraClass}` : "eg-av";
  const safeUrl = normalizeCommentImageUrl(avatar);
  if (safeUrl) {
    const escUrl = escapeHtml(safeUrl);
    return (
      `<span class="${cls}">` +
        `<span class="eg-av-init" aria-hidden="true">${escapeHtml(initial)}</span>` +
        `<img class="eg-av-img" src="${escUrl}" data-orig-src="${escUrl}" data-initial="${escapeHtml(initial)}" alt="" decoding="async" referrerpolicy="no-referrer" />` +
      `</span>`
    );
  }
  return `<span class="${cls}"><span class="eg-av-init" aria-hidden="true">${escapeHtml(initial)}</span></span>`;
}

/**
 * 为评论区容器安装统一的媒体加载与防裂图捕获处理器：
 *   - 头像（.eg-av-img）：加载就绪平滑显影；直连失败 → /img-proxy 重试 1 次 → 移除坏图，露出底层首字徽标
 *   - QQ 表情图（.eg-emoji-img）：直连失败 → /img-proxy 重试 1 次 → 退回对应 Emoji 字符
 *   - 贴纸图（.eg-sticker-img）：直连失败 → /img-proxy 重试 1 次 → 自动隐藏包裹层
 */
export function installCommentMediaFallback(container: HTMLElement): () => void {
  const onLoad = (ev: Event) => {
    const target = ev.target;
    if (!(target instanceof HTMLImageElement)) return;
    if (target.classList.contains("eg-av-img") && target.naturalWidth > 0) {
      target.classList.add("is-loaded");
    } else if (target.classList.contains("eg-lb-img") && target.naturalWidth > 0) {
      const stage = target.closest(".eg-lb-stage");
      if (stage) {
        stage.classList.remove("is-loading", "is-error");
      }
    }
  };

  const onError = (ev: Event) => {
    const target = ev.target;
    if (!(target instanceof HTMLImageElement)) return;

    const isAv = target.classList.contains("eg-av-img");
    const isEmoji = target.classList.contains("eg-emoji-img");
    const isSticker = target.classList.contains("eg-sticker-img");
    const isLightbox = target.classList.contains("eg-lb-img");
    if (!isAv && !isEmoji && !isSticker && !isLightbox) return;

    const orig = target.dataset.origSrc || target.getAttribute("src") || "";
    if (!target.dataset.proxied && /^https?:\/\//i.test(orig)) {
      target.dataset.proxied = "1";
      target.src = `/img-proxy?url=${encodeURIComponent(orig)}`;
      return;
    }

    if (isAv) {
      target.remove();
      return;
    }

    if (isEmoji) {
      const span = document.createElement("span");
      span.className = "eg-emoji-char";
      span.setAttribute("aria-hidden", "true");
      span.textContent = target.dataset.fallback || "✨";
      target.replaceWith(span);
      return;
    }

    if (isSticker) {
      const wrap = target.closest(".eg-sticker-wrap");
      target.remove();
      if (wrap && !wrap.querySelector(".eg-sticker-img")) {
        wrap.remove();
      }
      return;
    }

    if (isLightbox) {
      const stage = target.closest(".eg-lb-stage");
      if (stage) {
        stage.classList.remove("is-loading");
        stage.classList.add("is-error");
      }
    }
  };

  container.addEventListener("load", onLoad, true);
  container.addEventListener("error", onError, true);
  return () => {
    container.removeEventListener("load", onLoad, true);
    container.removeEventListener("error", onError, true);
  };
}
