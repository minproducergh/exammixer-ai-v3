import { LyricsCodeConfig } from '../types';

export interface GeneratedLyricCode {
  index: number;
  rawCode: string;
  displayLabel: string;
  isCustom: boolean;
  isCycled: boolean;
  charCount: number;
}

export interface LyricsCodePlan {
  items: GeneratedLyricCode[];
  warnings: string[];
  maxDisplayLength: number;
}

export interface LyricPreset {
  id: string;
  title: string;
  lyrics: string;
}

export const SAMPLE_LYRICS: LyricPreset[] = [
  {
    id: 'ong-sao-sang',
    title: 'Đếm sao (Ông sao sáng)',
    lyrics: [
      'Một ông sao sáng',
      'Hai ông sáng sao',
      'Ba ông sao sáng',
      'Bốn ông sáng sao',
      'Năm ông sao sáng',
      'Sáu ông sáng sao',
      'Bảy ông sao sáng',
      'Tám ông sáng sao',
    ].join('\n'),
  },
  {
    id: 'beo-dat-may-troi',
    title: 'Bèo dạt mây trôi',
    lyrics: [
      'Bèo dạt mây trôi chốn xa xôi',
      'Anh ơi em vẫn đợi bèo dạt',
      'Mây chốn xa xôi chim ca tang tính tình',
      'Cá lội ngậm sầu thương nhớ ai',
      'Sao chẳng thấy đâu đôi mắt nhìn',
      'Trăng soi sáng ngời đêm trường',
    ].join('\n'),
  },
  {
    id: 'trong-com',
    title: 'Trống cơm',
    lyrics: [
      'Tình bằng có cái trống cơm',
      'Khen ai khéo vỗ ố mấy bông',
      'Một bầy tang tình con xít',
      'Một bầy tang tình con nhện',
      'Đôi con mắt ố mấy lim dim',
      'Một bầy tang tình con chim',
    ].join('\n'),
  },
  {
    id: 'mot-con-vit',
    title: 'Một con vịt',
    lyrics: [
      'Một con vịt xòe ra hai cái cánh',
      'Nó kêu rằng cáp cáp cáp cạp cạp',
      'Gặp hồ nước nó bì bà bì bõm',
      'Lúc lên bờ vẫy cái cánh cho khô',
    ].join('\n'),
  },
];

export const DEFAULT_LYRICS_CONFIG: LyricsCodeConfig = {
  lyrics: SAMPLE_LYRICS[0].lyrics,
  prefix: 'Đề:',
  splitMode: 'auto',
  maxChars: 28,
  capitalizeFirst: true,
  customOverrides: {},
};

const SECTION_HEADER_RE = /^[\[(]\s*(?:verse|chorus|bridge|outro|intro|pre-chorus|hook|điệp khúc|lời|đoạn|nhạc dạo|x\d+)[^\])]*[\])]\s*$/i;
const REPEAT_TAG_RE = /\s*[\[(]\s*(?:x\d+|\d+x|lặp lại|repeat)\s*[\])]\s*/gi;

const normalizeSpaces = (s: string): string => s.replace(/\s+/g, ' ').trim();

const stripEdges = (s: string): string =>
  normalizeSpaces(
    s
      .replace(REPEAT_TAG_RE, ' ')
      .replace(/^[\s•·\-–—*+>]+/, '')
      .replace(/[,;:–—-]+$/g, '')
  );

const capitalizeVi = (s: string): string => {
  if (!s) return s;
  return s.charAt(0).toLocaleUpperCase('vi-VN') + s.slice(1);
};

export const formatCodeDisplayLabel = (rawCode: string, prefix: string): string => {
  const cleanPrefix = prefix.trim();
  const cleanCode = rawCode.trim();
  if (!cleanPrefix) return cleanCode;
  return `${cleanPrefix} ${cleanCode}`;
};

/** Làm sạch lời bài hát thành danh sách các dòng có nghĩa */
export const cleanLyricLines = (raw: string): string[] => {
  return raw
    .replace(/\r\n?/g, '\n')
    .split('\n')
    .map(l => l.trim())
    .filter(l => l.length > 0 && !SECTION_HEADER_RE.test(l))
    .map(stripEdges)
    .filter(Boolean);
};

