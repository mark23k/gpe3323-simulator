// Wire everything together.

(function main() {
  Workbench.init({
    onChange: scheduleSolve,
    onSelect: updateInspector,
  });

  PSU.subscribe(scheduleSolve);
  PSU.renderOutputButton();

  // ---------- Output button ----------
  document.getElementById('btnOnOff').addEventListener('click', PSU.toggleOutput);

  // ---------- Channel inputs ----------
  function bindCh(chNum) {
    document.getElementById('ch' + chNum + 'v').addEventListener('input', e => {
      const v = Math.max(0, Math.min(32, parseFloat(e.target.value) || 0));
      PSU.setChValue(chNum, 'setV', v);
    });
    document.getElementById('ch' + chNum + 'i').addEventListener('input', e => {
      const i = Math.max(0.001, Math.min(3, parseFloat(e.target.value) || 0.001));
      PSU.setChValue(chNum, 'setI', i);
    });
    document.getElementById('ch' + chNum + 'ovp').addEventListener('input', e => {
      const raw = e.target.value.trim();
      const ovp = raw === '' ? null : Math.max(1, Math.min(36, parseFloat(raw) || 1));
      PSU.setChValue(chNum, 'ovp', ovp);
    });
  }
  bindCh(1);
  bindCh(2);

  // ---------- Mode buttons ----------
  document.querySelectorAll('.mode-opt').forEach(btn => {
    btn.addEventListener('click', () => PSU.setMode(btn.dataset.mode));
  });

  // ---------- Palette ----------
  document.querySelectorAll('.palette-item').forEach(btn => {
    btn.addEventListener('click', () => {
      const type = btn.getAttribute('data-add');
      const n = Workbench.getParts().length;
      const x = 180 + (n % 4) * 130;
      const y = 180 + Math.floor(n / 4) * 100;
      Workbench.addPart(type, x, y);
    });
  });

  // ---------- Presets ----------
  document.querySelectorAll('.preset-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      Presets.load(btn.getAttribute('data-preset'));
      syncInputsFromState();
    });
  });

  document.getElementById('btnClear').addEventListener('click', () => Workbench.clearAll());

  // Keep channel-input boxes in sync with PSU state (presets push values in)
  function syncInputsFromState() {
    const s = PSU.getState();
    document.getElementById('ch1v').value = s.ch1.setV;
    document.getElementById('ch1i').value = s.ch1.setI;
    document.getElementById('ch1ovp').value = s.ch1.ovp ?? '';
    document.getElementById('ch2v').value = s.ch2.setV;
    document.getElementById('ch2i').value = s.ch2.setI;
    document.getElementById('ch2ovp').value = s.ch2.ovp ?? '';
    document.querySelectorAll('.mode-opt').forEach(b => {
      b.classList.toggle('active', b.dataset.mode === s.mode);
    });
    PSU.renderOutputButton();
  }

  // ---------- Solver loop ----------
  let solveTimer = null;
  function scheduleSolve() {
    clearTimeout(solveTimer);
    solveTimer = setTimeout(doSolve, 16);
  }

  function doSolve() {
    const psu = PSU.getState();
    const circuit = Workbench.getCircuit();
    try {
      const result = Solver.solve(psu, circuit);
      Workbench.updateResults(result);
      PSU.updateReadouts(result);

      // OVP trip check
      for (const [chId, r] of result.channelResults.entries()) {
        let ovp = null;
        if (chId === 1 || chId === 12) ovp = psu.ch1.ovp;
        else if (chId === 2) ovp = psu.ch2.ovp;
        if (ovp !== null && r.V >= ovp - 1e-6 && psu.outputOn) {
          PSU.trip(chId, `OVP ${ovp}V exceeded`);
          Workbench.setStatus(`OVP tripped on CH${chId === 12 ? '1+2' : chId}: output off.`);
          return;
        }
      }

      updateInspector(Workbench.getSelected());
    } catch (e) {
      console.error(e);
      Workbench.setStatus('Solver error: ' + e.message);
    }
  }

  // ---------- Inspector ----------
  function updateInspector(sel) {
    const body = document.getElementById('inspectorBody');
    if (!sel) {
      body.innerHTML = `<p class="muted">Click a part or wire to edit or delete it.</p>`;
      return;
    }
    if (sel.kind === 'part') {
      const part = Workbench.getParts().find(p => p.id === sel.id);
      if (!part) return;
      const def = Components.types[part.type];
      const result = Workbench._lastResult?.partResults?.get(part.id);
      const fields = def.editFields(part, scheduleSolve);
      body.innerHTML = `
        <div style="font-weight:600;margin-bottom:8px;">${def.name}</div>
        ${fields.map((f, i) => renderField(f, i)).join('')}
        <div class="inspector-readout">
          <div><span class="k">Voltage:</span> ${result ? Components.fmtV(result.V) : '—'}</div>
          <div><span class="k">Current:</span> ${result ? Components.fmtA(result.I) : '—'}</div>
          <div><span class="k">Power:</span> ${result ? (Math.abs(result.V * result.I) * 1000).toFixed(1) + ' mW' : '—'}</div>
        </div>
        <button class="wb-btn danger" id="inspDelete">Delete</button>
      `;
      fields.forEach((f, i) => {
        const el = document.getElementById(`field_${i}`);
        if (!el) return;
        el.addEventListener('input', e => f.change(e.target.value));
        el.addEventListener('change', e => f.change(e.target.value));
      });
      document.getElementById('inspDelete').addEventListener('click', () => Workbench.deletePart(part.id));
    } else if (sel.kind === 'wire') {
      body.innerHTML = `
        <div style="font-weight:600;margin-bottom:8px;">Wire</div>
        <p class="muted">Zero-resistance connection.</p>
        <button class="wb-btn danger" id="inspDelete">Delete</button>
      `;
      document.getElementById('inspDelete').addEventListener('click', () => Workbench.deleteWire(sel.id));
    }
  }

  function renderField(f, i) {
    if (f.type === 'select') {
      return `<div class="inspector-field">
        <label>${f.label}</label>
        <select id="field_${i}">
          ${f.options.map(o => `<option value="${o}" ${o === f.value ? 'selected' : ''}>${o}</option>`).join('')}
        </select>
      </div>`;
    }
    return `<div class="inspector-field">
      <label>${f.label}</label>
      <input id="field_${i}" type="${f.type}" min="${f.min ?? ''}" max="${f.max ?? ''}" step="${f.step ?? ''}" value="${f.value}">
    </div>`;
  }

  // Monkey-patch so inspector can read the last result
  const origUpdate = Workbench.updateResults;
  Workbench.updateResults = function(r) { Workbench._lastResult = r; origUpdate(r); };

  // Initial
  doSolve();
  updateInspector(null);
})();
