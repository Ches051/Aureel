"use strict";

/**
 * Aureel 本地无损曲库主进程引擎（零外部 exe/dll 依赖，纯 Node.js 二进制解包 + 受控白名单 Range 音频流）：
 * - 支持格式：FLAC / WAV / MP3 / M4A / AAC / OGG / OPUS
 * - L1 纯 JS 解析内嵌标签（标题/歌手/专辑/精确时长/内嵌封面/内嵌歌词）+ 智能文件名清洗
 * - L2 自动发现同目录伴生歌词（.ttml / .yrc / .krc / .lrc）与伴生封面（同名图 / cover.jpg / folder.jpg）
 * - L3 为渲染进程在线智能识曲提供持久化落盘缓存（userData/local-meta-cache/），断网秒显
 * - 受控 HTTP 206 Range 本地流：严格仅放行已导入白名单曲目 ID，永不暴露任意路径读取
 */

const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");
const http = require("node:http");
const https = require("node:https");

const LOCAL_ID_BASE = 8_000_000_000;
const LOCAL_ID_SPAN = 900_000_000;

const AUDIO_EXT_MIME = {
  ".flac": "audio/flac",
  ".wav": "audio/wav",
  ".mp3": "audio/mpeg",
  ".m4a": "audio/mp4",
  ".aac": "audio/aac",
  ".ogg": "audio/ogg",
  ".opus": "audio/ogg; codecs=opus",
};

const AUDIO_EXT_FORMAT = {
  ".flac": "FLAC",
  ".wav": "WAV",
  ".mp3": "MP3",
  ".m4a": "M4A",
  ".aac": "AAC",
  ".ogg": "OGG",
  ".opus": "OPUS",
};

const LYRIC_EXTS = [".yrc", ".qrc", ".krc", ".ttml", ".lrc"];
const IMAGE_EXTS = [".jpg", ".jpeg", ".png", ".webp"];
const IMG_MIME = {
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".png": "image/png",
  ".webp": "image/webp",
};

const INSTRUMENTAL_RE =
  /[\(（\[【\s\-–—](?:instrumental|off\s*vocal|karaoke|minus\s*one|inst\.?|纯音乐|伴奏|无人声)(?:[\)）\]】]|$)|(?:^|\s)(?:op\.\s*\d+|bwv\s*\d+|k\.\s*\d+|nocturne|sonata|étude|etude|gymnop[eé]die|clair\s+de\s+lune)\b/i;

function normalizePathKey(p) {
  return path.resolve(p).replace(/\\/g, "/").toLowerCase();
}

function stableNumericId(filePath, usedIds) {
  const norm = normalizePathKey(filePath);
  let salt = 0;
  while (salt < 32) {
    const h = crypto.createHash("sha1").update(salt ? `${norm}#${salt}` : norm).digest();
    const num = ((h.readUInt32BE(0) * 0x100 + h[4]) % LOCAL_ID_SPAN) + LOCAL_ID_BASE;
    if (!usedIds || !usedIds.has(num)) return num;
    salt += 1;
  }
  return LOCAL_ID_BASE + (Date.now() % LOCAL_ID_SPAN);
}

function fileFingerprint(filePath, size, mtimeMs) {
  return crypto
    .createHash("sha1")
    .update(`${normalizePathKey(filePath)}|${size}|${Math.trunc(mtimeMs)}`)
    .digest("hex")
    .slice(0, 20);
}

/** 轻量级纯音频内容指纹：SHA-256(文件大小 + 文件头 64KB + 文件尾 64KB)，单首 < 0.4ms，换文件夹/改名精准认亲 */
function computeContentFingerprint(filePath, size) {
  const hash = crypto.createHash("sha256");
  hash.update(`v1:${size}:`);
  let fd = -1;
  try {
    fd = fs.openSync(filePath, "r");
    const CHUNK = 65536;
    const headLen = Math.min(CHUNK, size);
    if (headLen > 0) {
      hash.update(readSlice(fd, 0, headLen));
    }
    if (size > CHUNK) {
      const tailStart = Math.max(headLen, size - CHUNK);
      const tailLen = size - tailStart;
      if (tailLen > 0) {
        hash.update(readSlice(fd, tailStart, tailLen));
      }
    }
  } catch {
    hash.update(normalizePathKey(filePath));
  } finally {
    if (fd >= 0) {
      try {
        fs.closeSync(fd);
      } catch {
        /* ignore */
      }
    }
  }
  return hash.digest("hex").slice(0, 24);
}

/** 自动识别 UTF-8 / UTF-16 LE·BE / GB18030(GBK) 编码，防止老 Windows 本地 .lrc 变乱码 */
function readTextFileSmartEncoding(filePath) {
  const buf = fs.readFileSync(filePath);
  if (!buf || !buf.length) return "";
  if (buf.length >= 3 && buf[0] === 0xef && buf[1] === 0xbb && buf[2] === 0xbf) {
    return buf.subarray(3).toString("utf8");
  }
  if (buf.length >= 2 && buf[0] === 0xff && buf[1] === 0xfe) {
    return buf.subarray(2).toString("utf16le");
  }
  if (buf.length >= 2 && buf[0] === 0xfe && buf[1] === 0xff) {
    const sub = buf.subarray(2);
    const swapped = Buffer.allocUnsafe(sub.length - (sub.length % 2));
    for (let i = 0; i + 1 < sub.length; i += 2) {
      swapped[i] = sub[i + 1];
      swapped[i + 1] = sub[i];
    }
    return swapped.toString("utf16le");
  }
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(buf);
  } catch {
    try {
      return new TextDecoder("gb18030").decode(buf);
    } catch {
      return buf.toString("utf8");
    }
  }
}

/* ==================== Pure-JS Zero-Dependency Binary Tag Parsers ==================== */

function readSlice(fd, offset, length) {
  if (length <= 0) return Buffer.alloc(0);
  const buf = Buffer.alloc(length);
  const bytesRead = fs.readSync(fd, buf, 0, length, offset);
  return bytesRead < length ? buf.subarray(0, bytesRead) : buf;
}

function decodeId3Text(buf, encoding) {
  if (!buf || !buf.length) return "";
  if (encoding === 0) {
    // ISO-8859-1 / GBK fallback: decode UTF-8 if valid multibyte, else latin1
    const utf8 = buf.toString("utf8");
    return (utf8.includes("\uFFFD") ? buf.toString("latin1") : utf8).replace(/\0+$/g, "").trim();
  }
  if (encoding === 3) {
    return buf.toString("utf8").replace(/\0+$/g, "").trim();
  }
  if (encoding === 1 || encoding === 2) {
    let start = 0;
    let be = encoding === 2;
    if (buf.length >= 2) {
      if (buf[0] === 0xff && buf[1] === 0xfe) {
        be = false;
        start = 2;
      } else if (buf[0] === 0xfe && buf[1] === 0xff) {
        be = true;
        start = 2;
      }
    }
    const sub = buf.subarray(start);
    if (!be) {
      return sub.toString("utf16le").replace(/\0+$/g, "").trim();
    }
    const swapped = Buffer.allocUnsafe(sub.length - (sub.length % 2));
    for (let i = 0; i + 1 < sub.length; i += 2) {
      swapped[i] = sub[i + 1];
      swapped[i + 1] = sub[i];
    }
    return swapped.toString("utf16le").replace(/\0+$/g, "").trim();
  }
  return buf.toString("utf8").replace(/\0+$/g, "").trim();
}

function mimeToExt(mime) {
  const m = String(mime || "").toLowerCase();
  if (m.includes("png")) return ".png";
  if (m.includes("webp")) return ".webp";
  return ".jpg";
}

