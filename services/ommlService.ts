/**
 * Chuyển công thức Word (OMML – các thẻ <m:...>) sang LaTeX.
 * Code cũ bỏ qua hoàn toàn thẻ <m:oMath> nên công thức trong đề Word bị mất.
 */

const lname = (n: Node): string => {
  const el = n as Element;
  return (el.localName || el.nodeName.split(':').pop() || '').toString();
};

const elChildren = (el: Element): Element[] => {
  const out: Element[] = [];
  for (let c = el.firstChild; c; c = c.nextSibling) if (c.nodeType === 1) out.push(c as Element);
  return out;
};

const child = (el: Element, name: string): Element | undefined => elChildren(el).find(c => lname(c) === name);

const valOf = (el: Element | undefined, fallback = ''): string => {
  if (!el) return fallback;
  const v = el.getAttribute('m:val') ?? el.getAttribute('val');
  return v === null ? fallback : v;
};

const FUNC_NAMES = new Set([
  'sin', 'cos', 'tan', 'cot', 'sec', 'csc', 'arcsin', 'arccos', 'arctan', 'sinh', 'cosh', 'tanh',
  'log', 'ln', 'lg', 'exp', 'min', 'max', 'lim', 'det', 'gcd',
]);

const NARY: Record<string, string> = { '∑': '\\sum', '∏': '\\prod', '∫': '\\int', '∬': '\\iint', '∮': '\\oint' };

const ACCENT: Record<string, string> = {
  '\u0302': '\\hat', '^': '\\hat', '\u0303': '\\tilde', '~': '\\tilde', '\u20D7': '\\vec', '→': '\\vec',
  '\u0305': '\\overline', '\u00AF': '\\overline', '\u0304': '\\overline', '\u0307': '\\dot', '\u0308': '\\ddot',
};

const wrap = (s: string) => (s.length > 1 || /\\/.test(s) ? `{${s}}` : s || '{}');

const kids = (el: Element, tag: string): string => {
  const c = child(el, tag);
  return c ? seq(c) : '';
};

const seq = (el: Element): string => elChildren(el).map(node).join('');

const delim = (ch: string, left: boolean): string => {
  if (ch === '') return '.';
  if (ch === '{') return '\\{';
  if (ch === '}') return '\\}';
  if (ch === '|') return '|';
  if (ch === '‖') return '\\|';
  if (ch === '⟨') return '\\langle';
  if (ch === '⟩') return '\\rangle';
  if (ch === '⌊') return '\\lfloor';
  if (ch === '⌋') return '\\rfloor';
  if (ch === '⌈') return '\\lceil';
  if (ch === '⌉') return '\\rceil';
  return ch || (left ? '(' : ')');
};

