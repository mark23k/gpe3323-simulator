// Component library: how each type is drawn, its default props, how it's edited.
// Each component has 2 terminal pins (index 0 and 1) at known offsets from its origin.

const Components = (() => {

  const TERM_R = 5; // terminal radius

  function fmtR(ohms) {
    if (ohms >= 1e6) return (ohms/1e6).toFixed(ohms >= 1e7 ? 0 : 1) + 'MΩ';
    if (ohms >= 1e3) return (ohms/1e3).toFixed(ohms >= 1e4 ? 0 : 1) + 'kΩ';
    return ohms.toFixed(0) + 'Ω';
  }
  function fmtV(v) {
    if (Math.abs(v) < 0.001) return '0V';
    if (Math.abs(v) < 1) return (v*1000).toFixed(1) + 'mV';
    return v.toFixed(2) + 'V';
  }
  function fmtA(a) {
    if (Math.abs(a) < 0.001) return (a*1e6).toFixed(0) + 'µA';
    if (Math.abs(a) < 1) return (a*1000).toFixed(1) + 'mA';
    return a.toFixed(3) + 'A';
  }

  const types = {

    resistor: {
      name: 'Resistor',
      defaults: { R: 1000 },
      size: { w: 80, h: 30 },
      terminals: [ {x: 0, y: 15}, {x: 80, y: 15} ],
      draw(g, part, result) {
        // Zigzag resistor
        g.innerHTML = `
          <rect class="part-hit" x="0" y="0" width="80" height="30" fill="transparent"/>
          <line x1="0" y1="15" x2="18" y2="15" stroke="#333" stroke-width="2"/>
          <polyline points="18,15 22,8 26,22 30,8 34,22 38,8 42,22 46,8 50,22 54,15"
                    fill="none" stroke="#333" stroke-width="2"/>
          <line x1="54" y1="15" x2="80" y2="15" stroke="#333" stroke-width="2"/>
          <text class="part-label" x="40" y="-4" text-anchor="middle">${fmtR(part.props.R)}</text>
          ${result ? `<text class="part-meter-reading" x="40" y="42" text-anchor="middle">${fmtV(result.V)} · ${fmtA(result.I)}</text>` : ''}
          <circle class="terminal" cx="0" cy="15" r="${TERM_R}" data-term="0"/>
          <circle class="terminal" cx="80" cy="15" r="${TERM_R}" data-term="1"/>
        `;
      },
      editFields(part, onChange) {
        return [
          { label: 'Resistance (Ω)', type: 'number', min: 1, max: 10000000, step: 1, value: part.props.R,
            change: v => { part.props.R = Math.max(1, +v); onChange(); } }
        ];
      }
    },

    led: {
      name: 'LED',
      defaults: { color: 'red', Vf: 2.0 },
      size: { w: 70, h: 30 },
      terminals: [ {x: 0, y: 15}, {x: 70, y: 15} ],
      draw(g, part, result) {
        const colors = { red: '#e74c3c', green: '#27ae60', blue: '#3498db', yellow: '#f1c40f', white: '#ecf0f1' };
        const fill = colors[part.props.color] ?? '#e74c3c';
        const on = result && result.I > 0.0005;
        g.innerHTML = `
          <rect class="part-hit" x="0" y="0" width="70" height="30" fill="transparent"/>
          <line x1="0" y1="15" x2="26" y2="15" stroke="#333" stroke-width="2"/>
          <polygon points="26,8 26,22 38,15" fill="${on ? fill : '#aaa'}" stroke="#333" stroke-width="1" class="${on ? 'led-glow' : ''}" style="color:${fill}"/>
          <line x1="38" y1="8" x2="38" y2="22" stroke="#333" stroke-width="2"/>
          <line x1="38" y1="15" x2="70" y2="15" stroke="#333" stroke-width="2"/>
          ${on ? `<path d="M42,8 L46,4 M44,14 L50,10 M45,20 L51,22" stroke="${fill}" stroke-width="1.5" fill="none"/>` : ''}
          <text class="part-label" x="35" y="-4" text-anchor="middle">LED ${part.props.color} · ${part.props.Vf}V</text>
          ${result ? `<text class="part-meter-reading" x="35" y="42" text-anchor="middle">${fmtV(result.V)} · ${fmtA(result.I)}</text>` : ''}
          <circle class="terminal" cx="0" cy="15" r="${TERM_R}" data-term="0"/>
          <circle class="terminal" cx="70" cy="15" r="${TERM_R}" data-term="1"/>
        `;
      },
      editFields(part, onChange) {
        return [
          { label: 'Color', type: 'select', options: ['red','green','blue','yellow','white'], value: part.props.color,
            change: v => {
              part.props.color = v;
              const vfs = { red: 2.0, green: 2.1, blue: 3.2, yellow: 2.1, white: 3.2 };
              part.props.Vf = vfs[v] ?? 2.0;
              onChange();
            }
          },
          { label: 'Forward voltage (V)', type: 'number', min: 1, max: 5, step: 0.1, value: part.props.Vf,
            change: v => { part.props.Vf = +v; onChange(); } }
        ];
      }
    },

    lamp: {
      name: 'Lamp',
      defaults: { R: 20 },
      size: { w: 60, h: 40 },
      terminals: [ {x: 0, y: 20}, {x: 60, y: 20} ],
      draw(g, part, result) {
        const brightness = result ? Math.min(1, Math.abs(result.V * result.I) / 2) : 0;
        const glow = brightness > 0.05;
        g.innerHTML = `
          <rect class="part-hit" x="0" y="0" width="60" height="40" fill="transparent"/>
          <line x1="0" y1="20" x2="20" y2="20" stroke="#333" stroke-width="2"/>
          <circle cx="30" cy="20" r="11" fill="${glow ? `rgba(255,220,100,${brightness})` : '#f8f8f0'}" stroke="#333" stroke-width="1.5" class="${glow ? 'led-glow' : ''}" style="color:#fc0"/>
          <path d="M23 16 L37 24 M37 16 L23 24" stroke="#555" stroke-width="1"/>
          <line x1="40" y1="20" x2="60" y2="20" stroke="#333" stroke-width="2"/>
          <text class="part-label" x="30" y="-4" text-anchor="middle">Lamp ${fmtR(part.props.R)}</text>
          ${result ? `<text class="part-meter-reading" x="30" y="48" text-anchor="middle">${fmtV(result.V)} · ${fmtA(result.I)}</text>` : ''}
          <circle class="terminal" cx="0" cy="20" r="${TERM_R}" data-term="0"/>
          <circle class="terminal" cx="60" cy="20" r="${TERM_R}" data-term="1"/>
        `;
      },
      editFields(part, onChange) {
        return [
          { label: 'Resistance (Ω)', type: 'number', min: 0.1, max: 10000, step: 0.1, value: part.props.R,
            change: v => { part.props.R = Math.max(0.1, +v); onChange(); } }
        ];
      }
    },

    motor: {
      name: 'Motor',
      defaults: { R: 8 },
      size: { w: 60, h: 40 },
      terminals: [ {x: 0, y: 20}, {x: 60, y: 20} ],
      draw(g, part, result) {
        const spinning = result && Math.abs(result.I) > 0.1;
        g.innerHTML = `
          <rect class="part-hit" x="0" y="0" width="60" height="40" fill="transparent"/>
          <line x1="0" y1="20" x2="18" y2="20" stroke="#333" stroke-width="2"/>
          <circle cx="30" cy="20" r="12" fill="#fff" stroke="#333" stroke-width="1.5"/>
          <text x="30" y="24" text-anchor="middle" font-size="12" font-weight="bold" fill="#333">M</text>
          ${spinning ? `<circle cx="30" cy="20" r="14" fill="none" stroke="#2e7dd7" stroke-width="1" stroke-dasharray="3 2" opacity="0.6"><animateTransform attributeName="transform" type="rotate" from="0 30 20" to="360 30 20" dur="0.6s" repeatCount="indefinite"/></circle>` : ''}
          <line x1="42" y1="20" x2="60" y2="20" stroke="#333" stroke-width="2"/>
          <text class="part-label" x="30" y="-4" text-anchor="middle">Motor ${fmtR(part.props.R)}</text>
          ${result ? `<text class="part-meter-reading" x="30" y="48" text-anchor="middle">${fmtV(result.V)} · ${fmtA(result.I)}</text>` : ''}
          <circle class="terminal" cx="0" cy="20" r="${TERM_R}" data-term="0"/>
          <circle class="terminal" cx="60" cy="20" r="${TERM_R}" data-term="1"/>
        `;
      },
      editFields(part, onChange) {
        return [
          { label: 'Winding resistance (Ω)', type: 'number', min: 0.1, max: 1000, step: 0.1, value: part.props.R,
            change: v => { part.props.R = Math.max(0.1, +v); onChange(); } }
        ];
      }
    },

    voltmeter: {
      name: 'Voltmeter',
      defaults: {},
      size: { w: 60, h: 40 },
      terminals: [ {x: 0, y: 20}, {x: 60, y: 20} ],
      draw(g, part, result) {
        const reading = result ? fmtV(result.V) : '---';
        g.innerHTML = `
          <rect class="part-hit" x="0" y="0" width="60" height="40" fill="transparent"/>
          <line x1="0" y1="20" x2="18" y2="20" stroke="#333" stroke-width="2"/>
          <circle cx="30" cy="20" r="14" fill="#fff" stroke="#333" stroke-width="1.5"/>
          <text x="30" y="19" text-anchor="middle" font-size="9" fill="#666">V</text>
          <text x="30" y="30" text-anchor="middle" font-size="8" font-family="Menlo, monospace" font-weight="bold" fill="#111">${reading}</text>
          <line x1="42" y1="20" x2="60" y2="20" stroke="#333" stroke-width="2"/>
          <text class="part-label" x="30" y="-4" text-anchor="middle">Voltmeter (parallel)</text>
          <circle class="terminal" cx="0" cy="20" r="${TERM_R}" data-term="0"/>
          <circle class="terminal" cx="60" cy="20" r="${TERM_R}" data-term="1"/>
        `;
      },
      editFields() { return []; }
    },

    ammeter: {
      name: 'Ammeter',
      defaults: {},
      size: { w: 60, h: 40 },
      terminals: [ {x: 0, y: 20}, {x: 60, y: 20} ],
      draw(g, part, result) {
        const reading = result ? fmtA(result.I) : '---';
        g.innerHTML = `
          <rect class="part-hit" x="0" y="0" width="60" height="40" fill="transparent"/>
          <line x1="0" y1="20" x2="18" y2="20" stroke="#333" stroke-width="2"/>
          <circle cx="30" cy="20" r="14" fill="#fff" stroke="#333" stroke-width="1.5"/>
          <text x="30" y="19" text-anchor="middle" font-size="9" fill="#666">A</text>
          <text x="30" y="30" text-anchor="middle" font-size="8" font-family="Menlo, monospace" font-weight="bold" fill="#111">${reading}</text>
          <line x1="42" y1="20" x2="60" y2="20" stroke="#333" stroke-width="2"/>
          <text class="part-label" x="30" y="-4" text-anchor="middle">Ammeter (series)</text>
          <circle class="terminal" cx="0" cy="20" r="${TERM_R}" data-term="0"/>
          <circle class="terminal" cx="60" cy="20" r="${TERM_R}" data-term="1"/>
        `;
      },
      editFields() { return []; }
    },

    junction: {
      name: 'Junction',
      defaults: {},
      size: { w: 20, h: 20 },
      terminals: [ {x: 0, y: 10}, {x: 20, y: 10} ],
      draw(g, part, result) {
        g.innerHTML = `
          <rect class="part-hit" x="0" y="0" width="20" height="20" fill="transparent"/>
          <line x1="0" y1="10" x2="20" y2="10" stroke="#333" stroke-width="2"/>
          <circle cx="10" cy="10" r="4" fill="#333"/>
          <circle class="terminal" cx="0" cy="10" r="${TERM_R}" data-term="0"/>
          <circle class="terminal" cx="20" cy="10" r="${TERM_R}" data-term="1"/>
        `;
      },
      editFields() { return []; }
    },
  };

  function make(type, x = 100, y = 100) {
    const t = types[type];
    if (!t) throw new Error('Unknown type: ' + type);
    return {
      id: 'p' + Math.random().toString(36).slice(2, 10),
      type,
      x, y,
      props: { ...t.defaults },
      get nodes() {
        return [`part:${this.id}:0`, `part:${this.id}:1`];
      }
    };
  }

  return { types, make, fmtR, fmtV, fmtA };
})();