function detectValidImageExt(buf) {
  if (!buf || buf.length < 12) return "";
  if (buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) return ".png";
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return ".jpg";
  if (buf.toString("ascii", 0, 4) === "RIFF" && buf.toString("ascii", 8, 12) === "WEBP") return ".webp";
  return "";
}

function detectImageExt(buf, fallbackMime) {
  return detectValidImageExt(buf) || mimeToExt(fallbackMime);
}

/** 按封面优先级挑选最佳内嵌图：Front Cover(3) > Other(0) > 其它封面 > 小图标(1/2) */
function coverPictureRank(pictureType) {
  if (pictureType === 3) return 4;
  if (pictureType === 0) return 3;
  if (pictureType === 1 || pictureType === 2) return 1;
  return 2;
}

function parseFlac(fd, fileSize) {
  const out = { title: "", artist: "", album: "", lyrics: "", duration: 0, sampleRate: 0, cover: null };
  const head = readSlice(fd, 0, 4);
  if (head.toString("ascii") !== "fLaC") return out;
  let pos = 4;
  let guard = 0;
  while (pos + 4 <= fileSize && guard < 48) {
    guard += 1;
    const hdr = readSlice(fd, pos, 4);
    if (hdr.length < 4) break;
    const isLast = (hdr[0] & 0x80) !== 0;
    const type = hdr[0] & 0x7f;
    const len = (hdr[1] << 16) | (hdr[2] << 8) | hdr[3];
    pos += 4;
    if (pos + len > fileSize) break;

    if (type === 0 && len >= 18) {
      // STREAMINFO: bytes 10..17 hold sampleRate (20b), channels (3b), bps (5b), totalSamples (36b)
      const b = readSlice(fd, pos, 18);
      const sr = (b[10] << 12) | (b[11] << 4) | (b[12] >> 4);
      const hiSamples = b[13] & 0x0f;
      const loSamples = b.readUInt32BE(14);
      const totalSamples = hiSamples * 0x100000000 + loSamples;
      if (sr > 0) {
        out.sampleRate = sr;
        if (totalSamples > 0) out.duration = Math.round((totalSamples / sr) * 1000) / 1000;
      }
    } else if (type === 4 && len <= 2 * 1024 * 1024) {
      // VORBIS_COMMENT
      const b = readSlice(fd, pos, len);
      let off = 0;
      if (off + 4 <= b.length) {
        const vendorLen = b.readUInt32LE(off);
        off += 4 + vendorLen;
      }
      if (off + 4 <= b.length) {
        const count = b.readUInt32LE(off);
        off += 4;
        for (let i = 0; i < count && off + 4 <= b.length; i += 1) {
          const clen = b.readUInt32LE(off);
          off += 4;
          if (off + clen > b.length) break;
          const entry = b.toString("utf8", off, off + clen);
          off += clen;
          const eq = entry.indexOf("=");
          if (eq <= 0) continue;
          const k = entry.slice(0, eq).toUpperCase();
          const v = entry.slice(eq + 1).trim();
          if (!v) continue;
          if (k === "TITLE" && !out.title) out.title = v;
          else if ((k === "ARTIST" || k === "ALBUMARTIST") && !out.artist) out.artist = v;
          else if (k === "ALBUM" && !out.album) out.album = v;
          else if ((k === "LYRICS" || k === "UNSYNCEDLYRICS") && !out.lyrics) out.lyrics = v;
        }
      }
    } else if (type === 6 && len <= 16 * 1024 * 1024) {
      // PICTURE: 优先提取 Front Cover (pictureType=3)，严格校验有效图片头
      const b = readSlice(fd, pos, len);
      if (b.length >= 32) {
        const picType = b.readUInt32BE(0);
        let off = 4;
        if (off + 4 <= b.length) {
          const mimeLen = b.readUInt32BE(off);
          off += 4;
          const mime = b.toString("ascii", off, off + mimeLen);
          off += mimeLen;
          if (off + 4 <= b.length) {
            const descLen = b.readUInt32BE(off);
            off += 4 + descLen + 16; // skip w/h/depth/colors
            if (off + 4 <= b.length) {
              const picLen = b.readUInt32BE(off);
              off += 4;
              if (picLen > 12 && off + picLen <= b.length) {
                const data = Buffer.from(b.subarray(off, off + picLen));
                const validExt = detectValidImageExt(data);
                if (validExt) {
                  const rank = coverPictureRank(picType);
                  if (!out.cover || rank > (out.cover.rank || 0)) {
                    out.cover = { data, ext: validExt || mimeToExt(mime), rank };
                  }
                }
              }
            }
          }
        }
      }
    }

    pos += len;
    if (isLast) break;
  }
  return out;
}

const MP3_BITRATES_V1_L3 = [0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320, 0];
const MP3_BITRATES_V2_L3 = [0, 8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160, 0];
const MP3_SR_V1 = [44100, 48000, 32000, 0];
const MP3_SR_V2 = [22050, 24000, 16000, 0];

