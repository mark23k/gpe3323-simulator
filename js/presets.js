// Preset circuits from the manual's lab exercises.
// Each preset: (a) loads parts + wires, (b) configures the PSU, (c) sets a status message.

const Presets = (() => {

  function p(type, x, y, props = {}) {
    const id = 'p' + Math.random().toString(36).slice(2, 10);
    return { id, type, x, y, props };
  }
  function w(a, b) {
    return { a, b };
  }

  const presets = {

    ohm: {
      name: 'Resistor + voltmeter',
      desc: 'Lab 6.1: CH1 drives a 1kΩ. A voltmeter in parallel confirms 10V across it.',
      psu: { mode: 'independent', ch1: { setV: 10, setI: 0.05, ovp: null }, outputOn: true },
      build() {
        const R   = p('resistor', 360, 260, { R: 1000 });
        const Vm  = p('voltmeter', 360, 340);
        return {
          parts: [R, Vm],
          wires: [
            w('psu:CH1+', `part:${R.id}:0`),
            w(`part:${R.id}:1`, 'psu:CH1-'),
            w(`part:${R.id}:0`, `part:${Vm.id}:0`),
            w(`part:${R.id}:1`, `part:${Vm.id}:1`),
          ],
        };
      },
    },

    current: {
      name: 'Ammeter in series',
      desc: 'Lab 6.2: Put an ammeter in series with a 1kΩ. Expect 10mA.',
      psu: { mode: 'independent', ch1: { setV: 10, setI: 0.05, ovp: null }, outputOn: true },
      build() {
        const A = p('ammeter', 260, 260);
        const R = p('resistor', 400, 260, { R: 1000 });
        return {
          parts: [A, R],
          wires: [
            w('psu:CH1+', `part:${A.id}:0`),
            w(`part:${A.id}:1`, `part:${R.id}:0`),
            w(`part:${R.id}:1`, 'psu:CH1-'),
          ],
        };
      },
    },

    led: {
      name: 'LED with series resistor',
      desc: 'Lab 6.3: Red LED with a 330Ω series resistor on 5V. Should draw about 9mA.',
      psu: { mode: 'independent', ch1: { setV: 5, setI: 0.03, ovp: null }, outputOn: true },
      build() {
        const R   = p('resistor', 260, 260, { R: 330 });
        const Led = p('led', 420, 260, { color: 'red', Vf: 2.0 });
        return {
          parts: [R, Led],
          wires: [
            w('psu:CH1+', `part:${R.id}:0`),
            w(`part:${R.id}:1`, `part:${Led.id}:0`),
            w(`part:${Led.id}:1`, 'psu:CH1-'),
          ],
        };
      },
    },

    two: {
      name: 'Two independent circuits',
      desc: 'Lab 6.4: CH1 at 12V feeds one load, CH2 at 5V feeds another. No shared wires.',
      psu: {
        mode: 'independent',
        ch1: { setV: 12, setI: 0.3, ovp: null },
        ch2: { setV: 5, setI: 0.2, ovp: null },
        outputOn: true,
      },
      build() {
        const R1 = p('resistor', 240, 260, { R: 100 });
        const R2 = p('resistor', 540, 260, { R: 50 });
        return {
          parts: [R1, R2],
          wires: [
            w('psu:CH1+', `part:${R1.id}:0`),
            w(`part:${R1.id}:1`, 'psu:CH1-'),
            w('psu:CH2+', `part:${R2.id}:0`),
            w(`part:${R2.id}:1`, 'psu:CH2-'),
          ],
        };
      },
    },

    shared: {
      name: '12V + 5V, shared ground',
      desc: 'Lab 6.5: CH1 (12V) and CH3 (5V) share a common ground via the circuit.',
      psu: {
        mode: 'independent',
        ch1: { setV: 12, setI: 0.3, ovp: null },
        outputOn: true,
      },
      build() {
        const R12 = p('resistor', 240, 240, { R: 100 });
        const R5  = p('resistor', 500, 240, { R: 50 });
        return {
          parts: [R12, R5],
          wires: [
            w('psu:CH1+', `part:${R12.id}:0`),
            w(`part:${R12.id}:1`, 'psu:CH1-'),
            w('psu:CH3+', `part:${R5.id}:0`),
            w(`part:${R5.id}:1`, 'psu:CH3-'),
            // shared ground
            w('psu:CH1-', 'psu:CH3-'),
          ],
        };
      },
    },

    dual: {
      name: '±12V (series mode)',
      desc: 'Lab 7.1: Series mode gives ±12V with a common point at CH1−/CH2+ junction (COM).',
      psu: { mode: 'series', ch1: { setV: 12, setI: 0.1, ovp: null }, outputOn: true },
      build() {
        const Rpos = p('resistor', 260, 260, { R: 1200 });
        const Rneg = p('resistor', 500, 260, { R: 1200 });
        return {
          parts: [Rpos, Rneg],
          wires: [
            w('psu:CH1+', `part:${Rpos.id}:0`),
            w(`part:${Rpos.id}:1`, 'psu:CH1-'), // CH1− = COM
            w('psu:CH2+', `part:${Rneg.id}:0`), // CH2+ = COM via internal tie
            w(`part:${Rneg.id}:1`, 'psu:CH2-'),
          ],
        };
      },
    },

    hv: {
      name: '40V via series mode',
      desc: 'Lab 7.2: Two 20V channels in series → 40V across a 400Ω load.',
      psu: { mode: 'series', ch1: { setV: 20, setI: 0.3, ovp: null }, outputOn: true },
      build() {
        const R = p('resistor', 380, 280, { R: 400 });
        return {
          parts: [R],
          wires: [
            w('psu:CH1+', `part:${R.id}:0`),
            w(`part:${R.id}:1`, 'psu:CH2-'),
          ],
        };
      },
    },

    hc: {
      name: '4A motor (parallel mode)',
      desc: 'Lab 7.3: Parallel mode doubles the current ceiling. Motor pulls ~4A at 12V.',
      psu: { mode: 'parallel', ch1: { setV: 12, setI: 2.0, ovp: null }, outputOn: true },
      build() {
        const M = p('motor', 380, 280, { R: 3 });
        return {
          parts: [M],
          wires: [
            w('psu:CH1+', `part:${M.id}:0`),
            w(`part:${M.id}:1`, 'psu:CH1-'),
          ],
        };
      },
    },
  };

  function load(name) {
    const preset = presets[name];
    if (!preset) return;
    // Configure PSU
    const s = PSU.getState();
    s.powerOn = true;
    document.getElementById('btnPower').classList.add('on');
    if (preset.psu.mode) {
      PSU.setMode(preset.psu.mode);
    }
    if (preset.psu.ch1) {
      Object.assign(s.ch1, preset.psu.ch1);
    }
    if (preset.psu.ch2) {
      Object.assign(s.ch2, preset.psu.ch2);
    }
    s.outputOn = !!preset.psu.outputOn;
    document.getElementById('btnOnOff').classList.toggle('on', s.outputOn);
    document.getElementById('outState').textContent = s.outputOn ? 'ON' : 'OFF';
    // Refresh selected-channel knob displays
    PSU.selectChannel(s.selectedChannel);
    // Load circuit
    const built = preset.build();
    Workbench.loadCircuit(built);
    Workbench.setStatus(preset.desc);
  }

  return { presets, load };
})();
