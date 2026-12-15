// Power supply state and UI wiring.
// Handles: knobs, channel select, mode (independent/series/parallel), OVP, Lock, On/Off, POWER.

const PSU = (() => {
  const state = {
    powerOn: false,
    outputOn: false,
    mode: 'independent', // 'independent' | 'series' | 'parallel'
    ch1: { setV: 0.0, setI: 0.3, ovp: null },
    ch2: { setV: 0.0, setI: 0.3, ovp: null },
    // CH3 is fixed 5V, 5A
    selectedChannel: 1,
    locked: false,
    tripped: {}, // channelId -> reason
  };

  const listeners = [];
  function subscribe(fn) { listeners.push(fn); }
  function emit() { listeners.forEach(fn => fn(state)); }

  function selectChannel(n) {
    state.selectedChannel = n;
    const kv = document.getElementById('voltageKnob');
    const kc = document.getElementById('currentKnob');
    const ch = n === 1 ? state.ch1 : state.ch2;
    kv.value = Math.round(ch.setV * 10);
    kc.value = Math.round(ch.setI * 100);
    document.getElementById('voltageVal').textContent = ch.setV.toFixed(1);
    document.getElementById('currentVal').textContent = ch.setI.toFixed(2);
    document.getElementById('btnCh1').classList.toggle('active', n === 1);
    document.getElementById('btnCh2').classList.toggle('active', n === 2);
  }

  function setVoltage(v) {
    if (state.locked) return;
    const ch = state.selectedChannel === 1 ? state.ch1 : state.ch2;
    ch.setV = Math.max(0, Math.min(32, v));
    document.getElementById('voltageVal').textContent = ch.setV.toFixed(1);
    emit();
  }
  function setCurrent(i) {
    if (state.locked) return;
    const ch = state.selectedChannel === 1 ? state.ch1 : state.ch2;
    ch.setI = Math.max(0, Math.min(3, i));
    document.getElementById('currentVal').textContent = ch.setI.toFixed(2);
    emit();
  }

  function setMode(m) {
    state.mode = m;
    state.outputOn = false; // guide: changing mode kills output for safety
    document.getElementById('btnSeries').classList.toggle('pressed', m === 'series' || m === 'parallel');
    document.getElementById('btnParallel').classList.toggle('pressed', m === 'parallel');
    document.getElementById('flagSer').classList.toggle('active', m === 'series');
    document.getElementById('flagPara').classList.toggle('active', m === 'parallel');
    emit();
  }

  function togglePower() {
    state.powerOn = !state.powerOn;
    if (!state.powerOn) state.outputOn = false;
    document.getElementById('btnPower').classList.toggle('on', state.powerOn);
    emit();
  }

  function toggleOutput() {
    if (!state.powerOn) return;
    state.tripped = {};
    state.outputOn = !state.outputOn;
    document.getElementById('btnOnOff').classList.toggle('on', state.outputOn);
    document.getElementById('outState').textContent = state.outputOn ? 'ON' : 'OFF';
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
    document.getElementById('btnOnOff').classList.remove('on');
    document.getElementById('outState').textContent = 'OFF';
    emit();
    return true;
  }

  function updateDisplay(solved) {
    const outputOn = state.outputOn && state.powerOn;
    const onColor = outputOn ? 'cv' : 'off';

    function setRow(idx, chStateKey, resultForCh, setV) {
      const vEl = document.getElementById('v' + idx);
      const iEl = document.getElementById('i' + idx);
      const modeEl = document.getElementById('mode' + idx);
      const r = solved?.channelResults?.get(resultForCh);
      if (outputOn && r) {
        vEl.textContent = r.V.toFixed(1).padStart(4, '0');
        iEl.textContent = r.I.toFixed(2);
        modeEl.textContent = r.mode;
        modeEl.className = 'ch-mode ' + (r.mode === 'CC' ? 'cc' : 'cv');
      } else {
        vEl.textContent = setV.toFixed(1).padStart(4, '0');
        iEl.textContent = '0.00';
        modeEl.textContent = 'Set';
        modeEl.className = 'ch-mode off';
      }
    }

    // CH1 and CH2 display depending on mode
    if (state.mode === 'independent') {
      setRow(1, 'ch1', 1, state.ch1.setV);
      setRow(2, 'ch2', 2, state.ch2.setV);
    } else if (state.mode === 'series') {
      setRow(1, 'ch1', 1, state.ch1.setV);
      setRow(2, 'ch2', 2, state.ch1.setV);
    } else {
      // parallel — both rows show CH1's setting; current is split internally
      const r = solved?.channelResults?.get(12);
      const v1 = document.getElementById('v1');
      const v2 = document.getElementById('v2');
      const i1 = document.getElementById('i1');
      const i2 = document.getElementById('i2');
      const m1 = document.getElementById('mode1');
      const m2 = document.getElementById('mode2');
      if (outputOn && r) {
        v1.textContent = r.V.toFixed(1).padStart(4, '0');
        v2.textContent = r.V.toFixed(1).padStart(4, '0');
        i1.textContent = (r.I/2).toFixed(2);
        i2.textContent = (r.I/2).toFixed(2);
        m1.textContent = r.mode;
        m2.textContent = r.mode;
        m1.className = 'ch-mode ' + (r.mode === 'CC' ? 'cc' : 'cv');
        m2.className = 'ch-mode ' + (r.mode === 'CC' ? 'cc' : 'cv');
      } else {
        v1.textContent = state.ch1.setV.toFixed(1).padStart(4, '0');
        v2.textContent = state.ch1.setV.toFixed(1).padStart(4, '0');
        i1.textContent = '0.00';
        i2.textContent = '0.00';
        m1.textContent = 'Set';
        m2.textContent = 'Set';
        m1.className = 'ch-mode off';
        m2.className = 'ch-mode off';
      }
    }

    // CH3 — always 5V fixed if power on
    const r3 = solved?.channelResults?.get(3);
    document.getElementById('i3').textContent = (outputOn && r3) ? r3.I.toFixed(2) : '0.00';
  }

  function getState() { return state; }

  return {
    state, getState, subscribe,
    selectChannel, setVoltage, setCurrent, setMode,
    togglePower, toggleOutput, toggleLock, setOvp, trip, updateDisplay,
  };
})();
