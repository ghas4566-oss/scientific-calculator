/* Scientific Calculator Engine — safe recursive-descent parser & evaluator */
(function (global) {
  'use strict';

  const CONSTANTS = [
    { id: 1, sym: 'mp',   name: 'Proton mass',     value: 1.67262192369e-27 },
    { id: 2, sym: 'mn',   name: 'Neutron mass',    value: 1.67492749804e-27 },
    { id: 3, sym: 'me',   name: 'Electron mass',   value: 9.1093837015e-31 },
    { id: 4, sym: 'h',    name: 'Planck const',    value: 6.62607015e-34 },
    { id: 5, sym: 'G',    name: 'Gravitation',     value: 6.67430e-11 },
    { id: 6, sym: 'c',    name: 'Speed of light',  value: 299792458 },
    { id: 7, sym: 'e0',   name: 'Permittivity',    value: 8.8541878128e-12 },
    { id: 8, sym: 'u0',   name: 'Permeability',    value: 1.25663706212e-6 },
    { id: 9, sym: 'NA',   name: 'Avogadro num',    value: 6.02214076e23 },
    { id: 10, sym: 'k',   name: 'Boltzmann',       value: 1.380649e-23 },
    { id: 11, sym: 'R',   name: 'Molar gas',       value: 8.314462618 },
    { id: 12, sym: 'g',   name: 'Std gravity',     value: 9.80665 },
    { id: 13, sym: 'qe',  name: 'Elem charge',     value: 1.602176634e-19 },
    { id: 14, sym: 'F',   name: 'Faraday const',   value: 96485.33212 },
    { id: 15, sym: 'atm', name: 'Std atmosphere',  value: 101325 },
  ];

  const CONVERSIONS = [
    { id: 1, label: 'in→cm',  fn: x => x * 2.54 },
    { id: 2, label: 'cm→in',  fn: x => x / 2.54 },
    { id: 3, label: 'ft→m',   fn: x => x * 0.3048 },
    { id: 4, label: 'm→ft',   fn: x => x / 0.3048 },
    { id: 5, label: 'mi→km',  fn: x => x * 1.609344 },
    { id: 6, label: 'km→mi',  fn: x => x / 1.609344 },
    { id: 7, label: 'lb→kg',  fn: x => x * 0.45359237 },
    { id: 8, label: 'kg→lb',  fn: x => x / 0.45359237 },
    { id: 9, label: '°F→°C',  fn: x => (x - 32) * (5 / 9) },
    { id: 10, label: '°C→°F', fn: x => x * (9 / 5) + 32 },
    { id: 11, label: 'gal→L', fn: x => x * 3.785411784 },
    { id: 12, label: 'L→gal', fn: x => x / 3.785411784 },
    { id: 13, label: 'cal→J', fn: x => x * 4.184 },
    { id: 14, label: 'J→cal', fn: x => x / 4.184 },
    { id: 15, label: 'hp→kW', fn: x => x * 0.745699872 },
    { id: 16, label: 'kW→hp', fn: x => x / 0.745699872 },
  ];

  // Clean floating point noise to ~12 significant digits
  function cleanNumber(n) {
    if (!Number.isFinite(n)) return n;
    if (n === 0) return 0;
    const abs = Math.abs(n);
    if (abs < 1e-13) return 0;
    const rounded = Number(n.toPrecision(12));
    if (Math.abs(rounded - Math.round(rounded)) < 1e-12 && Math.abs(rounded) < 1e14) {
      return Math.round(rounded);
    }
    return rounded;
  }

  function toRad(val, angleMode) {
    if (angleMode === 'DEG') return (val * Math.PI) / 180;
    if (angleMode === 'GRAD') return (val * Math.PI) / 200;
    return val;
  }

  function fromRad(rad, angleMode) {
    if (angleMode === 'DEG') return (rad * 180) / Math.PI;
    if (angleMode === 'GRAD') return (rad * 200) / Math.PI;
    return rad;
  }

  function gamma(z) {
    // Lanczos approximation for non-integer factorial
    if (z < 0.5) {
      return Math.PI / (Math.sin(Math.PI * z) * gamma(1 - z));
    }
    z -= 1;
    const g = 7;
    const p = [
      0.99999999999980993,
      676.5203681218851,
      -1259.1392167224028,
      771.32342877765313,
      -176.61502916214059,
      12.507343278686905,
      -0.13857109526572012,
      9.9843695780195716e-6,
      1.5056327351493116e-7,
    ];
    let x = p[0];
    for (let i = 1; i < g + 2; i++) {
      x += p[i] / (z + i);
    }
    const t = z + g + 0.5;
    return Math.sqrt(2 * Math.PI) * Math.pow(t, z + 0.5) * Math.exp(-t) * x;
  }

  function factorial(n) {
    if (!Number.isFinite(n)) throw new CalcError('Math ERROR');
    if (n < 0 && Math.abs(n - Math.round(n)) < 1e-12) throw new CalcError('Math ERROR');
    if (n > 170) throw new CalcError('Math ERROR');
    if (Math.abs(n - Math.round(n)) < 1e-12) {
      const k = Math.round(n);
      let res = 1;
      for (let i = 2; i <= k; i++) res *= i;
      return res;
    }
    return gamma(n + 1);
  }

  function nPr(n, r) {
    if (n < 0 || r < 0 || !Number.isInteger(cleanNumber(n)) || !Number.isInteger(cleanNumber(r))) {
      throw new CalcError('Math ERROR');
    }
    n = Math.round(n);
    r = Math.round(r);
    if (r > n) throw new CalcError('Math ERROR');
    let res = 1;
    for (let i = 0; i < r; i++) res *= (n - i);
    if (!Number.isFinite(res)) throw new CalcError('Math ERROR');
    return res;
  }

  function nCr(n, r) {
    if (n < 0 || r < 0 || !Number.isInteger(cleanNumber(n)) || !Number.isInteger(cleanNumber(r))) {
      throw new CalcError('Math ERROR');
    }
    n = Math.round(n);
    r = Math.round(r);
    if (r > n) throw new CalcError('Math ERROR');
    if (r > n - r) r = n - r;
    let res = 1;
    for (let i = 1; i <= r; i++) {
      res = (res * (n - r + i)) / i;
    }
    if (!Number.isFinite(res)) throw new CalcError('Math ERROR');
    return Math.round(res);
  }

  function gcd(a, b) {
    a = Math.abs(Math.round(a));
    b = Math.abs(Math.round(b));
    if (!Number.isFinite(a) || !Number.isFinite(b)) throw new CalcError('Math ERROR');
    while (b !== 0) {
      const t = b;
      b = a % b;
      a = t;
    }
    return a;
  }

  class CalcError extends Error {
    constructor(message) {
      super(message);
      this.name = 'CalcError';
    }
  }

  // Known functions sorted longest-first for greedy matching
  const FUNC_NAMES = [
    'd/dx(', 'asinh(', 'acosh(', 'atanh(', 'sinh(', 'cosh(', 'tanh(',
    'sin⁻¹(', 'cos⁻¹(', 'tan⁻¹(', 'asin(', 'acos(', 'atan(',
    'sin(', 'cos(', 'tan(', 'log(', 'ln(', 'Abs(', 'Rnd(',
    'Pol(', 'Rec(', 'gcd(', '∫(', '∛(', '√(', '10^(', 'e^(',
  ];

  // Auto-close missing parentheses at the end (like Casio S-V.P.A.M.)
  function autoCloseParens(expr) {
    let depth = 0;
    for (let i = 0; i < expr.length; i++) {
      if (expr[i] === '(') depth++;
      else if (expr[i] === ')') depth = Math.max(0, depth - 1);
    }
    return depth > 0 ? expr + ')'.repeat(depth) : expr;
  }

  // Normalize user display tokens into parser tokens
  function tokenize(raw) {
    const tokens = [];
    let s = raw.replace(/\s+/g, '');
    s = s.replace(/−/g, '-').replace(/×/g, '*').replace(/÷/g, '/');
    let i = 0;

    while (i < s.length) {
      const ch = s[i];

      // Scientific E marker (from EXP key: rendered as 'E' or '×10^')
      if (ch === '𝐄' || (ch === 'E' && i + 1 < s.length && /[0-9+-]/.test(s[i + 1]))) {
        // Wait: E could also be variable E! Handled explicitly via '×10^' or 'ᴇ'
      }

      // Numbers (including decimals and optional 'ᴇ' exponent)
      if ((ch >= '0' && ch <= '9') || ch === '.') {
        let start = i;
        let hasDot = false;
        while (i < s.length && ((s[i] >= '0' && s[i] <= '9') || (s[i] === '.' && !hasDot))) {
          if (s[i] === '.') hasDot = true;
          i++;
        }
        // Check for calculator EXP symbol 'ᴇ'
        if (i < s.length && s[i] === 'ᴇ') {
          i++;
          if (i < s.length && (s[i] === '+' || s[i] === '-' || s[i] === '–')) {
            i++;
          }
          const expStart = i;
          while (i < s.length && s[i] >= '0' && s[i] <= '9') i++;
          if (i === expStart) throw new CalcError('Syntax ERROR');
          const numStr = s.slice(start, i).replace('ᴇ', 'e').replace('–', '-');
          tokens.push({ type: 'num', value: Number(numStr) });
        } else {
          const numStr = s.slice(start, i);
          if (numStr === '.') throw new CalcError('Syntax ERROR');
          tokens.push({ type: 'num', value: Number(numStr) });
        }
        continue;
      }

      // Ran#
      if (s.startsWith('Ran#', i)) {
        tokens.push({ type: 'num', value: cleanNumber(Math.floor(Math.random() * 1000) / 1000) });
        i += 4;
        continue;
      }

      // Ans
      if (s.startsWith('Ans', i)) {
        tokens.push({ type: 'var', name: 'Ans' });
        i += 3;
        continue;
      }

      // mod operator
      if (s.startsWith('mod', i)) {
        tokens.push({ type: 'op', value: 'mod' });
        i += 3;
        continue;
      }

      // Named functions ending in '('
      let matchedFunc = null;
      for (const fn of FUNC_NAMES) {
        if (s.startsWith(fn, i)) {
          matchedFunc = fn;
          break;
        }
      }
      if (matchedFunc) {
        tokens.push({ type: 'func', name: matchedFunc.slice(0, -1) });
        tokens.push({ type: 'lparen' });
        i += matchedFunc.length;
        continue;
      }

      // Special x-th root symbol
      if (s.startsWith('ˣ√', i)) {
        tokens.push({ type: 'op', value: 'xroot' });
        i += 2;
        continue;
      }

      // Permutation / Combination
      if (s.startsWith('nPr', i) || ch === '𝐏') {
        tokens.push({ type: 'op', value: 'nPr' });
        i += s.startsWith('nPr', i) ? 3 : 1;
        continue;
      }
      if (s.startsWith('nCr', i) || ch === '𝐂') {
        tokens.push({ type: 'op', value: 'nCr' });
        i += s.startsWith('nCr', i) ? 3 : 1;
        continue;
      }

      // Fraction bar '⌟'
      if (ch === '⌟') {
        tokens.push({ type: 'op', value: 'frac' });
        i++;
        continue;
      }

      // DMS marker '°'
      if (ch === '°') {
        tokens.push({ type: 'postfix', value: '°' });
        i++;
        continue;
      }

      // DRG unit suffixes
      if (ch === 'ʳ' || ch === 'ᵍ') {
        tokens.push({ type: 'postfix', value: ch });
        i++;
        continue;
      }

      // Postfix superscripts
      if (ch === '²') { tokens.push({ type: 'postfix', value: '^2' }); i++; continue; }
      if (ch === '³') { tokens.push({ type: 'postfix', value: '^3' }); i++; continue; }
      if (s.startsWith('⁻¹', i)) { tokens.push({ type: 'postfix', value: '^-1' }); i += 2; continue; }
      if (ch === '!') { tokens.push({ type: 'postfix', value: '!' }); i++; continue; }
      if (ch === '%') { tokens.push({ type: 'postfix', value: '%' }); i++; continue; }

      // Constants
      if (ch === 'π') { tokens.push({ type: 'const', name: 'pi' }); i++; continue; }
      if (ch === 'e') { tokens.push({ type: 'const', name: 'e' }); i++; continue; }

      // Variables A-F, X, Y, M
      if ('ABCDEFXYM'.includes(ch)) {
        tokens.push({ type: 'var', name: ch });
        i++;
        continue;
      }

      // Unary minus key symbol '–'
      if (ch === '–') {
        tokens.push({ type: 'op', value: 'neg' });
        i++;
        continue;
      }

      // Standard operators
      if (ch === '+' || ch === '-' || ch === '*' || ch === '/' || ch === '^') {
        tokens.push({ type: 'op', value: ch });
        i++;
        continue;
      }
      if (ch === '(') { tokens.push({ type: 'lparen' }); i++; continue; }
      if (ch === ')') { tokens.push({ type: 'rparen' }); i++; continue; }
      if (ch === ',') { tokens.push({ type: 'comma' }); i++; continue; }
      if (ch === '=') { tokens.push({ type: 'eq' }); i++; continue; }

      // Standalone √ / ∛ (without paren)
      if (ch === '√' || ch === '∛') {
        tokens.push({ type: 'prefix', name: ch });
        i++;
        continue;
      }

      throw new CalcError('Syntax ERROR');
    }

    return insertImplicitMul(tokens);
  }

  function endsValue(tok) {
    return (
      tok.type === 'num' ||
      tok.type === 'var' ||
      tok.type === 'const' ||
      tok.type === 'rparen' ||
      tok.type === 'postfix'
    );
  }

  function startsValue(tok) {
    return (
      tok.type === 'num' ||
      tok.type === 'var' ||
      tok.type === 'const' ||
      tok.type === 'lparen' ||
      tok.type === 'func' ||
      tok.type === 'prefix'
    );
  }

  function insertImplicitMul(tokens) {
    const out = [];
    for (let i = 0; i < tokens.length; i++) {
      const curr = tokens[i];
      if (out.length > 0) {
        const prev = out[out.length - 1];
        // Handle DMS sequence: 30°15°30 -> don't insert mul right after ° before a number
        if (prev.type === 'postfix' && prev.value === '°' && curr.type === 'num') {
          out.push(curr);
          continue;
        }
        if (endsValue(prev) && startsValue(curr)) {
          out.push({ type: 'op', value: '*', implicit: true });
        }
      }
      out.push(curr);
    }
    return out;
  }

  // Raw-argument splitter for special calculus functions ∫(expr, a, b) and d/dx(expr, x0)
  function splitTopLevelArgs(str) {
    const args = [];
    let depth = 0;
    let start = 0;
    for (let i = 0; i < str.length; i++) {
      if (str[i] === '(') depth++;
      else if (str[i] === ')') depth--;
      else if (str[i] === ',' && depth === 0) {
        args.push(str.slice(start, i));
        start = i + 1;
      }
    }
    args.push(str.slice(start));
    return args;
  }

  // Replace raw ∫(...) and d/dx(...) blocks by evaluating them first with placeholders
  function preprocessCalculus(rawExpr, ctx) {
    let expr = rawExpr;
    const targets = [
      { marker: '∫(', fn: 'int' },
      { marker: 'd/dx(', fn: 'deriv' },
    ];

    for (let guard = 0; guard < 10; guard++) {
      let foundIdx = -1;
      let foundTarget = null;
      for (const t of targets) {
        const idx = expr.indexOf(t.marker);
        if (idx !== -1 && (foundIdx === -1 || idx < foundIdx)) {
          foundIdx = idx;
          foundTarget = t;
        }
      }
      if (foundIdx === -1) break;

      const startArgs = foundIdx + foundTarget.marker.length;
      let depth = 1;
      let i = startArgs;
      while (i < expr.length && depth > 0) {
        if (expr[i] === '(') depth++;
        else if (expr[i] === ')') depth--;
        i++;
      }
      const endPos = depth === 0 ? i : expr.length;
      const inner = depth === 0 ? expr.slice(startArgs, i - 1) : expr.slice(startArgs);
      const args = splitTopLevelArgs(inner);

      let result;
      if (foundTarget.fn === 'int') {
        if (args.length !== 3) throw new CalcError('Syntax ERROR');
        const bodyExpr = args[0];
        const a = evaluate(args[1], ctx).value;
        const b = evaluate(args[2], ctx).value;
        result = numericIntegrate(bodyExpr, a, b, ctx);
      } else {
        if (args.length !== 2) throw new CalcError('Syntax ERROR');
        const bodyExpr = args[0];
        const x0 = evaluate(args[1], ctx).value;
        result = numericDerivative(bodyExpr, x0, ctx);
      }

      if (!Number.isFinite(result)) throw new CalcError('Math ERROR');
      // Wrap negative numbers safely
      const rep = result < 0 ? `(–${Math.abs(result).toString().replace(/[eE]/g, 'ᴇ')})` : result.toString().replace(/[eE]/g, 'ᴇ');
      expr = expr.slice(0, foundIdx) + rep + expr.slice(endPos);
    }

    return expr;
  }

  function numericIntegrate(bodyExpr, a, b, ctx) {
    if (!Number.isFinite(a) || !Number.isFinite(b)) throw new CalcError('Math ERROR');
    if (a === b) return 0;
    const f = x => {
      const subCtx = { ...ctx, vars: { ...ctx.vars, X: x } };
      return evaluate(bodyExpr, subCtx).value;
    };
    const N = 200;
    const h = (b - a) / N;
    let sum = f(a) + f(b);
    for (let i = 1; i < N; i++) {
      const val = f(a + i * h);
      if (!Number.isFinite(val)) throw new CalcError('Math ERROR');
      sum += (i % 2 === 0 ? 2 : 4) * val;
    }
    return cleanNumber((h / 3) * sum);
  }

  function numericDerivative(bodyExpr, x0, ctx) {
    if (!Number.isFinite(x0)) throw new CalcError('Math ERROR');
    const f = x => {
      const subCtx = { ...ctx, vars: { ...ctx.vars, X: x } };
      return evaluate(bodyExpr, subCtx).value;
    };
    const h = Math.max(1e-6, Math.abs(x0) * 1e-6);
    const val = (-f(x0 + 2 * h) + 8 * f(x0 + h) - 8 * f(x0 - h) + f(x0 - 2 * h)) / (12 * h);
    if (!Number.isFinite(val)) throw new CalcError('Math ERROR');
    return cleanNumber(val);
  }

  function solveEquation(rawExpr, ctx, initialGuess = 0) {
    const parts = rawExpr.split('=');
    const expr = parts.length === 2 ? `(${parts[0]})-(${parts[1]})` : rawExpr;
    const f = x => {
      const subCtx = { ...ctx, vars: { ...ctx.vars, X: x } };
      return evaluate(expr, subCtx).value;
    };

    const tryNewton = start => {
      let x = start;
      for (let i = 0; i < 80; i++) {
        let fx;
        try { fx = f(x); } catch { return null; }
        if (!Number.isFinite(fx)) return null;
        if (Math.abs(fx) < 1e-11) return cleanNumber(x);
        const h = Math.max(1e-7, Math.abs(x) * 1e-7);
        let dfx;
        try { dfx = (f(x + h) - f(x - h)) / (2 * h); } catch { return null; }
        if (!Number.isFinite(dfx) || Math.abs(dfx) < 1e-14) return null;
        const next = x - fx / dfx;
        if (!Number.isFinite(next)) return null;
        if (Math.abs(next - x) < 1e-12 * Math.max(1, Math.abs(next))) {
          if (Math.abs(f(next)) < 1e-6) return cleanNumber(next);
          return null;
        }
        x = next;
      }
      return null;
    };

    const guesses = [initialGuess, 0, 1, -1, 2, -2, 5, -5, 10, -10, 0.5, -0.5];
    for (const g of guesses) {
      const root = tryNewton(g);
      if (root !== null) return root;
    }
    throw new CalcError("Can't Solve");
  }

  function evaluate(rawExpr, ctx) {
    const angleMode = (ctx && ctx.angleMode) || 'DEG';
    const vars = (ctx && ctx.vars) || {};
    const ans = ctx && typeof ctx.ans === 'number' ? ctx.ans : 0;
    const fixDigits = ctx && ctx.fixDigits;

    if (!rawExpr || !rawExpr.trim()) {
      return { value: 0, meta: null };
    }

    const preprocessed = preprocessCalculus(autoCloseParens(rawExpr), { angleMode, vars, ans, fixDigits });
    const tokens = tokenize(preprocessed);
    if (tokens.length === 0) return { value: 0, meta: null };

    let pos = 0;
    let extraMeta = null;

    const peek = () => tokens[pos];
    const consume = () => tokens[pos++];

    function parseExpr() {
      let left = parseTerm();
      while (peek() && peek().type === 'op' && (peek().value === '+' || peek().value === '-')) {
        const op = consume().value;
        const right = parseTerm();
        left = op === '+' ? left + right : left - right;
      }
      return left;
    }

    function parseTerm() {
      let left = parseComb();
      while (
        peek() &&
        peek().type === 'op' &&
        (peek().value === '*' || peek().value === '/' || peek().value === 'mod')
      ) {
        const opTok = consume();
        const right = parseComb();
        if (opTok.value === '*') left = left * right;
        else if (opTok.value === '/') {
          if (right === 0) throw new CalcError('Math ERROR');
          left = left / right;
        } else if (opTok.value === 'mod') {
          if (right === 0) throw new CalcError('Math ERROR');
          left = ((left % right) + right) % right;
        }
      }
      return left;
    }

    function parseComb() {
      let left = parseUnary();
      while (peek() && peek().type === 'op' && (peek().value === 'nPr' || peek().value === 'nCr')) {
        const op = consume().value;
        const right = parseUnary();
        left = op === 'nPr' ? nPr(left, right) : nCr(left, right);
      }
      return left;
    }

    function parseUnary() {
      if (peek() && peek().type === 'op' && (peek().value === '-' || peek().value === '+' || peek().value === 'neg')) {
        const op = consume().value;
        const val = parseUnary();
        return op === '+' ? val : -val;
      }
      if (peek() && peek().type === 'prefix') {
        const pref = consume().name;
        const val = parseUnary();
        if (pref === '√') {
          if (val < 0) throw new CalcError('Math ERROR');
          return Math.sqrt(val);
        }
        if (pref === '∛') return Math.cbrt(val);
      }
      return parsePower();
    }

    function parsePower() {
      let base = parsePostfix();
      if (peek() && peek().type === 'op' && (peek().value === '^' || peek().value === 'xroot')) {
        const op = consume().value;
        const exp = parseUnary();
        if (op === '^') {
          const res = Math.pow(base, exp);
          if (!Number.isFinite(res)) throw new CalcError('Math ERROR');
          base = res;
        } else {
          // base ˣ√ exp -> exp^(1/base)
          if (base === 0) throw new CalcError('Math ERROR');
          if (exp < 0 && Math.abs(base % 2) === 1 && Number.isInteger(base)) {
            base = -Math.pow(-exp, 1 / base);
          } else {
            const res = Math.pow(exp, 1 / base);
            if (!Number.isFinite(res)) throw new CalcError('Math ERROR');
            base = res;
          }
        }
      }
      return base;
    }

    function parsePostfix() {
      let val = parsePrimary();
      while (peek()) {
        const t = peek();
        // Fraction operator: a⌟b or a⌟b⌟c
        if (t.type === 'op' && t.value === 'frac') {
          consume();
          const b = parsePrimary();
          if (peek() && peek().type === 'op' && peek().value === 'frac') {
            consume();
            const c = parsePrimary();
            if (c === 0) throw new CalcError('Math ERROR');
            const sign = val < 0 ? -1 : 1;
            val = sign * (Math.abs(val) + b / c);
          } else {
            if (b === 0) throw new CalcError('Math ERROR');
            val = val / b;
          }
          continue;
        }

        if (t.type === 'postfix') {
          consume();
          if (t.value === '^2') val = val * val;
          else if (t.value === '^3') val = val * val * val;
          else if (t.value === '^-1') {
            if (val === 0) throw new CalcError('Math ERROR');
            val = 1 / val;
          } else if (t.value === '!') val = factorial(val);
          else if (t.value === '%') val = val / 100;
          else if (t.value === '°') {
            // DMS: D°M°S
            let deg = val;
            let sign = deg < 0 ? -1 : 1;
            deg = Math.abs(deg);
            if (peek() && peek().type === 'num') {
              const min = consume().value;
              deg += min / 60;
              if (peek() && peek().type === 'postfix' && peek().value === '°') consume();
              if (peek() && peek().type === 'num') {
                const sec = consume().value;
                deg += sec / 3600;
                if (peek() && peek().type === 'postfix' && peek().value === '°') consume();
              }
            }
            val = sign * deg;
          } else if (t.value === 'ʳ') {
            val = fromRad(val, angleMode);
          } else if (t.value === 'ᵍ') {
            val = fromRad((val * Math.PI) / 200, angleMode);
          }
          continue;
        }
        break;
      }
      return val;
    }

    function parsePrimary() {
      const t = peek();
      if (!t) throw new CalcError('Syntax ERROR');

      if (t.type === 'num') {
        consume();
        return t.value;
      }

      if (t.type === 'const') {
        consume();
        return t.name === 'pi' ? Math.PI : Math.E;
      }

      if (t.type === 'var') {
        consume();
        if (t.name === 'Ans') return ans;
        return typeof vars[t.name] === 'number' ? vars[t.name] : 0;
      }

      if (t.type === 'lparen') {
        consume();
        const val = parseExpr();
        if (!peek() || peek().type !== 'rparen') throw new CalcError('Syntax ERROR');
        consume();
        return val;
      }

      if (t.type === 'func') {
        const fn = consume().name;
        consume(); // '('
        const args = [];
        if (peek() && peek().type !== 'rparen') {
          args.push(parseExpr());
          while (peek() && peek().type === 'comma') {
            consume();
            args.push(parseExpr());
          }
        }
        if (!peek() || peek().type !== 'rparen') throw new CalcError('Syntax ERROR');
        consume();
        return applyFunc(fn, args);
      }

      throw new CalcError('Syntax ERROR');
    }

    function applyFunc(fn, args) {
      const single = () => {
        if (args.length !== 1) throw new CalcError('Syntax ERROR');
        return args[0];
      };

      switch (fn) {
        case 'sin': return cleanTrig(Math.sin(toRad(single(), angleMode)));
        case 'cos': return cleanTrig(Math.cos(toRad(single(), angleMode)));
        case 'tan': {
          const x = single();
          const c = Math.cos(toRad(x, angleMode));
          if (Math.abs(c) < 1e-14) throw new CalcError('Math ERROR');
          return cleanTrig(Math.sin(toRad(x, angleMode)) / c);
        }
        case 'asin':
        case 'sin⁻¹': {
          const x = single();
          if (x < -1 || x > 1) throw new CalcError('Math ERROR');
          return fromRad(Math.asin(x), angleMode);
        }
        case 'acos':
        case 'cos⁻¹': {
          const x = single();
          if (x < -1 || x > 1) throw new CalcError('Math ERROR');
          return fromRad(Math.acos(x), angleMode);
        }
        case 'atan':
        case 'tan⁻¹':
          return fromRad(Math.atan(single()), angleMode);
        case 'sinh': return Math.sinh(single());
        case 'cosh': return Math.cosh(single());
        case 'tanh': return Math.tanh(single());
        case 'asinh': return Math.asinh(single());
        case 'acosh': {
          const x = single();
          if (x < 1) throw new CalcError('Math ERROR');
          return Math.acosh(x);
        }
        case 'atanh': {
          const x = single();
          if (x <= -1 || x >= 1) throw new CalcError('Math ERROR');
          return Math.atanh(x);
        }
        case 'log': {
          const x = single();
          if (x <= 0) throw new CalcError('Math ERROR');
          return Math.log10(x);
        }
        case 'ln': {
          const x = single();
          if (x <= 0) throw new CalcError('Math ERROR');
          return Math.log(x);
        }
        case '10^': return Math.pow(10, single());
        case 'e^': return Math.exp(single());
        case '√': {
          const x = single();
          if (x < 0) throw new CalcError('Math ERROR');
          return Math.sqrt(x);
        }
        case '∛': return Math.cbrt(single());
        case 'Abs': return Math.abs(single());
        case 'Rnd': {
          const x = single();
          const d = typeof fixDigits === 'number' ? fixDigits : 3;
          return Number(x.toFixed(d));
        }
        case 'gcd': {
          if (args.length !== 2) throw new CalcError('Syntax ERROR');
          return gcd(args[0], args[1]);
        }
        case 'Pol': {
          if (args.length !== 2) throw new CalcError('Syntax ERROR');
          const r = cleanNumber(Math.hypot(args[0], args[1]));
          const th = cleanNumber(fromRad(Math.atan2(args[1], args[0]), angleMode));
          extraMeta = { type: 'pol', r, theta: th };
          return r;
        }
        case 'Rec': {
          if (args.length !== 2) throw new CalcError('Syntax ERROR');
          const x = cleanNumber(args[0] * Math.cos(toRad(args[1], angleMode)));
          const y = cleanNumber(args[0] * Math.sin(toRad(args[1], angleMode)));
          extraMeta = { type: 'rec', x, y };
          return x;
        }
        default:
          throw new CalcError('Syntax ERROR');
      }
    }

    function cleanTrig(v) {
      if (Math.abs(v) < 1e-13) return 0;
      return v;
    }

    const result = parseExpr();
    if (pos < tokens.length) throw new CalcError('Syntax ERROR');
    if (!Number.isFinite(result)) throw new CalcError('Math ERROR');

    return { value: cleanNumber(result), meta: extraMeta };
  }

  // Exact-ish rational approximation using continued fractions
  function toFraction(x, maxDen = 9999) {
    if (!Number.isFinite(x)) return null;
    const sign = x < 0 ? -1 : 1;
    const abs = Math.abs(x);
    if (abs > 1e8 || (abs > 0 && abs < 1 / maxDen)) return null;

    let h1 = 1, h2 = 0, k1 = 0, k2 = 1;
    let b = abs;
    for (let i = 0; i < 32; i++) {
      const a = Math.floor(b);
      let aux = h1; h1 = a * h1 + h2; h2 = aux;
      aux = k1; k1 = a * k1 + k2; k2 = aux;
      if (k1 > maxDen) {
        h1 = h2; k1 = k2;
        break;
      }
      if (Math.abs(abs - h1 / k1) < abs * 1e-10 + 1e-12) break;
      const frac = b - a;
      if (frac < 1e-12) break;
      b = 1 / frac;
    }

    if (k1 <= 1 || Math.abs(abs - h1 / k1) > 1e-9) return null;
    const num = sign * h1;
    const den = k1;
    const whole = Math.trunc(Math.abs(num) / den);
    const rem = Math.abs(num) % den;
    return { num, den, whole: sign * whole, rem, sign };
  }

  function formatDMS(deg) {
    const sign = deg < 0 ? '-' : '';
    let abs = Math.abs(deg);
    let d = Math.floor(abs);
    let mFull = (abs - d) * 60;
    let m = Math.floor(mFull);
    let s = Math.round(((mFull - m) * 60) * 100) / 100;
    if (s >= 60) { s = 0; m++; }
    if (m >= 60) { m = 0; d++; }
    const sStr = Number.isInteger(s) ? String(s) : s.toFixed(2).replace(/0+$/, '').replace(/\.$/, '');
    return `${sign}${d}°${m}′${sStr}″`;
  }

  function formatENG(val, shift = 0) {
    if (!Number.isFinite(val)) return { text: 'Error', exp: '' };
    if (val === 0) return { text: '0', exp: '×10⁰' };
    const sign = val < 0 ? '-' : '';
    const abs = Math.abs(val);
    let exp = Math.floor(Math.log10(abs));
    let engExp = Math.floor(exp / 3) * 3 + shift * 3;
    let mant = abs / Math.pow(10, engExp);
    mant = Number(mant.toPrecision(10));
    const sup = toSuperscript(engExp);
    return { text: `${sign}${mant}`, exp: `×10${sup}`, plain: `${sign}${mant}×10^${engExp}` };
  }

  function toSuperscript(n) {
    const map = { '-': '⁻', '0': '⁰', '1': '¹', '2': '²', '3': '³', '4': '⁴', '5': '⁵', '6': '⁶', '7': '⁷', '8': '⁸', '9': '⁹' };
    return String(n).split('').map(c => map[c] || c).join('');
  }

  function formatDisplay(val, opts = {}) {
    if (!Number.isFinite(val)) return { sign: '', text: 'Math ERROR', exp: '' };
    const fixDigits = opts.fixDigits;
    const sciDigits = opts.sciDigits;

    if (typeof sciDigits === 'number') {
      const s = val.toExponential(Math.max(0, sciDigits - 1));
      const [m, e] = s.split('e');
      const eNum = parseInt(e, 10);
      return {
        sign: m.startsWith('-') ? '−' : '',
        text: m.replace(/^-/, ''),
        exp: `×10${toSuperscript(eNum)}`,
      };
    }

    if (typeof fixDigits === 'number' && Math.abs(val) < 1e10) {
      const s = val.toFixed(fixDigits);
      return {
        sign: s.startsWith('-') ? '−' : '',
        text: s.replace(/^-/, ''),
        exp: '',
      };
    }

    const abs = Math.abs(val);
    if (abs === 0) return { sign: '', text: '0', exp: '' };

    if (abs >= 1e10 || (abs > 0 && abs < 1e-9)) {
      const s = val.toExponential(9);
      let [m, e] = s.split('e');
      m = m.replace(/\.?0+$/, '');
      const eNum = parseInt(e, 10);
      return {
        sign: m.startsWith('-') ? '−' : '',
        text: m.replace(/^-/, ''),
        exp: `×10${toSuperscript(eNum)}`,
      };
    }

    const cleaned = Number(val.toPrecision(10));
    let str = String(cleaned);
    if (str.includes('e')) {
      let [m, e] = str.split('e');
      m = m.replace(/\.?0+$/, '');
      const eNum = parseInt(e, 10);
      return {
        sign: m.startsWith('-') ? '−' : '',
        text: m.replace(/^-/, ''),
        exp: `×10${toSuperscript(eNum)}`,
      };
    }
    return {
      sign: str.startsWith('-') ? '−' : '',
      text: str.replace(/^-/, ''),
      exp: '',
    };
  }

  // Base-N evaluator (32-bit signed integer)
  const RADIX = { DEC: 10, HEX: 16, BIN: 2, OCT: 8 };

  function evalBaseN(rawExpr, baseName) {
    const radix = RADIX[baseName] || 10;
    const s = rawExpr.replace(/\s+/g, '').replace(/−/g, '-').replace(/×/g, '*').replace(/÷/g, '/');
    if (!s) return 0;

    // Tokenize numbers in current radix + operators + bitwise words
    const tokens = [];
    let i = 0;
    while (i < s.length) {
      let matched = false;
      for (const word of ['AND', 'OR', 'XOR', 'XNOR', 'NOT']) {
        if (s.startsWith(word, i)) {
          tokens.push({ type: 'bw', value: word });
          i += word.length;
          matched = true;
          break;
        }
      }
      if (matched) continue;

      const ch = s[i];
      if ('+-*/()–'.includes(ch)) {
        tokens.push({ type: 'op', value: ch === '–' ? '-' : ch });
        i++;
        continue;
      }

      let start = i;
      while (i < s.length && /[0-9A-Fa-f]/.test(s[i]) && !s.startsWith('AND', i)) i++;
      if (i === start) throw new CalcError('Syntax ERROR');
      const chunk = s.slice(start, i).toUpperCase();
      // Validate digits against current radix
      for (const d of chunk) {
        if (parseInt(d, 16) >= radix) throw new CalcError('Syntax ERROR');
      }
      tokens.push({ type: 'num', value: parseInt(chunk, radix) | 0 });
    }

    let pos = 0;
    const peek = () => tokens[pos];
    const next = () => tokens[pos++];

    function parseXor() {
      let v = parseOr();
      while (peek() && peek().type === 'bw' && (peek().value === 'XOR' || peek().value === 'XNOR')) {
        const op = next().value;
        const r = parseOr();
        v = op === 'XOR' ? (v ^ r) : ~(v ^ r);
      }
      return v | 0;
    }

    function parseOr() {
      let v = parseAnd();
      while (peek() && peek().type === 'bw' && peek().value === 'OR') {
        next();
        v = (v | parseAnd()) | 0;
      }
      return v;
    }

    function parseAnd() {
      let v = parseAdd();
      while (peek() && peek().type === 'bw' && peek().value === 'AND') {
        next();
        v = (v & parseAdd()) | 0;
      }
      return v;
    }

    function parseAdd() {
      let v = parseMul();
      while (peek() && peek().type === 'op' && (peek().value === '+' || peek().value === '-')) {
        const op = next().value;
        const r = parseMul();
        v = op === '+' ? ((v + r) | 0) : ((v - r) | 0);
      }
      return v;
    }

    function parseMul() {
      let v = parseUnary();
      while (peek() && peek().type === 'op' && (peek().value === '*' || peek().value === '/')) {
        const op = next().value;
        const r = parseUnary();
        if (op === '/') {
          if (r === 0) throw new CalcError('Math ERROR');
          v = Math.trunc(v / r) | 0;
        } else {
          v = Math.imul(v, r);
        }
      }
      return v;
    }

    function parseUnary() {
      if (peek() && peek().type === 'bw' && peek().value === 'NOT') {
        next();
        return ~parseUnary();
      }
      if (peek() && peek().type === 'op' && (peek().value === '-' || peek().value === '+')) {
        const op = next().value;
        const v = parseUnary();
        return op === '-' ? (-v | 0) : (v | 0);
      }
      const t = peek();
      if (!t) throw new CalcError('Syntax ERROR');
      if (t.type === 'num') { next(); return t.value | 0; }
      if (t.type === 'op' && t.value === '(') {
        next();
        const v = parseXor();
        if (peek() && peek().value === ')') next();
        return v;
      }
      throw new CalcError('Syntax ERROR');
    }

    const res = parseXor();
    if (pos < tokens.length) throw new CalcError('Syntax ERROR');
    return res | 0;
  }

  function formatBaseN(val, baseName) {
    const n = val | 0;
    if (baseName === 'DEC') return String(n);
    const u = n >>> 0;
    if (baseName === 'HEX') return u.toString(16).toUpperCase();
    if (baseName === 'OCT') return u.toString(8);
    if (baseName === 'BIN') {
      const b = u.toString(2);
      // Group nicely or keep compact for LCD
      return b.length > 16 ? b.slice(-16) : b;
    }
    return String(n);
  }

  global.CalcEngine = {
    CONSTANTS,
    CONVERSIONS,
    CalcError,
    evaluate,
    solveEquation,
    evalBaseN,
    formatBaseN,
    toFraction,
    formatDMS,
    formatENG,
    formatDisplay,
    cleanNumber,
    toSuperscript,
  };
})(window);
