import { Question } from '../types';

/**
 * Làm sạch nội dung đề khi nhập vào:
 * - Bỏ các cụm từ chỉ bài / chương / chủ đề đứng đầu câu hoặc đứng riêng thành
 *   một dòng tiêu đề (VD: "Bài 1:", "Bài 2 - ...", "Chương 3:").
 * - Bỏ mục "Đáp án tự luận" / "Hướng dẫn chấm" (phần đáp án ở cuối file gốc,
 *   không phải câu hỏi) và tiền tố "Đáp án:" / "Đáp án tự luận:" ở đầu câu.
 * - Bỏ các đánh dấu mức độ nhận thức: [NB], [TH], [VD], [VDC], (NB),
 *   [Nhận biết], [Thông hiểu], [Vận dụng], [Vận dụng cao], [Mức 1]...
 */
export interface CleanOptions {
  stripLessonMarkers: boolean;
  stripEssayAnswer: boolean;
  stripCognitiveTags: boolean;
  stripInvalidChars: boolean;
}

export const DEFAULT_CLEAN_OPTIONS: CleanOptions = {
  stripLessonMarkers: true,
  stripEssayAnswer: true,
  stripCognitiveTags: true,
  stripInvalidChars: true,
};

// --- Lọc ký tự không phù hợp với đề thi bình thường -------------------------
// Giữ nguyên công thức LaTeX ($...$, $$...$$) và các thẻ nội bộ ([[...]], <sup>, <sub>),
// chỉ lọc trên phần văn bản thường:
// - Ký tự điều khiển, ký tự ẩn (zero-width, BOM, soft hyphen, bidi)
// - Ký tự lỗi font PDF (Private Use Area \uE000-\uF8FF, replacement char \uFFFD)
// - Emoji, biểu tượng trang trí (★, ✦, ❖, ➤, ▪, ✔, ♥, ♪, khung kẻ hộp...)
// - Chuẩn hóa khoảng trắng Unicode lạ & ký tự fullwidth (Ａ-Ｚ, ０-９, ？, ：...)
const FULLWIDTH_MAP_RE = /[\uFF01-\uFF5E]/g;
const UNICODE_SPACES_RE = /[\u00A0\u1680\u2000-\u200A\u202F\u205F\u3000]/g;
const INVISIBLE_AND_CTRL_RE = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F-\u009F\u00AD\u200B-\u200F\u202A-\u202E\u2060-\u206F\uFE00-\uFE0F\uFEFF\uFFFD\uE000-\uF8FF]/g;
// Emoji & ký tự trang trí không thuộc đề thi chuẩn (giữ nguyên toán học: ± × ÷ ≤ ≥ ≠ ≈ ∞ √ ∑ ∫ → ↔ ⇒ ⇔ ∈ ⊂ ∪ ∩ ∅ ∠ ⊥ ∥ △ ° ℃)
const DECORATIVE_SYMBOLS_RE = /[\u2500-\u257F\u2580-\u259F\u25A0-\u25B1\u25B4-\u25FF\u2600-\u26FF\u2700-\u27BF\u2900-\u297F\u2B00-\u2BFF\u20E3\u2022\u2023\u2043]/g;
const EMOJI_RE = /\p{Extended_Pictographic}/gu;
const PROTECTED_SEGMENT_RE = /(\$\$[\s\S]*?\$\$|\$[^$\n]+\$|\[\[\/?(?:INSTRUCTION|CITATION|BOLD|U|RED|HL)\]\]|<\/?(?:sup|sub)>)/g;

