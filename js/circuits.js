// Pre-built lab circuits. Each circuit is a self-contained "board" with its
// components already wired to each other internally. The user's job is to run
// jumper wires from the PSU jacks (on the device chassis above) to the board's
// INPUT LUGS, which are exposed terminals on the schematic.

const Circuits = (() => {

  // --- Unit formatting ---
  function fmtR(ohms) {
    if (ohms >= 1e6) return (ohms/1e6).toFixed(1) + 'MΩ';
    if (ohms >= 1e3) return (ohms/1e3).toFixed(ohms >= 1e4 ? 0 : 1) + 'kΩ';
    return ohms.toFixed(0) + 'Ω';
  }
  function fmtV(v) {
    if (Math.abs(v) < 0.001) return '0 V';
    if (Math.abs(v) < 1) return (v*1000).toFixed(1) + ' mV';
    return v.toFixed(2) + ' V';
  }
  function fmtA(a) {
    if (Math.abs(a) < 0.001) return (a*1e6).toFixed(0) + ' µA';
    if (Math.abs(a) < 1) return (a*1000).toFixed(1) + ' mA';
    return a.toFixed(3) + ' A';
  }

  // --- Component symbols ---
  const Symbols = {
    resistor: {
      defaults: { R: 1000 },
      terminals(pos) {
        if (pos.orient === 'v') return [ {x: pos.x, y: pos.y}, {x: pos.x, y: pos.y + 100} ];
        return [ {x: pos.x, y: pos.y}, {x: pos.x + 100, y: pos.y} ];
      },
      draw(pos, props, result) {
        const transform = pos.orient === 'v'
          ? `translate(${pos.x},${pos.y}) rotate(90)`
          : `translate(${pos.x},${pos.y})`;
        const reading = result
          ? `<text class="sch-comp-reading" x="50" y="46" text-anchor="middle">${fmtV(Math.abs(result.V))} · ${fmtA(Math.abs(result.I))}</text>`
          : '';
        return `<g transform="${transform}">
          <line x1="0" y1="0" x2="20" y2="0" class="sch-wire black"/>
          <polyline points="20,0 24,-8 30,8 36,-8 42,8 48,-8 54,8 60,-8 66,8 72,-8 76,0 80,0"
                    fill="none" stroke="#333" stroke-width="2"/>
          <line x1="80" y1="0" x2="100" y2="0" class="sch-wire black"/>
          <text class="sch-comp-label" x="50" y="-14" text-anchor="middle">R</text>
          <text class="sch-comp-value" x="50" y="26" text-anchor="middle">${fmtR(props.R)}</text>
          ${reading}
        </g>`;
      }
    },
    led: {
      defaults: { color: 'red', Vf: 2.0 },
      terminals(pos) {
        if (pos.orient === 'v') return [ {x: pos.x, y: pos.y}, {x: pos.x, y: pos.y + 70} ];
        return [ {x: pos.x, y: pos.y}, {x: pos.x + 70, y: pos.y} ];
      },
      draw(pos, props, result) {
        const transform = pos.orient === 'v'
          ? `translate(${pos.x},${pos.y}) rotate(90)`
          : `translate(${pos.x},${pos.y})`;
        const colors = { red:'#e74c3c', green:'#27ae60', blue:'#3498db', yellow:'#f1c40f', white:'#ecf0f1' };
        const fill = colors[props.color] || '#e74c3c';
        const on = result && result.I > 0.0005;
        const reading = result
          ? `<text class="sch-comp-reading" x="35" y="46" text-anchor="middle">${fmtV(Math.abs(result.V))} · ${fmtA(Math.abs(result.I))}</text>`
          : '';
        return `<g transform="${transform}" ${on ? `style="color:${fill}"` : ''}>
          <line x1="0" y1="0" x2="26" y2="0" class="sch-wire black"/>
          <polygon points="26,-9 26,9 40,0" fill="${on ? fill : '#ccc'}" stroke="#333" stroke-width="1.5" ${on ? 'class="sch-led-glow"' : ''}/>
          <line x1="40" y1="-10" x2="40" y2="10" stroke="#333" stroke-width="2"/>
          <line x1="40" y1="0" x2="70" y2="0" class="sch-wire black"/>
          ${on ? `<path d="M43,-6 L48,-11 M46,-1 L52,-6 M47,4 L53,8" stroke="${fill}" stroke-width="1.5" fill="none"/>` : ''}
          <text class="sch-comp-label" x="35" y="-14" text-anchor="middle">LED</text>
          ${reading}
        </g>`;
      }
    },
    lamp: {
      defaults: { R: 20 },
      terminals(pos) {
        if (pos.orient === 'v') return [ {x: pos.x, y: pos.y}, {x: pos.x, y: pos.y + 70} ];
        return [ {x: pos.x, y: pos.y}, {x: pos.x + 70, y: pos.y} ];
      },
      draw(pos, props, result) {
        const transform = pos.orient === 'v'
          ? `translate(${pos.x},${pos.y}) rotate(90)`
          : `translate(${pos.x},${pos.y})`;
        const brightness = result ? Math.min(1, Math.abs(result.V * result.I) / 2) : 0;
        const glow = brightness > 0.05;
        const reading = result
          ? `<text class="sch-comp-reading" x="35" y="46" text-anchor="middle">${fmtV(Math.abs(result.V))} · ${fmtA(Math.abs(result.I))}</text>`
          : '';
        return `<g transform="${transform}">
          <line x1="0" y1="0" x2="20" y2="0" class="sch-wire black"/>
          <circle cx="35" cy="0" r="14" fill="${glow ? `rgba(255,220,100,${0.3 + 0.7*brightness})` : '#fcfaf2'}" stroke="#333" stroke-width="1.5" ${glow ? 'class="sch-led-glow"' : ''} style="color:#ffc947"/>
          <line x1="27" y1="-8" x2="43" y2="8" stroke="#555" stroke-width="1"/>
          <line x1="43" y1="-8" x2="27" y2="8" stroke="#555" stroke-width="1"/>
          <line x1="50" y1="0" x2="70" y2="0" class="sch-wire black"/>
          <text class="sch-comp-label" x="35" y="-20" text-anchor="middle">Lamp ${fmtR(props.R)}</text>
          ${reading}
        </g>`;
      }
    },
    motor: {
      defaults: { R: 3 },
      terminals(pos) {
        if (pos.orient === 'v') return [ {x: pos.x, y: pos.y}, {x: pos.x, y: pos.y + 70} ];
        return [ {x: pos.x, y: pos.y}, {x: pos.x + 70, y: pos.y} ];
      },
      draw(pos, props, result) {
        const transform = pos.orient === 'v'
          ? `translate(${pos.x},${pos.y}) rotate(90)`
          : `translate(${pos.x},${pos.y})`;
        const spinning = result && Math.abs(result.I) > 0.1;
        const reading = result
          ? `<text class="sch-comp-reading" x="35" y="46" text-anchor="middle">${fmtV(Math.abs(result.V))} · ${fmtA(Math.abs(result.I))}</text>`
          : '';
        return `<g transform="${transform}">
          <line x1="0" y1="0" x2="20" y2="0" class="sch-wire black"/>
          <circle cx="35" cy="0" r="14" fill="#fff" stroke="#333" stroke-width="1.5"/>
          <text x="35" y="5" text-anchor="middle" font-size="14" font-weight="bold" fill="#333">M</text>
          ${spinning ? `<circle cx="35" cy="0" r="17" fill="none" stroke="#2e7dd7" stroke-width="1.5" stroke-dasharray="4 3" opacity="0.7"><animateTransform attributeName="transform" type="rotate" from="0 35 0" to="360 35 0" dur="0.5s" repeatCount="indefinite"/></circle>` : ''}
          <line x1="50" y1="0" x2="70" y2="0" class="sch-wire black"/>
          <text class="sch-comp-label" x="35" y="-20" text-anchor="middle">Motor ${fmtR(props.R)}</text>
          ${reading}
        </g>`;
      }
    },
    voltmeter: {
      defaults: {},
      terminals(pos) {
        if (pos.orient === 'v') return [ {x: pos.x, y: pos.y}, {x: pos.x, y: pos.y + 60} ];
        return [ {x: pos.x, y: pos.y}, {x: pos.x + 60, y: pos.y} ];
      },
      draw(pos, props, result) {
        const transform = pos.orient === 'v'
          ? `translate(${pos.x},${pos.y}) rotate(90)`
          : `translate(${pos.x},${pos.y})`;
        const reading = result ? fmtV(Math.abs(result.V)) : '---';
        return `<g transform="${transform}">
          <line x1="0" y1="0" x2="15" y2="0" class="sch-wire black"/>
          <circle cx="30" cy="0" r="15" fill="#fff" stroke="#333" stroke-width="1.5"/>
          <text x="30" y="-3" text-anchor="middle" font-size="11" font-weight="bold" fill="#333">V</text>
          <text x="30" y="10" text-anchor="middle" font-size="7" font-family="Menlo, monospace" fill="#0b1420" font-weight="bold">${reading}</text>
          <line x1="45" y1="0" x2="60" y2="0" class="sch-wire black"/>
        </g>`;
      }
    },
    ammeter: {
      defaults: {},
      terminals(pos) {
        if (pos.orient === 'v') return [ {x: pos.x, y: pos.y}, {x: pos.x, y: pos.y + 60} ];
        return [ {x: pos.x, y: pos.y}, {x: pos.x + 60, y: pos.y} ];
      },
      draw(pos, props, result) {
        const transform = pos.orient === 'v'
          ? `translate(${pos.x},${pos.y}) rotate(90)`
          : `translate(${pos.x},${pos.y})`;
        const reading = result ? fmtA(Math.abs(result.I)) : '---';
        return `<g transform="${transform}">
          <line x1="0" y1="0" x2="15" y2="0" class="sch-wire black"/>
          <circle cx="30" cy="0" r="15" fill="#fff" stroke="#333" stroke-width="1.5"/>
          <text x="30" y="-3" text-anchor="middle" font-size="11" font-weight="bold" fill="#333">A</text>
          <text x="30" y="10" text-anchor="middle" font-size="7" font-family="Menlo, monospace" fill="#0b1420" font-weight="bold">${reading}</text>
          <line x1="45" y1="0" x2="60" y2="0" class="sch-wire black"/>
        </g>`;
      }
    },
  };

  // --- Lug (input terminal) renderer ---
  function drawLug(lug, isConnected) {
    const stroke = lug.color === 'red' ? '#c62828' : lug.color === 'green' ? '#2e7d32' : '#222';
    const pulse = isConnected ? '' : `<circle r="18" fill="none" stroke="${stroke}" stroke-width="1" opacity="0.6">
      <animate attributeName="r" from="12" to="22" dur="1.5s" repeatCount="indefinite"/>
      <animate attributeName="opacity" from="0.7" to="0" dur="1.5s" repeatCount="indefinite"/>
    </circle>`;
    return `<g transform="translate(${lug.x},${lug.y})" class="sch-lug" data-lug-id="${lug.id}">
      ${pulse}
      <circle r="11" fill="#fff" stroke="${stroke}" stroke-width="3" class="sch-lug-ring"/>
      <circle r="4" fill="${stroke}"/>
      <text class="sch-lug-label" x="0" y="-18" text-anchor="middle" fill="${stroke}">${lug.label}</text>
      ${lug.hint ? `<text class="sch-lug-hint" x="0" y="28" text-anchor="middle">→ ${lug.hint}</text>` : ''}
    </g>`;
  }

  // --- Resolve endpoint ref to {x,y} ---
  function resolveEndpoint(ref, circuit) {
    if (ref.startsWith('in:')) {
      const lug = circuit.inputs.find(l => l.id === ref);
      if (!lug) throw new Error('Unknown lug ' + ref);
      return { x: lug.x, y: lug.y };
    }
    const [cid, idx] = ref.split(':');
    const comp = circuit.components[cid];
    if (!comp) throw new Error('Unknown component ' + cid);
    return Symbols[comp.type].terminals(comp.pos)[+idx];
  }

  function wirePath(from, to, via = []) {
    const pts = [from, ...via, to];
    let d = `M ${pts[0].x} ${pts[0].y}`;
    for (let i = 1; i < pts.length; i++) d += ` L ${pts[i].x} ${pts[i].y}`;
    return d;
  }

  // --- Render schematic SVG ---
  function render(svg, circuit, connected, solverResults) {
    const connectedLugs = new Set(Array.from(connected).map(w => w.lug));
    svg.innerHTML = '';

    // Internal wires
    for (const wire of circuit.internalWires) {
      const from = resolveEndpoint(wire.from, circuit);
      const to = resolveEndpoint(wire.to, circuit);
      const via = (wire.via || []).map(p => ({ x: p[0], y: p[1] }));
      const path = wirePath(from, to, via);
      const color = wire.color || (wire.from.includes('+') || wire.to.includes('+') ? 'red' : 'black');
      const live = solverResults && solverResults.outputOn ? 'live' : '';
      svg.insertAdjacentHTML('beforeend',
        `<path d="${path}" class="sch-wire ${color} ${live}"/>`);
    }

    // Lugs
    for (const lug of circuit.inputs) {
      svg.insertAdjacentHTML('beforeend', drawLug(lug, connectedLugs.has(lug.id)));
    }

    // Components
    for (const [cid, comp] of Object.entries(circuit.components)) {
      const partResult = solverResults?.partResults?.get(cid);
      svg.insertAdjacentHTML('beforeend', Symbols[comp.type].draw(comp.pos, comp.props, partResult));
    }
  }

  // --- Solver topology: internal + user wires ---
  function toSolverCircuit(circuit, userWires) {
    const parts = Object.entries(circuit.components).map(([cid, comp]) => ({
      id: cid, type: comp.type, props: comp.props,
      nodes: [`part:${cid}:0`, `part:${cid}:1`],
    }));
    const toNodeId = (ref) => {
      if (ref.startsWith('psu:')) return ref;
      if (ref.startsWith('in:')) return ref; // keep lug IDs as unique solver nodes
      const [cid, idx] = ref.split(':');
      return `part:${cid}:${idx}`;
    };
    const wires = [];
    circuit.internalWires.forEach((w, i) => {
      wires.push({ id: 'iw' + i, a: toNodeId(w.from), b: toNodeId(w.to) });
    });
    userWires.forEach((w, i) => {
      wires.push({ id: 'uw' + i, a: w.jack, b: w.lug });
    });
    return { parts, wires };
  }

  // =========================================================
  // LAB CIRCUITS — each has inputs (lugs), components, internal wires
  // =========================================================

  const circuits = {

    '6.1': {
      title: '6.1 · Resistor + voltmeter',
      desc: 'A 1 kΩ resistor across CH1 at 10 V, with a voltmeter in parallel. Connect both lugs to CH1.',
      psu: { mode: 'independent', ch1: { setV: 10, setI: 0.05, ovp: null }, ch2: { setV: 0, setI: 0.3, ovp: null } },
      inputs: [
        { id: 'in:A', x: 180, y: 240, label: 'A', hint: 'CH1 +', color: 'red' },
        { id: 'in:B', x: 720, y: 240, label: 'B', hint: 'CH1 −', color: 'black' },
      ],
      components: {
        r1: { type: 'resistor', pos: { x: 350, y: 200, orient: 'h' }, props: { R: 1000 }, editable: true, label: 'Resistor' },
        v1: { type: 'voltmeter', pos: { x: 370, y: 300, orient: 'h' }, props: {}, label: 'Voltmeter' },
      },
      internalWires: [
        { from: 'in:A', to: 'r1:0', via: [[180,200]] },
        { from: 'r1:1', to: 'in:B', via: [[720,200]] },
        { from: 'in:A', to: 'v1:0', via: [[180,300]] },
        { from: 'v1:1', to: 'in:B', via: [[720,300]] },
      ],
    },

    '6.2': {
      title: '6.2 · Ammeter in series',
      desc: 'Ammeter and 1 kΩ resistor in series across CH1 at 10 V. Expect ~10 mA through everything.',
      psu: { mode: 'independent', ch1: { setV: 10, setI: 0.05, ovp: null }, ch2: { setV: 0, setI: 0.3, ovp: null } },
      inputs: [
        { id: 'in:A', x: 180, y: 220, label: 'A', hint: 'CH1 +', color: 'red' },
        { id: 'in:B', x: 720, y: 220, label: 'B', hint: 'CH1 −', color: 'black' },
      ],
      components: {
        a1: { type: 'ammeter', pos: { x: 260, y: 220, orient: 'h' }, props: {}, label: 'Ammeter' },
        r1: { type: 'resistor', pos: { x: 430, y: 220, orient: 'h' }, props: { R: 1000 }, editable: true, label: 'Resistor' },
      },
      internalWires: [
        { from: 'in:A', to: 'a1:0' },
        { from: 'a1:1', to: 'r1:0' },
        { from: 'r1:1', to: 'in:B' },
      ],
    },

    '6.3': {
      title: '6.3 · LED with series resistor',
      desc: 'Red LED driven at ~9 mA through a 330 Ω resistor from CH1 at 5 V. Flip to reverse-bias to see it stay dark.',
      psu: { mode: 'independent', ch1: { setV: 5, setI: 0.03, ovp: null }, ch2: { setV: 0, setI: 0.3, ovp: null } },
      inputs: [
        { id: 'in:A', x: 180, y: 220, label: 'A', hint: 'CH1 +', color: 'red' },
        { id: 'in:B', x: 720, y: 220, label: 'B', hint: 'CH1 −', color: 'black' },
      ],
      components: {
        r1: { type: 'resistor', pos: { x: 240, y: 220, orient: 'h' }, props: { R: 330 }, editable: true, label: 'Series resistor' },
        led1: { type: 'led', pos: { x: 460, y: 220, orient: 'h' }, props: { color: 'red', Vf: 2.0 }, editable: true, label: 'LED' },
      },
      internalWires: [
        { from: 'in:A', to: 'r1:0' },
        { from: 'r1:1', to: 'led1:0' },
        { from: 'led1:1', to: 'in:B', via: [[720,220]] },
      ],
    },

    '6.4': {
      title: '6.4 · Two independent circuits',
      desc: 'CH1 feeds Load A, CH2 feeds Load B. Four wires total.',
      psu: { mode: 'independent', ch1: { setV: 12, setI: 0.3, ovp: null }, ch2: { setV: 5, setI: 0.2, ovp: null } },
      inputs: [
        { id: 'in:A1', x: 120, y: 220, label: 'A+', hint: 'CH1 +', color: 'red' },
        { id: 'in:A2', x: 400, y: 220, label: 'A−', hint: 'CH1 −', color: 'black' },
        { id: 'in:B1', x: 520, y: 220, label: 'B+', hint: 'CH2 +', color: 'red' },
        { id: 'in:B2', x: 800, y: 220, label: 'B−', hint: 'CH2 −', color: 'black' },
      ],
      components: {
        r1: { type: 'resistor', pos: { x: 190, y: 220, orient: 'h' }, props: { R: 100 }, editable: true, label: 'Load A' },
        r2: { type: 'resistor', pos: { x: 590, y: 220, orient: 'h' }, props: { R: 50 }, editable: true, label: 'Load B' },
      },
      internalWires: [
        { from: 'in:A1', to: 'r1:0' },
        { from: 'r1:1', to: 'in:A2' },
        { from: 'in:B1', to: 'r2:0' },
        { from: 'r2:1', to: 'in:B2' },
      ],
    },

    '6.5': {
      title: '6.5 · 12 V + 5 V with shared ground',
      desc: 'CH1 drives the +12V load, CH3 (the fixed 5V output) drives the +5V load, and both share one ground. Three wires.',
      psu: { mode: 'independent', ch1: { setV: 12, setI: 0.3, ovp: null }, ch2: { setV: 0, setI: 0.3, ovp: null } },
      inputs: [
        { id: 'in:P12', x: 100, y: 220, label: '+12V', hint: 'CH1 +', color: 'red' },
        { id: 'in:GND', x: 450, y: 320, label: 'GND', hint: 'CH1 − + CH3 −', color: 'black' },
        { id: 'in:P5',  x: 800, y: 220, label: '+5V',  hint: 'CH3 +', color: 'red' },
      ],
      components: {
        r1: { type: 'resistor', pos: { x: 170, y: 220, orient: 'h' }, props: { R: 100 }, editable: true, label: '+12V load' },
        r2: { type: 'resistor', pos: { x: 580, y: 220, orient: 'h' }, props: { R: 50 }, editable: true, label: '+5V load' },
      },
      internalWires: [
        { from: 'in:P12', to: 'r1:0' },
        { from: 'r1:1', to: 'in:GND', via: [[270, 220], [270, 320]] },
        { from: 'in:P5', to: 'r2:1', via: [[800, 220], [680, 220]] },
        { from: 'r2:0', to: 'in:GND', via: [[580, 320]] },
      ],
    },

    '7.1': {
      title: '7.1 · ±12 V in series mode',
      desc: 'Series mode ties CH1− to CH2+ internally. Connect +12V lug to CH1+, COM lug to CH1−, and −12V lug to CH2−. Then switch the device to Series.',
      psu: { mode: 'series', ch1: { setV: 12, setI: 0.1, ovp: null }, ch2: { setV: 0, setI: 0.3, ovp: null } },
      inputs: [
        { id: 'in:POS', x: 120, y: 220, label: '+12V', hint: 'CH1 +', color: 'red' },
        { id: 'in:COM', x: 450, y: 220, label: 'COM',  hint: 'CH1 −', color: 'black' },
        { id: 'in:NEG', x: 780, y: 220, label: '−12V', hint: 'CH2 −', color: 'black' },
      ],
      components: {
        rp: { type: 'resistor', pos: { x: 200, y: 220, orient: 'h' }, props: { R: 1200 }, editable: true, label: '+12V load' },
        rn: { type: 'resistor', pos: { x: 550, y: 220, orient: 'h' }, props: { R: 1200 }, editable: true, label: '−12V load' },
      },
      internalWires: [
        { from: 'in:POS', to: 'rp:0' },
        { from: 'rp:1', to: 'in:COM' },
        { from: 'in:COM', to: 'rn:0' },
        { from: 'rn:1', to: 'in:NEG' },
      ],
    },

    '7.2': {
      title: '7.2 · 40 V across the series pair',
      desc: 'Two 20V channels in series drive a 400Ω load. Connect the lugs to CH1+ and CH2−, then switch to Series mode.',
      psu: { mode: 'series', ch1: { setV: 20, setI: 0.3, ovp: null }, ch2: { setV: 0, setI: 0.3, ovp: null } },
      inputs: [
        { id: 'in:TOP', x: 180, y: 220, label: '+40V', hint: 'CH1 +', color: 'red' },
        { id: 'in:BOT', x: 720, y: 220, label: '0V',   hint: 'CH2 −', color: 'black' },
      ],
      components: {
        r1: { type: 'resistor', pos: { x: 400, y: 220, orient: 'h' }, props: { R: 400 }, editable: true, label: 'Load' },
      },
      internalWires: [
        { from: 'in:TOP', to: 'r1:0' },
        { from: 'r1:1', to: 'in:BOT' },
      ],
    },

    '7.3': {
      title: '7.3 · 4 A motor in parallel mode',
      desc: 'Parallel mode doubles the current ceiling. Motor pulls ~4 A at 12 V. Connect both lugs to CH1 and switch to Parallel.',
      psu: { mode: 'parallel', ch1: { setV: 12, setI: 2.0, ovp: null }, ch2: { setV: 0, setI: 0.3, ovp: null } },
      inputs: [
        { id: 'in:A', x: 200, y: 220, label: '+', hint: 'CH1 +', color: 'red' },
        { id: 'in:B', x: 700, y: 220, label: '−', hint: 'CH1 −', color: 'black' },
      ],
      components: {
        m1: { type: 'motor', pos: { x: 420, y: 220, orient: 'h' }, props: { R: 3 }, editable: true, label: 'DC motor' },
      },
      internalWires: [
        { from: 'in:A', to: 'm1:0' },
        { from: 'm1:1', to: 'in:B' },
      ],
    },
  };

  return { circuits, render, toSolverCircuit, Symbols, fmtR, fmtV, fmtA };
})();
