// Power supply state. Simplified: no POWER button (always on), direct number
// inputs per channel, three mode buttons.

const PSU = (() => {
  const state = {
    powerOn: true,
    outputOn: false,
    mode: 'independent',
    ch1: { setV: 0.0, setI: 0.3, ovp: null },
    ch2: { setV: 0.0, setI: 0.3, ovp: null },
    tripped: {},
  };

  const listeners = [];
  function subscribe(fn) { listeners.push(fn); }
  function emit() { listeners.forEach(fn => fn(state)); }

  function setChValue(ch, field, value) {
    const c = ch === 1 ? state.ch1 : state.ch2;
    c[field] = value;
    emit();
  }

  function setMode(m) {
    if (state.mode === m) return;
    state.mode = m;
    state.outputOn = false;
    document.querySelectorAll('.mode-opt').forEach(b => {
      b.classList.toggle('active', b.dataset.mode === m);
    });
    renderOutputButton();
    emit();
  }

  function toggleOutput() {
    state.tripped = {};
    state.outputOn = !state.outputOn;
    renderOutputButton();
    emit();
  }

  function renderOutputButton() {
    const btn = document.getElementById('btnOnOff');
    const label = document.getElementById('btnOnOffState');
    if (!btn) return;
    btn.classList.toggle('on', state.outputOn);
    btn.classList.toggle('off', !state.outputOn);
    label.textContent = state.outputOn ? 'ON' : 'OFF';
  }

  function trip(channelId, reason) {
    if (!state.outputOn) return;
    state.outputOn = false;
    state.tripped[channelId] = reason;
    renderOutputButton();
    emit();
    return true;
  }

  function updateReadouts(solved) {
    const outputOn = state.outputOn && state.powerOn;

    function fillReadout(cardId, r, fallbackV) {
      const el = document.getElementById(cardId);
      if (!el) return;
      const mode = el.querySelector('.r-mode');
      const v = el.querySelector('.r-v');
      const i = el.querySelector('.r-i');
      if (outputOn && r) {
        mode.textContent = r.mode;
        mode.className = 'r-mode ' + r.mode.toLowerCase();
        v.textContent = r.V.toFixed(2) + ' V';
        i.textContent = r.I.toFixed(3) + ' A';
      } else {
        mode.textContent = 'off';
        mode.className = 'r-mode';
        v.textContent = fallbackV.toFixed(2) + ' V';
        i.textContent = '0.000 A';
      }
    }

    if (state.mode === 'independent') {
      fillReadout('ch1readout', solved?.channelResults?.get(1), state.ch1.setV);
      fillReadout('ch2readout', solved?.channelResults?.get(2), state.ch2.setV);
    } else if (state.mode === 'series') {
      const r1 = solved?.channelResults?.get(1);
      // Both halves of series share the same "ch1" setting
      fillReadout('ch1readout', r1, state.ch1.setV);
      fillReadout('ch2readout', r1, state.ch1.setV);
    } else {
      const r12 = solved?.channelResults?.get(12);
      // Show parallel aggregate on both cards
      const rHalf = r12 ? { V: r12.V, I: r12.I / 2, mode: r12.mode } : null;
      fillReadout('ch1readout', rHalf, state.ch1.setV);
      fillReadout('ch2readout', rHalf, state.ch1.setV);
    }

    // CH3 always 5V
    fillReadout('ch3readout', solved?.channelResults?.get(3), 5.0);
  }

  function getState() { return state; }

  return {
    state, getState, subscribe,
    setChValue, setMode, toggleOutput, trip, updateReadouts, renderOutputButton,
  };
})();
