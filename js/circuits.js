// Pre-built lab circuits with hand-designed schematic layouts.
// Each circuit knows (a) where to draw its parts, (b) how to wire them
// together on the SVG, and (c) the topology the solver needs.

const Circuits = (() => {

  // --- Helpers to format units ---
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
  // Each knows how to draw itself and where its two terminals are, given
  // a position and orientation.

  const Symbols = {
    resistor: {
      defaults: { R: 1000 },
      size: { w: 100, h: 30 },
      terminals(pos) {
        if (pos.orient === 'v') {
          return [ {x: pos.x, y: pos.y}, {x: pos.x, y: pos.y + 100} ];
        }
        return [ {x: pos.x, y: pos.y}, {x: pos.x + 100, y: pos.y} ];
      },
      draw(pos, props, result, showReading) {
        const vert = pos.orient === 'v';
        const transform = vert
          ? `translate(${pos.x},${pos.y}) rotate(90)`
          : `translate(${pos.x},${pos.y})`;
        const reading = result && showReading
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
      size: { w: 70, h: 30 },
      terminals(pos) {
        if (pos.orient === 'v') {
          return [ {x: pos.x, y: pos.y}, {x: pos.x, y: pos.y + 70} ];
        }
        return [ {x: pos.x, y: pos.y}, {x: pos.x + 70, y: pos.y} ];
      },
      draw(pos, props, result, showReading) {
        const vert = pos.orient === 'v';
        const transform = vert
          ? `translate(${pos.x},${pos.y}) rotate(90)`
          : `translate(${pos.x},${pos.y})`;
        const colors = { red: '#e74c3c', green: '#27ae60', blue: '#3498db', yellow: '#f1c40f', white: '#ecf0f1' };
        const fill = colors[props.color] || '#e74c3c';
        const on = result && result.I > 0.0005;
        const glowClass = on ? 'sch-led-glow' : '';
        const reading = result && showReading
          ? `<text class="sch-comp-reading" x="35" y="46" text-anchor="middle">${fmtV(Math.abs(result.V))} · ${fmtA(Math.abs(result.I))}</text>`
          : '';
        return `<g transform="${transform}" ${on ? `style="color:${fill}"` : ''}>
          <line x1="0" y1="0" x2="26" y2="0" class="sch-wire black"/>
          <polygon points="26,-9 26,9 40,0" fill="${on ? fill : '#ccc'}" stroke="#333" stroke-width="1.5" class="${glowClass}"/>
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
      size: { w: 70, h: 30 },
      terminals(pos) {
        if (pos.orient === 'v') {
          return [ {x: pos.x, y: pos.y}, {x: pos.x, y: pos.y + 70} ];
        }
        return [ {x: pos.x, y: pos.y}, {x: pos.x + 70, y: pos.y} ];
      },
      draw(pos, props, result, showReading) {
        const vert = pos.orient === 'v';
        const transform = vert
          ? `translate(${pos.x},${pos.y}) rotate(90)`
          : `translate(${pos.x},${pos.y})`;
        const brightness = result ? Math.min(1, Math.abs(result.V * result.I) / 2) : 0;
        const glow = brightness > 0.05;
        const reading = result && showReading
          ? `<text class="sch-comp-reading" x="35" y="46" text-anchor="middle">${fmtV(Math.abs(result.V))} · ${fmtA(Math.abs(result.I))}</text>`
          : '';
        return `<g transform="${transform}">
          <line x1="0" y1="0" x2="20" y2="0" class="sch-wire black"/>
          <circle cx="35" cy="0" r="14" fill="${glow ? `rgba(255,220,100,${0.3 + 0.7*brightness})` : '#fcfaf2'}" stroke="#333" stroke-width="1.5" class="${glow ? 'sch-led-glow' : ''}" style="color:#ffc947"/>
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
      size: { w: 70, h: 30 },
      terminals(pos) {
        if (pos.orient === 'v') {
          return [ {x: pos.x, y: pos.y}, {x: pos.x, y: pos.y + 70} ];
        }
        return [ {x: pos.x, y: pos.y}, {x: pos.x + 70, y: pos.y} ];
      },
      draw(pos, props, result, showReading) {
        const vert = pos.orient === 'v';
        const transform = vert
          ? `translate(${pos.x},${pos.y}) rotate(90)`
          : `translate(${pos.x},${pos.y})`;
        const spinning = result && Math.abs(result.I) > 0.1;
        const reading = result && showReading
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
      size: { w: 60, h: 30 },
      terminals(pos) {
        if (pos.orient === 'v') {
          return [ {x: pos.x, y: pos.y}, {x: pos.x, y: pos.y + 60} ];
        }
        return [ {x: pos.x, y: pos.y}, {x: pos.x + 60, y: pos.y} ];
      },
      draw(pos, props, result, showReading) {
        const vert = pos.orient === 'v';
        const transform = vert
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
      size: { w: 60, h: 30 },
      terminals(pos) {
        if (pos.orient === 'v') {
          return [ {x: pos.x, y: pos.y}, {x: pos.x, y: pos.y + 60} ];
        }
        return [ {x: pos.x, y: pos.y}, {x: pos.x + 60, y: pos.y} ];
      },
      draw(pos, props, result, showReading) {
        const vert = pos.orient === 'v';
        const transform = vert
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

  // --- Jack renderer ---
  function drawJack(j) {
    const stroke = j.color === 'red' ? '#c62828' : j.color === 'green' ? '#2e7d32' : '#222';
    return `<g transform="translate(${j.x},${j.y})" class="sch-jack-group">
      <circle r="10" fill="#1a1a1a" stroke="${stroke}" stroke-width="4" class="sch-jack"/>
      <circle r="3" fill="#0a0a0a"/>
      <text class="sch-jack-label" x="0" y="-18" text-anchor="middle">${j.label}</text>
      ${j.sublabel ? `<text class="sch-jack-sublabel" x="0" y="26" text-anchor="middle">${j.sublabel}</text>` : ''}
    </g>`;
  }

  // --- Wire path builder ---
  // Builds an SVG path from two endpoints + optional intermediate waypoints.
  function wirePath(from, to, via = []) {
    const pts = [from, ...via, to];
    let d = `M ${pts[0].x} ${pts[0].y}`;
    for (let i = 1; i < pts.length; i++) d += ` L ${pts[i].x} ${pts[i].y}`;
    return d;
  }

  // --- Resolve an endpoint reference ('psu:CH1+' or 'r1:0') to {x,y} ---
  function resolveEndpoint(ref, circuit) {
    if (ref.startsWith('psu:') || circuit.jacks.some(j => j.id === ref)) {
      const j = circuit.jacks.find(x => x.id === ref);
      if (!j) throw new Error('Unknown jack ' + ref);
      return { x: j.x, y: j.y };
    }
    // 'compId:0' or 'compId:1'
    const [cid, idx] = ref.split(':');
    const comp = circuit.components[cid];
    if (!comp) throw new Error('Unknown component ' + cid);
    const sym = Symbols[comp.type];
    return sym.terminals(comp.pos)[+idx];
  }

  // --- Render a whole circuit into an SVG element ---
  function render(svg, circuit, solverResults, showReadings) {
    svg.innerHTML = '';

    // Wires first (so components overlap them)
    for (const wire of circuit.wires) {
      const from = resolveEndpoint(wire.from, circuit);
      const to = resolveEndpoint(wire.to, circuit);
      const via = (wire.via || []).map(p => ({ x: p[0], y: p[1] }));
      const path = wirePath(from, to, via);
      const color = wire.color || (wire.from.endsWith('+') || wire.to.endsWith('+') ? 'red' : 'black');
      const live = solverResults && solverResults.outputOn ? 'live' : '';
      svg.insertAdjacentHTML('beforeend',
        `<path d="${path}" class="sch-wire ${color} ${live}" />`);
    }

    // Jacks
    for (const j of circuit.jacks) {
      svg.insertAdjacentHTML('beforeend', drawJack(j));
    }

    // Components
    for (const [cid, comp] of Object.entries(circuit.components)) {
      const sym = Symbols[comp.type];
      const partResult = solverResults?.partResults?.get(cid);
      svg.insertAdjacentHTML('beforeend', sym.draw(comp.pos, comp.props, partResult, showReadings));
    }
  }

  // --- Build the topology for the solver from a circuit's logical wires ---
  // Logical wires connect component terminals (r1:0, r1:1) and PSU jacks
  // ('psu:CH1+' etc). The solver takes node IDs 'part:<id>:<n>' for parts and
  // 'psu:...' for PSU terminals. Visual routing (via points) is ignored here.
  function toSolverCircuit(circuit) {
    const parts = Object.entries(circuit.components).map(([cid, comp]) => ({
      id: cid,
      type: comp.type,
      props: comp.props,
      nodes: [`part:${cid}:0`, `part:${cid}:1`],
    }));
    const toNodeId = (ref) => {
      if (ref.startsWith('psu:')) return ref;
      const [cid, idx] = ref.split(':');
      return `part:${cid}:${idx}`;
    };
    const wires = circuit.wires.map((w, i) => ({
      id: 'w' + i,
      a: toNodeId(w.from),
      b: toNodeId(w.to),
    }));
    return { parts, wires };
  }

  // =========================================================
  // LAB CIRCUITS
  // =========================================================
  //
  // Canvas is 900 wide × 400 tall. Jacks at top (y≈60-90). Components below.
  //

  const CH1_P = { id: 'psu:CH1+', label: 'CH1+', sublabel: '0-32V 3A', color: 'red' };
  const CH1_N = { id: 'psu:CH1-', label: 'CH1−', sublabel: '',          color: 'black' };
  const CH2_P = { id: 'psu:CH2+', label: 'CH2+', sublabel: '0-32V 3A', color: 'red' };
  const CH2_N = { id: 'psu:CH2-', label: 'CH2−', sublabel: '',          color: 'black' };
  const CH3_P = { id: 'psu:CH3+', label: 'CH3+', sublabel: '5V fixed',  color: 'red' };
  const CH3_N = { id: 'psu:CH3-', label: 'CH3−', sublabel: '',          color: 'black' };

  const circuits = {

    '6.1': {
      title: '6.1 · Resistor + voltmeter',
      desc: 'A 1 kΩ resistor across CH1 at 10 V, with a voltmeter in parallel. Expect the voltmeter to read 10 V and the current to be about 10 mA.',
      psu: { mode: 'independent', ch1: { setV: 10, setI: 0.05, ovp: null }, ch2: { setV: 0, setI: 0.3, ovp: null } },
      jacks: [
        { ...CH1_P, x: 150, y: 80 },
        { ...CH1_N, x: 750, y: 80 },
      ],
      components: {
        r1: { type: 'resistor', pos: { x: 350, y: 180, orient: 'h' }, props: { R: 1000 }, editable: true, label: 'Resistor' },
        v1: { type: 'voltmeter', pos: { x: 370, y: 290, orient: 'h' }, props: {}, label: 'Voltmeter' },
      },
      wires: [
        { from: 'psu:CH1+', to: 'r1:0', via: [[150, 180]], color: 'red' },
        { from: 'r1:1', to: 'psu:CH1-', via: [[750, 180]], color: 'black' },
        { from: 'psu:CH1+', to: 'v1:0', via: [[150, 290]], color: 'red' },
        { from: 'v1:1', to: 'psu:CH1-', via: [[750, 290]], color: 'black' },
      ],
    },

    '6.2': {
      title: '6.2 · Ammeter in series',
      desc: 'An ammeter in series with a 1 kΩ resistor on 10 V. Expect ~10 mA through everything.',
      psu: { mode: 'independent', ch1: { setV: 10, setI: 0.05, ovp: null }, ch2: { setV: 0, setI: 0.3, ovp: null } },
      jacks: [
        { ...CH1_P, x: 150, y: 80 },
        { ...CH1_N, x: 750, y: 80 },
      ],
      components: {
        a1: { type: 'ammeter', pos: { x: 280, y: 200, orient: 'h' }, props: {}, label: 'Ammeter' },
        r1: { type: 'resistor', pos: { x: 450, y: 200, orient: 'h' }, props: { R: 1000 }, editable: true, label: 'Resistor' },
      },
      wires: [
        { from: 'psu:CH1+', to: 'a1:0', via: [[150, 200]], color: 'red' },
        { from: 'a1:1', to: 'r1:0', color: 'black' },
        { from: 'r1:1', to: 'psu:CH1-', via: [[750, 200]], color: 'black' },
      ],
    },

    '6.3': {
      title: '6.3 · LED with series resistor',
      desc: 'Red LED driven at ~9 mA through a 330 Ω resistor from CH1 at 5 V. Reverse the LED (flip anode/cathode) and watch it go dark.',
      psu: { mode: 'independent', ch1: { setV: 5, setI: 0.03, ovp: null }, ch2: { setV: 0, setI: 0.3, ovp: null } },
      jacks: [
        { ...CH1_P, x: 150, y: 80 },
        { ...CH1_N, x: 750, y: 80 },
      ],
      components: {
        r1: { type: 'resistor', pos: { x: 260, y: 200, orient: 'h' }, props: { R: 330 }, editable: true, label: 'Series resistor' },
        led1: { type: 'led', pos: { x: 460, y: 200, orient: 'h' }, props: { color: 'red', Vf: 2.0 }, editable: true, label: 'LED' },
      },
      wires: [
        { from: 'psu:CH1+', to: 'r1:0', via: [[150, 200]], color: 'red' },
        { from: 'r1:1', to: 'led1:0', color: 'black' },
        { from: 'led1:1', to: 'psu:CH1-', via: [[750, 200]], color: 'black' },
      ],
    },

    '6.4': {
      title: '6.4 · Two independent circuits',
      desc: 'CH1 and CH2 each feed their own load. No shared wires between them.',
      psu: { mode: 'independent', ch1: { setV: 12, setI: 0.3, ovp: null }, ch2: { setV: 5, setI: 0.2, ovp: null } },
      jacks: [
        { ...CH1_P, x: 100, y: 80 },
        { ...CH1_N, x: 400, y: 80 },
        { ...CH2_P, x: 520, y: 80 },
        { ...CH2_N, x: 820, y: 80 },
      ],
      components: {
        r1: { type: 'resistor', pos: { x: 200, y: 220, orient: 'h' }, props: { R: 100 }, editable: true, label: 'Load A' },
        r2: { type: 'resistor', pos: { x: 620, y: 220, orient: 'h' }, props: { R: 50 }, editable: true, label: 'Load B' },
      },
      wires: [
        { from: 'psu:CH1+', to: 'r1:0', via: [[100, 220]], color: 'red' },
        { from: 'r1:1', to: 'psu:CH1-', via: [[400, 220]], color: 'black' },
        { from: 'psu:CH2+', to: 'r2:0', via: [[520, 220]], color: 'red' },
        { from: 'r2:1', to: 'psu:CH2-', via: [[820, 220]], color: 'black' },
      ],
    },

    '6.5': {
      title: '6.5 · 12 V + 5 V with shared ground',
      desc: 'CH1 (12 V) and CH3 (5 V fixed) share a single ground node, so both voltages are measured relative to the same reference.',
      psu: { mode: 'independent', ch1: { setV: 12, setI: 0.3, ovp: null }, ch2: { setV: 0, setI: 0.3, ovp: null } },
      jacks: [
        { ...CH1_P, x: 100, y: 80 },
        { ...CH1_N, x: 450, y: 80, label: 'CH1−  ·  GND', sublabel: 'shared' },
        { ...CH3_P, x: 800, y: 80 },
        { ...CH3_N, x: 450, y: 80, sublabel: '' },  // same visual pos as CH1-, wire merges them
      ],
      components: {
        r1: { type: 'resistor', pos: { x: 200, y: 220, orient: 'h' }, props: { R: 100 }, editable: true, label: 'Load +12V' },
        r2: { type: 'resistor', pos: { x: 550, y: 220, orient: 'h' }, props: { R: 50 }, editable: true, label: 'Load +5V' },
      },
      wires: [
        { from: 'psu:CH1+', to: 'r1:0', via: [[100, 220]], color: 'red' },
        { from: 'r1:1', to: 'psu:CH1-', via: [[450, 220]], color: 'black' },
        { from: 'psu:CH3+', to: 'r2:0', via: [[800, 220], [650, 220]], color: 'red' },
        { from: 'r2:1', to: 'psu:CH3-', via: [[450, 220]], color: 'black' },
      ],
    },

    '7.1': {
      title: '7.1 · ±12 V in series mode',
      desc: 'Series mode ties CH1− to CH2+ internally. Taking CH1− (COM) as 0 V, CH1+ is +12 V and CH2− is −12 V.',
      psu: { mode: 'series', ch1: { setV: 12, setI: 0.1, ovp: null }, ch2: { setV: 0, setI: 0.3, ovp: null } },
      jacks: [
        { ...CH1_P, x: 120, y: 80, label: '+12V', sublabel: 'CH1+' },
        { ...CH1_N, x: 450, y: 80, label: 'COM / 0V', sublabel: 'CH1− = CH2+' },
        { ...CH2_N, x: 780, y: 80, label: '−12V', sublabel: 'CH2−' },
      ],
      components: {
        rp: { type: 'resistor', pos: { x: 220, y: 220, orient: 'h' }, props: { R: 1200 }, editable: true, label: '+12V load' },
        rn: { type: 'resistor', pos: { x: 550, y: 220, orient: 'h' }, props: { R: 1200 }, editable: true, label: '−12V load' },
      },
      wires: [
        { from: 'psu:CH1+', to: 'rp:0', via: [[120, 220]], color: 'red' },
        { from: 'rp:1', to: 'psu:CH1-', via: [[450, 220]], color: 'black' },
        { from: 'psu:CH1-', to: 'rn:0', color: 'red' },
        { from: 'rn:1', to: 'psu:CH2-', via: [[780, 220]], color: 'black' },
      ],
    },

    '7.2': {
      title: '7.2 · 40 V across the series pair',
      desc: 'Two 20 V channels in series drive a 400 Ω load across CH1+ and CH2−. Load sees 40 V, draws ~100 mA.',
      psu: { mode: 'series', ch1: { setV: 20, setI: 0.3, ovp: null }, ch2: { setV: 0, setI: 0.3, ovp: null } },
      jacks: [
        { ...CH1_P, x: 150, y: 80, label: '+40V', sublabel: 'CH1+' },
        { ...CH2_N, x: 750, y: 80, label: '0V', sublabel: 'CH2−' },
      ],
      components: {
        r1: { type: 'resistor', pos: { x: 400, y: 200, orient: 'h' }, props: { R: 400 }, editable: true, label: 'Load' },
      },
      wires: [
        { from: 'psu:CH1+', to: 'r1:0', via: [[150, 200]], color: 'red' },
        { from: 'r1:1', to: 'psu:CH2-', via: [[750, 200]], color: 'black' },
      ],
    },

    '7.3': {
      title: '7.3 · 4 A motor in parallel mode',
      desc: 'Parallel mode doubles the current ceiling (up to 6 A). This motor draws ~4 A at 12 V — more than one channel alone could supply.',
      psu: { mode: 'parallel', ch1: { setV: 12, setI: 2.0, ovp: null }, ch2: { setV: 0, setI: 0.3, ovp: null } },
      jacks: [
        { ...CH1_P, x: 200, y: 80, label: 'CH1+ ∥ CH2+' },
        { ...CH1_N, x: 700, y: 80, label: 'CH1− ∥ CH2−' },
      ],
      components: {
        m1: { type: 'motor', pos: { x: 420, y: 220, orient: 'h' }, props: { R: 3 }, editable: true, label: 'DC motor' },
      },
      wires: [
        { from: 'psu:CH1+', to: 'm1:0', via: [[200, 220]], color: 'red' },
        { from: 'm1:1', to: 'psu:CH1-', via: [[700, 220]], color: 'black' },
      ],
    },
  };

  return { circuits, render, toSolverCircuit, Symbols, fmtR, fmtV, fmtA };
})();
