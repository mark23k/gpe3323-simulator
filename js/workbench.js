// Workbench: SVG canvas with PSU terminal nodes at the top, parts you can
// drag, and wires you draw by clicking terminals.

const Workbench = (() => {

  const svgNS = 'http://www.w3.org/2000/svg';

  // --- State ---
  const state = {
    parts: [],       // { id, type, x, y, props, nodes:[] }
    wires: [],       // { id, a: nodeId, b: nodeId, path?: [{x,y}] }
    psuAnchors: [],  // top-row fixed PSU terminal nodes
    selected: null,  // { kind: 'part'|'wire'|'anchor', id }
    wiringFrom: null, // { nodeId, x, y } when a wire is in progress
    mouseWorld: { x: 0, y: 0 },
    results: null,   // last solver result
    nextWireId: 1,
  };

  let canvas, statusBar;
  let partsLayer, wiresLayer, anchorsLayer, ghostLayer;
  let onPartChangeCb = () => {};
  let onSelectCb = () => {};

  // PSU terminal layout along top of canvas
  // ids: 'psu:CH1+' etc. must match solver expectations
  const PSU_TERMINALS = [
    { id: 'psu:CH1+', label: 'CH1 +', color: '#e2302a', group: 'CH1' },
    { id: 'psu:CH1-', label: 'CH1 −', color: '#333',    group: 'CH1' },
    { id: 'psu:GND',  label: 'GND',   color: '#30a851', group: 'GND' },
    { id: 'psu:CH2+', label: 'CH2 +', color: '#e2302a', group: 'CH2' },
    { id: 'psu:CH2-', label: 'CH2 −', color: '#333',    group: 'CH2' },
    { id: 'psu:CH3+', label: 'CH3 +', color: '#e2302a', group: 'CH3' },
    { id: 'psu:CH3-', label: 'CH3 −', color: '#333',    group: 'CH3' },
  ];

  function init(options = {}) {
    canvas = document.getElementById('canvas');
    statusBar = document.getElementById('statusBar');
    onPartChangeCb = options.onChange || (() => {});
    onSelectCb = options.onSelect || (() => {});

    // Layers
    anchorsLayer = document.createElementNS(svgNS, 'g');
    wiresLayer = document.createElementNS(svgNS, 'g');
    partsLayer = document.createElementNS(svgNS, 'g');
    ghostLayer = document.createElementNS(svgNS, 'g');
    canvas.appendChild(wiresLayer);
    canvas.appendChild(partsLayer);
    canvas.appendChild(anchorsLayer);
    canvas.appendChild(ghostLayer);

    setupAnchors();
    setupEvents();
    render();
  }

  function setupAnchors() {
    // Place PSU terminals at the top of the canvas, grouped into four "jack
    // blocks" (CH1 pair, GND, CH2 pair, CH3 pair) with a clear title on each.
    anchorsLayer.innerHTML = '';
    const bbox = canvas.getBoundingClientRect();
    const width = Math.max(bbox.width, 700);

    const groups = [
      { title: 'CH1',  items: ['psu:CH1+', 'psu:CH1-'] },
      { title: 'GND',  items: ['psu:GND'] },
      { title: 'CH2',  items: ['psu:CH2+', 'psu:CH2-'] },
      { title: 'CH3 (5V)', items: ['psu:CH3+', 'psu:CH3-'] },
    ];

    const groupGap = 24;
    const termGap = 50;
    // Compute total width needed
    const groupWidths = groups.map(g => Math.max(78, (g.items.length - 1) * termGap + 50));
    const totalWidth = groupWidths.reduce((a, b) => a + b, 0) + (groups.length - 1) * groupGap;
    const startX = Math.max(20, (width - totalWidth) / 2);
    const y = 50;

    let cursor = startX;
    groups.forEach((group, gi) => {
      const gw = groupWidths[gi];
      // Group background box + title
      const g = document.createElementNS(svgNS, 'g');
      g.setAttribute('class', 'psu-anchor');
      g.setAttribute('transform', `translate(${cursor}, 0)`);
      g.innerHTML = `
        <rect x="0" y="12" width="${gw}" height="74" rx="8" fill="#fff" stroke="#d1d5db" stroke-width="1.5"/>
        <text x="${gw/2}" y="28" text-anchor="middle" font-size="11" font-weight="700" fill="#374151">${group.title}</text>
      `;
      anchorsLayer.appendChild(g);

      // Each terminal
      group.items.forEach((termId, ti) => {
        const t = PSU_TERMINALS.find(x => x.id === termId);
        const tx = cursor + (gw - (group.items.length - 1) * termGap) / 2 + ti * termGap;
        const ty = y + 16;
        t._pos = { x: tx, y: ty };
        const sign = termId.endsWith('+') ? '+' : termId.endsWith('-') ? '−' : '';
        const tg = document.createElementNS(svgNS, 'g');
        tg.setAttribute('class', 'psu-anchor');
        tg.setAttribute('transform', `translate(${tx}, ${ty})`);
        tg.innerHTML = `
          <circle class="terminal psu-term" r="12" fill="${t.color}" stroke="#1f2228" stroke-width="2" data-psu-id="${termId}"/>
          <circle cx="0" cy="0" r="4" fill="#1a1a1a"/>
          <text y="24" text-anchor="middle" font-size="11" font-weight="700" fill="${t.color}">${sign || t.label}</text>
        `;
        anchorsLayer.appendChild(tg);
      });

      cursor += gw + groupGap;
    });
  }

  function setupEvents() {
    canvas.addEventListener('mousemove', e => {
      const p = toWorld(e);
      state.mouseWorld = p;
      if (state.wiringFrom) renderGhostWire();
    });

    canvas.addEventListener('click', e => {
      const target = e.target;
      // Click on a PSU anchor terminal
      if (target.classList && target.classList.contains('psu-term')) {
        const id = target.getAttribute('data-psu-id');
        handleTerminalClick(id);
        return;
      }
      // Click on a part terminal
      if (target.classList && target.classList.contains('terminal')) {
        const partG = target.closest('.part');
        if (partG) {
          const partId = partG.getAttribute('data-part-id');
          const termIdx = target.getAttribute('data-term');
          handleTerminalClick(`part:${partId}:${termIdx}`);
          return;
        }
      }
      // Click on a wire
      if (target.classList && target.classList.contains('wire')) {
        const wireId = target.getAttribute('data-wire-id');
        selectWire(wireId);
        return;
      }
      // Click on empty canvas: clear selection and cancel wiring
      if (target === canvas || target === anchorsLayer) {
        if (state.wiringFrom) {
          state.wiringFrom = null;
          renderGhostWire();
          setStatus('Wire cancelled.');
        } else {
          selectNothing();
        }
      }
    });

    canvas.addEventListener('contextmenu', e => {
      e.preventDefault();
      const partG = e.target.closest('.part');
      if (partG) {
        const partId = partG.getAttribute('data-part-id');
        deletePart(partId);
        return;
      }
      if (e.target.classList && e.target.classList.contains('wire')) {
        const wireId = e.target.getAttribute('data-wire-id');
        deleteWire(wireId);
        return;
      }
    });

    // Drag parts
    let dragging = null;
    canvas.addEventListener('mousedown', e => {
      if (e.button !== 0) return;
      const partG = e.target.closest('.part');
      if (!partG) return;
      // Don't drag if the mousedown was on a terminal
      if (e.target.classList && e.target.classList.contains('terminal')) return;
      const partId = partG.getAttribute('data-part-id');
      const part = state.parts.find(p => p.id === partId);
      if (!part) return;
      const start = toWorld(e);
      dragging = { partId, offsetX: start.x - part.x, offsetY: start.y - part.y, moved: false };
      selectPart(partId);
    });
    window.addEventListener('mousemove', e => {
      if (!dragging) return;
      const p = toWorld(e);
      const part = state.parts.find(x => x.id === dragging.partId);
      if (!part) return;
      part.x = Math.round((p.x - dragging.offsetX) / 10) * 10;
      part.y = Math.round((p.y - dragging.offsetY) / 10) * 10;
      dragging.moved = true;
      renderParts();
      renderWires();
    });
    window.addEventListener('mouseup', () => {
      if (dragging && dragging.moved) onPartChangeCb();
      dragging = null;
    });

    // Delete key
    window.addEventListener('keydown', e => {
      if (e.key === 'Delete' || e.key === 'Backspace') {
        if (document.activeElement && (document.activeElement.tagName === 'INPUT' || document.activeElement.tagName === 'SELECT')) return;
        if (state.selected) {
          if (state.selected.kind === 'part') deletePart(state.selected.id);
          else if (state.selected.kind === 'wire') deleteWire(state.selected.id);
        }
      }
      if (e.key === 'Escape') {
        state.wiringFrom = null;
        renderGhostWire();
        selectNothing();
      }
    });

    // Resize
    window.addEventListener('resize', () => {
      setupAnchors();
      render();
    });
  }

  function toWorld(e) {
    const bbox = canvas.getBoundingClientRect();
    return { x: e.clientX - bbox.left, y: e.clientY - bbox.top };
  }

  function nodePosition(nodeId) {
    if (nodeId.startsWith('psu:')) {
      const t = PSU_TERMINALS.find(t => t.id === nodeId);
      return t ? t._pos : { x: 0, y: 0 };
    }
    if (nodeId.startsWith('part:')) {
      const [, partId, termIdxStr] = nodeId.split(':');
      const part = state.parts.find(p => p.id === partId);
      if (!part) return { x: 0, y: 0 };
      const def = Components.types[part.type];
      const term = def.terminals[+termIdxStr];
      return { x: part.x + term.x, y: part.y + term.y };
    }
    return { x: 0, y: 0 };
  }

  function handleTerminalClick(nodeId) {
    if (!state.wiringFrom) {
      const pos = nodePosition(nodeId);
      state.wiringFrom = { nodeId, ...pos };
      setStatus(`Wiring from ${prettyNodeName(nodeId)}. Click another terminal to connect, or press Esc to cancel.`);
      renderGhostWire();
    } else {
      if (state.wiringFrom.nodeId === nodeId) {
        state.wiringFrom = null;
        setStatus('Wire cancelled.');
        renderGhostWire();
        return;
      }
      // Create wire
      const wire = {
        id: 'w' + (state.nextWireId++),
        a: state.wiringFrom.nodeId,
        b: nodeId,
      };
      state.wires.push(wire);
      state.wiringFrom = null;
      renderGhostWire();
      renderWires();
      setStatus(`Wire added: ${prettyNodeName(wire.a)} ↔ ${prettyNodeName(wire.b)}`);
      onPartChangeCb();
    }
  }

  function prettyNodeName(nodeId) {
    if (nodeId.startsWith('psu:')) return nodeId.slice(4);
    if (nodeId.startsWith('part:')) {
      const [, pid, idx] = nodeId.split(':');
      const part = state.parts.find(p => p.id === pid);
      if (!part) return nodeId;
      return `${Components.types[part.type].name} (${idx === '0' ? 'left' : 'right'})`;
    }
    return nodeId;
  }

  function addPart(type, x = 200, y = 200) {
    const part = Components.make(type, x, y);
    state.parts.push(part);
    renderParts();
    selectPart(part.id);
    onPartChangeCb();
    setStatus(`${Components.types[type].name} placed. Drag to move; click a terminal to wire.`);
    return part;
  }

  function deletePart(partId) {
    state.parts = state.parts.filter(p => p.id !== partId);
    state.wires = state.wires.filter(w =>
      !w.a.startsWith(`part:${partId}:`) && !w.b.startsWith(`part:${partId}:`)
    );
    if (state.selected && state.selected.id === partId) selectNothing();
    renderParts();
    renderWires();
    onPartChangeCb();
    setStatus('Part deleted.');
  }

  function deleteWire(wireId) {
    state.wires = state.wires.filter(w => w.id !== wireId);
    if (state.selected && state.selected.id === wireId) selectNothing();
    renderWires();
    onPartChangeCb();
    setStatus('Wire deleted.');
  }

  function clearAll() {
    state.parts = [];
    state.wires = [];
    state.wiringFrom = null;
    selectNothing();
    render();
    onPartChangeCb();
    setStatus('Workbench cleared.');
  }

  function selectPart(partId) {
    state.selected = { kind: 'part', id: partId };
    renderParts();
    onSelectCb(state.selected);
  }
  function selectWire(wireId) {
    state.selected = { kind: 'wire', id: wireId };
    renderWires();
    onSelectCb(state.selected);
  }
  function selectNothing() {
    state.selected = null;
    renderParts();
    renderWires();
    onSelectCb(null);
  }

  function setStatus(msg) {
    if (statusBar) statusBar.textContent = msg;
  }

  // --- Rendering ---

  function render() {
    renderParts();
    renderWires();
  }

  function renderParts() {
    partsLayer.innerHTML = '';
    for (const part of state.parts) {
      const g = document.createElementNS(svgNS, 'g');
      g.setAttribute('class', 'part' + (state.selected && state.selected.kind === 'part' && state.selected.id === part.id ? ' part-selected' : ''));
      g.setAttribute('transform', `translate(${part.x}, ${part.y})`);
      g.setAttribute('data-part-id', part.id);
      const def = Components.types[part.type];
      const result = state.results?.partResults?.get(part.id);
      def.draw(g, part, result);
      partsLayer.appendChild(g);
    }
  }

  function renderWires() {
    wiresLayer.innerHTML = '';
    for (const wire of state.wires) {
      const a = nodePosition(wire.a);
      const b = nodePosition(wire.b);
      // Route: simple orthogonal path (one bend midway)
      const midX = (a.x + b.x) / 2;
      const d = `M ${a.x} ${a.y} L ${midX} ${a.y} L ${midX} ${b.y} L ${b.x} ${b.y}`;
      const path = document.createElementNS(svgNS, 'path');
      // Classify wire color based on + or - terminal
      let cls = 'wire';
      if (wire.a.includes('+') || wire.b.includes('+')) cls += ' red';
      else if (wire.a.includes('-') || wire.b.includes('-')) cls += ' black';
      if (state.selected && state.selected.kind === 'wire' && state.selected.id === wire.id) cls += ' selected';
      // Live current coloring
      if (state.results && state.results.outputOn) {
        // heuristic: color intensity based on voltage at either end
        const nA = state.results.getNode?.(wire.a);
        const nB = state.results.getNode?.(wire.b);
        if (nA !== undefined && nB !== undefined) {
          const vA = state.results.nodeVoltages[nA] ?? 0;
          const vB = state.results.nodeVoltages[nB] ?? 0;
          const mag = Math.max(Math.abs(vA), Math.abs(vB));
          if (mag > 10) cls += ' wire-live-high';
          else if (mag > 1) cls += ' wire-live-mid';
        }
      }
      path.setAttribute('class', cls);
      path.setAttribute('d', d);
      path.setAttribute('data-wire-id', wire.id);
      wiresLayer.appendChild(path);
    }
  }

  function renderGhostWire() {
    ghostLayer.innerHTML = '';
    if (!state.wiringFrom) return;
    const a = state.wiringFrom;
    const b = state.mouseWorld;
    const midX = (a.x + b.x) / 2;
    const path = document.createElementNS(svgNS, 'path');
    path.setAttribute('class', 'ghost-wire');
    path.setAttribute('d', `M ${a.x} ${a.y} L ${midX} ${a.y} L ${midX} ${b.y} L ${b.x} ${b.y}`);
    ghostLayer.appendChild(path);
  }

  function updateResults(results) {
    state.results = results;
    renderParts();
    renderWires();
  }

  function getCircuit() {
    return {
      parts: state.parts.map(p => ({
        id: p.id,
        type: p.type,
        props: p.props,
        nodes: p.nodes,
      })),
      wires: state.wires.slice(),
    };
  }

  function getSelected() { return state.selected; }
  function getParts() { return state.parts; }

  function loadCircuit(data) {
    state.parts = data.parts.map(p => ({
      id: p.id || ('p' + Math.random().toString(36).slice(2, 10)),
      type: p.type,
      x: p.x,
      y: p.y,
      props: { ...Components.types[p.type].defaults, ...p.props },
      get nodes() { return [`part:${this.id}:0`, `part:${this.id}:1`]; }
    }));
    state.wires = data.wires.map(w => ({
      id: w.id || ('w' + (state.nextWireId++)),
      a: w.a, b: w.b,
    }));
    selectNothing();
    state.wiringFrom = null;
    render();
    onPartChangeCb();
  }

  return {
    init, addPart, deletePart, deleteWire, clearAll,
    selectPart, selectWire, selectNothing, getSelected, getParts,
    updateResults, getCircuit, loadCircuit, setStatus,
  };
})();
