// Main app: PSU controls + lab tabs + schematic renderer.

(function main() {
  let currentLab = '6.1';
  let currentCircuit = null;
  let solverResult = null;

  // ---- Deep-clone circuits so we can mutate component props per session ----
  function cloneCircuit(src) {
    return {
      ...src,
      components: Object.fromEntries(
        Object.entries(src.components).map(([k, v]) => [k, { ...v, props: { ...v.props }, pos: { ...v.pos } }])
      ),
      wires: src.wires.map(w => ({ ...w })),
      jacks: src.jacks.map(j => ({ ...j })),
    };
  }

  // ---- PSU chassis event wiring ----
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

  // OVP button: short press = prompt for value / disable; long press = lock
  let ovpT = 0;
  const btnOvp = document.getElementById('btnOvp');
  btnOvp.addEventListener('mousedown', () => { ovpT = Date.now(); });
  btnOvp.addEventListener('mouseup', () => {
    const held = Date.now() - ovpT;
    const ch = PSU.getState().selectedChannel;
    const cRef = ch === 1 ? PSU.getState().ch1 : PSU.getState().ch2;
    if (held > 500) {
      PSU.toggleLock();
      return;
    }
    if (cRef.ovp !== null) {
      PSU.setOvp(ch, null);
    } else {
      const v = prompt(`OVP threshold for CH${ch} in volts (1–36), or cancel to leave off:`, '10');
      if (v !== null) {
        const n = Math.max(1, Math.min(36, parseFloat(v) || 10));
        PSU.setOvp(ch, n);
      }
    }
  });

  // ---- Lab tab switching ----
  document.querySelectorAll('.lab-tab').forEach(tab => {
    tab.addEventListener('click', () => {
      const id = tab.getAttribute('data-lab');
      switchLab(id);
    });
  });

  // ---- Apply suggested settings button ----
  document.getElementById('btnApplySettings').addEventListener('click', () => {
    if (!currentCircuit) return;
    const def = Circuits.circuits[currentLab];
    PSU.applySettings(def.psu);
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

    document.querySelectorAll('.lab-tab').forEach(t => {
      t.classList.toggle('active', t.getAttribute('data-lab') === labId);
    });

    document.getElementById('labTitle').textContent = def.title;
    document.getElementById('labDesc').textContent = def.desc;

    // Power on but output off; let user press On/Off themselves
    PSU.applySettings(def.psu);
    const s = PSU.getState();
    s.outputOn = false;
    PSU.renderOutputButton();

    scheduleSolve();
    renderSidebar();
  }

  // ---- Sidebar: editable fields + readings ----
  function renderSidebar() {
    const sidebar = document.getElementById('labSidebar');
    if (!currentCircuit) { sidebar.innerHTML = ''; return; }

    const parts = [];
    parts.push('<h4>Components</h4>');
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
          editor = `
            <div class="sidebar-row">
              <label>${label}</label>
              <input type="number" min="1" max="1000000" step="1" value="${comp.props.R}" data-edit="${cid}:R">
              <span class="unit">Ω</span>
            </div>`;
        } else if (comp.type === 'led') {
          editor = `
            <div class="sidebar-row">
              <label>${label} color</label>
              <select data-edit="${cid}:color">
                ${['red','green','blue','yellow','white'].map(c =>
                  `<option value="${c}" ${c===comp.props.color?'selected':''}>${c}</option>`
                ).join('')}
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

      parts.push(editor + readingHtml);
    }

    parts.push('<h4>Suggested PSU settings</h4>');
    const def = Circuits.circuits[currentLab];
    const setup = [];
    if (def.psu.mode !== 'independent') setup.push(`<strong>Mode:</strong> ${def.psu.mode}`);
    if (def.psu.ch1) setup.push(`<strong>CH1:</strong> ${def.psu.ch1.setV ?? 0} V · ${(def.psu.ch1.setI ?? 0.3)} A limit`);
    if (def.psu.ch2 && def.psu.ch2.setV > 0) setup.push(`<strong>CH2:</strong> ${def.psu.ch2.setV} V · ${def.psu.ch2.setI} A limit`);
    parts.push(`<div class="hint-box">${setup.join('<br>')}</div>`);

    sidebar.innerHTML = parts.join('');

    // Bind edits
    sidebar.querySelectorAll('[data-edit]').forEach(el => {
      el.addEventListener('input', e => {
        const [cid, field] = el.getAttribute('data-edit').split(':');
        let v = el.value;
        if (field === 'R' || field === 'Vf') v = parseFloat(v) || 0;
        if (field === 'R') v = Math.max(1, v);
        currentCircuit.components[cid].props[field] = v;
        scheduleSolve();
      });
    });
  }

  // ---- Solver loop ----
  let solveTimer = null;
  function scheduleSolve() {
    clearTimeout(solveTimer);
    solveTimer = setTimeout(doSolve, 16);
  }

  function doSolve() {
    if (!currentCircuit) return;
    const psu = PSU.getState();
    const solverCircuit = Circuits.toSolverCircuit(currentCircuit);
    try {
      solverResult = Solver.solve(psu, solverCircuit);

      // OVP trip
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
    } catch (e) {
      console.error(e);
    }
  }

  function renderSchematic() {
    const svg = document.getElementById('schematic');
    if (!svg || !currentCircuit) return;
    Circuits.render(svg, currentCircuit, solverResult, true);
  }

  // ---- Boot ----
  switchLab('6.1');
})();