const sanitizePlainSegment = (seg: string): string => {
  return seg
    .replace(INVISIBLE_AND_CTRL_RE, '')
    .replace(UNICODE_SPACES_RE, ' ')
    .replace(FULLWIDTH_MAP_RE, ch => String.fromCharCode(ch.charCodeAt(0) - 0xFEE0))
    .replace(EMOJI_RE, '')
    .replace(DECORATIVE_SYMBOLS_RE, '')
    // Bỏ các dải ký tự trang trí lặp lại kiểu "~~~~" hoặc "====" (giữ nguyên "..." và "____")
    .replace(/[~`^]{2,}/g, '')
    .replace(/={3,}/g, '')
    .replace(/[ \t]{2,}/g, ' ');
};

export const stripInvalidExamChars = (text: string): string => {
  if (!text) return text;
  const parts = text.split(PROTECTED_SEGMENT_RE);
  return parts
    .map((part, idx) => {
      // Các phần khớp với PROTECTED_SEGMENT_RE nằm ở chỉ số lẻ
      if (idx % 2 === 1) {
        // Trong công thức LaTeX chỉ bỏ ký tự điều khiển ẩn / replacement char, giữ nguyên cú pháp toán
        return part.replace(INVISIBLE_AND_CTRL_RE, '').replace(UNICODE_SPACES_RE, ' ');
      }
      return sanitizePlainSegment(part);
    })
    .join('');
};

// --- Mức độ nhận thức -------------------------------------------------------
const COG_WORDS =
  'NB|NBT|TH|VD|VDC|Nhận biết|Thông hiểu|Vận dụng cao|Vận dụng|Mức\\s*\\d+|Level\\s*\\d+';
const COG_BRACKET = new RegExp(
  `\\[\\s*(?:${COG_WORDS})\\b[^\\]]*\\]`,
  'gi',
);
const COG_PAREN = new RegExp(`\\(\\s*(?:${COG_WORDS})\\s*\\)`, 'gi');
const COG_TRAILING = new RegExp(
  `\\s*[-–—:]\\s*(?:${COG_WORDS})\\s*$`,
  'i',
);

export const COG_TAG_PATTERN =
  /\[\[\s*(?:NB|NBT|TH|VD|VDC|Nhận biết|Thông hiểu|Vận dụng cao|Vận dụng|Mức\s*\d+)\b[^\]]*\]\]|\[\s*(?:NB|NBT|TH|VD|VDC|Nhận biết|Thông hiểu|Vận dụng cao|Vận dụng|Mức\s*\d+)\b[^\]]*\]|\(\s*(?:NB|NBT|TH|VD|VDC)\s*\)/gi;

export const stripCognitiveTags = (text: string): string => {
  if (!text) return text;
  let out = text
    .replace(COG_TAG_PATTERN, '')
    .replace(COG_BRACKET, '')
    .replace(COG_PAREN, '')
    .replace(/\[\s*\]/g, '');
  // Tag đứng cuối câu kiểu "Nội dung - NB" (chỉ khi là từ viết tắt ngắn)
  out = out.replace(/\s*[-–—]\s*(NB|TH|VD|VDC)\s*$/i, '');
  return out;
};

// --- Cụm từ chỉ bài ----------------------------------------------------------
// "Bài 1:", "Bài 2 -", "BÀI 3.", "Bài học 4:", "Chương 2:", "Chủ đề 1:"
const LESSON_PREFIX = new RegExp(
  '^\\s*(?:Bài|BÀI|Bài học|Chương|CHƯƠNG|Chủ đề|CHỦ ĐỀ)\\s*(?:số\\s*)?\\d+\\s*(?:[:.)\\-–—]\\s*)?',
  'i',
);
// Dòng đứng riêng là tiêu đề bài/chương/chủ đề: ngắn, không phải câu hỏi thật
export const isLessonHeadingLine = (text: string): boolean => {
  const t = text.trim();
  if (!t) return false;
  const m = t.match(
    /^(?:Bài|BÀI|Bài học|Chương|CHƯƠNG|Chủ đề|CHỦ ĐỀ)\s*(?:số\s*)?\d+\s*(?:[:.)\-–—]\s*(.*))?$/i,
  );
  if (!m) return false;
  const rest = (m[1] || '').trim();
  // Không có phần sau, hoặc phần sau là tên bài ngắn không chứa dấu hỏi /
  // không chứa lựa chọn A. B. ... thì coi là tiêu đề, không phải câu hỏi.
  if (!rest) return true;
  if (rest.length > 110) return false;
  if (/[?？]/.test(rest)) return false;
  if (/(^|\s)[A-D]\s*[.)]\s*\S/.test(rest)) return false;
  if (/\$/.test(rest)) return false;
  return true;
};

// Dong ten bai dung rieng (dong ngay sau dong "Bai N" khong co ten):
// ngan, khong co dau hoi, khong chua lua chon A./B./..., khong phai dong bat dau cau.
export const isTitleLikeLine = (text: string): boolean => {
  const t = text.trim();
  if (!t || t.length > 110) return false;
  if (/[?？]/.test(t)) return false;
  if (/(^|\s)[A-Da-d]\s*[.)]\s*\S/.test(t)) return false;
  if (/^(?:Câu|CÂU|Phần|PHẦN)\b/.test(t)) return false;
  if (/\$/.test(t)) return false;
  return true;
};

export const stripLessonPrefix = (text: string): string => {
  if (!text) return text;
  // Chỉ bỏ khi cụm chỉ bài đứng ở đầu nội dung (tránh đụng "Bài toán..." vì
  // mẫu yêu cầu số ngay sau chữ Bài/Chương/Chủ đề).
  return text.replace(LESSON_PREFIX, '');
};

// --- Đáp án tự luận ----------------------------------------------------------
export const isEssayAnswerHeading = (text: string): boolean => {
  const t = text.trim();
  if (!t) return false;
  if (/hướng dẫn chấm/i.test(t)) return true;
  if (/đáp án/i.test(t) && /tự luận/i.test(t)) return true;
  if (/^(?:phần\s+)?đáp án\s*(?:và\s+hướng dẫn chấm)?\s*[:.]?\s*$/i.test(t))
    return true;
  if (
    /^(?:IV|V|VI)\s*[/.:)\-–]\s*ĐÁP ÁN\b/i.test(t) ||
    /^ĐÁP ÁN\s*(?:PHẦN|MỤC)?\s*(?:III|3|TỰ LUẬN)?\s*[:.]?\s*$/i.test(t)
  )
    return true;
  return false;
};

const ESSAY_ANSWER_PREFIX =
  /^\s*(?:Đáp án(?:\s+(?:phần\s+)?tự luận)?|Hướng dẫn chấm)\s*[:.)\-–—]\s*/i;

export const stripEssayAnswerPrefix = (text: string): string =>
  text ? text.replace(ESSAY_ANSWER_PREFIX, '') : text;

// --- API chính ---------------------------------------------------------------
const tidy = (s: string): string =>
  s
    .replace(/[ \t]{2,}/g, ' ')
    .replace(/^\s+|\s+$/g, (m) => (m.includes('\n') ? m : ''))
    .replace(/ +\n/g, '\n')
    .trim();

export const cleanTextContent = (
  text: string,
  opts: CleanOptions = DEFAULT_CLEAN_OPTIONS,
): string => {
  if (!text) return text;
  let out = text;
  if (opts.stripInvalidChars) out = stripInvalidExamChars(out);
  if (opts.stripCognitiveTags) out = stripCognitiveTags(out);
  if (opts.stripLessonMarkers) {
    // Bỏ tiêu đề bài đứng riêng ở đầu, và cụm chỉ bài ở đầu từng dòng
    out = out
      .split('\n')
      .filter((line) => !(opts.stripLessonMarkers && isLessonHeadingLine(line)))
      .map((line) => stripLessonPrefix(line))
      .join('\n');
  }
  if (opts.stripEssayAnswer) out = stripEssayAnswerPrefix(out);
  return tidy(out);
};

export const cleanQuestion = (
  q: Question,
  opts: CleanOptions = DEFAULT_CLEAN_OPTIONS,
): Question => {
  const content = cleanTextContent(q.content || '', opts);
  const answers = (q.answers || []).map((a) => {
    let c = a.content || '';
    if (opts.stripInvalidChars) c = stripInvalidExamChars(c);
    if (opts.stripCognitiveTags) c = stripCognitiveTags(c);
    if (opts.stripEssayAnswer && q.questionType === 'ESSAY')
      c = stripEssayAnswerPrefix(c);
    return { ...a, content: tidy(c) };
  });
  return { ...q, content, answers };
};

export const cleanQuestions = (
  qs: Question[],
  opts: CleanOptions = DEFAULT_CLEAN_OPTIONS,
): Question[] => qs.map((q) => cleanQuestion(q, opts)).filter((q) => q.content);
