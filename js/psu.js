// Power supply state + wiring to the realistic chassis controls.

const PSU = (() => {
  const state = {
    powerOn: true,
    outputOn: false,
    mode: 'independent',
    ch1: { setV: 0.0, setI: 0.3, ovp: null },
    ch2: { setV: 0.0, setI: 0.3, ovp: null },
    selectedChannel: 1,
    locked: false,
    tripped: {},
  };

  const listeners = [];
  function subscribe(fn) { listeners.push(fn); }
  function emit() { listeners.forEach(fn => fn(state)); }

  // --- Setters ---
  function setChannel(n) {
    state.selectedChannel = n;
    document.getElementById('btnCh1').classList.toggle('active', n === 1);
    document.getElementById('btnCh2').classList.toggle('active', n === 2);
    syncKnobsFromState();
    emit();
  }

  function setVoltage(v) {
    if (state.locked) return;
    const ch = state.selectedChannel === 1 ? state.ch1 : state.ch2;
    ch.setV = Math.max(0, Math.min(32, v));
    document.getElementById('voltageVal').textContent = ch.setV.toFixed(1);
    renderKnob('voltageKnob', ch.setV, 0, 32);
    emit();
  }

  function setCurrent(i) {
    if (state.locked) return;
    const ch = state.selectedChannel === 1 ? state.ch1 : state.ch2;
    ch.setI = Math.max(0.001, Math.min(3, i));
    document.getElementById('currentVal').textContent = ch.setI.toFixed(2);
    renderKnob('currentKnob', ch.setI, 0, 3);
    emit();
  }

  function setMode(m) {
    if (state.mode === m) return;
    state.mode = m;
    state.outputOn = false;
    document.getElementById('btnSeries').classList.toggle('pressed', m === 'series' || m === 'parallel');
    document.getElementById('btnParallel').classList.toggle('pressed', m === 'parallel');
    document.getElementById('flagSer').classList.toggle('active', m === 'series');
    document.getElementById('flagPara').classList.toggle('active', m === 'parallel');
    renderOutputButton();
    emit();
  }

  function cycleMode() {
    // Independent → Series → Parallel → Independent
    const next = { independent: 'series', series: 'parallel', parallel: 'independent' };
    setMode(next[state.mode]);
  }

  function togglePower() {
    state.powerOn = !state.powerOn;
    if (!state.powerOn) state.outputOn = false;
    document.getElementById('btnPower').classList.toggle('on', state.powerOn);
    renderOutputButton();
    emit();
  }

  function toggleOutput() {
    if (!state.powerOn) return;
    state.tripped = {};
    state.outputOn = !state.outputOn;
    renderOutputButton();
    emit();
  }

  function toggleLock() {
    state.locked = !state.locked;
    document.getElementById('flagLock').classList.toggle('active', state.locked);
    emit();
  }

  function setOvp(ch, v) {
    const c = ch === 1 ? state.ch1 : state.ch2;
    c.ovp = v;
    const anyOvp = state.ch1.ovp !== null || state.ch2.ovp !== null;
    document.getElementById('flagOvp').classList.toggle('active', anyOvp);
    emit();
  }

  function trip(channelId, reason) {
    if (!state.outputOn) return;
    state.outputOn = false;
    state.tripped[channelId] = reason;
    renderOutputButton();
    emit();
    return true;
  }

  // --- Visual rendering ---
  function renderKnob(id, value, min, max) {
    const k = document.getElementById(id);
    if (!k) return;
    const frac = (value - min) / (max - min);
    // Range of rotation: -135° to +135° (full knob sweep)
    const angle = -135 + frac * 270;
    const pointer = k.querySelector('.cp-knob-pointer');
    if (pointer) pointer.style.transform = `translateX(-50%) rotate(${angle}deg)`;
  }

  function syncKnobsFromState() {
    const ch = state.selectedChannel === 1 ? state.ch1 : state.ch2;
    document.getElementById('voltageVal').textContent = ch.setV.toFixed(1);
    document.getElementById('currentVal').textContent = ch.setI.toFixed(2);
    renderKnob('voltageKnob', ch.setV, 0, 32);
    renderKnob('currentKnob', ch.setI, 0, 3);
  }

  function renderOutputButton() {
    const btn = document.getElementById('btnOnOff');
    const disp = document.getElementById('dispState');
    if (!btn || !disp) return;
    const active = state.outputOn && state.powerOn;
    btn.classList.toggle('on', active);
    disp.textContent = active ? 'ON' : 'OFF';
    disp.classList.toggle('on', active);
  }

  function updateDisplay(solved) {
    const outputOn = state.outputOn && state.powerOn;

    function fillRow(idx, result, fallbackV, fallbackI) {
      const vEl = document.querySelector(`.disp-v[data-ch="${idx}"]`);
      const iEl = document.querySelector(`.disp-i[data-ch="${idx}"]`);
      const mEl = document.querySelector(`.disp-mode[data-ch="${idx}"]`);
      if (outputOn && result) {
        if (vEl) {
          vEl.textContent = result.V.toFixed(2).padStart(5, '0');
          vEl.classList.remove('off');
          vEl.classList.toggle('cc', result.mode === 'CC');
        }
        if (iEl) {
          iEl.textContent = result.I.toFixed(3);
          iEl.classList.remove('off');
          iEl.classList.toggle('cc', result.mode === 'CC');
        }
        if (mEl) {
          mEl.textContent = result.mode;
          mEl.className = 'disp-mode ' + result.mode.toLowerCase();
        }
      } else {
        // Output off → show set values (dimmed) with "Set" label (amber)
        if (vEl) {
          vEl.textContent = fallbackV.toFixed(2).padStart(5, '0');
          vEl.classList.remove('cc');
          vEl.classList.add('off');
        }
        if (iEl) {
          iEl.textContent = fallbackI.toFixed(3);
          iEl.classList.remove('cc');
          iEl.classList.add('off');
        }
        if (mEl) { mEl.textContent = 'Set'; mEl.className = 'disp-mode set'; }
      }
    }

    if (state.mode === 'independent') {
      fillRow(1, solved?.channelResults?.get(1), state.ch1.setV, state.ch1.setI);
      fillRow(2, solved?.channelResults?.get(2), state.ch2.setV, state.ch2.setI);
    } else if (state.mode === 'series') {
      const r = solved?.channelResults?.get(1);
      // In series, both rows show the same channel reading (virtual +2V)
      fillRow(1, r, state.ch1.setV, state.ch1.setI);
      fillRow(2, r, state.ch1.setV, state.ch1.setI);
    } else {
      const r = solved?.channelResults?.get(12);
      const half = r ? { V: r.V, I: r.I / 2, mode: r.mode } : null;
      fillRow(1, half, state.ch1.setV, state.ch1.setI / 2);
      fillRow(2, half, state.ch1.setV, state.ch1.setI / 2);
    }
  }

  function getState() { return state; }

  function applySettings(psuSettings) {
    if (psuSettings.mode) {
      setMode(psuSettings.mode);
    }
    if (psuSettings.ch1) Object.assign(state.ch1, psuSettings.ch1);
    if (psuSettings.ch2) Object.assign(state.ch2, psuSettings.ch2);
    syncKnobsFromState();
    renderOutputButton();
    const anyOvp = state.ch1.ovp !== null || state.ch2.ovp !== null;
    document.getElementById('flagOvp').classList.toggle('active', anyOvp);
    emit();
  }

  // --- Knob drag handler ---
  function attachKnobDrag(id, min, max, setter) {
    const k = document.getElementById(id);
    if (!k) return;
    let dragging = false, startY = 0, startValue = 0;

    k.addEventListener('mousedown', e => {
      dragging = true;
      startY = e.clientY;
      const ch = state.selectedChannel === 1 ? state.ch1 : state.ch2;
      startValue = id === 'voltageKnob' ? ch.setV : ch.setI;
      e.preventDefault();
    });
    k.addEventListener('wheel', e => {
      e.preventDefault();
      const ch = state.selectedChannel === 1 ? state.ch1 : state.ch2;
      const cur = id === 'voltageKnob' ? ch.setV : ch.setI;
      const step = (max - min) / 200;
      setter(cur - Math.sign(e.deltaY) * step);
    }, { passive: false });
    window.addEventListener('mousemove', e => {
      if (!dragging) return;
      const dy = startY - e.clientY;
      const range = max - min;
      // 200 pixels of drag = full range
      const newVal = startValue + (dy / 200) * range;
      setter(newVal);
    });
    window.addEventListener('mouseup', () => { dragging = false; });
  }

  // --- Click-to-type on knob value for precise entry ---
  function attachValueEdit(valueId, label, min, max, unit, setter) {
    const container = document.getElementById(valueId)?.parentElement;
    if (!container) return;
    container.style.cursor = 'pointer';
    container.title = `Click to type an exact ${label.toLowerCase()}`;
    container.addEventListener('click', () => {
      const ch = state.selectedChannel === 1 ? state.ch1 : state.ch2;
      const current = valueId === 'voltageVal' ? ch.setV : ch.setI;
      const v = prompt(`${label} for CH${state.selectedChannel} (${min}–${max} ${unit}):`, current);
      if (v === null) return;
      const n = parseFloat(v);
      if (!isNaN(n)) setter(Math.max(min, Math.min(max, n)));
    });
  }

  // --- Init ---
  function init() {
    attachKnobDrag('voltageKnob', 0, 32, setVoltage);
    attachKnobDrag('currentKnob', 0, 3, setCurrent);
    attachValueEdit('voltageVal', 'Voltage', 0, 32, 'V', setVoltage);
    attachValueEdit('currentVal', 'Current limit', 0.001, 3, 'A', setCurrent);
    renderKnob('voltageKnob', 0, 0, 32);
    renderKnob('currentKnob', 0.3, 0, 3);
    renderOutputButton();
    document.getElementById('btnPower').classList.toggle('on', state.powerOn);
  }

  return {
    state, getState, subscribe, init,
    setChannel, setVoltage, setCurrent, setMode, cycleMode,
    togglePower, toggleOutput, toggleLock, setOvp, trip,
    updateDisplay, applySettings, syncKnobsFromState, renderOutputButton,
  };
})();
