import {
  MathRun,
  MathFraction,
  MathSuperScript,
  MathSubScript,
  MathSubSuperScript,
  MathRadical,
  MathRoundBrackets,
  MathSquareBrackets,
  MathCurlyBrackets,
  MathAngledBrackets,
  MathSum,
  MathIntegral,
  MathFunction,
  type MathComponent,
} from 'docx';

/**
 * Chuyển một chuỗi LaTeX (không có dấu $) thành danh sách MathComponent của docx-js
 * để xuất ra công thức Word thật (OMML) thay vì chữ thô.
 * Hỗ trợ: phân số, căn, mũ/chỉ số, tổng/tích phân, hàm lượng giác, ngoặc \left \right,
 * chữ Hy Lạp, ký hiệu quan hệ/tập hợp/mũi tên, \text{}, \vec, \overline, cases (dạng gần đúng).
 */

const SYMBOLS: Record<string, string> = {
  // Hy Lạp
  alpha: 'α', beta: 'β', gamma: 'γ', delta: 'δ', epsilon: 'ε', varepsilon: 'ε', zeta: 'ζ', eta: 'η',
  theta: 'θ', vartheta: 'ϑ', iota: 'ι', kappa: 'κ', lambda: 'λ', mu: 'μ', nu: 'ν', xi: 'ξ', pi: 'π',
  rho: 'ρ', sigma: 'σ', tau: 'τ', upsilon: 'υ', phi: 'φ', varphi: 'φ', chi: 'χ', psi: 'ψ', omega: 'ω',
  Gamma: 'Γ', Delta: 'Δ', Theta: 'Θ', Lambda: 'Λ', Xi: 'Ξ', Pi: 'Π', Sigma: 'Σ', Upsilon: 'Υ',
  Phi: 'Φ', Psi: 'Ψ', Omega: 'Ω',
  // Toán tử
  cdot: '·', times: '×', div: '÷', pm: '±', mp: '∓', ast: '∗', star: '⋆', circ: '∘', bullet: '•',
  leq: '≤', le: '≤', geq: '≥', ge: '≥', neq: '≠', ne: '≠', approx: '≈', equiv: '≡', sim: '∼', simeq: '≃',
  cong: '≅', propto: '∝', ll: '≪', gg: '≫',
  infty: '∞', partial: '∂', nabla: '∇', prime: '′', degree: '°',
  // Mũi tên
  to: '→', rightarrow: '→', leftarrow: '←', leftrightarrow: '↔', Rightarrow: '⇒', Leftarrow: '⇐',
  Leftrightarrow: '⇔', iff: '⇔', implies: '⇒', mapsto: '↦', uparrow: '↑', downarrow: '↓',
  // Tập hợp & logic
  in: '∈', notin: '∉', ni: '∋', subset: '⊂', supset: '⊃', subseteq: '⊆', supseteq: '⊇', cup: '∪', cap: '∩',
  emptyset: '∅', varnothing: '∅', setminus: '∖', forall: '∀', exists: '∃', neg: '¬', lnot: '¬',
  land: '∧', wedge: '∧', lor: '∨', vee: '∨',
  // Hình học
  angle: '∠', perp: '⊥', parallel: '∥', triangle: '△', widehat: '', hat: '',
  // Dấu chấm
  ldots: '…', dots: '…', cdots: '⋯', vdots: '⋮', ddots: '⋱',
  // Khác
  hbar: 'ℏ', ell: 'ℓ', Re: 'ℜ', Im: 'ℑ', aleph: 'ℵ', therefore: '∴', because: '∵',
  lfloor: '⌊', rfloor: '⌋', lceil: '⌈', rceil: '⌉', langle: '⟨', rangle: '⟩',
  '%': '%', '&': '&', '#': '#', '_': '_', '$': '$', '{': '{', '}': '}', '|': '‖',
};

const SPACES = new Set([',', ';', ':', '!', ' ', 'quad', 'qquad', 'enspace', 'thinspace', 'space']);

const FUNCS = new Set([
  'sin', 'cos', 'tan', 'cot', 'sec', 'csc', 'arcsin', 'arccos', 'arctan', 'sinh', 'cosh', 'tanh', 'coth',
  'log', 'ln', 'lg', 'exp', 'min', 'max', 'det', 'gcd', 'lim', 'sup', 'inf', 'deg', 'dim', 'ker', 'arg', 'cosec',
]);