function parseMp3(fd, fileSize) {
  const out = { title: "", artist: "", album: "", lyrics: "", duration: 0, sampleRate: 0, cover: null };
  let audioStart = 0;
  const hdr = readSlice(fd, 0, 10);
  if (hdr.length === 10 && hdr.toString("ascii", 0, 3) === "ID3") {
    const ver = hdr[3];
    const tagSize = ((hdr[6] & 0x7f) << 21) | ((hdr[7] & 0x7f) << 14) | ((hdr[8] & 0x7f) << 7) | (hdr[9] & 0x7f);
    audioStart = 10 + tagSize;
    const readMax = Math.min(tagSize, 12 * 1024 * 1024);
    const body = readSlice(fd, 10, readMax);
    let pos = 0;
    if ((hdr[5] & 0x40) !== 0 && body.length >= 4) {
      const extSize = ver === 4
        ? ((body[0] & 0x7f) << 21) | ((body[1] & 0x7f) << 14) | ((body[2] & 0x7f) << 7) | (body[3] & 0x7f)
        : body.readUInt32BE(0);
      pos += extSize;
    }
    while (pos + 10 <= body.length) {
      const frameId = body.toString("ascii", pos, pos + 4);
      if (frameId === "\0\0\0\0" || !/^[A-Z0-9]{4}$/.test(frameId)) break;
      const frameSize = ver === 4
        ? ((body[pos + 4] & 0x7f) << 21) | ((body[pos + 5] & 0x7f) << 14) | ((body[pos + 6] & 0x7f) << 7) | (body[pos + 7] & 0x7f)
        : body.readUInt32BE(pos + 4);
      pos += 10;
      if (frameSize <= 0 || pos + frameSize > body.length) break;
      const payload = body.subarray(pos, pos + frameSize);
      pos += frameSize;

      if (frameId === "TIT2" && !out.title) {
        out.title = decodeId3Text(payload.subarray(1), payload[0]);
      } else if ((frameId === "TPE1" || frameId === "TPE2") && !out.artist) {
        out.artist = decodeId3Text(payload.subarray(1), payload[0]);
      } else if (frameId === "TALB" && !out.album) {
        out.album = decodeId3Text(payload.subarray(1), payload[0]);
      } else if (frameId === "USLT" && !out.lyrics && payload.length > 5) {
        const enc = payload[0];
        let cursor = 4; // enc + 3-byte lang
        if (enc === 1 || enc === 2) {
          while (cursor + 1 < payload.length && !(payload[cursor] === 0 && payload[cursor + 1] === 0)) cursor += 2;
          cursor += 2;
        } else {
          while (cursor < payload.length && payload[cursor] !== 0) cursor += 1;
          cursor += 1;
        }
        if (cursor < payload.length) out.lyrics = decodeId3Text(payload.subarray(cursor), enc);
      } else if (frameId === "APIC" && payload.length > 24) {
        const enc = payload[0];
        let cursor = 1;
        while (cursor < payload.length && payload[cursor] !== 0) cursor += 1;
        const mime = payload.toString("ascii", 1, cursor);
        const picType = cursor + 1 < payload.length ? payload[cursor + 1] : 0;
        cursor += 2; // null + pictureType
        if (enc === 1 || enc === 2) {
          while (cursor + 1 < payload.length && !(payload[cursor] === 0 && payload[cursor + 1] === 0)) cursor += 2;
          cursor += 2;
        } else {
          while (cursor < payload.length && payload[cursor] !== 0) cursor += 1;
          cursor += 1;
        }
        if (cursor < payload.length - 12) {
          const data = Buffer.from(payload.subarray(cursor));
          const validExt = detectValidImageExt(data);
          if (validExt) {
            const rank = coverPictureRank(picType);
            if (!out.cover || rank > (out.cover.rank || 0)) {
              out.cover = { data, ext: validExt || mimeToExt(mime), rank };
            }
          }
        }
      }
    }
  }

  // Estimate MP3 duration from first MPEG frame + optional Xing/Info VBR header
  const probe = readSlice(fd, Math.min(audioStart, Math.max(0, fileSize - 1)), Math.min(8192, Math.max(0, fileSize - audioStart)));
  for (let i = 0; i + 4 < probe.length; i += 1) {
    if (probe[i] === 0xff && (probe[i + 1] & 0xe0) === 0xe0) {
      const b1 = probe[i + 1];
      const b2 = probe[i + 2];
      const b3 = probe[i + 3];
      const verBits = (b1 >> 3) & 3; // 3=MPEG1, 2=MPEG2
      const layerBits = (b1 >> 1) & 3; // 1=Layer3
      if ((verBits === 3 || verBits === 2) && layerBits === 1) {
        const brIdx = (b2 >> 4) & 0x0f;
        const srIdx = (b2 >> 2) & 0x03;
        const br = verBits === 3 ? MP3_BITRATES_V1_L3[brIdx] : MP3_BITRATES_V2_L3[brIdx];
        const sr = verBits === 3 ? MP3_SR_V1[srIdx] : MP3_SR_V2[srIdx];
        if (br > 0 && sr > 0) {
          out.sampleRate = sr;
          const samplesPerFrame = verBits === 3 ? 1152 : 576;
          const channelMode = (b3 >> 6) & 3;
          const sideInfo = verBits === 3 ? (channelMode === 3 ? 17 : 32) : (channelMode === 3 ? 9 : 17);
          const xingOff = i + 4 + sideInfo;
          if (xingOff + 12 <= probe.length) {
            const xTag = probe.toString("ascii", xingOff, xingOff + 4);
            if (xTag === "Xing" || xTag === "Info") {
              const flags = probe.readUInt32BE(xingOff + 4);
              if ((flags & 1) !== 0) {
                const frames = probe.readUInt32BE(xingOff + 8);
                if (frames > 0) {
                  out.duration = Math.round(((frames * samplesPerFrame) / sr) * 1000) / 1000;
                  break;
                }
              }
            }
          }
          const audioBytes = Math.max(0, fileSize - (audioStart + i));
          out.duration = Math.round(((audioBytes * 8) / (br * 1000)) * 1000) / 1000;
          break;
        }
      }
    }
  }
  return out;
}

function parseMp4(fd, fileSize) {
  const out = { title: "", artist: "", album: "", lyrics: "", duration: 0, sampleRate: 0, cover: null };
  const walk = (start, end, depth) => {
    if (depth > 8) return;
    let pos = start;
    while (pos + 8 <= end) {
      const hdr = readSlice(fd, pos, 8);
      if (hdr.length < 8) break;
      let size = hdr.readUInt32BE(0);
      const type = hdr.toString("latin1", 4, 8);
      let headerLen = 8;
      if (size === 1 && pos + 16 <= end) {
        const ext = readSlice(fd, pos + 8, 8);
        size = Number(ext.readBigUInt64BE(0));
        headerLen = 16;
      } else if (size === 0) {
        size = end - pos;
      }
      if (size < headerLen || pos + size > end) break;
      const bodyStart = pos + headerLen;
      const bodyEnd = pos + size;

      if (type === "moov" || type === "udta" || type === "ilst") {
        walk(bodyStart, bodyEnd, depth + 1);
      } else if (type === "meta") {
        walk(bodyStart + 4, bodyEnd, depth + 1);
      } else if (type === "mvhd" && bodyEnd - bodyStart >= 24) {
        const b = readSlice(fd, bodyStart, 32);
        const ver = b[0];
        if (ver === 1 && b.length >= 32) {
          const ts = b.readUInt32BE(20);
          const dur = Number(b.readBigUInt64BE(24));
          if (ts > 0 && dur > 0) out.duration = Math.round((dur / ts) * 1000) / 1000;
        } else {
          const ts = b.readUInt32BE(12);
          const dur = b.readUInt32BE(16);
          if (ts > 0 && dur > 0) out.duration = Math.round((dur / ts) * 1000) / 1000;
        }
      } else if ((type === "\u00a9nam" || type === "\u00a9ART" || type === "\u00a9alb" || type === "\u00a9lyr" || type === "covr") && size <= 12 * 1024 * 1024) {
        const box = readSlice(fd, bodyStart, bodyEnd - bodyStart);
        // Find nested 'data' atom
        let dpos = 0;
        while (dpos + 16 <= box.length) {
          const dsize = box.readUInt32BE(dpos);
          const dtype = box.toString("ascii", dpos + 4, dpos + 8);
          if (dsize < 16 || dpos + dsize > box.length) break;
          if (dtype === "data") {
            const val = box.subarray(dpos + 16, dpos + dsize);
            if (type === "\u00a9nam" && !out.title) out.title = val.toString("utf8").trim();
            else if (type === "\u00a9ART" && !out.artist) out.artist = val.toString("utf8").trim();
            else if (type === "\u00a9alb" && !out.album) out.album = val.toString("utf8").trim();
            else if (type === "\u00a9lyr" && !out.lyrics) out.lyrics = val.toString("utf8").trim();
            else if (type === "covr" && !out.cover && val.length > 12) {
              const data = Buffer.from(val);
              const validExt = detectValidImageExt(data);
              if (validExt) {
                out.cover = { data, ext: validExt, rank: 4 };
              }
            }
            break;
          }
          dpos += dsize;
        }
      }
      pos = bodyEnd;
    }
  };
  walk(0, fileSize, 0);
  return out;
}

function parseWav(fd, fileSize) {
  const out = { title: "", artist: "", album: "", lyrics: "", duration: 0, sampleRate: 0, cover: null };
  const head = readSlice(fd, 0, 12);
  if (head.length < 12 || head.toString("ascii", 0, 4) !== "RIFF" || head.toString("ascii", 8, 12) !== "WAVE") return out;
  let pos = 12;
  let byteRate = 0;
  let dataSize = 0;
  let guard = 0;
  while (pos + 8 <= fileSize && guard < 64) {
    guard += 1;
    const ch = readSlice(fd, pos, 8);
    if (ch.length < 8) break;
    const id = ch.toString("ascii", 0, 4);
    const sz = ch.readUInt32LE(4);
    pos += 8;
    if (id === "fmt " && sz >= 16) {
      const fmt = readSlice(fd, pos, 16);
      out.sampleRate = fmt.readUInt32LE(4);
      byteRate = fmt.readUInt32LE(8);
    } else if (id === "data") {
      dataSize = sz;
    } else if (id === "LIST" && sz <= 256 * 1024) {
      const list = readSlice(fd, pos, sz);
      if (list.toString("ascii", 0, 4) === "INFO") {
        let lp = 4;
        while (lp + 8 <= list.length) {
          const lid = list.toString("ascii", lp, lp + 4);
          const lsz = list.readUInt32LE(lp + 4);
          lp += 8;
          if (lp + lsz > list.length) break;
          const val = list.toString("utf8", lp, lp + lsz).replace(/\0+$/g, "").trim();
          if (lid === "INAM" && !out.title) out.title = val;
          else if (lid === "IART" && !out.artist) out.artist = val;
          else if (lid === "IPRD" && !out.album) out.album = val;
          lp += lsz + (lsz % 2);
        }
      }
    }
    pos += sz + (sz % 2);
  }
  if (byteRate > 0 && dataSize > 0) {
    out.duration = Math.round((dataSize / byteRate) * 1000) / 1000;
  }
  return out;
}

