import { DocParagraph, DocRun } from './docxReaderService';
import { Answer, ParseResult, ParseWarning, Question, QuestionType } from '../types';
import { CleanOptions, DEFAULT_CLEAN_OPTIONS, cleanQuestion, isEssayAnswerHeading, isLessonHeadingLine, isTitleLikeLine, COG_TAG_PATTERN } from './cleanService';
const F_RED = 1; const F_UL = 2; const F_HL = 4; const F_BOLD = 8; const F_ITALIC = 16; const F_SUP = 32; const F_SUB = 64;
interface Line { text: string; flags: number[]; align?: string; runs: DocRun[]; }
const toLine = (p: DocParagraph): Line => { let text = ''; const flags: number[] = []; for (const r of p.runs) { const f = (r.red ? F_RED : 0) | (r.underline ? F_UL : 0) | (r.highlight ? F_HL : 0) | (r.bold ? F_BOLD : 0) | (r.italic ? F_ITALIC : 0) | (r.sup ? F_SUP : 0) | (r.sub ? F_SUB : 0); for (const ch of r.text.replace(/\u00A0/g, ' ')) { text += ch; flags.push(f); } } return { text, flags, align: p.align, runs: p.runs }; };
const sliceLine = (l: Line, s: number, e: number): Line => ({ text: l.text.slice(s, e), flags: l.flags.slice(s, e), align: l.align, runs: [] });
const trimLine = (l: Line): Line => { let s = 0; let e = l.text.length; while (s < e && /\s/.test(l.text[s])) s++; while (e > s && /\s/.test(l.text[e - 1])) e--; return sliceLine(l, s, e); };
const coverage = (l: Line, mask: number, from = 0, to = l.text.length): { hit: number; total: number } => { let hit = 0; let total = 0; for (let i = from; i < to; i++) { if (/\s/.test(l.text[i])) continue; total++; if (l.flags[i] & mask) hit++; } return { hit, total }; };
const lineToMarkup = (l: Line, opts: { emphasisBold: boolean; underlineAsItalic: boolean }): string => { const n = l.text.length; const boldCov = coverage(l, F_BOLD); const italCov = coverage(l, F_ITALIC); const allBold = boldCov.total > 0 && boldCov.hit === boldCov.total; const allItalic = italCov.total > 0 && italCov.hit === italCov.total; const eff = (i: number): number => { const f = l.flags[i]; let e = f & (F_SUP | F_SUB); const italic = ((f & F_ITALIC) && !allItalic) || (opts.emphasisBold && (f & F_BOLD) && !allBold) || (opts.underlineAsItalic && (f & F_UL)); if (italic) e |= F_ITALIC; return e; }; let out = ''; let i = 0; while (i < n) { const e = eff(i); let j = i + 1; while (j < n && eff(j) === e) j++; let seg = l.text.slice(i, j); if (seg.trim()) { const lead = seg.match(/^\s*/)![0]; const trail = seg.match(/\s*$/)![0]; let core = seg.trim(); if (e & F_SUP) core = `<sup>${core}</sup>`; else if (e & F_SUB) core = `<sub>${core}</sub>`; if ((e & F_ITALIC) && !core.includes('$')) core = `*${core}*`; seg = lead + core + trail; } out += seg; i = j; } return out; };
const Q_START = /^\s*(?:Câu|CÂU|Bài|BÀI|Question|QUESTION)\s*(\d+)\s*[:.)\-–]?\s*/;
const Q_START_NUM = /^\s*(\d{1,3})\s*[.)]\s+(?=\S)/;
const END_MARK = /^[\s\-–—_.*]*HẾT[\s\-–—_.*]*$/i;
const SKIP_LINE = /^\s*(?:Trang\s*\d+\s*\/\s*\d+(?:\s*[-–]\s*(?:Mã\s*đề|Đề:?)\s*.+)?|(?:Mã\s*đề|Đề\s*:)\s*[^\n]{0,60})\s*$/i;
const ANSWER_LINE = /^\s*(?:Đáp\s*án|ĐÁP\s*ÁN|ĐA|Answer|Key)\s*(?:đúng)?\s*[:：.\-]?\s*(.*)$/i;
const POINTS = /^\s*[(\[]\s*(\d+(?:[.,]\d+)?)\s*(?:điểm|đ|pts?)\s*[)\]]\s*[:.\-]?\s*/i;
type SectionType = QuestionType | null;
const detectSection = (text: string): SectionType | undefined => { const t = text.trim(); if (t.length > 160) return undefined; if (!/^(?:PHẦN|Phần)?\s*(?:I{1,3}V?|IV|V|[1-4])\s*[/.:)\-–]/.test(t) && !/^(?:PHẦN|Phần)\s+\S+/.test(t)) return undefined; const low = t.toLowerCase(); if (/đúng\s*[-/–]?\s*sai/.test(low)) return 'TF'; if (/tự\s*luận|trả\s*lời\s*ngắn/.test(low)) return 'ESSAY'; if (/trắc\s*nghiệm|nhiều\s*(lựa\s*chọn|phương\s*án)/.test(low)) return 'MCQ'; return undefined; };
interface Marker { letter: string; delim: '.' | ')'; start: number; end: number; line: number; inQuote: boolean }
const findMarkers = (lines: Line[], upper: boolean): Marker[] => {
  const re = upper ? /(^|[\s\t.;:])([A-F])\s*([.)])\s*/g : /(^|[\s\t.;:])([a-f])\s*([.)])\s*/g;
  const all: Marker[] = [];
  // Theo dõi trạng thái đang nằm trong dấu ngoặc kép (“...” hoặc "...") để không nhận nhầm
  // các mục a., b., c. bên trong đoạn trích tư liệu thành đáp án của câu hỏi.
  let curlyDepth = 0;
  let straightOpen = false;
  lines.forEach((l, li) => {
    const inQuoteAt: boolean[] = new Array(l.text.length);
    for (let i = 0; i < l.text.length; i++) {
      const ch = l.text[i];
      if (ch === '\u201C') {
        curlyDepth++;
        inQuoteAt[i] = true;
      } else if (ch === '\u201D') {
        inQuoteAt[i] = true;
        curlyDepth = Math.max(0, curlyDepth - 1);
      } else if (ch === '"') {
        inQuoteAt[i] = true;
        straightOpen = !straightOpen;
      } else {
        inQuoteAt[i] = curlyDepth > 0 || straightOpen;
      }
    }
    re.lastIndex = 0;
    let m: RegExpExecArray | null;
    while ((m = re.exec(l.text)) !== null) {
      const start = m.index + m[1].length;
      all.push({
        letter: m[2],
        delim: m[3] as '.' | ')',
        start,
        end: m.index + m[0].length,
        line: li,
        inQuote: Boolean(inQuoteAt[start]),
      });
      if (m[0].length === 0) re.lastIndex++;
    }
  });

  const first = upper ? 'A' : 'a';
  const buildChain = (startIdx: number, sameDelimOnly: boolean, outsideQuoteOnly: boolean): Marker[] => {
    const head = all[startIdx];
    if (outsideQuoteOnly && head.inQuote) return [];
    const chain = [head];
    let expect = first.charCodeAt(0) + 1;
    for (let k = startIdx + 1; k < all.length; k++) {
      const cand = all[k];
      if (outsideQuoteOnly && cand.inQuote) continue;
      if (sameDelimOnly && cand.delim !== head.delim) continue;
      const prev = chain[chain.length - 1];
      if (cand.letter.charCodeAt(0) === expect && (cand.line > prev.line || cand.start > prev.start)) {
        chain.push(cand);
        expect++;
      }
    }
    return chain.length >= 2 ? chain : [];
  };

  let best: Marker[] = [];
  let bestScore = -1;
  for (let s = 0; s < all.length; s++) {
    if (all[s].letter !== first) continue;
    const candidates = [
      buildChain(s, true, true),
      buildChain(s, false, true),
      buildChain(s, true, false),
      buildChain(s, false, false),
    ];
    for (const chain of candidates) {
      if (chain.length < 2) continue;
      const noneInQuote = chain.every(c => !c.inQuote);
      const sameDelim = chain.every(c => c.delim === chain[0].delim);
      const posScore = chain[0].line * 1000 + chain[0].start;
      const score =
        (noneInQuote ? 1000000 : 0) +
        (sameDelim ? 200000 : 0) +
        (chain.length === 4 ? 100000 : 0) +
        chain.length * 10000 +
        posScore;
      if (score > bestScore) {
        bestScore = score;
        best = chain;
      }
    }
  }
  return best;
};
const newId = (p: string) => `${p}-${(globalThis.crypto && 'randomUUID' in globalThis.crypto ? globalThis.crypto.randomUUID() : Math.random().toString(36).slice(2) + Date.now().toString(36))}`;
interface Block { lines: Line[]; num?: number; keyLines?: Line[] }
const looksLikeCitation = (l: Line): boolean => {
  const t = l.text.trim().replace(/^\*+|\*+$/g, '').trim();
  if (!t) return false;
  if (/^[(\[]?\s*(Nguồn|Theo|Trích|Sách giáo khoa|SGK|Tư liệu|Lịch sử|Tác giả|Đảng Cộng sản|Hồ Chí Minh|NXB|Văn kiện)/i.test(t)) return true;
  if (l.align === 'right') return true;
  return /^\(.{3,350}\)\.?$/.test(t) && !/^\(\s*\d+(?:[.,]\d+)?\s*(?:điểm|đ|pts?)/i.test(t);
};
const INSTR = /^(Đọc|Dựa|Cho|Quan sát|Căn cứ|Xem|Nghiên cứu|Sử dụng|Từ)\b/i;
// Hỗ trợ: ...”. (Nguồn...), ...”.(Nguồn...), ...” *(Nguồn...)*, ...”. Nguồn: ...
const INLINE_QUOTE_CITE_RE = /([”"]\.?)\s*(\*?\([^()]{5,350}\)\.?(\*?)|\*?(?:Nguồn|Theo|Trích)\s*[:：]?\s*.{5,260}\*?)\s*$/i;
const buildStem = (stemLines: Line[]): string => {
  const lines = stemLines.map(trimLine).filter(l => l.text.length > 0);
  if (!lines.length) return '';
  const mk = (l: Line, isCite = false) => lineToMarkup(l, { emphasisBold: true, underlineAsItalic: !isCite });

  let citationMarkup: string | null = null;
  let body = lines.slice();

  // 1. Nguồn trích dẫn đứng riêng ở dòng cuối (kể cả khi chỉ có 2 dòng)
  if (body.length >= 2 && looksLikeCitation(body[body.length - 1])) {
    citationMarkup = mk(body.pop()!, true);
  } else if (body.length >= 1) {
    // 2. Nguồn trích dẫn nằm cùng dòng ngay sau dấu ngoặc kép đóng: ...”. (Đảng Cộng sản..., tr.40)
    const last = body[body.length - 1];
    const m = last.text.match(INLINE_QUOTE_CITE_RE);
    if (m && m.index !== undefined) {
      const splitPos = m.index + m[1].length;
      const before = trimLine(sliceLine(last, 0, splitPos));
      const citeLine = trimLine(sliceLine(last, splitPos, last.text.length));
      if (before.text.length > 0 && citeLine.text.length > 0) {
        body[body.length - 1] = before;
        citationMarkup = mk(citeLine, true);
      }
    }
  }

  const citeSuffix = citationMarkup ? ` [[CITATION]]${citationMarkup}[[/CITATION]]` : '';
  const first = body[0];
  const isInstr = first && (/[:：]\s*$/.test(first.text) || INSTR.test(first.text));
  if (isInstr && body.length >= 2) {
    const passage = body.slice(1).map(l => mk(l)).join('\n');
    return `[[INSTRUCTION]]${mk(first)}[[/INSTRUCTION]] ${passage}${citeSuffix}`;
  }
  const all = body.map(l => mk(l)).join('\n');
  return `${all}${citeSuffix}`;
};
const optionText = (l: Line): string => lineToMarkup(l, { emphasisBold: false, underlineAsItalic: false }).trim();
const buildQuestion = (block: Block, section: SectionType, idx: number, warnings: ParseWarning[]): Question | null => {
  let lines = block.lines.map(l => l); let answerKey: string | null = null;
  lines = lines.filter(l => { const m = l.text.match(ANSWER_LINE); if (m && (m[1].trim().length <= 40)) { answerKey = m[1].trim(); return false; } return true; });
  lines = lines.filter(l => !SKIP_LINE.test(l.text)); while (lines.length && !lines[lines.length - 1].text.trim()) lines.pop(); if (!lines.length) return null;
  const warn = (message: string) => warnings.push({ index: idx, message });
  let kind: QuestionType; let markers: Marker[] = []; const upper = findMarkers(lines, true); const lower = findMarkers(lines, false);
  if (section === 'ESSAY') kind = 'ESSAY'; else if (section === 'TF') { markers = lower.length >= 2 ? lower : upper; kind = markers.length >= 2 ? 'TF' : 'ESSAY'; } else if (section === 'MCQ') { markers = upper.length >= 2 ? upper : []; if (markers.length < 2 && lower.length >= 4) { markers = lower; kind = 'TF'; } else kind = markers.length >= 2 ? 'MCQ' : 'ESSAY'; } else { if (upper.length >= 2) { markers = upper; kind = 'MCQ'; } else if (lower.length >= 2) { markers = lower; kind = 'TF'; } else kind = 'ESSAY'; }
  if (kind === 'ESSAY' && section !== 'ESSAY' && section !== null) warn('Không tìm thấy các đáp án A, B, C, D – đã xếp vào tự luận.');
  if (kind === 'ESSAY') { const ls = lines.map(trimLine).filter(l => l.text); let content = ls.map(l => lineToMarkup(l, { emphasisBold: true, underlineAsItalic: true })).join('\n'); let points: number | undefined; const pm = content.match(POINTS); if (pm) { points = parseFloat(pm[1].replace(',', '.')); content = content.slice(pm[0].length); } const keyText = (block.keyLines || []).map(l => lineToMarkup(l, { emphasisBold: false, underlineAsItalic: false }).trim()).filter(Boolean).join('\n'); const answers: Answer[] = keyText ? [{ id: newId('a'), content: keyText, isCorrect: true }] : (answerKey ? [{ id: newId('a'), content: answerKey, isCorrect: true }] : []); return { id: newId('q'), content: content.trim(), questionType: 'ESSAY', answers, points }; }
  const firstMarker = markers[0]; const stemLines: Line[] = [...lines.slice(0, firstMarker.line), sliceLine(lines[firstMarker.line], 0, firstMarker.start)];
  const options: { line: Line; labelLen: number }[] = [];
  for (let k = 0; k < markers.length; k++) { const m = markers[k]; const nxt = markers[k + 1]; const parts: Line[] = []; if (nxt && nxt.line === m.line) { parts.push(sliceLine(lines[m.line], m.start, nxt.start)); } else { parts.push(sliceLine(lines[m.line], m.start, lines[m.line].text.length)); const endLine = nxt ? nxt.line : lines.length; for (let li = m.line + 1; li < endLine; li++) parts.push(lines[li]); if (nxt) { const pre = sliceLine(lines[nxt.line], 0, nxt.start); if (pre.text.trim() && nxt.line > m.line) parts.push(pre); } } const merged: Line = { text: '', flags: [], runs: [], align: parts[0].align }; parts.forEach((pt, i) => { if (i > 0) { merged.text += ' '; merged.flags.push(0); } merged.text += pt.text; merged.flags.push(...pt.flags); if (parts.length === 1) merged.runs = pt.runs; }); const labelLen = (() => { const mm = merged.text.match(/^[A-Fa-f]\s*[.)]\s*/); return mm ? mm[0].length : 0; })(); options.push({ line: merged, labelLen }); }
  const answers: Answer[] = options.map(({ line, labelLen }) => { const body = trimLine(sliceLine(line, labelLen, line.text.length)); return { id: newId('a'), content: optionText(body), isCorrect: false }; });
  const suffixTruth: (boolean | null)[] = answers.map(a => { const m = a.content.match(/\s*[(\[]\s*(Đ|Đúng|S|Sai|True|False|T|F)\s*[)\]]\s*$/i); if (m) { a.content = a.content.slice(0, m.index).trim(); return /^(Đ|Đúng|True|T)$/i.test(m[1]); } return null; });
  const starMark: boolean[] = answers.map(a => { if (/\s\*$/.test(a.content) || /^\*\s*\S/.test(a.content)) { a.content = a.content.replace(/\s*\*$/, '').replace(/^\*\s*/, '').trim(); return true; } return false; });
  const rangeFlags = (i: number, mask: number, contentOnly = false) => { const { line, labelLen } = options[i]; return coverage(line, mask, contentOnly ? labelLen : 0).hit > 0; };
  if (kind === 'MCQ') { let candidates: number[] = []; const pick = (mask: number, contentOnly = false) => answers.map((_, i) => i).filter(i => rangeFlags(i, mask, contentOnly)); candidates = pick(F_RED | F_HL); if (!candidates.length) candidates = answers.map((_, i) => i).filter(i => starMark[i] || suffixTruth[i] === true); if (!candidates.length) candidates = pick(F_UL); if (!candidates.length) { const b = pick(F_BOLD, true); if (b.length === 1) candidates = b; } if (!candidates.length && answerKey) { const li = answerKey.toUpperCase().match(/[A-F]/); if (li) candidates = [li[0].charCodeAt(0) - 65].filter(i => i < answers.length); } if (candidates.length === 1) answers[candidates[0]].isCorrect = true; else if (candidates.length === 0) warn('Chưa xác định được đáp án đúng (không có chữ đỏ/gạch chân/“Đáp án:”).'); else { warn(`Có ${candidates.length} đáp án cùng được đánh dấu – hãy chọn lại đáp án đúng.`); } if (answers.length !== 4) warn(`Câu có ${answers.length} đáp án (thường là 4).`); }
  else { const anyMarkers = suffixTruth.some(v => v !== null); if (anyMarkers) { answers.forEach((a, i) => { a.isCorrect = suffixTruth[i] === true; }); } else { let marked = answers.map((_, i) => rangeFlags(i, F_RED | F_HL) || starMark[i]); if (!marked.some(Boolean)) marked = answers.map((_, i) => rangeFlags(i, F_UL)); answers.forEach((a, i) => { a.isCorrect = marked[i]; }); if (!marked.some(Boolean)) { if (answerKey) { const letters = answerKey.replace(/[^ĐSđs]/g, '').toUpperCase(); if (letters.length === answers.length) answers.forEach((a, i) => { a.isCorrect = letters[i] === 'Đ'; }); } else { warn('Chưa xác định Đúng/Sai cho các mệnh đề (không có chữ đỏ/“Đáp án:”). Mặc định tất cả là Sai.'); } } } if (answers.length !== 4) warn(`Câu Đúng/Sai có ${answers.length} mệnh đề (thường là 4).`); }
  const content = buildStem(stemLines); if (!content.trim()) warn('Câu hỏi không có nội dung.');
  return { id: newId('q'), content, questionType: kind, answers };
};
const KEY_HEADING = /^\s*(?:Đáp án|ĐÁP ÁN)\s+gợi ý\s*[:.]?\s*$/i;
const stripLineTags = (l: Line): Line => { const lower = l.text.toLowerCase(); if (!lower.includes('[') && !lower.includes('(n') && !lower.includes('(t') && !lower.includes('(v')) return l; const ranges: [number, number][] = []; const re = new RegExp(COG_TAG_PATTERN.source, 'gi'); let m: RegExpExecArray | null; while ((m = re.exec(l.text)) !== null) { ranges.push([m.index, m.index + m[0].length]); if (m[0].length === 0) re.lastIndex++; } if (!ranges.length) return l; let text = ''; const flags: number[] = []; let pos = 0; const pushRange = (s: number, e: number) => { text += l.text.slice(s, e); flags.push(...l.flags.slice(s, e)); }; for (const [s, e] of ranges) { if (s > pos) pushRange(pos, s); pos = Math.max(pos, e); } if (pos < l.text.length) pushRange(pos, l.text.length); return { text, flags, align: l.align, runs: [] }; };
export const parseDocParagraphs = (paras: DocParagraph[], cleanOpts: CleanOptions = DEFAULT_CLEAN_OPTIONS): ParseResult => { let skippingAnswerSection = false; let skipNextTitleLine = false; const rawLines = paras.map(toLine); const lines = rawLines.filter(l => l.text.trim().length > 0).map(l => cleanOpts.stripCognitiveTags ? stripLineTags(l) : l); const hasCau = lines.some(l => Q_START.test(l.text)); const startRe = hasCau ? Q_START : Q_START_NUM; const blocks: { block: Block; section: SectionType }[] = []; let section: SectionType = null; let cur: { block: Block; section: SectionType } | null = null; for (const l of lines) { const t = l.text.trim(); if (END_MARK.test(t)) { cur = null; continue; } if (KEY_HEADING.test(t)) { if (cur) { cur.block.keyLines = cur.block.keyLines || []; (cur as any).keyMode = true; } continue; } if (cleanOpts.stripEssayAnswer && isEssayAnswerHeading(t)) { skippingAnswerSection = true; cur = null; continue; } if (skippingAnswerSection) { continue; } if (skipNextTitleLine) { skipNextTitleLine = false; if (cleanOpts.stripLessonMarkers && isTitleLikeLine(t) && !Q_START.test(l.text)) { continue; } } if (cleanOpts.stripLessonMarkers && isLessonHeadingLine(t)) { const hm = t.match(/^(?:Bài|BÀI|Bài học|Chương|CHƯƠNG|Chủ đề|CHỦ ĐỀ)\s*(?:số\s*)?\d+\s*(?:[:.)\-–—]\s*(.*))?$/i); if (!hm || !(hm[1] || '').trim()) skipNextTitleLine = true; continue; } const sec = Q_START.test(l.text) ? undefined : detectSection(t); if (sec !== undefined) { section = sec; cur = null; continue; } const m = l.text.match(startRe); if (m) { const rest = sliceLine(l, m[0].length, l.text.length); cur = { block: { lines: [rest], num: parseInt(m[1], 10) }, section }; blocks.push(cur); continue; } if (cur && !SKIP_LINE.test(l.text)) { if ((cur as any).keyMode) { (cur.block.keyLines as Line[]).push(l); } else { cur.block.lines.push(l); } } } const warnings: ParseWarning[] = []; const questions: Question[] = []; blocks.forEach(({ block, section: sec }, i) => { const q = buildQuestion(block, sec, i + 1, warnings); if (q) questions.push(cleanQuestion(q, cleanOpts)); }); return { questions: questions.filter(q => q.content && q.content.trim()), warnings, usedStrategy: 'local' }; };
const TAGS: Record<string, keyof DocRun> = { RED: 'red', U: 'underline', HL: 'highlight', BOLD: 'bold' };
export const textToParagraphs = (text: string): DocParagraph[] => { const out: DocParagraph[] = []; const manual = /^\s*#\s*\S/m.test(text) && /^\s*\$\s+\S/m.test(text); let ansIndex = 0; for (const rawLine of text.replace(/\r/g, '').split('\n')) { let line = rawLine; const runs: DocRun[] = []; if (manual) { if (/^\s*#/.test(line)) { line = line.replace(/^\s*#+\s*/, ''); if (!Q_START.test(line)) line = `Câu 0: ${line}`; ansIndex = 0; } else if (/^\s*\$\s+/.test(line)) { let body = line.replace(/^\s*\$\s+/, ''); const hasLabel = /^[A-Fa-f]\s*[.)]\s*/.test(body); const isTrue = /\(\s*(True|Đúng|Đ)\s*\)\s*$/i.test(body) || /\s\*\s*$/.test(body); body = body.replace(/\s*\(\s*(True|False|Đúng|Sai|Đ|S)\s*\)\s*$/i, '').replace(/\s\*\s*$/, ''); if (!hasLabel) body = `${String.fromCharCode(65 + ansIndex)}. ${body}`; ansIndex++; runs.push({ text: body, red: isTrue || undefined }); out.push({ runs, align: 'left', inTable: false }); continue; } } const re = /\[\[(RED|U|HL|BOLD)\]\]([\s\S]*?)\[\[\/?\1\]\]/g; let last = 0; let m: RegExpExecArray | null; while ((m = re.exec(line)) !== null) { if (m.index > last) runs.push({ text: line.slice(last, m.index) }); runs.push({ text: m[2], [TAGS[m[1]]]: true } as DocRun); last = m.index + m[0].length; } if (last < line.length) runs.push({ text: line.slice(last) }); out.push({ runs, align: 'left', inTable: false }); } return out; };
export const parseTextLocal = (text: string, cleanOpts: CleanOptions = DEFAULT_CLEAN_OPTIONS): ParseResult => parseDocParagraphs(textToParagraphs(text), cleanOpts);
export const localConfidence = (r: ParseResult): number => { if (!r.questions.length) return 0; const bad = new Set(r.warnings.map(w => w.index)).size; return 1 - bad / r.questions.length; };
