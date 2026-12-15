// Main app: PSU controls, lab tabs, schematic renderer, and the jumper-wire UI
// that connects device jacks (HTML) to circuit lugs (SVG) via a full-page overlay.

(function main() {
  let currentLab = '6.1';
  let currentCircuit = null;
  let solverResult = null;

  // User-pulled jumper wires: array of { id, jack, lug, color }
  let userWires = [];
  let nextWireId = 1;
  // Wire-in-progress state
  let wiring = null; // { source: 'jack'|'lug', id, color }

  const svgNS = 'http://www.w3.org/2000/svg';

  function cloneCircuit(src) {
    return {
      ...src,
      components: Object.fromEntries(
        Object.entries(src.components).map(([k, v]) => [k, { ...v, props: { ...v.props }, pos: { ...v.pos } }])
      ),
      internalWires: src.internalWires.map(w => ({ ...w })),
      inputs: src.inputs.map(i => ({ ...i })),
    };
  }

  // ---------- PSU wiring ----------
  PSU.init();
  PSU.subscribe(scheduleSolve);

  document.getElementById('btnPower').addEventListener('click', PSU.togglePower);
  document.getElementById('btnOnOff').addEventListener('click', PSU.toggleOutput);
  document.getElementById('btnCh1').addEventListener('click', () => PSU.setChannel(1));
  document.getElementById('btnCh2').addEventListener('click', () => PSU.setChannel(2));
  document.getElementById('btnSeries').addEventListener('click', () => {
    const cur = PSU.getState().mode;
    PSU.setMode(cur === 'series' || cur === 'parallel' ? 'independent' : 'series');
  });
  document.getElementById('btnParallel').addEventListener('click', () => {
    const cur = PSU.getState().mode;
    PSU.setMode(cur === 'parallel' ? 'series' : 'parallel');
  });

  // OVP: short press toggles/sets, long press locks
  let ovpT = 0;
  const btnOvp = document.getElementById('btnOvp');
  btnOvp.addEventListener('mousedown', () => { ovpT = Date.now(); });
  btnOvp.addEventListener('mouseup', () => {
    const held = Date.now() - ovpT;
    const ch = PSU.getState().selectedChannel;
    const cRef = ch === 1 ? PSU.getState().ch1 : PSU.getState().ch2;
    if (held > 500) { PSU.toggleLock(); return; }
    if (cRef.ovp !== null) PSU.setOvp(ch, null);
    else {
      const v = prompt(`OVP for CH${ch} (1–36 V), cancel for off:`, '10');
      if (v !== null) PSU.setOvp(ch, Math.max(1, Math.min(36, parseFloat(v) || 10)));
    }
  });

  // ---------- Lab tabs ----------
  document.querySelectorAll('.lab-tab').forEach(tab => {
    tab.addEventListener('click', () => switchLab(tab.getAttribute('data-lab')));
  });

  document.getElementById('btnApplySettings').addEventListener('click', () => {
    if (!currentCircuit) return;
    PSU.applySettings(Circuits.circuits[currentLab].psu);
    const s = PSU.getState();
    s.outputOn = true;
    PSU.renderOutputButton();
    scheduleSolve();
  });

  function switchLab(labId) {
    const def = Circuits.circuits[labId];
    if (!def) return;
    currentLab = labId;
    currentCircuit = cloneCircuit(def);
    userWires = [];
    cancelWiring();

    document.querySelectorAll('.lab-tab').forEach(t => {
      t.classList.toggle('active', t.getAttribute('data-lab') === labId);
    });
    document.getElementById('labTitle').textContent = def.title;
    document.getElementById('labDesc').textContent = def.desc;

    PSU.applySettings(def.psu);
    const s = PSU.getState();
    s.outputOn = false;
    PSU.renderOutputButton();

    scheduleSolve();
    renderSchematic();
    renderSidebar();
    renderUserWires();
  }

  // ---------- Device jack click handlers ----------
  document.querySelectorAll('.jack').forEach(jack => {
    jack.addEventListener('click', () => {
      const jackId = jack.getAttribute('data-jack');
      if (!jackId) return;
      handleJackClick(jackId, jack);
    });
  });

  function handleJackClick(jackId, jackEl) {
    if (wiring && wiring.source === 'lug') {
      // Complete wire: lug -> jack
      addUserWire(jackId, wiring.id, wiring.color);
      cancelWiring();
      return;
    }
    if (wiring && wiring.source === 'jack' && wiring.id === jackId) {
      cancelWiring();
      return;
    }
    // Start wire from jack
    const color = jackId.endsWith('+') ? 'red' : jackId.endsWith('-') ? 'black' : 'green';
    wiring = { source: 'jack', id: jackId, color, el: jackEl };
    highlightArmed();
    showStatus(`Pulling a wire from <strong>${prettyJack(jackId)}</strong> — click a lug on the circuit to connect, or press <kbd>Esc</kbd> to cancel.`);
    renderUserWires();
  }

  function prettyJack(id) {
    return id.replace('psu:', '').replace('+', ' +').replace('-', ' −');
  }
  function prettyLug(id, circuit) {
    const l = circuit.inputs.find(x => x.id === id);
    return l ? `"${l.label}" lug` : id;
  }

  // ---------- Schematic (delegated click for lugs) ----------
  function renderSchematic() {
    const svg = document.getElementById('schematic');
    if (!svg || !currentCircuit) return;
    Circuits.render(svg, currentCircuit, userWires, solverResult);
    // Re-attach click handlers to lugs
    svg.querySelectorAll('.sch-lug').forEach(lug => {
      lug.addEventListener('click', e => {
        const lugId = lug.getAttribute('data-lug-id');
        handleLugClick(lugId, lug);
      });
    });
  }

  function handleLugClick(lugId, lugEl) {
    if (wiring && wiring.source === 'jack') {
      // Complete wire: jack -> lug
      addUserWire(wiring.id, lugId, wiring.color);
      cancelWiring();
      return;
    }
    if (wiring && wiring.source === 'lug' && wiring.id === lugId) {
      cancelWiring();
      return;
    }
    // Start wire from lug
    const lug = currentCircuit.inputs.find(l => l.id === lugId);
    const color = lug ? lug.color : 'black';
    wiring = { source: 'lug', id: lugId, color };
    highlightArmed();
    showStatus(`Pulling from the <strong>"${lug.label}"</strong> lug — click a jack on the device to connect.`);
    renderUserWires();
  }

  function addUserWire(jackId, lugId, color) {
    // Prevent duplicate wires on same lug (lugs should only have one PSU connection normally)
    // Multiple wires to same lug are OK (shared ground pattern), so don't dedupe lugs.
    // But avoid exact duplicates:
    if (userWires.some(w => w.jack === jackId && w.lug === lugId)) return;
    userWires.push({ id: 'uw' + (nextWireId++), jack: jackId, lug: lugId, color });
    scheduleSolve();
    renderUserWires();
    renderSchematic();
  }

  function removeUserWire(wireId) {
    userWires = userWires.filter(w => w.id !== wireId);
    scheduleSolve();
    renderUserWires();
    renderSchematic();
  }

  function cancelWiring() {
    wiring = null;
    highlightArmed();
    hideStatus();
    renderUserWires();
  }

  function highlightArmed() {
    document.querySelectorAll('.jack').forEach(j =>
      j.classList.toggle('jack-armed', wiring && wiring.source === 'jack' && wiring.id === j.getAttribute('data-jack'))
    );
    document.querySelectorAll('.sch-lug').forEach(l =>
      l.classList.toggle('armed', wiring && wiring.source === 'lug' && wiring.id === l.getAttribute('data-lug-id'))
    );
    // Mark connected jacks
    const connectedJacks = new Set(userWires.map(w => w.jack));
    document.querySelectorAll('.jack').forEach(j => {
      j.classList.toggle('jack-connected', connectedJacks.has(j.getAttribute('data-jack')));
    });
  }

  function showStatus(html) {
    let el = document.getElementById('wireStatus');
    if (!el) {
      el = document.createElement('div');
      el.id = 'wireStatus';
      el.className = 'wire-status';
      document.body.appendChild(el);
    }
    el.innerHTML = html;
    el.classList.remove('hidden');
  }
  function hideStatus() {
    const el = document.getElementById('wireStatus');
    if (el) el.classList.add('hidden');
  }

  // ---------- Wire rendering ----------
  function pointInAppCoords(el) {
    // Return the CENTER of the element, in app-container coordinates.
    const app = document.querySelector('.app');
    if (!app || !el) return { x: 0, y: 0 };
    const appR = app.getBoundingClientRect();
    const r = el.getBoundingClientRect();
    return {
      x: r.left + r.width / 2 - appR.left + app.scrollLeft,
      y: r.top + r.height / 2 - appR.top + app.scrollTop,
    };
  }

  function lugPointInApp(lugId) {
    const svg = document.getElementById('schematic');
    const g = svg?.querySelector(`[data-lug-id="${lugId}"]`);
    if (!g) return { x: 0, y: 0 };
    return pointInAppCoords(g);
  }
  function jackPointInApp(jackId) {
    const el = document.querySelector(`[data-jack="${jackId}"]`);
    return el ? pointInAppCoords(el) : { x: 0, y: 0 };
  }

  function smoothWirePath(a, b) {
    // Smooth cubic bezier that sags a bit (looks like a real cable)
    const midY = (a.y + b.y) / 2;
    const dx = b.x - a.x;
    const sag = Math.min(80, Math.abs(dx) * 0.25 + 30);
    const c1 = { x: a.x, y: a.y + sag };
    const c2 = { x: b.x, y: b.y - sag * 0.3 };
    return `M ${a.x} ${a.y} C ${c1.x} ${c1.y}, ${c2.x} ${c2.y}, ${b.x} ${b.y}`;
  }

  function renderUserWires() {
    const layer = document.getElementById('wireLayer');
    if (!layer) return;
    const app = document.querySelector('.app');
    layer.setAttribute('width', app.clientWidth);
    layer.setAttribute('height', app.scrollHeight);
    layer.setAttribute('viewBox', `0 0 ${app.clientWidth} ${app.scrollHeight}`);
    layer.innerHTML = '';

    const outputOn = PSU.getState().outputOn && PSU.getState().powerOn;
    for (const w of userWires) {
      const a = jackPointInApp(w.jack);
      const b = lugPointInApp(w.lug);
      const live = outputOn ? 'live' : '';
      const path = document.createElementNS(svgNS, 'path');
      path.setAttribute('d', smoothWirePath(a, b));
      path.setAttribute('class', `user-wire ${w.color} ${live}`);
      path.setAttribute('data-wire-id', w.id);
      path.addEventListener('click', (e) => {
        e.stopPropagation();
        removeUserWire(w.id);
      });
      // Tooltip
      const title = document.createElementNS(svgNS, 'title');
      title.textContent = `${prettyJack(w.jack)} ↔ lug ${w.lug.replace('in:', '')} — click to remove`;
      path.appendChild(title);
      layer.appendChild(path);
    }

    // Ghost wire following cursor while wiring
    if (wiring && window.__mouseAppPos) {
      const a = wiring.source === 'jack'
        ? jackPointInApp(wiring.id)
        : lugPointInApp(wiring.id);
      const b = window.__mouseAppPos;
      const ghost = document.createElementNS(svgNS, 'path');
      ghost.setAttribute('d', smoothWirePath(a, b));
      ghost.setAttribute('class', 'ghost-wire');
      layer.appendChild(ghost);
    }

    highlightArmed();
  }

  // Track mouse for ghost wire
  window.addEventListener('mousemove', e => {
    const app = document.querySelector('.app');
    const r = app.getBoundingClientRect();
    window.__mouseAppPos = {
      x: e.clientX - r.left + app.scrollLeft,
      y: e.clientY - r.top + app.scrollTop,
    };
    if (wiring) renderUserWires();
  });

  // Click-away cancels wiring
  document.addEventListener('click', e => {
    if (!wiring) return;
    // If click wasn't on a jack, lug, or user-wire, cancel
    const onJack = e.target.closest('[data-jack]');
    const onLug = e.target.closest('.sch-lug');
    const onWire = e.target.classList && e.target.classList.contains('user-wire');
    if (!onJack && !onLug && !onWire) cancelWiring();
  }, true);

  window.addEventListener('keydown', e => {
    if (e.key === 'Escape') cancelWiring();
  });

  window.addEventListener('resize', renderUserWires);
  window.addEventListener('scroll', renderUserWires);

  // ---------- Sidebar: editable fields + readings ----------
  function renderSidebar() {
    const sidebar = document.getElementById('labSidebar');
    if (!currentCircuit) { sidebar.innerHTML = ''; return; }

    const chunks = [];
    chunks.push('<h4>Wiring progress</h4>');
    const connected = userWires.length;
    const needed = currentCircuit.inputs.length;
    chunks.push(`<div class="hint-box">${connected} of ${needed} lugs wired to the device.
      ${connected < needed ? ' Click a jack on the device, then click the matching lug.' : ' All lugs connected — press On/Off.'}</div>`);

    chunks.push('<h4>Components</h4>');
    for (const [cid, comp] of Object.entries(currentCircuit.components)) {
      const label = comp.label || cid;
      const result = solverResult?.partResults?.get(cid);
      const readingHtml = result ? `
        <div class="reading-box">
          <div class="rb-name">${label}</div>
          <div class="rb-vals">
            <span>V: ${Circuits.fmtV(Math.abs(result.V))}</span>
            <span>I: ${Circuits.fmtA(Math.abs(result.I))}</span>
          </div>
        </div>` : '';

      let editor = '';
      if (comp.editable) {
        if (comp.type === 'resistor' || comp.type === 'lamp' || comp.type === 'motor') {
          editor = `<div class="sidebar-row">
            <label>${label}</label>
            <input type="number" min="1" max="1000000" step="1" value="${comp.props.R}" data-edit="${cid}:R">
            <span class="unit">Ω</span>
          </div>`;
        } else if (comp.type === 'led') {
          editor = `<div class="sidebar-row">
            <label>${label} color</label>
            <select data-edit="${cid}:color">
              ${['red','green','blue','yellow','white'].map(c =>
                `<option value="${c}" ${c===comp.props.color?'selected':''}>${c}</option>`).join('')}
            </select>
            <span></span>
          </div>
          <div class="sidebar-row">
            <label>Vf</label>
            <input type="number" min="1" max="4" step="0.1" value="${comp.props.Vf}" data-edit="${cid}:Vf">
            <span class="unit">V</span>
          </div>`;
        }
      }
      chunks.push(editor + readingHtml);
    }

    chunks.push('<h4>Channel status</h4>');
    const psu = PSU.getState();
    const outputOn = psu.outputOn && psu.powerOn;
    function chStatus(chNum, r, setV, setI) {
      if (!outputOn) return `<div class="reading-box"><div class="rb-name">CH${chNum}</div><div>outputs off</div></div>`;
      const inCC = r && r.mode === 'CC';
      const flag = inCC ? '<span style="color:#ff6a4a;font-weight:bold;">CC — voltage limited!</span>' : '<span style="color:#6adb6a;font-weight:bold;">CV — normal</span>';
      const note = inCC
        ? `<div style="font-size:10px;color:#889;margin-top:4px;">Load wants more than ${setI.toFixed(3)} A at ${setV} V. Supply is holding current at the limit and voltage dropped to ${r.V.toFixed(2)} V.</div>`
        : (r && r.I > 0.0001 ? `<div style="font-size:10px;color:#889;margin-top:4px;">Load draws ${Circuits.fmtA(r.I)}. Raise the voltage or lower the current limit to see CC mode.</div>` : '');
      return `<div class="reading-box">
        <div class="rb-name">CH${chNum} — ${flag}</div>
        <div class="rb-vals">
          <span>V: ${(r?.V ?? 0).toFixed(2)} V</span>
          <span>I: ${(r?.I ?? 0).toFixed(3)} A</span>
        </div>
        ${note}
      </div>`;
    }
    if (psu.mode === 'independent') {
      chunks.push(chStatus(1, solverResult?.channelResults?.get(1), psu.ch1.setV, psu.ch1.setI));
      if (psu.ch2.setV > 0) chunks.push(chStatus(2, solverResult?.channelResults?.get(2), psu.ch2.setV, psu.ch2.setI));
    } else if (psu.mode === 'series') {
      const r = solverResult?.channelResults?.get(1);
      chunks.push(chStatus('1+2 (Series)', r, psu.ch1.setV * 2, psu.ch1.setI));
    } else {
      const r = solverResult?.channelResults?.get(12);
      chunks.push(chStatus('1∥2 (Parallel)', r, psu.ch1.setV, psu.ch1.setI * 2));
    }

    chunks.push('<h4>Suggested wiring</h4>');
    const hints = currentCircuit.inputs.map(l => `<strong>${l.label}</strong> → ${l.hint || '?'}`).join('<br>');
    chunks.push(`<div class="hint-box">${hints}</div>`);

    sidebar.innerHTML = chunks.join('');

    sidebar.querySelectorAll('[data-edit]').forEach(el => {
      el.addEventListener('input', () => {
        const [cid, field] = el.getAttribute('data-edit').split(':');
        let v = el.value;
        if (field === 'R' || field === 'Vf') v = parseFloat(v) || 0;
        if (field === 'R') v = Math.max(1, v);
        currentCircuit.components[cid].props[field] = v;
        scheduleSolve();
      });
    });
  }

  // ---------- Solver loop ----------
  let solveTimer = null;
  function scheduleSolve() {
    clearTimeout(solveTimer);
    solveTimer = setTimeout(doSolve, 16);
  }
  function doSolve() {
    if (!currentCircuit) return;
    const psu = PSU.getState();
    const solverCircuit = Circuits.toSolverCircuit(currentCircuit, userWires);
    try {
      solverResult = Solver.solve(psu, solverCircuit);
      for (const [chId, r] of solverResult.channelResults.entries()) {
        let ovp = null;
        if (chId === 1 || chId === 12) ovp = psu.ch1.ovp;
        else if (chId === 2) ovp = psu.ch2.ovp;
        if (ovp !== null && r.V >= ovp - 1e-6 && psu.outputOn) {
          PSU.trip(chId, `OVP ${ovp}V exceeded`);
          return;
        }
      }
      PSU.updateDisplay(solverResult);
      renderSchematic();
      renderSidebar();
      renderUserWires();
    } catch (e) { console.error(e); }
  }

  // ---------- Boot ----------
  switchLab('6.1');
})();