/** Rút gọn 1 cụm lời về <= maxChars mà không cắt giữa từ */
export const shortenPhrase = (phrase: string, maxChars: number): string => {
  const clean = stripEdges(phrase);
  if (clean.length <= maxChars) return clean;
  const limit = Math.max(8, maxChars);

  // Ưu tiên cắt ở dấu ngắt tự nhiên nằm trong khoảng [45%, 100%] của limit
  const head = clean.slice(0, limit + 1);
  const punctIdx = Math.max(
    head.lastIndexOf(','),
    head.lastIndexOf(';'),
    head.lastIndexOf('/'),
    head.lastIndexOf(' - '),
    head.lastIndexOf(' – '),
    head.lastIndexOf('. ')
  );
  if (punctIdx >= Math.floor(limit * 0.45)) {
    const sliced = stripEdges(clean.slice(0, punctIdx));
    if (sliced.length >= 4) return sliced;
  }

  // Cắt theo ranh giới từ
  const words = clean.split(' ');
  let acc = '';
  for (const w of words) {
    const next = acc ? `${acc} ${w}` : w;
    if (next.length > limit) {
      if (!acc) return w.slice(0, limit);
      break;
    }
    acc = next;
  }
  return stripEdges(acc || clean.slice(0, limit));
};

/** Tách 1 dòng dài thành các cụm cân đối <= maxChars */
const splitLineBalanced = (line: string, maxChars: number): string[] => {
  const clean = stripEdges(line);
  if (!clean) return [];
  if (clean.length <= maxChars) return [clean];

  // Thử tách theo dấu phẩy / gạch chéo trước
  const clauses = clean
    .split(/[,;/|–—]+/)
    .map(stripEdges)
    .filter(Boolean);
  if (clauses.length > 1 && clauses.every(c => c.length <= maxChars)) {
    return clauses;
  }

  const words = clean.split(' ');
  const targetChunks = Math.max(2, Math.ceil(clean.length / Math.max(10, maxChars - 2)));
  const out: string[] = [];
  let idx = 0;
  for (let c = 0; c < targetChunks && idx < words.length; c++) {
    const remainingWords = words.length - idx;
    const remainingChunks = targetChunks - c;
    const targetWords = Math.ceil(remainingWords / remainingChunks);
    let buf = '';
    let taken = 0;
    while (idx < words.length && taken < targetWords) {
      const cand = buf ? `${buf} ${words[idx]}` : words[idx];
      if (cand.length > maxChars && buf) break;
      buf = cand;
      idx++;
      taken++;
    }
    if (buf) out.push(stripEdges(buf));
  }
  while (idx < words.length) {
    let buf = '';
    while (idx < words.length) {
      const cand = buf ? `${buf} ${words[idx]}` : words[idx];
      if (cand.length > maxChars && buf) break;
      buf = cand;
      idx++;
    }
    if (buf) out.push(stripEdges(buf));
  }
  return out;
};

/** Chia đều danh sách từ thành đúng `count` đoạn cân đối */
const distributeWordsEvenly = (words: string[], count: number, maxChars: number): string[] => {
  if (words.length === 0 || count <= 0) return [];
  const chunks: string[] = [];
  for (let i = 0; i < count; i++) {
    const start = Math.floor((i * words.length) / count);
    const end = Math.floor(((i + 1) * words.length) / count);
    const slice = words.slice(start, Math.max(start + 1, end)).join(' ');
    chunks.push(shortenPhrase(slice, maxChars));
  }
  return chunks.filter(Boolean);
};

/**
 * Sinh danh sách mã đề từ lời bài hát cho `variantCount` mã đề.
 * - Tự động cắt gọn, tách cụm theo dòng / dấu câu / chia đều từ
 * - Bảo đảm mọi mã đề đều có nội dung gọn đẹp, không trùng lặp
 */