const BLACKBOARD: Record<string, string> = { R: 'ℝ', N: 'ℕ', Z: 'ℤ', Q: 'ℚ', C: 'ℂ', P: 'ℙ', H: 'ℍ' };

const COMBINING: Record<string, string> = {
  overline: '\u0305', bar: '\u0305', vec: '\u20D7', overrightarrow: '\u20D7', hat: '\u0302', widehat: '\u0302',
  tilde: '\u0303', widetilde: '\u0303', dot: '\u0307', ddot: '\u0308', underline: '\u0332',
};

type Tok = { t: 'cmd' | 'char' | 'open' | 'close' | 'sup' | 'sub'; v: string };

const tokenize = (src: string): Tok[] => {
  const out: Tok[] = [];
  let i = 0;
  while (i < src.length) {
    const c = src[i];
    if (c === '\\') {
      const m = /^\\([A-Za-z]+)/.exec(src.slice(i));
      if (m) {
        out.push({ t: 'cmd', v: m[1] });
        i += m[0].length;
      } else if (i + 1 < src.length) {
        out.push({ t: 'cmd', v: src[i + 1] });
        i += 2;
      } else i++;
    } else if (c === '{') { out.push({ t: 'open', v: c }); i++; }
    else if (c === '}') { out.push({ t: 'close', v: c }); i++; }
    else if (c === '^') { out.push({ t: 'sup', v: c }); i++; }
    else if (c === '_') { out.push({ t: 'sub', v: c }); i++; }
    else if (/\s/.test(c)) { i++; }
    else { out.push({ t: 'char', v: c }); i++; }
  }
  return out;
};

// Một "nguyên tử": hoặc chữ thuần (sẽ được gộp), hoặc một component đã dựng sẵn
type Atom = { kind: 'text'; text: string } | { kind: 'comp'; comp: MathComponent };

const mergeAtoms = (atoms: Atom[]): MathComponent[] => {
  const out: MathComponent[] = [];
  let buf = '';
  const flush = () => { if (buf) { out.push(new MathRun(buf)); buf = ''; } };
  for (const a of atoms) {
    if (a.kind === 'text') buf += a.text;
    else { flush(); out.push(a.comp); }
  }
  flush();
  return out;
};

class Parser {
  private p = 0;
  constructor(private toks: Tok[]) {}

  private peek(): Tok | undefined { return this.toks[this.p]; }
  private next(): Tok | undefined { return this.toks[this.p++]; }
  get done() { return this.p >= this.toks.length; }

  /** Đọc dãy atom cho tới khi gặp `}` hoặc \right hoặc \end hoặc hết. */
  parseSeq(): Atom[] {
    const atoms: Atom[] = [];
    while (!this.done) {
      const t = this.peek()!;
      if (t.t === 'close') break;
      if (t.t === 'cmd' && (t.v === 'right' || t.v === 'end')) break;
      const a = this.parseWithScripts();
      atoms.push(...a);
    }
    return atoms;
  }

  /** Đọc một atom cùng các chỉ số ^ _ theo sau. */
  private parseWithScripts(): Atom[] {
    const t = this.peek()!;
    // \sum, \int, \prod: lấy chỉ số rồi lấy toán hạng kế tiếp
    if (t.t === 'cmd' && (t.v === 'sum' || t.v === 'int' || t.v === 'iint' || t.v === 'oint' || t.v === 'prod')) {
      this.next();
      const { sub, sup } = this.readScripts();
      const operand = this.p < this.toks.length && this.peek()!.t !== 'close' ? this.parseWithScripts() : [];
      const children = mergeAtomsNonEmpty(operand);
      const opts = { children, subScript: sub, superScript: sup };
      if (t.v === 'sum' || t.v === 'prod') {
        if (t.v === 'prod') {
          // docx-js không có Π riêng: dùng MathSum nhưng thay ký tự bằng text
          return [...scriptWrap([{ kind: 'text', text: '∏' }], sub, sup), ...operand];
        }
        return [{ kind: 'comp', comp: new MathSum(opts) }];
      }
      return [{ kind: 'comp', comp: new MathIntegral(opts) }];
    }

    let base = this.parseAtom();
    const { sub, sup } = this.readScripts();
    if (sub || sup) base = scriptWrap(base, sub, sup);
    return base;
  }