function parseOgg(fd, fileSize) {
  const out = { title: "", artist: "", album: "", lyrics: "", duration: 0, sampleRate: 0, cover: null };
  const head = readSlice(fd, 0, Math.min(65536, fileSize));
  if (head.length < 32 || head.toString("ascii", 0, 4) !== "OggS") return out;
  const isOpus = head.includes(Buffer.from("OpusHead"));
  let sr = isOpus ? 48000 : 0;
  const vorbisIdx = head.indexOf(Buffer.from("\x01vorbis"));
  if (!isOpus && vorbisIdx >= 0 && vorbisIdx + 16 <= head.length) {
    sr = head.readUInt32LE(vorbisIdx + 12);
  }
  out.sampleRate = sr;

  // Parse VorbisComment (either OpusTags or \x03vorbis)
  const tagMarker = isOpus ? Buffer.from("OpusTags") : Buffer.from("\x03vorbis");
  const tIdx = head.indexOf(tagMarker);
  if (tIdx >= 0) {
    let off = tIdx + tagMarker.length;
    if (off + 4 <= head.length) {
      const vlen = head.readUInt32LE(off);
      off += 4 + vlen;
      if (off + 4 <= head.length) {
        const count = head.readUInt32LE(off);
        off += 4;
        for (let i = 0; i < count && off + 4 <= head.length; i += 1) {
          const clen = head.readUInt32LE(off);
          off += 4;
          if (off + clen > head.length) break;
          const s = head.toString("utf8", off, off + clen);
          off += clen;
          const eq = s.indexOf("=");
          if (eq <= 0) continue;
          const k = s.slice(0, eq).toUpperCase();
          const v = s.slice(eq + 1).trim();
          if (k === "TITLE" && !out.title) out.title = v;
          else if ((k === "ARTIST" || k === "ALBUMARTIST") && !out.artist) out.artist = v;
          else if (k === "ALBUM" && !out.album) out.album = v;
          else if ((k === "LYRICS" || k === "UNSYNCEDLYRICS") && !out.lyrics) out.lyrics = v;
        }
      }
    }
  }

  // Tail OggS granule position for duration
  if (sr > 0) {
    const tailLen = Math.min(65536, fileSize);
    const tail = readSlice(fd, fileSize - tailLen, tailLen);
    for (let i = tail.length - 14; i >= 0; i -= 1) {
      if (tail[i] === 0x4f && tail[i + 1] === 0x67 && tail[i + 2] === 0x67 && tail[i + 3] === 0x53) {
        const granule = Number(tail.readBigInt64LE(i + 6));
        if (granule > 0) {
          out.duration = Math.round((granule / sr) * 1000) / 1000;
          break;
        }
      }
    }
  }
  return out;
}

/** L1 智能文件名清洗（去下载站噪音标签、精准拆分 歌手 - 歌名） */
function parseFilenameFallback(filePath) {
  let base = path.basename(filePath, path.extname(filePath));
  // 去除常见音质/下载站杂音标记（保留 Live / Remix / Acoustic 版本信息供识曲打分参考）
  base = base
    .replace(/\[(?:flac|hi-?res|sq|hq|mqa|alac|wav|dsd\d*|24bit[^[\]]*|16bit[^[\]]*|320k(?:bps)?|无损|母带)\]/gi, " ")
    .replace(/\((?:flac|hi-?res|sq|hq|320k(?:bps)?|无损|母带)\)/gi, " ")
    .replace(/^\d{1,3}\s*[.\-_、]\s*/, "")
    .replace(/\s{2,}/g, " ")
    .trim();

  const sepMatch = base.match(/^(.+?)\s+[-–—]\s+(.+)$/);
  if (sepMatch) {
    const left = sepMatch[1].trim();
    const right = sepMatch[2].trim();
    if (left && right) {
      return { artist: left, title: right, hasDashSep: true };
    }
  }
  return { artist: "未知歌手", title: base || path.basename(filePath, path.extname(filePath)), hasDashSep: false };
}

function findCompanionFiles(filePath) {
  const dir = path.dirname(filePath);
  const stem = path.basename(filePath, path.extname(filePath));
  let lyricFile = "";
  let lyricFormat = "";
  for (const ext of LYRIC_EXTS) {
    const cand = path.join(dir, `${stem}${ext}`);
    if (fs.existsSync(cand)) {
      lyricFile = cand;
      lyricFormat = ext.slice(1);
      break;
    }
  }
  // 严格分离：同名伴生图（100% 专属该曲）vs 目录公用图 cover/folder/front（仅单专辑目录允许）
  let sameStemCoverFile = "";
  for (const ext of IMAGE_EXTS) {
    const cand = path.join(dir, `${stem}${ext}`);
    if (fs.existsSync(cand)) {
      sameStemCoverFile = cand;
      break;
    }
  }
  let dirCoverFile = "";
  const dirCoverStems = ["cover", "Cover", "folder", "Folder", "front", "Front"];
  for (const cs of dirCoverStems) {
    for (const ext of IMAGE_EXTS) {
      const cand = path.join(dir, `${cs}${ext}`);
      if (fs.existsSync(cand)) {
        dirCoverFile = cand;
        break;
      }
    }
    if (dirCoverFile) break;
  }
  return { lyricFile, lyricFormat, sameStemCoverFile, dirCoverFile };
}

function extractAudioMetadata(filePath, stat) {
  const ext = path.extname(filePath).toLowerCase();
  let parsed = { title: "", artist: "", album: "", lyrics: "", duration: 0, sampleRate: 0, cover: null };
  let fd = -1;
  try {
    fd = fs.openSync(filePath, "r");
    if (ext === ".flac") parsed = parseFlac(fd, stat.size);
    else if (ext === ".mp3") parsed = parseMp3(fd, stat.size);
    else if (ext === ".m4a" || ext === ".aac") parsed = parseMp4(fd, stat.size);
    else if (ext === ".wav") parsed = parseWav(fd, stat.size);
    else if (ext === ".ogg" || ext === ".opus") parsed = parseOgg(fd, stat.size);
  } catch {
    /* fallback to filename */
  } finally {
    if (fd >= 0) {
      try {
        fs.closeSync(fd);
      } catch {
        /* ignore */
      }
    }
  }

  const fb = parseFilenameFallback(filePath);
  const rawAlbum = (parsed.album || "").trim();
  const title = parsed.title || fb.title;
  const artist = parsed.artist || fb.artist;
  const album = rawAlbum || "本地曲库";
  const instrumental = INSTRUMENTAL_RE.test(`${title} ${path.basename(filePath)}`);
  return {
    title,
    artist,
    album,
    rawAlbum,
    hasEmbeddedTagTitle: Boolean(parsed.title),
    hasEmbeddedTagArtist: Boolean(parsed.artist),
    filenameHasDashSep: Boolean(fb.hasDashSep),
    duration: Number.isFinite(parsed.duration) && parsed.duration > 0 ? Math.round(parsed.duration) : 0,
    sampleRate: parsed.sampleRate || 0,
    embeddedLyrics: parsed.lyrics || "",
    embeddedCover: parsed.cover,
    format: AUDIO_EXT_FORMAT[ext] || ext.replace(/^\./, "").toUpperCase(),
    instrumental,
  };
}