export const generateLyricsCodes = (
  variantCount: number,
  config: LyricsCodeConfig
): LyricsCodePlan => {
  const count = Math.max(1, Math.floor(variantCount || 1));
  const maxChars = Math.max(10, Math.min(60, Math.floor(config.maxChars || 28)));
  const warnings: string[] = [];
  const lines = cleanLyricLines(config.lyrics || '');

  if (lines.length === 0) {
    warnings.push('Chưa nhập lời bài hát — đang dùng mã đề tạm (Câu 1, Câu 2...).');
    const items: GeneratedLyricCode[] = Array.from({ length: count }, (_, idx) => {
      const custom = config.customOverrides?.[idx]?.trim();
      const rawCode = custom || `Bài hát ${idx + 1}`;
      const displayLabel = formatCodeDisplayLabel(rawCode, config.prefix);
      return {
        index: idx,
        rawCode,
        displayLabel,
        isCustom: Boolean(custom),
        isCycled: false,
        charCount: displayLabel.length,
      };
    });
    return {
      items,
      warnings,
      maxDisplayLength: Math.max(...items.map(i => i.charCount), 0),
    };
  }

  let segments: string[] = [];
  const allWords = lines.join(' ').split(/\s+/).filter(Boolean);

  if (config.splitMode === 'even') {
    if (allWords.length >= count) {
      segments = distributeWordsEvenly(allWords, count, maxChars);
    } else {
      segments = allWords.map(w => shortenPhrase(w, maxChars));
    }
  } else if (config.splitMode === 'line') {
    if (lines.length >= count) {
      segments = lines.slice(0, count).map(l => shortenPhrase(l, maxChars));
    } else {
      segments = lines.flatMap(l => splitLineBalanced(l, maxChars));
      if (segments.length < count && allWords.length >= count) {
        segments = distributeWordsEvenly(allWords, count, maxChars);
      }
    }
  } else {
    // 'auto' — thông minh nhất:
    // 1. Nếu đủ số dòng -> giữ nguyên từng dòng lời, chỉ rút gọn nếu vượt maxChars
    if (lines.length >= count) {
      segments = lines.slice(0, count).map(l => shortenPhrase(l, maxChars));
    } else {
      // 2. Nếu ít dòng hơn số đề -> tách theo dấu câu (, ; / . ! ? – —)
      const byPunct = lines
        .flatMap(l => l.split(/[,;/.!?–—|]+/))
        .map(stripEdges)
        .filter(Boolean);
      if (byPunct.length >= count) {
        segments = byPunct.slice(0, count).map(s => shortenPhrase(s, maxChars));
      } else {
        // 3. Tách các dòng dài thành cụm cân đối theo maxChars
        const balanced = lines.flatMap(l => splitLineBalanced(l, maxChars));
        if (balanced.length >= count) {
          segments = balanced.slice(0, count);
        } else if (allWords.length >= count * 2) {
          // 4. Đủ từ để chia đều tối thiểu 2 từ/đề
          segments = distributeWordsEvenly(allWords, count, maxChars);
        } else if (allWords.length >= count) {
          // 5. Đủ ít nhất 1 từ/đề -> chia đều
          segments = distributeWordsEvenly(allWords, count, maxChars);
          warnings.push('Lời bài hát hơi ngắn so với số đề — mỗi đề chỉ có 1-2 từ. Bạn có thể dán thêm lời để đẹp hơn.');
        } else {
          // 6. Quá ngắn -> dùng những cụm có sẵn rồi xoay vòng có đánh số
          segments = balanced.length ? balanced : lines;
        }
      }
    }
  }

  let cycledCount = 0;
  const baseCodes: { raw: string; isCycled: boolean }[] = [];
  for (let i = 0; i < count; i++) {
    if (i < segments.length) {
      baseCodes.push({ raw: segments[i], isCycled: false });
    } else {
      const src = segments[i % segments.length] || `Đề ${i + 1}`;
      baseCodes.push({ raw: src, isCycled: true });
      cycledCount++;
    }
  }

  if (cycledCount > 0) {
    warnings.push(
      `Lời bài hát chỉ đủ tách ${segments.length} cụm cho ${count} đề nên ${cycledCount} đề cuối tự động lặp lại kèm số thứ tự.`
    );
  }

  // Viết hoa chữ đầu & xử lý trùng lặp (bảo đảm mọi mã đề là duy nhất)
  const seenCount = new Map<string, number>();
  const items: GeneratedLyricCode[] = baseCodes.map((entry, idx) => {
    const custom = config.customOverrides?.[idx]?.trim();
    let rawCode = custom || (config.capitalizeFirst ? capitalizeVi(entry.raw) : entry.raw);
    const normKey = rawCode.toLocaleLowerCase('vi-VN');
    const prev = seenCount.get(normKey) || 0;
    seenCount.set(normKey, prev + 1);
    if (!custom && prev > 0) {
      rawCode = `${rawCode} (${prev + 1})`;
    }
    const displayLabel = formatCodeDisplayLabel(rawCode, config.prefix);
    return {
      index: idx,
      rawCode,
      displayLabel,
      isCustom: Boolean(custom),
      isCycled: entry.isCycled,
      charCount: displayLabel.length,
    };
  });

  if (items.some(it => it.charCount > 40)) {
    warnings.push('Một vài mã đề khá dài (>40 ký tự). Khung mã đề trong Word sẽ tự động mở rộng hoặc xuống dòng cho vừa.');
  }

  return {
    items,
    warnings,
    maxDisplayLength: Math.max(...items.map(i => i.charCount), 0),
  };
};