  private readScripts(): { sub?: MathComponent[]; sup?: MathComponent[] } {
    let sub: MathComponent[] | undefined;
    let sup: MathComponent[] | undefined;
    for (let k = 0; k < 2; k++) {
      const t = this.peek();
      if (t && t.t === 'sup' && !sup) { this.next(); sup = mergeAtomsNonEmpty(this.parseArg()); }
      else if (t && t.t === 'sub' && !sub) { this.next(); sub = mergeAtomsNonEmpty(this.parseArg()); }
      else break;
    }
    return { sub, sup };
  }

  /** Đọc một đối số: {...} hoặc một ký hiệu đơn. */
  private parseArg(): Atom[] {
    const t = this.peek();
    if (!t) return [];
    if (t.t === 'open') {
      this.next();
      const inner = this.parseSeq();
      if (this.peek()?.t === 'close') this.next();
      return inner;
    }
    if (t.t === 'cmd' || t.t === 'char') return this.parseAtom();
    this.next();
    return [];
  }

  private rawGroup(): string {
    // đọc nội dung thô của {...} (cho \text{})
    const t = this.peek();
    if (!t || t.t !== 'open') { const x = this.next(); return x ? x.v : ''; }
    this.next();
    let depth = 1;
    let s = '';
    while (!this.done && depth > 0) {
      const x = this.next()!;
      if (x.t === 'open') { depth++; s += '{'; }
      else if (x.t === 'close') { depth--; if (depth > 0) s += '}'; }
      else if (x.t === 'cmd') s += SYMBOLS[x.v] ?? (SPACES.has(x.v) ? ' ' : x.v);
      else s += x.v;
    }
    return s;
  }

  private parseAtom(): Atom[] {
    const t = this.next();
    if (!t) return [];
    switch (t.t) {
      case 'char':
        return [{ kind: 'text', text: t.v }];
      case 'open': {
        const inner = this.parseSeq();
        if (this.peek()?.t === 'close') this.next();
        return inner;
      }
      case 'close':
      case 'sup':
      case 'sub':
        return [];
      case 'cmd':
        return this.parseCommand(t.v);
    }
  }

