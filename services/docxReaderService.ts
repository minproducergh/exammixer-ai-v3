import JSZip from 'jszip';
import { ommlToLatex } from './ommlService';

export interface DocRun {
  text: string;
  bold?: boolean;
  italic?: boolean;
  underline?: boolean;
  red?: boolean;
  highlight?: boolean;
  sup?: boolean;
  sub?: boolean;
}

export interface DocParagraph {
  runs: DocRun[];
  align?: 'left' | 'center' | 'right' | 'both';
  inTable: boolean;
}

const lname = (n: Node): string => {
  const el = n as Element;
  return (el.localName || el.nodeName.split(':').pop() || '').toString();
};

const elKids = (el: Element): Element[] => {
  const out: Element[] = [];
  for (let c = el.firstChild; c; c = c.nextSibling) if (c.nodeType === 1) out.push(c as Element);
  return out;
};

const kid = (el: Element | undefined, name: string): Element | undefined =>
  el ? elKids(el).find(c => lname(c) === name) : undefined;

const wval = (el: Element | undefined): string | null =>
  el ? (el.getAttribute('w:val') ?? el.getAttribute('val')) : null;

const parseXml = (xml: string): Document => {
  const Parser = (globalThis as any).DOMParser;
  if (!Parser) throw new Error('Môi trường không có DOMParser');
  const doc = new Parser().parseFromString(xml, 'text/xml') as Document;
  if (doc.getElementsByTagName('parsererror').length) throw new Error('XML không hợp lệ');
  return doc;
};

export const isRedColor = (val: string | null | undefined): boolean => {
  if (!val) return false;
  const v = val.trim().toUpperCase();
  if (v === 'RED' || v === 'DARKRED') return true;
  if (!/^[0-9A-F]{6}$/.test(v)) return false;
  const r = parseInt(v.slice(0, 2), 16);
  const g = parseInt(v.slice(2, 4), 16);
  const b = parseInt(v.slice(4, 6), 16);
  return r >= 150 && g <= 110 && b <= 110 && r - Math.max(g, b) >= 80;
};

const isOn = (el: Element | undefined): boolean => {
  if (!el) return false;
  const v = wval(el);
  return v === null || !['0', 'false', 'off', 'none'].includes(v);
};

const readRunProps = (rPr: Element | undefined): Omit<DocRun, 'text'> => {
  const f: Omit<DocRun, 'text'> = {};
  if (!rPr) return f;
  if (isOn(kid(rPr, 'b'))) f.bold = true;
  if (isOn(kid(rPr, 'i'))) f.italic = true;
  const u = kid(rPr, 'u');
  if (u && wval(u) !== 'none') f.underline = true;
  const color = wval(kid(rPr, 'color'));
  const hl = wval(kid(rPr, 'highlight'));
  if (isRedColor(color)) f.red = true;
  if (hl && hl !== 'none') {
    f.highlight = true;
    if (hl === 'red') f.red = true;
  }
  const shd = kid(rPr, 'shd');
  const fill = shd ? (shd.getAttribute('w:fill') ?? shd.getAttribute('fill')) : null;
  if (fill && !['auto', 'FFFFFF', 'ffffff'].includes(fill)) f.highlight = true;
  const va = wval(kid(rPr, 'vertAlign'));
  if (va === 'superscript') f.sup = true;
  if (va === 'subscript') f.sub = true;
  return f;
};

const sameFmt = (a: DocRun, b: DocRun) =>
  !!a.bold === !!b.bold &&
  !!a.italic === !!b.italic &&
  !!a.underline === !!b.underline &&
  !!a.red === !!b.red &&
  !!a.highlight === !!b.highlight &&
  !!a.sup === !!b.sup &&
  !!a.sub === !!b.sub;

const pushRun = (runs: DocRun[], run: DocRun) => {
  if (!run.text) return;
  const last = runs[runs.length - 1];
  if (last && sameFmt(last, run)) last.text += run.text;
  else runs.push(run);
};