const node = (el: Element): string => {
  switch (lname(el)) {
    case 'r': {
      const t = elChildren(el).filter(c => lname(c) === 't').map(c => c.textContent ?? '').join('');
      const rPr = child(el, 'rPr');
      const isText = !!(rPr && child(rPr, 'nor'));
      const plain = t.replace(/\\/g, '\\backslash ').replace(/([{}])/g, '\\$1');
      return isText ? `\\text{${t}}` : plain;
    }
    case 'f':
      return `\\frac${wrap(kids(el, 'num'))}${wrap(kids(el, 'den'))}`;
    case 'sSup':
      return `${wrap(kids(el, 'e'))}^${wrap(kids(el, 'sup'))}`;
    case 'sSub':
      return `${wrap(kids(el, 'e'))}_${wrap(kids(el, 'sub'))}`;
    case 'sSubSup':
      return `${wrap(kids(el, 'e'))}_${wrap(kids(el, 'sub'))}^${wrap(kids(el, 'sup'))}`;
    case 'sPre':
      return `{}_${wrap(kids(el, 'sub'))}^${wrap(kids(el, 'sup'))}${wrap(kids(el, 'e'))}`;
    case 'rad': {
      const pr = child(el, 'radPr');
      const hide = valOf(pr ? child(pr, 'degHide') : undefined) === '1' || valOf(pr ? child(pr, 'degHide') : undefined) === 'true';
      const deg = kids(el, 'deg').trim();
      const body = kids(el, 'e');
      return !hide && deg ? `\\sqrt[${deg}]{${body}}` : `\\sqrt{${body}}`;
    }
    case 'nary': {
      const pr = child(el, 'naryPr');
      const chr = pr && child(pr, 'chr') ? valOf(child(pr, 'chr'), '∫') : '∫';
      const op = NARY[chr] ?? '\\int';
      const sub = kids(el, 'sub').trim();
      const sup = kids(el, 'sup').trim();
      return `${op}${sub ? `_${wrap(sub)}` : ''}${sup ? `^${wrap(sup)}` : ''} ${kids(el, 'e')}`;
    }
    case 'd': {
      const pr = child(el, 'dPr');
      const beg = pr && child(pr, 'begChr') ? valOf(child(pr, 'begChr'), '') : '(';
      const end = pr && child(pr, 'endChr') ? valOf(child(pr, 'endChr'), '') : ')';
      const sep = pr && child(pr, 'sepChr') ? valOf(child(pr, 'sepChr'), '|') : '|';
      const parts = elChildren(el).filter(c => lname(c) === 'e').map(seq);
      // Hệ phương trình: dấu { và không có dấu đóng
      const eq = elChildren(el).find(c => lname(c) === 'e' && child(c, 'eqArr'));
      if (beg === '{' && end === '' && eq) {
        const rows = elChildren(child(eq, 'eqArr')!).filter(c => lname(c) === 'e').map(seq);
        return `\\begin{cases}${rows.join(' \\\\ ')}\\end{cases}`;
      }
      return `\\left${delim(beg, true)}${parts.join(sep)}\\right${delim(end, false)}`;
    }
    case 'eqArr': {
      const rows = elChildren(el).filter(c => lname(c) === 'e').map(seq);
      return `\\begin{aligned}${rows.join(' \\\\ ')}\\end{aligned}`;
    }
    case 'm': {
      const rows = elChildren(el).filter(c => lname(c) === 'mr').map(r =>
        elChildren(r).filter(c => lname(c) === 'e').map(seq).join(' & '));
      return `\\begin{matrix}${rows.join(' \\\\ ')}\\end{matrix}`;
    }
    case 'func': {
      const name = kids(el, 'fName').trim();
      const body = kids(el, 'e');
      const fn = FUNC_NAMES.has(name) ? `\\${name}` : `\\operatorname{${name}}`;
      return `${fn} ${body}`;
    }
    case 'limLow': {
      const e = kids(el, 'e').trim();
      const lim = kids(el, 'lim');
      if (FUNC_NAMES.has(e)) return `\\${e}_{${lim}}`;
      return `\\underset{${lim}}{${e}}`;
    }
    case 'limUpp':
      return `\\overset{${kids(el, 'lim')}}{${kids(el, 'e')}}`;
    case 'acc': {
      const pr = child(el, 'accPr');
      const chr = pr && child(pr, 'chr') ? valOf(child(pr, 'chr'), '\u0302') : '\u0302';
      return `${ACCENT[chr] ?? '\\hat'}{${kids(el, 'e')}}`;
    }
    case 'bar': {
      const pr = child(el, 'barPr');
      const pos = pr && child(pr, 'pos') ? valOf(child(pr, 'pos'), 'top') : 'top';
      return `${pos === 'bot' ? '\\underline' : '\\overline'}{${kids(el, 'e')}}`;
    }
    case 'groupChr':
    case 'box':
    case 'borderBox':
    case 'phant':
    case 'e':
    case 'num':
    case 'den':
    case 'sup':
    case 'sub':
    case 'deg':
    case 'lim':
    case 'fName':
    case 'oMath':
    case 'oMathPara':
      return seq(el);
    default:
      // Các phần tử thuộc tính (…Pr), ctrlPr… không in ra
      if (/Pr$/.test(lname(el))) return '';
      return seq(el);
  }
};

/** Chuyển một phần tử <m:oMath> thành chuỗi LaTeX (không kèm dấu $). */
export const ommlToLatex = (oMath: Element): string =>
  seq(oMath)
    .replace(/\s+/g, ' ')
    .replace(/\{\}\^/g, '^')
    .trim();