function downloadImageToFile(rawUrl, destPath, redirects = 0) {
  return new Promise((resolve) => {
    if (!rawUrl || redirects > 3) {
      resolve(false);
      return;
    }
    let u;
    try {
      u = new URL(rawUrl);
    } catch {
      resolve(false);
      return;
    }
    if (u.protocol !== "http:" && u.protocol !== "https:") {
      resolve(false);
      return;
    }
    const client = u.protocol === "https:" ? https : http;
    const req = client.get(
      u,
      { headers: { "User-Agent": "Aureel/1.3" }, timeout: 9000 },
      (resp) => {
        if (resp.statusCode >= 300 && resp.statusCode < 400 && resp.headers.location) {
          resp.resume();
          const next = new URL(resp.headers.location, u).toString();
          resolve(downloadImageToFile(next, destPath, redirects + 1));
          return;
        }
        if (resp.statusCode !== 200) {
          resp.resume();
          resolve(false);
          return;
        }
        const chunks = [];
        let total = 0;
        resp.on("data", (c) => {
          total += c.length;
          if (total > 6 * 1024 * 1024) {
            req.destroy();
            resolve(false);
            return;
          }
          chunks.push(c);
        });
        resp.on("end", () => {
          try {
            const buf = Buffer.concat(chunks);
            if (buf.length < 256) {
              resolve(false);
              return;
            }
            const ext = detectImageExt(buf, resp.headers["content-type"]);
            const finalPath = destPath.replace(/\.[a-z0-9]+$/i, "") + ext;
            fs.writeFileSync(finalPath, buf);
            resolve(finalPath);
          } catch {
            resolve(false);
          }
        });
        resp.on("error", () => resolve(false));
      },
    );
    req.on("timeout", () => {
      req.destroy();
      resolve(false);
    });
    req.on("error", () => resolve(false));
  });
}