interface NumLevel {
  fmt: string;
  text: string;
  start: number;
}

const toLetters = (n: number, upper: boolean) => {
  let s = '';
  let x = n;
  while (x > 0) {
    x--;
    s = String.fromCharCode(97 + (x % 26)) + s;
    x = Math.floor(x / 26);
  }
  return upper ? s.toUpperCase() : s;
};

const toRoman = (n: number, upper: boolean) => {
  const map: [number, string][] = [
    [1000, 'm'], [900, 'cm'], [500, 'd'], [400, 'cd'], [100, 'c'], [90, 'xc'],
    [50, 'l'], [40, 'xl'], [10, 'x'], [9, 'ix'], [5, 'v'], [4, 'iv'], [1, 'i'],
  ];
  let s = '';
  let x = n;
  for (const [v, r] of map) {
    while (x >= v) {
      s += r;
      x -= v;
    }
  }
  return upper ? s.toUpperCase() : s;
};

const formatNum = (n: number, fmt: string): string => {
  switch (fmt) {
    case 'upperLetter': return toLetters(n, true);
    case 'lowerLetter': return toLetters(n, false);
    case 'upperRoman': return toRoman(n, true);
    case 'lowerRoman': return toRoman(n, false);
    case 'decimalZero': return String(n).padStart(2, '0');
    default: return String(n);
  }
};

class Numbering {
  private abstract = new Map<string, Map<number, NumLevel>>();
  private nums = new Map<string, string>();
  private counters = new Map<string, number[]>();
  private styleNum = new Map<string, { numId: string; ilvl: number }>();

  constructor(numberingXml?: string, stylesXml?: string) {
    if (numberingXml) {
      const d = parseXml(numberingXml);
      const all = Array.from(d.getElementsByTagName('*'));
      for (const an of all.filter(e => lname(e) === 'abstractNum')) {
        const id = an.getAttribute('w:abstractNumId') ?? an.getAttribute('abstractNumId') ?? '';
        const lv = new Map<number, NumLevel>();
        for (const l of elKids(an).filter(e => lname(e) === 'lvl')) {
          const il = parseInt(l.getAttribute('w:ilvl') ?? l.getAttribute('ilvl') ?? '0', 10);
          lv.set(il, {
            fmt: wval(kid(l, 'numFmt')) ?? 'decimal',
            text: wval(kid(l, 'lvlText')) ?? `%${il + 1}.`,
            start: parseInt(wval(kid(l, 'start')) ?? '1', 10),
          });
        }
        this.abstract.set(id, lv);
      }
      for (const n of all.filter(e => lname(e) === 'num')) {
        const id = n.getAttribute('w:numId') ?? n.getAttribute('numId') ?? '';
        const a = wval(kid(n, 'abstractNumId'));
        if (a !== null) this.nums.set(id, a);
      }
    }
    if (stylesXml) {
      const d = parseXml(stylesXml);
      for (const st of Array.from(d.getElementsByTagName('*')).filter(e => lname(e) === 'style')) {
        const sid = st.getAttribute('w:styleId') ?? st.getAttribute('styleId');
        const numPr = kid(kid(st, 'pPr'), 'numPr');
        const nid = wval(kid(numPr, 'numId'));
        if (sid && nid) {
          this.styleNum.set(sid, {
            numId: nid,
            ilvl: parseInt(wval(kid(numPr, 'ilvl')) ?? '0', 10),
          });
        }
      }
    }
  }