  private parseCommand(name: string): Atom[] {
    if (name === 'frac' || name === 'dfrac' || name === 'tfrac' || name === 'cfrac') {
      const num = mergeAtomsNonEmpty(this.parseArg());
      const den = mergeAtomsNonEmpty(this.parseArg());
      return [{ kind: 'comp', comp: new MathFraction({ numerator: num, denominator: den }) }];
    }
    if (name === 'binom') {
      const n = mergeAtomsNonEmpty(this.parseArg());
      const k = mergeAtomsNonEmpty(this.parseArg());
      return [{ kind: 'comp', comp: new MathRoundBrackets({ children: [new MathFraction({ numerator: n, denominator: k })] }) }];
    }
    if (name === 'sqrt') {
      let degree: MathComponent[] | undefined;
      const t = this.peek();
      if (t && t.t === 'char' && t.v === '[') {
        this.next();
        const inner: Atom[] = [];
        while (!this.done && !(this.peek()!.t === 'char' && this.peek()!.v === ']')) inner.push(...this.parseWithScripts());
        this.next();
        degree = mergeAtomsNonEmpty(inner);
      }
      const body = mergeAtomsNonEmpty(this.parseArg());
      return [{ kind: 'comp', comp: new MathRadical({ children: body, degree }) }];
    }
    if (name === 'left') {
      const open = this.readDelimiter();
      const inner = mergeAtoms(this.parseSeq());
      let close = '';
      if (this.peek()?.t === 'cmd' && this.peek()!.v === 'right') { this.next(); close = this.readDelimiter(); }
      return [wrapBrackets(open, close, inner.length ? inner : [new MathRun('')])];
    }
    if (name === 'begin') {
      const env = this.rawGroup();
      const rows: Atom[][] = [[]];
      while (!this.done) {
        const t = this.peek()!;
        if (t.t === 'cmd' && t.v === 'end') { this.next(); this.rawGroup(); break; }
        if (t.t === 'cmd' && t.v === '\\') { this.next(); rows.push([]); continue; }
        if (t.t === 'char' && t.v === '&') { this.next(); rows[rows.length - 1].push({ kind: 'text', text: ' ' }); continue; }
        if (t.t === 'close') { this.next(); continue; }
        rows[rows.length - 1].push(...this.parseWithScripts());
      }
      // Dạng gần đúng: các dòng nối bằng "; " (docx-js chưa có ma trận)
      const flat: Atom[] = [];
      rows.filter(r => r.length).forEach((r, i) => {
        if (i > 0) flat.push({ kind: 'text', text: '; ' });
        flat.push(...r);
      });
      const inner = mergeAtoms(flat);
      if (env === 'cases') return [{ kind: 'comp', comp: new MathCurlyBrackets({ children: inner.length ? inner : [new MathRun('')] }) }];
      if (env === 'pmatrix') return [{ kind: 'comp', comp: new MathRoundBrackets({ children: inner }) }];
      if (env === 'bmatrix') return [{ kind: 'comp', comp: new MathSquareBrackets({ children: inner }) }];
      return inner.map(c => ({ kind: 'comp', comp: c }) as Atom);
    }
    if (name === 'text' || name === 'mathrm' || name === 'textbf' || name === 'mathbf' || name === 'mathit' || name === 'operatorname' || name === 'textit' || name === 'mbox') {
      const s = this.rawGroup();
      return s ? [{ kind: 'text', text: s }] : [];
    }
    if (name === 'mathbb') {
      const s = this.rawGroup();
      return [{ kind: 'text', text: s.split('').map(ch => BLACKBOARD[ch] ?? ch).join('') }];
    }
    if (name in COMBINING) {
      const arg = this.parseArg();
      const text = arg.map(a => (a.kind === 'text' ? a.text : '')).join('');
      if (!text) return arg;
      if (name === 'overline' || name === 'underline' || name === 'widehat' || name === 'widetilde' || name === 'bar') {
        return [{ kind: 'text', text: text.split('').map(ch => ch + COMBINING[name]).join('') }];
      }
      return [{ kind: 'text', text: text.slice(0, -1) + text.slice(-1) + COMBINING[name] }];
    }
    if (FUNCS.has(name)) {
      let fname: MathComponent[] = [new MathRun(name === 'cosec' ? 'cosec' : name)];
      const { sub, sup } = this.readScripts();
      if (sub || sup) fname = mergeAtoms(scriptWrap([{ kind: 'text', text: name }], sub, sup));
      // Toán hạng: (…) hoặc atom kế tiếp
      let operand: Atom[] = [];
      const nx = this.peek();
      if (nx && nx.t === 'char' && nx.v === '(') {
        this.next();
        let depth = 1;
        const inner: Atom[] = [];
        while (!this.done && depth > 0) {
          const t = this.peek()!;
          if (t.t === 'char' && t.v === '(') depth++;
          if (t.t === 'char' && t.v === ')') { depth--; if (depth === 0) { this.next(); break; } }
          if (t.t === 'close') break;
          inner.push(...this.parseWithScripts());
        }
        operand = [{ kind: 'comp', comp: new MathRoundBrackets({ children: mergeAtomsNonEmpty(inner) }) }];
      } else if (nx && nx.t !== 'close' && !(nx.t === 'cmd' && (nx.v === 'right' || nx.v === 'end'))) {
        operand = this.parseWithScripts();
      }
      if (!operand.length) return mergeAtoms(scriptWrap([{ kind: 'text', text: name }], sub, sup)).map(c => ({ kind: 'comp', comp: c }) as Atom);
      return [{ kind: 'comp', comp: new MathFunction({ name: fname, children: mergeAtomsNonEmpty(operand) }) }];
    }
    if (name in SYMBOLS) return SYMBOLS[name] ? [{ kind: 'text', text: SYMBOLS[name] }] : [];
    if (SPACES.has(name)) return [{ kind: 'text', text: ' ' }];
    if (name === '\\') return [{ kind: 'text', text: '; ' }];
    if (name === 'limits' || name === 'nolimits' || name === 'displaystyle' || name === 'textstyle' || name === 'big' || name === 'Big' || name === 'bigg') return [];
    // Lệnh lạ: giữ lại tên cho người đọc nhận ra
    return [{ kind: 'text', text: name }];
  }