function createLocalLibraryManager(userDataDir) {
  const indexPath = path.join(userDataDir, "local-library-v1.json");
  const cacheDir = path.join(userDataDir, "local-meta-cache");
  fs.mkdirSync(cacheDir, { recursive: true });

  let db = {
    version: 1,
    folders: [],
    singleFiles: [],
    tracks: [],
  };
  let trackById = new Map();
  let trackByPathKey = new Map();

  function rebuildIndexes() {
    trackById = new Map();
    trackByPathKey = new Map();
    for (const t of db.tracks) {
      trackById.set(t.id, t);
      trackByPathKey.set(normalizePathKey(t.filePath), t);
    }
  }

  function loadDb() {
    try {
      if (!fs.existsSync(indexPath)) return;
      const parsed = JSON.parse(fs.readFileSync(indexPath, "utf8"));
      if (parsed && typeof parsed === "object") {
        db.folders = Array.isArray(parsed.folders) ? parsed.folders.filter((x) => typeof x === "string") : [];
        db.singleFiles = Array.isArray(parsed.singleFiles) ? parsed.singleFiles.filter((x) => typeof x === "string") : [];
        db.tracks = Array.isArray(parsed.tracks) ? parsed.tracks.filter((x) => x && typeof x.id === "number" && typeof x.filePath === "string") : [];
      }
    } catch {
      /* ignore corrupt db */
    }
    rebuildIndexes();
  }

  function saveDb() {
    try {
      fs.writeFileSync(indexPath, JSON.stringify(db, null, 2), "utf8");
    } catch {
      /* ignore */
    }
  }

  loadDb();

  function walkAudioFiles(dir, out, depth = 0) {
    if (depth > 8 || out.length >= 4000) return;
    let entries;
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const ent of entries) {
      if (ent.name.startsWith(".")) continue;
      const full = path.join(dir, ent.name);
      if (ent.isDirectory()) {
        walkAudioFiles(full, out, depth + 1);
      } else if (ent.isFile()) {
        const ext = path.extname(ent.name).toLowerCase();
        if (AUDIO_EXT_MIME[ext]) out.push(full);
      }
    }
  }

  function applyDirectoryAlbumCoverGuard(tracks) {
    const byDir = new Map();
    for (const t of tracks) {
      if (t.missing) continue;
      const dirKey = normalizePathKey(path.dirname(t.filePath));
      if (!byDir.has(dirKey)) byDir.set(dirKey, []);
      byDir.get(dirKey).push(t);
    }
    for (const list of byDir.values()) {
      let allowDirCover = false;
      if (list.length === 1) {
        allowDirCover = true;
      } else if (list.length >= 2) {
        const realAlbums = list
          .map((x) => String(x.rawAlbum || "").trim().toLowerCase())
          .filter((a) => a && a !== "unknown album" && a !== "本地曲库");
        if (realAlbums.length >= 2) {
          const unique = new Set(realAlbums);
          if (unique.size === 1) allowDirCover = true;
        }
      }
      for (const t of list) {
        if (!allowDirCover) {
          t.companionDirCoverFile = "";
        }
      }
    }
  }

  function scanAndSyncFiles(candidateFiles, opts = {}) {
    const preserveMissing = opts.preserveMissing !== false;
    const dropFolderKey = opts.dropFolderKey || "";
    const usedIds = new Set(db.tracks.map((t) => t.id));
    const seenPaths = new Set();
    const matchedPrevIds = new Set();
    const nextTracks = [];
    let added = 0;
    let relinked = 0;

    // 预建「内容指纹 -> 旧曲目列表」池（仅纳入当前扫描中未按原路径直接命中的条目）
    const candidatePathSet = new Set(candidateFiles.map((p) => normalizePathKey(path.resolve(p))));
    const orphanPoolByHash = new Map();
    for (const prev of db.tracks) {
      const pKey = normalizePathKey(prev.filePath);
      if (!candidatePathSet.has(pKey) && prev.contentHash) {
        if (!orphanPoolByHash.has(prev.contentHash)) orphanPoolByHash.set(prev.contentHash, []);
        orphanPoolByHash.get(prev.contentHash).push(prev);
      }
    }

    for (const rawPath of candidateFiles) {
      const full = path.resolve(rawPath);
      const key = normalizePathKey(full);
      if (seenPaths.has(key)) continue;
      let stat;
      try {
        stat = fs.statSync(full);
        if (!stat.isFile()) continue;
      } catch {
        continue;
      }
      seenPaths.add(key);

      const prevExact = trackByPathKey.get(key);
      if (
        prevExact &&
        prevExact.size === stat.size &&
        Math.trunc(prevExact.mtimeMs) === Math.trunc(stat.mtimeMs) &&
        prevExact.contentHash &&
        typeof prevExact.rawAlbum === "string"
      ) {
        // 增量命中：只轻检伴生词图是否变化，零重读音频二进制
        const comp = findCompanionFiles(full);
        prevExact.missing = false;
        prevExact.companionLyricFile = comp.lyricFile;
        prevExact.companionLyricFormat = comp.lyricFormat;
        prevExact.companionCoverFile = comp.sameStemCoverFile;
        prevExact.companionDirCoverFile = comp.dirCoverFile;
        matchedPrevIds.add(prevExact.id);
        nextTracks.push(prevExact);
        continue;
      }

      const contentHash = computeContentFingerprint(full, stat.size);
      let prev = prevExact || null;
      let wasRelinked = false;
      if (!prev) {
        const pool = orphanPoolByHash.get(contentHash);
        if (pool && pool.length) {
          prev = pool.shift();
          wasRelinked = true;
          relinked += 1;
        }
      }
      if (prev) matchedPrevIds.add(prev.id);

      const id = prev ? prev.id : stableNumericId(full, usedIds);
      usedIds.add(id);
      const fp = prev?.fingerprint || fileFingerprint(full, stat.size, stat.mtimeMs);
      const meta = extractAudioMetadata(full, stat);
      const comp = findCompanionFiles(full);

      let embeddedCoverPath = "";
      if (meta.embeddedCover && meta.embeddedCover.data && meta.embeddedCover.data.length > 12) {
        embeddedCoverPath = path.join(cacheDir, `${contentHash}.emb${meta.embeddedCover.ext}`);
        try {
          if (!fs.existsSync(embeddedCoverPath)) {
            fs.writeFileSync(embeddedCoverPath, meta.embeddedCover.data);
          }
        } catch {
          embeddedCoverPath = "";
        }
      }

      let embeddedLyricPath = "";
      if (meta.embeddedLyrics && meta.embeddedLyrics.length > 8) {
        embeddedLyricPath = path.join(cacheDir, `${contentHash}.emb.lrc`);
        try {
          fs.writeFileSync(embeddedLyricPath, meta.embeddedLyrics, "utf8");
        } catch {
          embeddedLyricPath = "";
        }
      }

      const record = {
        id,
        filePath: full,
        size: stat.size,
        mtimeMs: stat.mtimeMs,
        fingerprint: fp,
        contentHash,
        missing: false,
        title: meta.title,
        artist: meta.artist,
        album: meta.album,
        rawAlbum: meta.rawAlbum,
        hasEmbeddedTagTitle: meta.hasEmbeddedTagTitle,
        hasEmbeddedTagArtist: meta.hasEmbeddedTagArtist,
        filenameHasDashSep: meta.filenameHasDashSep,
        duration: meta.duration > 0 ? meta.duration : prev?.duration || 0,
        sampleRate: meta.sampleRate,
        format: meta.format,
        instrumental: prev?.manualLock
          ? Boolean(prev.instrumental)
          : comp.lyricFile || embeddedLyricPath
            ? false
            : meta.instrumental,
        embeddedCoverPath,
        embeddedLyricPath,
        companionCoverFile: comp.sameStemCoverFile,
        companionDirCoverFile: comp.dirCoverFile,
        companionLyricFile: comp.lyricFile,
        companionLyricFormat: comp.lyricFormat,
        manualCoverPath: prev?.manualCoverPath || "",
        manualLyricPath: prev?.manualLyricPath || "",
        matchedCoverPath: prev?.matchedCoverPath || "",
        matchedLyricPath: prev?.matchedLyricPath || "",
        preferMatchedCover: Boolean(prev?.preferMatchedCover),
        preferMatchedLyrics: Boolean(prev?.preferMatchedLyrics),
        manualLock: Boolean(prev?.manualLock),
        coverRev: (prev?.coverRev || 0) + (wasRelinked ? 1 : 0),
        matchStatus: prev?.matchStatus || (meta.instrumental ? "instrumental" : "pending"),
        matchedSource: prev?.matchedSource || "",
        addedAt: prev?.addedAt || Date.now(),
      };
      nextTracks.push(record);
      if (!prev) added += 1;
    }

    // 未在当前磁盘扫描到的旧曲目：除非用户主动移除了所属文件夹，否则柔和保留为「路径已变更」，绝不静默抹歌
    if (preserveMissing) {
      for (const prev of db.tracks) {
        if (matchedPrevIds.has(prev.id)) continue;
        if (dropFolderKey) {
          const pk = normalizePathKey(prev.filePath);
          const prefix = dropFolderKey.endsWith("/") ? dropFolderKey : `${dropFolderKey}/`;
          if (pk.startsWith(prefix)) continue;
        }
        nextTracks.push({
          ...prev,
          missing: true,
        });
      }
    }

    applyDirectoryAlbumCoverGuard(nextTracks);

    // 保持稳定排序：可用曲目按自然路径排，失联曲目也保持原顺序位置不乱跳
    nextTracks.sort((a, b) => a.filePath.localeCompare(b.filePath, "zh-CN", { numeric: true }));
    db.tracks = nextTracks;
    rebuildIndexes();
    saveDb();
    return { added, relinked, total: db.tracks.length, missingCount: db.tracks.filter((t) => t.missing).length };
  }

  function rescanAll(opts = {}) {
    const allFiles = [];
    for (const folder of db.folders) {
      if (fs.existsSync(folder)) walkAudioFiles(folder, allFiles, 0);
    }
    for (const f of db.singleFiles) {
      if (fs.existsSync(f)) allFiles.push(f);
    }
    const res = scanAndSyncFiles(allFiles, opts);
    return { ...res, state: getPublicState() };
  }

  function importPaths(rawPaths) {
    if (!Array.isArray(rawPaths) || !rawPaths.length) {
      return { added: 0, relinked: 0, total: db.tracks.length, state: getPublicState() };
    }
    const folderSet = new Set(db.folders.map(normalizePathKey));
    const fileSet = new Set(db.singleFiles.map(normalizePathKey));
    for (const p of rawPaths) {
      if (typeof p !== "string" || !p.trim()) continue;
      const full = path.resolve(p);
      let stat;
      try {
        stat = fs.statSync(full);
      } catch {
        continue;
      }
      const key = normalizePathKey(full);
      if (stat.isDirectory()) {
        if (!folderSet.has(key)) {
          folderSet.add(key);
          db.folders.push(full);
        }
      } else if (stat.isFile()) {
        const ext = path.extname(full).toLowerCase();
        if (AUDIO_EXT_MIME[ext] && !fileSet.has(key)) {
          fileSet.add(key);
          db.singleFiles.push(full);
        }
      }
    }
    return rescanAll();
  }

  function relocateFolder(newFolderPath) {
    if (typeof newFolderPath !== "string" || !newFolderPath.trim()) {
      return { added: 0, relinked: 0, remainingMissing: db.tracks.filter((t) => t.missing).length, state: getPublicState() };
    }
    const full = path.resolve(newFolderPath);
    if (!fs.existsSync(full)) {
      return { added: 0, relinked: 0, remainingMissing: db.tracks.filter((t) => t.missing).length, state: getPublicState() };
    }
    const key = normalizePathKey(full);
    if (!db.folders.some((f) => normalizePathKey(f) === key)) {
      db.folders.push(full);
    }
    const res = rescanAll();
    // 若原先有已彻底不存在于磁盘的空壳目录且其下已无失联曲目，顺手清理掉失效目录标签
    db.folders = db.folders.filter((f) => {
      if (fs.existsSync(f)) return true;
      const fk = normalizePathKey(f);
      const prefix = fk.endsWith("/") ? fk : `${fk}/`;
      return db.tracks.some((t) => t.missing && normalizePathKey(t.filePath).startsWith(prefix));
    });
    saveDb();
    return {
      added: res.added,
      relinked: res.relinked,
      remainingMissing: db.tracks.filter((t) => t.missing).length,
      state: getPublicState(),
    };
  }

  function pruneMissing() {
    const before = db.tracks.length;
    const removedKeys = new Set(db.tracks.filter((t) => t.missing).map((t) => normalizePathKey(t.filePath)));
    db.tracks = db.tracks.filter((t) => !t.missing);
    db.singleFiles = db.singleFiles.filter((f) => !removedKeys.has(normalizePathKey(f)) && fs.existsSync(f));
    db.folders = db.folders.filter((f) => fs.existsSync(f));
    rebuildIndexes();
    saveDb();
    return { pruned: before - db.tracks.length, state: getPublicState() };
  }

  function removeFolder(folderPath) {
    const key = normalizePathKey(folderPath);
    db.folders = db.folders.filter((f) => normalizePathKey(f) !== key);
    return rescanAll({ preserveMissing: true, dropFolderKey: key });
  }

  function removeTrack(id) {
    const target = trackById.get(Number(id));
    if (!target) return { state: getPublicState() };
    const key = normalizePathKey(target.filePath);
    db.singleFiles = db.singleFiles.filter((f) => normalizePathKey(f) !== key);
    db.tracks = db.tracks.filter((t) => t.id !== Number(id));
    rebuildIndexes();
    saveDb();
    return { state: getPublicState() };
  }

  function resolveCoverInfo(t) {
    // 严格优先级：手动指定 > (若强制优先联网)联网 > L1 音频内嵌 > L2 同名伴生图 > L3 单专辑目录图 > L4 联网打分匹配
    const cands = t.preferMatchedCover
      ? [
          { path: t.manualCoverPath, source: "manual" },
          { path: t.matchedCoverPath, source: "matched" },
          { path: t.embeddedCoverPath, source: "embedded" },
          { path: t.companionCoverFile, source: "companion" },
          { path: t.companionDirCoverFile, source: "album-folder" },
        ]
      : [
          { path: t.manualCoverPath, source: "manual" },
          { path: t.embeddedCoverPath, source: "embedded" },
          { path: t.companionCoverFile, source: "companion" },
          { path: t.companionDirCoverFile, source: "album-folder" },
          { path: t.matchedCoverPath, source: "matched" },
        ];
    for (const c of cands) {
      if (c.path && fs.existsSync(c.path)) return c;
    }
    return { path: "", source: "none" };
  }

  function resolveCoverFilePath(t) {
    return resolveCoverInfo(t).path;
  }

  function resolveLyricSource(t) {
    if (t.manualLyricPath && fs.existsSync(t.manualLyricPath)) return "manual";
    if (t.preferMatchedLyrics && t.matchedLyricPath && fs.existsSync(t.matchedLyricPath)) return "matched";
    if (t.companionLyricFile && fs.existsSync(t.companionLyricFile)) return "companion";
    if (t.embeddedLyricPath && fs.existsSync(t.embeddedLyricPath)) return "embedded";
    if (t.matchedLyricPath && fs.existsSync(t.matchedLyricPath)) return "matched";
    return "none";
  }

  function hasLocalLyrics(t) {
    return resolveLyricSource(t) !== "none";
  }

  function toPublicTrack(t) {
    const coverInfo = resolveCoverInfo(t);
    const coverPath = coverInfo.path;
    const lyricSource = resolveLyricSource(t);
    const ver = coverPath
      ? Math.trunc((t.mtimeMs || 0) % 100000) +
        (t.coverRev || 0) * 31 +
        (t.matchedCoverPath ? 7 : 0) +
        (t.manualCoverPath ? 19 : 0)
      : 0;
    return {
      id: t.id,
      name: t.title,
      artist: t.artist,
      album: t.album,
      rawAlbum: t.rawAlbum || "",
      hasEmbeddedTagTitle: Boolean(t.hasEmbeddedTagTitle),
      hasEmbeddedTagArtist: Boolean(t.hasEmbeddedTagArtist),
      filenameHasDashSep: Boolean(t.filenameHasDashSep),
      duration: t.duration,
      format: t.format,
      sampleRate: t.sampleRate,
      fileName: path.basename(t.filePath),
      filePath: t.filePath,
      missing: Boolean(t.missing),
      instrumental: Boolean(t.instrumental),
      manualLock: Boolean(t.manualLock),
      hasCover: Boolean(coverPath),
      coverSource: coverInfo.source,
      coverUrl: coverPath ? `/local/cover/${t.id}?v=${ver}` : "",
      hasLyrics: lyricSource !== "none",
      lyricSource,
      hasLocalEmbeddedOrCompanionCover:
        coverInfo.source === "manual" ||
        coverInfo.source === "embedded" ||
        coverInfo.source === "companion" ||
        coverInfo.source === "album-folder",
      hasCompanionOrManualLyrics:
        lyricSource === "manual" || lyricSource === "companion" || lyricSource === "embedded",
      matchStatus: t.matchStatus || "pending",
      matchedSource: t.matchedSource || "",
    };
  }

  function getPublicState() {
    const tracks = db.tracks.map(toPublicTrack);
    const matchedCount = tracks.filter((t) => t.hasCover || t.hasLyrics).length;
    const missingCount = tracks.filter((t) => t.missing).length;
    return {
      folders: [...db.folders],
      singleFilesCount: db.singleFiles.length,
      total: tracks.length,
      matchedCount,
      missingCount,
      tracks,
    };
  }

  function bindManualCover(id, imagePath) {
    const t = trackById.get(Number(id));
    if (!t || !imagePath || !fs.existsSync(imagePath)) return null;
    const ext = path.extname(imagePath).toLowerCase();
    if (!IMG_MIME[ext]) return null;
    const dest = path.join(cacheDir, `${t.contentHash || t.fingerprint}.manual${ext}`);
    try {
      fs.copyFileSync(imagePath, dest);
      t.manualCoverPath = dest;
      t.preferMatchedCover = false;
      t.manualLock = true;
      t.coverRev = (t.coverRev || 0) + 1;
      t.matchStatus = "matched";
      saveDb();
      return toPublicTrack(t);
    } catch {
      return null;
    }
  }

  function bindManualLyrics(id, lyricPath) {
    const t = trackById.get(Number(id));
    if (!t || !lyricPath || !fs.existsSync(lyricPath)) return null;
    const ext = path.extname(lyricPath).toLowerCase();
    if (!LYRIC_EXTS.includes(ext)) return null;
    const dest = path.join(cacheDir, `${t.contentHash || t.fingerprint}.manual${ext}`);
    try {
      fs.copyFileSync(lyricPath, dest);
      t.manualLyricPath = dest;
      t.preferMatchedLyrics = false;
      t.instrumental = false;
      t.manualLock = true;
      t.matchStatus = "matched";
      saveDb();
      return toPublicTrack(t);
    } catch {
      return null;
    }
  }

  function clearMatchedMeta(id) {
    const t = trackById.get(Number(id));
    if (!t) return null;
    for (const p of [t.manualCoverPath, t.manualLyricPath, t.matchedCoverPath, t.matchedLyricPath]) {
      if (p && p.startsWith(cacheDir) && fs.existsSync(p)) {
        try {
          fs.unlinkSync(p);
        } catch {
          /* ignore */
        }
      }
    }
    t.manualCoverPath = "";
    t.manualLyricPath = "";
    t.matchedCoverPath = "";
    t.matchedLyricPath = "";
    t.matchedSource = "";
    t.preferMatchedCover = false;
    t.preferMatchedLyrics = false;
    t.manualLock = true;
    t.coverRev = (t.coverRev || 0) + 1;
    t.matchStatus = t.instrumental ? "instrumental" : "unmatched";
    saveDb();
    return toPublicTrack(t);
  }

  function setManualInstrumental(id, flag) {
    const t = trackById.get(Number(id));
    if (!t) return null;
    t.instrumental = Boolean(flag);
    t.manualLock = true;
    if (t.instrumental) {
      if (t.matchedLyricPath && t.matchedLyricPath.startsWith(cacheDir) && fs.existsSync(t.matchedLyricPath)) {
        try {
          fs.unlinkSync(t.matchedLyricPath);
        } catch {
          /* ignore */
        }
      }
      t.matchedLyricPath = "";
      t.preferMatchedLyrics = false;
      t.matchStatus = "instrumental";
    } else if (t.matchStatus === "instrumental") {
      t.matchStatus = "pending";
    }
    saveDb();
    return toPublicTrack(t);
  }

  function getTrackFilePath(id) {
    const t = trackById.get(Number(id));
    return t ? t.filePath : "";
  }

  async function saveMatchedCache(id, payload) {
    const t = trackById.get(Number(id));
    if (!t || !payload || typeof payload !== "object") return null;
    if (Number.isFinite(Number(payload.duration)) && Number(payload.duration) > 1 && t.duration <= 0) {
      t.duration = Math.round(Number(payload.duration));
    }
    if (payload.forceManualOverride) {
      t.manualCoverPath = "";
      t.manualLyricPath = "";
      t.preferMatchedCover = true;
      t.preferMatchedLyrics = true;
      t.manualLock = true;
      t.instrumental = false;
    }
    if (typeof payload.instrumental === "boolean") {
      t.instrumental = payload.instrumental;
    }
    const cacheKey = t.contentHash || t.fingerprint;
    if (typeof payload.coverUrl === "string" && payload.coverUrl.trim()) {
      const baseDest = path.join(cacheDir, `${cacheKey}.online.jpg`);
      const savedPath = await downloadImageToFile(payload.coverUrl.trim(), baseDest);
      if (savedPath) {
        t.matchedCoverPath = savedPath;
        t.coverRev = (t.coverRev || 0) + 1;
      }
    }
    if (payload.lyricsPayload && typeof payload.lyricsPayload === "object") {
      const lyrDest = path.join(cacheDir, `${cacheKey}.matched.json`);
      try {
        fs.writeFileSync(lyrDest, JSON.stringify(payload.lyricsPayload), "utf8");
        t.matchedLyricPath = lyrDest;
      } catch {
        /* ignore */
      }
    }
    if (typeof payload.matchStatus === "string") {
      t.matchStatus = payload.matchStatus;
    }
    if (typeof payload.matchedSource === "string") {
      t.matchedSource = payload.matchedSource;
    }
    saveDb();
    return toPublicTrack(t);
  }

  function readLyricsForTrack(t) {
    if (t.manualLyricPath && fs.existsSync(t.manualLyricPath)) {
      const ext = path.extname(t.manualLyricPath).toLowerCase().slice(1);
      return { source: "manual", format: ext, text: readTextFileSmartEncoding(t.manualLyricPath) };
    }
    if (t.preferMatchedLyrics && t.matchedLyricPath && fs.existsSync(t.matchedLyricPath)) {
      try {
        return { source: "matched", format: "json", payload: JSON.parse(fs.readFileSync(t.matchedLyricPath, "utf8")) };
      } catch {
        /* fallback */
      }
    }
    if (t.companionLyricFile && fs.existsSync(t.companionLyricFile)) {
      return {
        source: "companion",
        format: t.companionLyricFormat || path.extname(t.companionLyricFile).toLowerCase().slice(1),
        text: readTextFileSmartEncoding(t.companionLyricFile),
      };
    }
    if (t.embeddedLyricPath && fs.existsSync(t.embeddedLyricPath)) {
      return { source: "embedded", format: "lrc", text: readTextFileSmartEncoding(t.embeddedLyricPath) };
    }
    if (t.matchedLyricPath && fs.existsSync(t.matchedLyricPath)) {
      try {
        return { source: "matched", format: "json", payload: JSON.parse(fs.readFileSync(t.matchedLyricPath, "utf8")) };
      } catch {
        /* fallback */
      }
    }
    return { source: "none", format: "none" };
  }

  /** 挂载至主进程本地 HTTP 服务的受控路由（/local/stream/:id · /local/cover/:id · /local/lyrics/:id · /local/meta-cache/:id） */
  async function handleHttpRequest(req, res, pathname) {
    if (!pathname.startsWith("/local/")) return false;

    const streamMatch = pathname.match(/^\/local\/stream\/(\d+)$/);
    if (streamMatch) {
      const id = Number(streamMatch[1]);
      const t = trackById.get(id);
      if (!t || !fs.existsSync(t.filePath)) {
        res.writeHead(404);
        res.end("Not found");
        return true;
      }
      const stat = fs.statSync(t.filePath);
      const total = stat.size;
      const ext = path.extname(t.filePath).toLowerCase();
      const mime = AUDIO_EXT_MIME[ext] || "application/octet-stream";
      const range = req.headers.range;
      res.setHeader("Access-Control-Allow-Origin", "*");
      res.setHeader("Accept-Ranges", "bytes");
      res.setHeader("Content-Type", mime);
      res.setHeader("Cache-Control", "no-store");

      if (range) {
        const m = String(range).match(/bytes=(\d*)-(\d*)/);
        const start = m && m[1] ? Math.min(total - 1, parseInt(m[1], 10)) : 0;
        const end = m && m[2] ? Math.min(total - 1, parseInt(m[2], 10)) : total - 1;
        if (start > end || start >= total) {
          res.writeHead(416, { "Content-Range": `bytes */${total}` });
          res.end();
          return true;
        }
        const chunkLen = end - start + 1;
        res.writeHead(206, {
          "Content-Range": `bytes ${start}-${end}/${total}`,
          "Content-Length": chunkLen,
        });
        if (req.method === "HEAD") {
          res.end();
          return true;
        }
        const rs = fs.createReadStream(t.filePath, { start, end });
        rs.on("error", () => {
          try {
            res.end();
          } catch {
            /* ignore */
          }
        });
        rs.pipe(res);
        return true;
      }

      res.writeHead(200, { "Content-Length": total });
      if (req.method === "HEAD") {
        res.end();
        return true;
      }
      const rs = fs.createReadStream(t.filePath);
      rs.on("error", () => {
        try {
          res.end();
        } catch {
          /* ignore */
        }
      });
      rs.pipe(res);
      return true;
    }

    const coverMatch = pathname.match(/^\/local\/cover\/(\d+)$/);
    if (coverMatch) {
      const id = Number(coverMatch[1]);
      const t = trackById.get(id);
      const coverPath = t ? resolveCoverFilePath(t) : "";
      if (!coverPath) {
        res.writeHead(404);
        res.end();
        return true;
      }
      const ext = path.extname(coverPath).toLowerCase();
      res.writeHead(200, {
        "Content-Type": IMG_MIME[ext] || "image/jpeg",
        "Access-Control-Allow-Origin": "*",
        "Cache-Control": "public, max-age=3600",
      });
      fs.createReadStream(coverPath).pipe(res);
      return true;
    }

    const lyricMatch = pathname.match(/^\/local\/lyrics\/(\d+)$/);
    if (lyricMatch) {
      const id = Number(lyricMatch[1]);
      const t = trackById.get(id);
      res.writeHead(200, {
        "Content-Type": "application/json; charset=utf-8",
        "Access-Control-Allow-Origin": "*",
        "Cache-Control": "no-store",
      });
      res.end(JSON.stringify(t ? readLyricsForTrack(t) : { source: "none", format: "none" }));
      return true;
    }

    const cacheMatch = pathname.match(/^\/local\/meta-cache\/(\d+)$/);
    if (cacheMatch && req.method === "POST") {
      const id = Number(cacheMatch[1]);
      const chunks = [];
      let total = 0;
      for await (const c of req) {
        total += c.length;
        if (total > 2 * 1024 * 1024) break;
        chunks.push(c);
      }
      let body = {};
      try {
        body = JSON.parse(Buffer.concat(chunks).toString("utf8"));
      } catch {
        /* ignore */
      }
      const updated = await saveMatchedCache(id, body);
      res.writeHead(updated ? 200 : 404, {
        "Content-Type": "application/json; charset=utf-8",
        "Access-Control-Allow-Origin": "*",
      });
      res.end(JSON.stringify({ ok: Boolean(updated), track: updated }));
      return true;
    }

    return false;
  }

  return {
    getPublicState,
    rescanAll,
    importPaths,
    relocateFolder,
    pruneMissing,
    removeFolder,
    removeTrack,
    bindManualCover,
    bindManualLyrics,
    clearMatchedMeta,
    setManualInstrumental,
    getTrackFilePath,
    handleHttpRequest,
  };
}

module.exports = {
  LOCAL_ID_BASE,
  createLocalLibraryManager,
  readTextFileSmartEncoding,
  computeContentFingerprint,
};
