/* Scientific Calculator UI Controller */
(function () {
  'use strict';

  const E = window.CalcEngine;
  const STORAGE_KEY = 'sci_calc_state_v1';
  const VAR_NAMES = ['A', 'B', 'C', 'D', 'E', 'F', 'X', 'Y', 'M'];

  // ---------- Audio feedback (optional tactile click) ----------
  let audioCtx = null;
  function playClick(isPrimary = true) {
    if (!state.soundOn) return;
    try {
      if (!audioCtx) audioCtx = new (window.AudioContext || window.webkitAudioContext)();
      const osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(isPrimary ? 520 : 680, audioCtx.currentTime);
      osc.frequency.exponentialRampToValueAtTime(180, audioCtx.currentTime + 0.025);
      gain.gain.setValueAtTime(0.06, audioCtx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + 0.03);
      osc.connect(gain);
      gain.connect(audioCtx.destination);
      osc.start();
      osc.stop(audioCtx.currentTime + 0.035);
    } catch { /* ignore */ }
  }

  // ---------- Default State ----------
  function defaultVars() {
    return { A: 0, B: 0, C: 0, D: 0, E: 0, F: 0, X: 0, Y: 0, M: 0 };
  }

  const state = {
    poweredOn: true,
    expr: '',
    cursor: 0,
    insertMode: false,

    // Modifiers
    shift: false,
    alpha: false,
    hyp: false,
    sto: false,
    rcl: false,

    // Modes
    calcMode: 'COMP', // 'COMP' | 'BASE'
    baseName: 'DEC',  // 'DEC' | 'HEX' | 'BIN' | 'OCT'
    angleMode: 'DEG', // 'DEG' | 'RAD' | 'GRAD'
    fixDigits: null,  // 0..9 | null
    sciDigits: null,  // 1..10 | null

    // Last evaluation & display toggles
    ans: 0,
    lastValue: 0,
    lastResultText: '0',
    lastSign: '',
    lastExp: '',
    hasResult: false,
    isError: false,
    displayFormat: 'STD', // 'STD' | 'FRAC_MIX' | 'FRAC_IMP' | 'DMS' | 'ENG'
    engShift: 0,
    resultMeta: null,

    // LCD overlay menu: null | { type, page, index, promptVar }
    menu: null,

    // Persistent data
    vars: defaultVars(),
    history: [],
    histIdx: -1,
    soundOn: false,
  };

  function loadState() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return;
      const saved = JSON.parse(raw);
      if (saved.vars) state.vars = { ...defaultVars(), ...saved.vars };
      if (Array.isArray(saved.history)) state.history = saved.history.slice(0, 60);
      if (['DEG', 'RAD', 'GRAD'].includes(saved.angleMode)) state.angleMode = saved.angleMode;
      if (typeof saved.ans === 'number' && Number.isFinite(saved.ans)) state.ans = saved.ans;
      if (typeof saved.soundOn === 'boolean') state.soundOn = saved.soundOn;
    } catch { /* ignore */ }
  }

  function saveState() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({
        vars: state.vars,
        history: state.history.slice(0, 60),
        angleMode: state.angleMode,
        ans: state.ans,
        soundOn: state.soundOn,
      }));
    } catch { /* ignore */ }
  }

  // ---------- DOM Refs ----------
  const el = {
    lcd: document.getElementById('lcd'),
    indS: document.getElementById('ind-s'),
    indA: document.getElementById('ind-a'),
    indM: document.getElementById('ind-m'),
    indSto: document.getElementById('ind-sto'),
    indRcl: document.getElementById('ind-rcl'),
    indStat: document.getElementById('ind-stat'),
    indHyp: document.getElementById('ind-hyp'),
    indAngle: document.getElementById('ind-angle'),
    indFix: document.getElementById('ind-fix'),
    indSci: document.getElementById('ind-sci'),
    indBase: document.getElementById('ind-base'),
    indMath: document.getElementById('ind-math'),
    indUp: document.getElementById('ind-up'),
    indDown: document.getElementById('ind-down'),
    expr: document.getElementById('lcd-expr'),
    exprWrap: document.getElementById('lcd-expr-wrap'),
    sign: document.getElementById('lcd-sign'),
    result: document.getElementById('lcd-result'),
    expBadge: document.getElementById('lcd-exp-badge'),
    btnShift: document.querySelector('[data-action="shift"]'),
    btnAlpha: document.querySelector('[data-action="alpha"]'),
    btnSound: document.getElementById('btn-sound'),
    btnCopy: document.getElementById('btn-copy'),
    btnClearHist: document.getElementById('btn-clear-history'),
    btnClearVars: document.getElementById('btn-clear-vars'),
    historyList: document.getElementById('history-list'),
    varsGrid: document.getElementById('vars-grid'),
    toast: document.getElementById('toast'),
  };

  let toastTimer = null;
  function showToast(msg) {
    el.toast.textContent = msg;
    el.toast.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.toast.classList.remove('show'), 2000);
  }

  // ---------- LCD Rendering ----------
  function render() {
    el.lcd.classList.toggle('powered-off', !state.poweredOn);

    // Status indicators
    el.indS.classList.toggle('on', state.shift);
    el.indA.classList.toggle('on', state.alpha);
    el.indM.classList.toggle('on', Math.abs(state.vars.M || 0) > 0);
    el.indSto.classList.toggle('on', state.sto);
    el.indRcl.classList.toggle('on', state.rcl);
    el.indHyp.classList.toggle('on', state.hyp);
    el.indFix.classList.toggle('on', typeof state.fixDigits === 'number');
    el.indSci.classList.toggle('on', typeof state.sciDigits === 'number');
    el.indAngle.textContent = state.angleMode === 'DEG' ? 'D' : state.angleMode === 'RAD' ? 'R' : 'G';
    el.indAngle.style.visibility = state.calcMode === 'BASE' ? 'hidden' : 'visible';
    el.indBase.textContent = state.calcMode === 'BASE' ? state.baseName : '';
    el.indMath.textContent = state.calcMode === 'BASE' ? 'BASE-N' : '';

    el.indUp.classList.toggle('on', state.history.length > 0 && state.histIdx > 0);
    el.indDown.classList.toggle('on', state.history.length > 0 && state.histIdx < state.history.length - 1);

    el.btnShift.classList.toggle('active-shift', state.shift);
    el.btnAlpha.classList.toggle('active-alpha', state.alpha);
    el.btnSound.textContent = state.soundOn ? '🔊' : '🔇';

    if (!state.poweredOn) return;

    // Menu mode overrides LCD expression line
    if (state.menu) {
      renderMenuLCD();
      return;
    }

    // Expression line with cursor
    el.expr.classList.remove('menu-mode');
    const before = escapeHtml(state.expr.slice(0, state.cursor));
    const after = escapeHtml(state.expr.slice(state.cursor));
    const cursorCls = state.insertMode ? 'cursor insert' : 'cursor';
    if (state.hasResult && !state.isError) {
      el.expr.innerHTML = before + after;
    } else {
      el.expr.innerHTML = `${before}<span class="${cursorCls}"></span>${after}`;
    }

    // Scroll cursor into view if expression is long
    requestAnimationFrame(() => {
      const c = el.expr.querySelector('.cursor');
      if (c) {
        const cLeft = c.offsetLeft;
        const viewW = el.exprWrap.clientWidth;
        if (cLeft > el.exprWrap.scrollLeft + viewW - 12) {
          el.exprWrap.scrollLeft = cLeft - viewW + 18;
        } else if (cLeft < el.exprWrap.scrollLeft + 8) {
          el.exprWrap.scrollLeft = Math.max(0, cLeft - 12);
        }
      } else {
        el.exprWrap.scrollLeft = el.exprWrap.scrollWidth;
      }
    });

    // Result line
    el.sign.textContent = state.lastSign;
    el.result.textContent = state.lastResultText;
    el.expBadge.textContent = state.lastExp;

    el.result.classList.remove('small-text', 'tiny-text');
    const len = (state.lastSign + state.lastResultText + state.lastExp).length;
    if (len > 15) el.result.classList.add('tiny-text');
    else if (len > 11) el.result.classList.add('small-text');
  }

  function renderMenuLCD() {
    el.expr.classList.add('menu-mode');
    const m = state.menu;
    el.sign.textContent = '';
    el.expBadge.textContent = '';
    el.result.classList.remove('small-text', 'tiny-text');

    if (m.type === 'MODE') {
      if (m.page === 0) {
        el.expr.textContent = '1:COMP    2:BASE-N';
        el.result.textContent = '';
      } else if (m.page === 1) {
        el.expr.textContent = '1:Deg  2:Rad  3:Gra';
        el.result.textContent = '';
      } else if (m.page === 2) {
        el.expr.textContent = '1:Fix  2:Sci  3:Norm';
        el.result.textContent = '';
      }
    } else if (m.type === 'FIX_NUM') {
      el.expr.textContent = 'Fix 0~9?';
      el.result.textContent = '';
    } else if (m.type === 'SCI_NUM') {
      el.expr.textContent = 'Sci 1~9?';
      el.result.textContent = '';
    } else if (m.type === 'CLR') {
      el.expr.textContent = '1:Mcl  2:Mod  3:All';
      el.result.textContent = '';
    } else if (m.type === 'CONST') {
      const c = E.CONSTANTS[m.index];
      el.expr.textContent = `▲▼ CONST ${c.id}/${E.CONSTANTS.length}: ${c.name}`;
      el.result.classList.add('small-text');
      el.result.textContent = `${c.sym} = ${c.value.toPrecision(6)}`;
    } else if (m.type === 'CONV') {
      const c = E.CONVERSIONS[m.index];
      el.expr.textContent = `▲▼ CONV ${c.id}/${E.CONVERSIONS.length} (= apply)`;
      el.result.classList.add('small-text');
      el.result.textContent = c.label;
    } else if (m.type === 'LOGIC') {
      el.expr.textContent = '1:AND 2:OR 3:XOR 4:NOT';
      el.result.textContent = '';
    } else if (m.type === 'CALC_PROMPT') {
      el.expr.textContent = `${m.varName}? (now: ${m.buffer || state.vars[m.varName] || 0})`;
      el.result.classList.add('small-text');
      el.result.textContent = m.buffer || '0';
    }
  }

  function escapeHtml(str) {
    return str
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');
  }

  // ---------- Editing Helpers ----------
  function clearModifiers() {
    state.shift = false;
    state.alpha = false;
    state.sto = false;
    state.rcl = false;
  }

  function prepareForInput(isOperatorContinuation = false) {
    if (state.isError) {
      state.expr = '';
      state.cursor = 0;
      state.isError = false;
      state.hasResult = false;
      state.lastResultText = '0';
      state.lastSign = '';
      state.lastExp = '';
      return;
    }
    if (state.hasResult) {
      if (isOperatorContinuation) {
        if (state.calcMode === 'BASE') {
          state.expr = E.formatBaseN(state.lastValue, state.baseName);
        } else {
          state.expr = 'Ans';
        }
        state.cursor = state.expr.length;
      } else {
        state.expr = '';
        state.cursor = 0;
      }
      state.hasResult = false;
      state.displayFormat = 'STD';
      state.engShift = 0;
      state.resultMeta = null;
    }
  }

  function insertText(text, isOp = false) {
    prepareForInput(isOp);
    if (state.insertMode && state.cursor < state.expr.length && text.length === 1) {
      state.expr = state.expr.slice(0, state.cursor) + text + state.expr.slice(state.cursor + 1);
    } else {
      state.expr = state.expr.slice(0, state.cursor) + text + state.expr.slice(state.cursor);
    }
    state.cursor += text.length;
    state.hyp = false;
  }

  function backspace() {
    if (state.isError || state.hasResult) {
      state.isError = false;
      state.hasResult = false;
      if (state.expr.length === 0) return;
    }
    if (state.cursor === 0) return;

    // Delete multi-char tokens cleanly
    const multiTokens = [
      'd/dx(', 'asinh(', 'acosh(', 'atanh(', 'sinh(', 'cosh(', 'tanh(',
      'sin⁻¹(', 'cos⁻¹(', 'tan⁻¹(', 'sin(', 'cos(', 'tan(',
      'log(', 'ln(', 'Abs(', 'Rnd(', 'Pol(', 'Rec(', 'gcd(',
      '10^(', 'e^(', '∛(', '√(', '∫(', 'Ran#', 'Ans', 'mod',
      'nPr', 'nCr', 'XNOR', 'XOR', 'AND', 'NOT', 'OR', '⁻¹', 'ˣ√',
    ];
    const before = state.expr.slice(0, state.cursor);
    let delLen = 1;
    for (const tok of multiTokens) {
      if (before.endsWith(tok)) {
        delLen = tok.length;
        break;
      }
    }
    state.expr = state.expr.slice(0, state.cursor - delLen) + state.expr.slice(state.cursor);
    state.cursor -= delLen;
  }

  function allClear() {
    state.expr = '';
    state.cursor = 0;
    state.hasResult = false;
    state.isError = false;
    state.lastResultText = '0';
    state.lastSign = '';
    state.lastExp = '';
    state.displayFormat = 'STD';
    state.engShift = 0;
    state.resultMeta = null;
    state.menu = null;
    state.histIdx = -1;
    state.hyp = false;
    clearModifiers();
  }

  // ---------- Result Formatting ----------
  function showNumericResult(val, meta = null) {
    state.lastValue = val;
    state.ans = val;
    state.hasResult = true;
    state.isError = false;
    state.displayFormat = 'STD';
    state.engShift = 0;
    state.resultMeta = meta;

    if (meta && meta.type === 'pol') {
      state.lastSign = '';
      state.lastResultText = `r=${shortNum(meta.r)} θ=${shortNum(meta.theta)}`;
      state.lastExp = '';
    } else if (meta && meta.type === 'rec') {
      state.lastSign = '';
      state.lastResultText = `X=${shortNum(meta.x)} Y=${shortNum(meta.y)}`;
      state.lastExp = '';
    } else {
      const f = E.formatDisplay(val, { fixDigits: state.fixDigits, sciDigits: state.sciDigits });
      state.lastSign = f.sign;
      state.lastResultText = f.text;
      state.lastExp = f.exp;
    }
  }

  function shortNum(n) {
    return Number(n.toPrecision(6)).toString();
  }

  function pushHistory(exprStr, resDisplay) {
    if (!exprStr.trim()) return;
    const item = { expr: exprStr, result: resDisplay, value: state.lastValue, ts: Date.now() };
    state.history.unshift(item);
    if (state.history.length > 60) state.history.pop();
    state.histIdx = 0;
    saveState();
    renderHistory();
  }

  // ---------- Evaluation ----------
  function performEquals() {
    if (!state.expr.trim()) return;

    if (state.calcMode === 'BASE') {
      try {
        const res = E.evalBaseN(state.expr, state.baseName);
        state.lastValue = res;
        state.ans = res;
        state.hasResult = true;
        state.isError = false;
        state.lastSign = '';
        state.lastResultText = E.formatBaseN(res, state.baseName);
        state.lastExp = '';
        pushHistory(`[${state.baseName}] ${state.expr}`, state.lastResultText);
      } catch (err) {
        showError(err.message || 'Syntax ERROR');
      }
      return;
    }

    // If expression contains '=' outside solver, run solver automatically
    if (state.expr.includes('=')) {
      performSolve();
      return;
    }

    try {
      const { value, meta } = E.evaluate(state.expr, {
        angleMode: state.angleMode,
        vars: state.vars,
        ans: state.ans,
        fixDigits: state.fixDigits,
      });
      showNumericResult(value, meta);
      if (meta && meta.type === 'pol') {
        state.vars.X = meta.r;
        state.vars.Y = meta.theta;
        renderVars();
      } else if (meta && meta.type === 'rec') {
        state.vars.X = meta.x;
        state.vars.Y = meta.y;
        renderVars();
      }
      const disp = state.lastSign + state.lastResultText + state.lastExp;
      pushHistory(state.expr, disp);
      saveState();
    } catch (err) {
      showError(err.message || 'Syntax ERROR');
    }
  }

  function performSolve() {
    try {
      const root = E.solveEquation(state.expr, {
        angleMode: state.angleMode,
        vars: state.vars,
        ans: state.ans,
        fixDigits: state.fixDigits,
      }, state.vars.X || 0);
      state.vars.X = root;
      renderVars();
      state.lastValue = root;
      state.ans = root;
      state.hasResult = true;
      state.isError = false;
      state.lastSign = '';
      state.lastResultText = `X = ${shortNum(root)}`;
      state.lastExp = '';
      pushHistory(`SOLVE: ${state.expr}`, `X = ${shortNum(root)}`);
      saveState();
    } catch (err) {
      showError(err.message || "Can't Solve");
    }
  }

  function showError(msg) {
    state.isError = true;
    state.hasResult = false;
    state.lastSign = '';
    state.lastResultText = msg;
    state.lastExp = '';
  }

  function getActiveValue() {
    if (state.hasResult && !state.isError) return state.lastValue;
    if (state.expr.trim()) {
      try {
        return E.evaluate(state.expr, {
          angleMode: state.angleMode,
          vars: state.vars,
          ans: state.ans,
          fixDigits: state.fixDigits,
        }).value;
      } catch {
        return null;
      }
    }
    return state.ans;
  }

  // ---------- Memory & Variables ----------
  function handleVarKey(varName) {
    if (state.sto) {
      const val = getActiveValue();
      if (val === null) { showError('Syntax ERROR'); clearModifiers(); return; }
      state.vars[varName] = val;
      state.lastValue = val;
      state.ans = val;
      state.hasResult = true;
      state.isError = false;
      const f = E.formatDisplay(val, { fixDigits: state.fixDigits, sciDigits: state.sciDigits });
      state.lastSign = f.sign;
      state.lastResultText = `${varName}→ ${f.text}`;
      state.lastExp = f.exp;
      clearModifiers();
      renderVars();
      saveState();
      showToast(`تم التخزين في ${varName}`);
      return;
    }

    if (state.rcl) {
      const val = state.vars[varName] || 0;
      state.lastValue = val;
      state.ans = val;
      state.hasResult = true;
      state.isError = false;
      const f = E.formatDisplay(val, { fixDigits: state.fixDigits, sciDigits: state.sciDigits });
      state.lastSign = f.sign;
      state.lastResultText = f.text;
      state.lastExp = f.exp;
      state.expr = `${varName}`;
      state.cursor = 1;
      clearModifiers();
      return;
    }

    insertText(varName);
    clearModifiers();
  }

  // ---------- Display Toggle Actions (Fraction / DMS / ENG) ----------
  function toggleFraction(forceImproper = false) {
    if (!state.hasResult || state.isError || state.calcMode === 'BASE') {
      insertText('⌟');
      return;
    }
    const frac = E.toFraction(state.lastValue);
    if (!frac) {
      showToast('لا يمكن تمثيله ككسر بسيط');
      return;
    }
    if (forceImproper) {
      if (state.displayFormat === 'FRAC_IMP') {
        state.displayFormat = 'FRAC_MIX';
      } else {
        state.displayFormat = 'FRAC_IMP';
      }
    } else if (state.displayFormat === 'STD') {
      state.displayFormat = 'FRAC_MIX';
    } else {
      state.displayFormat = 'STD';
    }

    if (state.displayFormat === 'STD') {
      const f = E.formatDisplay(state.lastValue, { fixDigits: state.fixDigits, sciDigits: state.sciDigits });
      state.lastSign = f.sign;
      state.lastResultText = f.text;
      state.lastExp = f.exp;
    } else if (state.displayFormat === 'FRAC_IMP' || frac.whole === 0) {
      state.lastSign = '';
      state.lastResultText = `${frac.num}⌟${frac.den}`;
      state.lastExp = '';
    } else {
      state.lastSign = '';
      state.lastResultText = `${frac.whole}⌟${frac.rem}⌟${frac.den}`;
      state.lastExp = '';
    }
  }

  function toggleDMS() {
    if (!state.hasResult || state.isError || state.calcMode === 'BASE') {
      insertText('°');
      return;
    }
    if (state.displayFormat === 'DMS') {
      state.displayFormat = 'STD';
      const f = E.formatDisplay(state.lastValue, { fixDigits: state.fixDigits, sciDigits: state.sciDigits });
      state.lastSign = f.sign;
      state.lastResultText = f.text;
      state.lastExp = f.exp;
    } else {
      state.displayFormat = 'DMS';
      state.lastSign = '';
      state.lastResultText = E.formatDMS(state.lastValue);
      state.lastExp = '';
    }
  }

  function shiftENG(dir) {
    if (state.isError || state.calcMode === 'BASE') return;
    const val = getActiveValue();
    if (val === null) return;
    if (state.displayFormat !== 'ENG') {
      state.displayFormat = 'ENG';
      state.engShift = 0;
    } else {
      state.engShift += dir;
    }
    const eng = E.formatENG(val, state.engShift);
    state.hasResult = true;
    state.lastSign = '';
    state.lastResultText = eng.text;
    state.lastExp = eng.exp;
  }

  function switchBase(newBase) {
    if (state.calcMode !== 'BASE') return false;
    const curVal = getActiveBaseValue();
    state.baseName = newBase;
    if (curVal !== null) {
      state.lastValue = curVal;
      state.lastResultText = E.formatBaseN(curVal, newBase);
      state.lastSign = '';
      state.lastExp = '';
      state.hasResult = true;
      state.expr = state.lastResultText;
      state.cursor = state.expr.length;
    }
    clearModifiers();
    return true;
  }

  function getActiveBaseValue() {
    if (state.hasResult && !state.isError) return state.lastValue | 0;
    if (!state.expr.trim()) return 0;
    try {
      return E.evalBaseN(state.expr, state.baseName);
    } catch {
      return null;
    }
  }

  // ---------- Menu Input Handling ----------
  function handleMenuKey(key) {
    const m = state.menu;
    if (!m) return false;

    if (key === 'ac' || key === 'on') {
      state.menu = null;
      return true;
    }

    if (m.type === 'MODE') {
      if (m.page === 0) {
        if (key === '1') {
          state.calcMode = 'COMP';
          allClear();
          showToast('الوضع: حساب علمي (COMP)');
          return true;
        }
        if (key === '2') {
          state.calcMode = 'BASE';
          state.baseName = 'DEC';
          allClear();
          showToast('الوضع: أنظمة العد (BASE-N)');
          return true;
        }
      } else if (m.page === 1) {
        if (key === '1') { state.angleMode = 'DEG'; state.menu = null; saveState(); showToast('الزاوية: درجات (DEG)'); return true; }
        if (key === '2') { state.angleMode = 'RAD'; state.menu = null; saveState(); showToast('الزاوية: راديان (RAD)'); return true; }
        if (key === '3') { state.angleMode = 'GRAD'; state.menu = null; saveState(); showToast('الزاوية: غراد (GRAD)'); return true; }
      } else if (m.page === 2) {
        if (key === '1') { state.menu = { type: 'FIX_NUM' }; return true; }
        if (key === '2') { state.menu = { type: 'SCI_NUM' }; return true; }
        if (key === '3') { state.fixDigits = null; state.sciDigits = null; state.menu = null; showToast('التنسيق: عادي (Norm)'); return true; }
      }
      return true;
    }

    if (m.type === 'FIX_NUM') {
      if (/^[0-9]$/.test(key)) {
        state.fixDigits = parseInt(key, 10);
        state.sciDigits = null;
        state.menu = null;
        if (state.hasResult) showNumericResult(state.lastValue, state.resultMeta);
        showToast(`FIX ${key}`);
      }
      return true;
    }

    if (m.type === 'SCI_NUM') {
      if (/^[1-9]$/.test(key)) {
        state.sciDigits = parseInt(key, 10);
        state.fixDigits = null;
        state.menu = null;
        if (state.hasResult) showNumericResult(state.lastValue, state.resultMeta);
        showToast(`SCI ${key}`);
      }
      return true;
    }

    if (m.type === 'CLR') {
      if (key === '1') {
        state.vars = defaultVars();
        renderVars();
        saveState();
        state.menu = null;
        showToast('تم مسح الذاكرة');
      } else if (key === '2') {
        state.calcMode = 'COMP';
        state.angleMode = 'DEG';
        state.fixDigits = null;
        state.sciDigits = null;
        state.menu = null;
        saveState();
        showToast('تمت إعادة ضبط الأوضاع');
      } else if (key === '3') {
        state.vars = defaultVars();
        state.calcMode = 'COMP';
        state.angleMode = 'DEG';
        state.fixDigits = null;
        state.sciDigits = null;
        state.ans = 0;
        allClear();
        renderVars();
        saveState();
        showToast('تم مسح الكل');
      }
      return true;
    }

    if (m.type === 'CONST') {
      if (key === 'eq') {
        const c = E.CONSTANTS[m.index];
        state.menu = null;
        insertText(String(c.value).replace(/[eE]/g, 'ᴇ'));
        showToast(`${c.name} (${c.sym})`);
      }
      return true;
    }

    if (m.type === 'CONV') {
      if (key === 'eq') {
        const c = E.CONVERSIONS[m.index];
        state.menu = null;
        const val = getActiveValue();
        if (val === null) { showError('Syntax ERROR'); return true; }
        const converted = E.cleanNumber(c.fn(val));
        showNumericResult(converted);
        pushHistory(`${val} [${c.label}]`, state.lastSign + state.lastResultText + state.lastExp);
      }
      return true;
    }

    if (m.type === 'LOGIC') {
      const map = { '1': 'AND', '2': 'OR', '3': 'XOR', '4': 'NOT' };
      if (map[key]) {
        state.menu = null;
        insertText(map[key], key !== '4');
      }
      return true;
    }

    if (m.type === 'CALC_PROMPT') {
      if (/^[0-9]$/.test(key) || key === 'dot') {
        m.buffer += key === 'dot' ? '.' : key;
      } else if (key === 'neg') {
        m.buffer = m.buffer.startsWith('-') ? m.buffer.slice(1) : '-' + m.buffer;
      } else if (key === 'del') {
        m.buffer = m.buffer.slice(0, -1);
      } else if (key === 'eq') {
        const num = m.buffer === '' ? (state.vars[m.varName] || 0) : Number(m.buffer);
        if (!Number.isFinite(num)) { showError('Syntax ERROR'); state.menu = null; return true; }
        state.vars[m.varName] = num;
        renderVars();
        if (m.remaining && m.remaining.length > 0) {
          const nextVar = m.remaining.shift();
          m.varName = nextVar;
          m.buffer = '';
        } else {
          state.menu = null;
          performEquals();
        }
      }
      return true;
    }

    return true;
  }

  // ---------- Main Action Dispatcher ----------
  function handleAction(action) {
    playClick(false);

    if (action === 'on') {
      if (!state.poweredOn) {
        state.poweredOn = true;
      }
      allClear();
      render();
      return;
    }

    if (!state.poweredOn) return;

    if (action === 'shift') {
      state.shift = !state.shift;
      if (state.shift) state.alpha = false;
      render();
      return;
    }

    if (action === 'alpha') {
      state.alpha = !state.alpha;
      if (state.alpha) state.shift = false;
      render();
      return;
    }

    if (action === 'mode') {
      if (state.shift) {
        state.menu = { type: 'CLR' };
        clearModifiers();
      } else if (state.menu && state.menu.type === 'MODE') {
        state.menu.page = (state.menu.page + 1) % 3;
      } else {
        state.menu = { type: 'MODE', page: 0 };
      }
      render();
      return;
    }

    if (action === 'nav-up') {
      if (state.menu && state.menu.type === 'CONST') {
        state.menu.index = (state.menu.index - 1 + E.CONSTANTS.length) % E.CONSTANTS.length;
        render(); return;
      }
      if (state.menu && state.menu.type === 'CONV') {
        state.menu.index = (state.menu.index - 1 + E.CONVERSIONS.length) % E.CONVERSIONS.length;
        render(); return;
      }
      if (state.shift) {
        copyResult();
        clearModifiers();
        render(); return;
      }
      // Browse history older
      if (state.history.length > 0) {
        if (state.histIdx < state.history.length - 1) state.histIdx++;
        const item = state.history[state.histIdx];
        if (item) {
          state.expr = item.expr.replace(/^\[(DEC|HEX|BIN|OCT)\]\s*/, '').replace(/^SOLVE:\s*/, '');
          state.cursor = state.expr.length;
          state.hasResult = false;
          state.isError = false;
        }
      }
      render();
      return;
    }

    if (action === 'nav-down') {
      if (state.menu && state.menu.type === 'CONST') {
        state.menu.index = (state.menu.index + 1) % E.CONSTANTS.length;
        render(); return;
      }
      if (state.menu && state.menu.type === 'CONV') {
        state.menu.index = (state.menu.index + 1) % E.CONVERSIONS.length;
        render(); return;
      }
      if (state.history.length > 0) {
        if (state.histIdx > 0) {
          state.histIdx--;
          const item = state.history[state.histIdx];
          state.expr = item.expr.replace(/^\[(DEC|HEX|BIN|OCT)\]\s*/, '').replace(/^SOLVE:\s*/, '');
          state.cursor = state.expr.length;
          state.hasResult = false;
          state.isError = false;
        } else {
          state.histIdx = -1;
          state.expr = '';
          state.cursor = 0;
        }
      }
      render();
      return;
    }

    if (action === 'nav-left') {
      state.menu = null;
      if (state.hasResult) {
        state.hasResult = false;
        state.cursor = state.expr.length;
      } else {
        state.cursor = Math.max(0, state.cursor - 1);
      }
      render();
      return;
    }

    if (action === 'nav-right') {
      state.menu = null;
      if (state.hasResult) {
        state.hasResult = false;
        state.cursor = 0;
      } else {
        state.cursor = Math.min(state.expr.length, state.cursor + 1);
      }
      render();
      return;
    }
  }

  function handleKey(key) {
    if (!state.poweredOn) return;
    playClick(true);

    if (state.menu) {
      handleMenuKey(key);
      render();
      return;
    }

    // Handle RCL / STO variable key press
    const alphaVarMap = { neg: 'A', dms: 'B', hyp: 'C', sin: 'D', cos: 'E', tan: 'F', rparen: 'X', comma: 'Y', mplus: 'M' };
    if ((state.sto || state.rcl) && alphaVarMap[key]) {
      handleVarKey(alphaVarMap[key]);
      render();
      return;
    }

    // Digits
    if (/^[0-9]$/.test(key)) {
      if (state.shift) {
        if (key === '7') { state.menu = { type: 'CONST', index: 0 }; clearModifiers(); render(); return; }
        if (key === '8') { state.menu = { type: 'CONV', index: 0 }; clearModifiers(); render(); return; }
        if (key === '9') { state.menu = { type: 'CLR' }; clearModifiers(); render(); return; }
        if (key === '1') { insertText('Abs('); clearModifiers(); render(); return; }
        if (key === '2') { insertText('mod', true); clearModifiers(); render(); return; }
        if (key === '3') { insertText('gcd('); clearModifiers(); render(); return; }
        if (key === '0') { insertText('Rnd('); clearModifiers(); render(); return; }
      }
      insertText(key);
      clearModifiers();
      render();
      return;
    }

    // In BASE-N mode, intercept DEC/HEX/BIN/OCT and LOGIC
    if (state.calcMode === 'BASE') {
      if (key === 'sq') { switchBase('DEC'); render(); return; }
      if (key === 'pow') { switchBase('HEX'); render(); return; }
      if (key === 'log') { switchBase('BIN'); render(); return; }
      if (key === 'ln') { switchBase('OCT'); render(); return; }
      if (key === 'inv') { state.menu = { type: 'LOGIC' }; clearModifiers(); render(); return; }
      // Allow HEX digits A-F directly when in HEX mode
      if (state.baseName === 'HEX' && alphaVarMap[key] && 'ABCDEF'.includes(alphaVarMap[key])) {
        insertText(alphaVarMap[key]);
        clearModifiers();
        render();
        return;
      }
    }

    switch (key) {
      case 'ac':
        if (state.shift) {
          state.poweredOn = false;
          clearModifiers();
        } else {
          allClear();
        }
        break;

      case 'del':
        if (state.shift) {
          state.insertMode = !state.insertMode;
          showToast(state.insertMode ? 'وضع الإدراج (INS)' : 'وضع الاستبدال');
        } else {
          backspace();
        }
        clearModifiers();
        break;

      case 'eq':
        if (state.shift) {
          insertText('%', true);
        } else {
          performEquals();
        }
        clearModifiers();
        break;

      case 'add':
        if (state.shift) insertText('Pol(');
        else insertText('+', true);
        clearModifiers();
        break;

      case 'sub':
        if (state.shift) insertText('Rec(');
        else insertText('−', true);
        clearModifiers();
        break;

      case 'mul':
        if (state.shift) insertText('nPr', true);
        else insertText('×', true);
        clearModifiers();
        break;

      case 'div':
        if (state.shift) insertText('nCr', true);
        else insertText('÷', true);
        clearModifiers();
        break;

      case 'dot':
        if (state.shift) insertText('Ran#');
        else insertText('.');
        clearModifiers();
        break;

      case 'exp':
        if (state.shift) insertText('π');
        else {
          const prevChar = state.cursor > 0 ? state.expr[state.cursor - 1] : '';
          insertText(/[0-9.]/.test(prevChar) ? 'ᴇ' : '1ᴇ');
        }
        clearModifiers();
        break;

      case 'ans':
        if (state.shift) {
          // Cycle angle mode or insert unit
          const order = ['DEG', 'RAD', 'GRAD'];
          const next = order[(order.indexOf(state.angleMode) + 1) % 3];
          state.angleMode = next;
          saveState();
          showToast(`وحدة الزاوية: ${next}`);
        } else {
          insertText('Ans');
        }
        clearModifiers();
        break;

      case 'neg':
        if (state.alpha) insertText('A');
        else insertText('–');
        clearModifiers();
        break;

      case 'dms':
        if (state.alpha) insertText('B');
        else toggleDMS();
        clearModifiers();
        break;

      case 'hyp':
        if (state.alpha) { insertText('C'); clearModifiers(); }
        else { state.hyp = !state.hyp; clearModifiers(); }
        break;

      case 'sin':
        if (state.alpha) insertText('D');
        else if (state.hyp) insertText(state.shift ? 'asinh(' : 'sinh(');
        else insertText(state.shift ? 'sin⁻¹(' : 'sin(');
        clearModifiers();
        break;

      case 'cos':
        if (state.alpha) insertText('E');
        else if (state.hyp) insertText(state.shift ? 'acosh(' : 'cosh(');
        else insertText(state.shift ? 'cos⁻¹(' : 'cos(');
        clearModifiers();
        break;

      case 'tan':
        if (state.alpha) insertText('F');
        else if (state.hyp) insertText(state.shift ? 'atanh(' : 'tanh(');
        else insertText(state.shift ? 'tan⁻¹(' : 'tan(');
        clearModifiers();
        break;

      case 'rcl':
        if (state.shift) {
          state.sto = true;
          state.shift = false;
          state.rcl = false;
        } else {
          const next = !state.rcl;
          clearModifiers();
          state.rcl = next;
        }
        break;

      case 'eng':
        shiftENG(state.shift ? 1 : -1);
        clearModifiers();
        break;

      case 'lparen':
        insertText('(');
        clearModifiers();
        break;

      case 'rparen':
        if (state.alpha) insertText('X');
        else insertText(')');
        clearModifiers();
        break;

      case 'comma':
        if (state.alpha) insertText('Y');
        else insertText(',');
        clearModifiers();
        break;

      case 'mplus':
        if (state.alpha) {
          insertText('M');
        } else {
          const val = getActiveValue();
          if (val !== null) {
            if (state.shift) state.vars.M = E.cleanNumber((state.vars.M || 0) - val);
            else state.vars.M = E.cleanNumber((state.vars.M || 0) + val);
            showNumericResult(val);
            renderVars();
            saveState();
            showToast(state.shift ? 'تم الطرح من M' : 'تم الجمع إلى M');
          } else {
            showError('Syntax ERROR');
          }
        }
        clearModifiers();
        break;

      case 'frac':
        toggleFraction(state.shift);
        clearModifiers();
        break;

      case 'sqrt':
        insertText(state.shift ? '∛(' : '√(');
        clearModifiers();
        break;

      case 'sq':
        insertText(state.shift ? '³' : '²', true);
        clearModifiers();
        break;

      case 'pow':
        insertText(state.shift ? 'ˣ√' : '^', true);
        clearModifiers();
        break;

      case 'log':
        insertText(state.shift ? '10^(' : 'log(');
        clearModifiers();
        break;

      case 'ln':
        if (state.alpha) insertText('e');
        else insertText(state.shift ? 'e^(' : 'ln(');
        clearModifiers();
        break;

      case 'inv':
        insertText(state.shift ? '!' : '⁻¹', true);
        clearModifiers();
        break;

      case 'const':
        state.menu = { type: state.shift ? 'CONV' : 'CONST', index: 0 };
        clearModifiers();
        break;

      case 'int':
        insertText(state.shift ? 'd/dx(' : '∫(');
        clearModifiers();
        break;

      case 'calc':
        if (state.shift) {
          performSolve();
        } else if (state.alpha) {
          insertText('=');
        } else {
          // Detect variables used in expression for interactive CALC prompt
          const used = VAR_NAMES.filter(v => state.expr.includes(v));
          if (used.length > 0 && !state.expr.includes('∫(') && !state.expr.includes('d/dx(')) {
            const first = used.shift();
            state.menu = { type: 'CALC_PROMPT', varName: first, remaining: used, buffer: '' };
          } else {
            performEquals();
          }
        }
        clearModifiers();
        break;

      default:
        clearModifiers();
    }

    render();
  }

  // ---------- Clipboard ----------
  function copyResult() {
    const text = state.lastSign + state.lastResultText + state.lastExp;
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(() => showToast('تم نسخ النتيجة'));
    } else {
      showToast(text);
    }
  }

  // ---------- Side Panel Rendering ----------
  function renderHistory() {
    if (state.history.length === 0) {
      el.historyList.innerHTML = '<li class="history-empty">لا توجد عمليات بعد</li>';
      return;
    }
    el.historyList.innerHTML = state.history
      .map(
        (h, i) => `
        <li class="history-item" data-idx="${i}">
          <div class="hist-expr">${escapeHtml(h.expr)}</div>
          <div class="hist-res">= ${escapeHtml(h.result)}</div>
        </li>`
      )
      .join('');
  }

  function renderVars() {
    el.varsGrid.innerHTML = VAR_NAMES.map(
      v => `
      <div class="var-card" data-var="${v}" title="إدراج ${v}">
        <div class="var-name">${v}</div>
        <div class="var-val">${escapeHtml(String(E.cleanNumber(state.vars[v] || 0)))}</div>
      </div>`
    ).join('');
  }

  // ---------- Wire Events ----------
  document.getElementById('calculator').addEventListener('click', ev => {
    const btn = ev.target.closest('button');
    if (!btn) return;
    if (btn.dataset.action) handleAction(btn.dataset.action);
    else if (btn.dataset.key) handleKey(btn.dataset.key);
  });

  // Tabs
  document.querySelectorAll('.tab-btn').forEach(tab => {
    tab.addEventListener('click', () => {
      document.querySelectorAll('.tab-btn').forEach(t => t.classList.remove('active'));
      document.querySelectorAll('.tab-content').forEach(c => c.classList.remove('active'));
      tab.classList.add('active');
      document.getElementById(`tab-${tab.dataset.tab}`).classList.add('active');
    });
  });

  el.historyList.addEventListener('click', ev => {
    const item = ev.target.closest('.history-item');
    if (!item) return;
    const h = state.history[Number(item.dataset.idx)];
    if (!h) return;
    state.expr = h.expr.replace(/^\[(DEC|HEX|BIN|OCT)\]\s*/, '').replace(/^SOLVE:\s*/, '');
    state.cursor = state.expr.length;
    state.hasResult = false;
    state.isError = false;
    state.menu = null;
    render();
  });

  el.varsGrid.addEventListener('click', ev => {
    const card = ev.target.closest('.var-card');
    if (!card) return;
    insertText(card.dataset.var);
    render();
  });

  el.btnSound.addEventListener('click', () => {
    state.soundOn = !state.soundOn;
    saveState();
    render();
    showToast(state.soundOn ? 'تم تفعيل صوت الأزرار' : 'تم كتم صوت الأزرار');
  });

  el.btnCopy.addEventListener('click', copyResult);

  el.btnClearHist.addEventListener('click', () => {
    state.history = [];
    state.histIdx = -1;
    saveState();
    renderHistory();
    render();
  });

  el.btnClearVars.addEventListener('click', () => {
    state.vars = defaultVars();
    saveState();
    renderVars();
    render();
    showToast('تم تصفير جميع المتغيرات');
  });

  // Keyboard support
  document.addEventListener('keydown', ev => {
    if (ev.ctrlKey || ev.metaKey) return;
    const k = ev.key;
    if (/^[0-9]$/.test(k)) { ev.preventDefault(); flashBtn(`[data-key="${k}"]`); handleKey(k); return; }
    const keyMap = {
      '+': 'add',
      '-': 'sub',
      '*': 'mul',
      '/': 'div',
      '.': 'dot',
      ',': 'comma',
      '(': 'lparen',
      ')': 'rparen',
      '^': 'pow',
      Enter: 'eq',
      '=': 'eq',
      Backspace: 'del',
      Escape: 'ac',
      Delete: 'ac',
    };
    if (keyMap[k]) {
      ev.preventDefault();
      flashBtn(`[data-key="${keyMap[k]}"]`);
      handleKey(keyMap[k]);
      return;
    }
    if (k === 'ArrowLeft')  { ev.preventDefault(); handleAction('nav-left'); return; }
    if (k === 'ArrowRight') { ev.preventDefault(); handleAction('nav-right'); return; }
    if (k === 'ArrowUp')    { ev.preventDefault(); handleAction('nav-up'); return; }
    if (k === 'ArrowDown')  { ev.preventDefault(); handleAction('nav-down'); return; }
    if (k === '%') { ev.preventDefault(); insertText('%', true); render(); return; }
    if (k === '!') { ev.preventDefault(); insertText('!', true); render(); return; }
    if (k === 'p' || k === 'P') { ev.preventDefault(); insertText('π'); render(); return; }
    if (ev.shiftKey && 'ABCDEFXYM'.includes(k.toUpperCase())) {
      ev.preventDefault();
      insertText(k.toUpperCase());
      render();
      return;
    }
    if (k === 'e' || k === 'E') { ev.preventDefault(); insertText('e'); render(); return; }
  });

  function flashBtn(selector) {
    const b = document.querySelector(selector);
    if (!b) return;
    b.classList.add('pressed');
    setTimeout(() => b.classList.remove('pressed'), 100);
  }

  // ---------- Init ----------
  loadState();
  renderHistory();
  renderVars();
  render();
})();