  labelFor(pPr: Element | undefined): string | null {
    let numId: string | null = null;
    let ilvl = 0;
    const numPr = kid(pPr, 'numPr');
    if (numPr) {
      numId = wval(kid(numPr, 'numId'));
      ilvl = parseInt(wval(kid(numPr, 'ilvl')) ?? '0', 10);
    } else {
      const st = wval(kid(pPr, 'pStyle'));
      const s = st ? this.styleNum.get(st) : undefined;
      if (s) {
        numId = s.numId;
        ilvl = s.ilvl;
      }
    }
    if (!numId || numId === '0') return null;
    const absId = this.nums.get(numId);
    const levels = absId !== undefined ? this.abstract.get(absId) : undefined;
    const lvl = levels?.get(ilvl);
    if (!lvl || lvl.fmt === 'bullet' || lvl.fmt === 'none') return null;
    const key = absId ?? numId;
    const c = this.counters.get(key) ?? [];
    c[ilvl] = c[ilvl] === undefined ? lvl.start : c[ilvl] + 1;
    c.length = ilvl + 1;
    this.counters.set(key, c);
    const text = lvl.text.replace(/%(\d)/g, (_, d) => {
      const li = parseInt(d, 10) - 1;
      const lv = levels!.get(li);
      const val = c[li] ?? lv?.start ?? 1;
      return formatNum(val, lv?.fmt ?? 'decimal');
    });
    return text.endsWith(' ') ? text : text + ' ';
  }
}

const readRunText = (r: Element): string => {
  let t = '';
  for (const c of elKids(r)) {
    const n = lname(c);
    if (n === 't') t += c.textContent ?? '';
    else if (n === 'tab') t += '\t';
    else if (n === 'br' || n === 'cr') {
      const type = c.getAttribute('w:type') ?? c.getAttribute('type');
      if (type !== 'page') t += '\n';
    } else if (n === 'noBreakHyphen') t += '-';
  }
  return t;
};

// Keep Fallback/txbxContent skipped, but allow AlternateContent -> Choice so modern Word equations/text are read.
const SKIP_NODES = new Set(['del', 'txbxContent', 'Fallback', 'pPr', 'rPr', 'drawing', 'pict', 'instrText']);

const collectParagraph = (p: Element, numbering: Numbering): DocRun[] => {
  const runs: DocRun[] = [];
  const pPr = kid(p, 'pPr');
  const label = numbering.labelFor(pPr);
  if (label) {
    const markBold = isOn(kid(kid(pPr, 'rPr'), 'b'));
    pushRun(runs, { text: label, bold: markBold || undefined });
  }
  const visit = (node: Element) => {
    for (const el of elKids(node)) {
      const name = lname(el);
      if (name === 'r') {
        const text = readRunText(el);
        if (text) pushRun(runs, { text, ...readRunProps(kid(el, 'rPr')) });
      } else if (name === 'oMath') {
        const latex = ommlToLatex(el);
        if (latex) pushRun(runs, { text: `$${latex}$` });
      } else if (name === 'oMathPara') {
        for (const m of elKids(el).filter(x => lname(x) === 'oMath')) {
          const latex = ommlToLatex(m);
          if (latex) pushRun(runs, { text: `$${latex}$` });
        }
      } else if (SKIP_NODES.has(name)) {
        continue;
      } else {
        visit(el);
      }
    }
  };
  visit(p);
  return runs;
};

/** Tách các đoạn có Shift+Enter (<w:br/> -> '\n') thành nhiều đoạn con giữ nguyên định dạng run */
const splitSoftBreaks = (runs: DocRun[], align: DocParagraph['align'], inTable: boolean): DocParagraph[] => {
  if (!runs.some(r => r.text.includes('\n'))) {
    return [{ runs, align, inTable }];
  }
  const result: DocParagraph[] = [];
  let cur: DocRun[] = [];
  for (const run of runs) {
    if (!run.text.includes('\n')) {
      pushRun(cur, { ...run });
      continue;
    }
    const segs = run.text.split('\n');
    segs.forEach((seg, idx) => {
      if (idx > 0) {
        result.push({ runs: cur, align, inTable });
        cur = [];
      }
      if (seg) pushRun(cur, { ...run, text: seg });
    });
  }
  result.push({ runs: cur, align, inTable });
  return result;
};