  private readDelimiter(): string {
    const t = this.next();
    if (!t) return '';
    if (t.t === 'char') return t.v === '.' ? '' : t.v;
    if (t.t === 'cmd') {
      if (t.v === '{' || t.v === '}') return t.v;
      if (t.v === 'langle' || t.v === 'rangle') return t.v;
      if (t.v === '|') return '‖';
      return SYMBOLS[t.v] ?? '';
    }
    if (t.t === 'open') return '{';
    if (t.t === 'close') return '}';
    return '';
  }
}

const mergeAtomsNonEmpty = (atoms: Atom[]): MathComponent[] => {
  const r = mergeAtoms(atoms);
  return r.length ? r : [new MathRun('')];
};

const wrapBrackets = (open: string, close: string, inner: MathComponent[]): Atom => {
  if (open === '(' && (close === ')' || close === '')) return { kind: 'comp', comp: new MathRoundBrackets({ children: inner }) };
  if (open === '[' && (close === ']' || close === '')) return { kind: 'comp', comp: new MathSquareBrackets({ children: inner }) };
  if (open === '{') return { kind: 'comp', comp: new MathCurlyBrackets({ children: inner }) };
  if (open === '⟨' || open === 'langle') return { kind: 'comp', comp: new MathAngledBrackets({ children: inner }) };
  // |x|, ‖x‖, ⌊x⌋ ...: dùng ký tự bao quanh
  const pad = (s: string) => (s ? [new MathRun(s)] : []);
  return { kind: 'comp', comp: new MathRoundBrackets({ children: [...pad(open), ...inner, ...pad(close)] }) } as Atom;
};

/** Gắn chỉ số cho atom CUỐI (hoặc cả nhóm nếu là component). */
const scriptWrap = (base: Atom[], sub?: MathComponent[], sup?: MathComponent[]): Atom[] => {
  if (!sub && !sup) return base;
  const head = base.slice(0, -1);
  let last = base[base.length - 1];
  let baseComps: MathComponent[];
  if (!last) {
    baseComps = [new MathRun('')];
  } else if (last.kind === 'text') {
    // Chỉ gắn chỉ số cho ký tự cuối của chuỗi chữ
    const chars = Array.from(last.text);
    const lastChar = chars.pop() ?? '';
    if (chars.length) head.push({ kind: 'text', text: chars.join('') });
    baseComps = [new MathRun(lastChar)];
  } else {
    baseComps = [last.comp];
  }
  let comp: MathComponent;
  if (sub && sup) comp = new MathSubSuperScript({ children: baseComps, subScript: sub, superScript: sup });
  else if (sup) comp = new MathSuperScript({ children: baseComps, superScript: sup });
  else comp = new MathSubScript({ children: baseComps, subScript: sub! });
  return [...head, { kind: 'comp', comp }];
};

/** Chuyển LaTeX → các thành phần công thức. Ném lỗi nếu không phân tích được. */
export const latexToMath = (latex: string): MathComponent[] => {
  const parser = new Parser(tokenize(latex));
  const atoms: Atom[] = [];
  let guard = 0;
  while (!parser.done && guard++ < 10000) {
    atoms.push(...parser.parseSeq());
    // Dấu } thừa: bỏ qua để không lặp vô hạn
    if (!parser.done) (parser as any).next();
  }
  const out = mergeAtoms(atoms);
  return out.length ? out : [new MathRun(latex)];
};

/** Văn bản thuần xấp xỉ của một công thức LaTeX (dùng để ước lượng độ rộng). */
export const latexToPlain = (latex: string): string =>
  latex
    .replace(/\\(?:d|t|c)?frac\{([^{}]*)\}\{([^{}]*)\}/g, '($1)/($2)')
    .replace(/\\sqrt(?:\[[^\]]*\])?\{([^{}]*)\}/g, '√($1)')
    .replace(/\\([A-Za-z]+)/g, (_, n) => SYMBOLS[n] ?? n)
    .replace(/[{}^_\\]/g, '');