export const readDocxParagraphs = async (input: File | Blob | ArrayBuffer | Uint8Array): Promise<DocParagraph[]> => {
  let zip: JSZip;
  try {
    zip = await JSZip.loadAsync(input as any);
  } catch {
    throw new Error('Không mở được file. Hãy chắc chắn đây là file .docx hợp lệ (không phải .doc cũ).');
  }
  const docFile = zip.file('word/document.xml');
  if (!docFile) throw new Error('File .docx không hợp lệ: thiếu word/document.xml');
  const [docXml, numXml, styXml] = await Promise.all([
    docFile.async('string'),
    zip.file('word/numbering.xml')?.async('string'),
    zip.file('word/styles.xml')?.async('string'),
  ]);
  const doc = parseXml(docXml);
  const numbering = new Numbering(numXml, styXml);
  const body = Array.from(doc.getElementsByTagName('*')).find(e => lname(e) === 'body');
  if (!body) throw new Error('File .docx không có nội dung');
  const paras: DocParagraph[] = [];
  const collect = (container: Element, inTable: boolean) => {
    for (const el of elKids(container)) {
      const n = lname(el);
      if (n === 'p') {
        const runs = collectParagraph(el, numbering);
        const jc = wval(kid(kid(el, 'pPr'), 'jc'));
        const align: DocParagraph['align'] =
          jc === 'center' ? 'center' : jc === 'right' || jc === 'end' ? 'right' : jc === 'both' ? 'both' : 'left';
        paras.push(...splitSoftBreaks(runs, align, inTable));
      } else if (n === 'tbl') {
        for (const tr of elKids(el).filter(x => lname(x) === 'tr')) {
          for (const tc of elKids(tr).filter(x => lname(x) === 'tc')) {
            collect(tc, true);
          }
        }
      } else if (n === 'sdt') {
        const content = kid(el, 'sdtContent');
        if (content) collect(content, inTable);
      } else if (n === 'ins' || n === 'customXml' || n === 'smartTag') {
        collect(el, inTable);
      }
    }
  };
  collect(body, false);
  return paras;
};

export const paragraphText = (p: DocParagraph): string => p.runs.map(r => r.text).join('');

const LABEL_ONLY = /^\s*(?:[A-Da-d]|Câu\s*\d+)\s*[.:)]\s*$/;

export const paragraphToMarked = (p: DocParagraph): string => {
  const total = p.runs.reduce((n, r) => n + r.text.trim().length, 0);
  const boldLen = p.runs.filter(r => r.bold).reduce((n, r) => n + r.text.trim().length, 0);
  const italicLen = p.runs.filter(r => r.italic).reduce((n, r) => n + r.text.trim().length, 0);
  const allBold = total > 0 && boldLen === total;
  const allItalic = total > 0 && italicLen === total;
  return p.runs.map(r => {
    let t = r.text;
    if (!t.trim()) return t;
    if (r.sup) t = `<sup>${t}</sup>`;
    if (r.sub) t = `<sub>${t}</sub>`;
    if (r.italic && !allItalic && !t.includes('$')) t = `*${t.trim()}*` + (/\s$/.test(r.text) ? ' ' : '');
    if (r.bold && !allBold && !LABEL_ONLY.test(r.text)) t = `[[BOLD]]${t}[[/BOLD]]`;
    if (r.underline) t = `[[U]]${t}[[/U]]`;
    if (r.highlight && !r.red) t = `[[HL]]${t}[[/HL]]`;
    if (r.red) t = `[[RED]]${t}[[/RED]]`;
    return t;
  }).join('');
};

export const paragraphsToMarkedText = (paras: DocParagraph[]): string =>
  paras.map(paragraphToMarked).filter(s => s.trim().length > 0).join('\n') + '\n';

export const extractTextFromDocx = async (file: File): Promise<string> => {
  const paras = await readDocxParagraphs(file);
  return paragraphsToMarkedText(paras);
};
