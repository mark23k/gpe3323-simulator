// Wires everything together: events, solver loop, inspector panel.

(function main() {
  Workbench.init({
    onChange: scheduleSolve,
    onSelect: updateInspector,
  });

  PSU.selectChannel(1);
  PSU.subscribe(scheduleSolve);

  // ---------- Topbar / PSU buttons ----------
  document.getElementById('btnPower').addEventListener('click', PSU.togglePower);
  document.getElementById('btnOnOff').addEventListener('click', PSU.toggleOutput);
  document.getElementById('btnCh1').addEventListener('click', () => PSU.selectChannel(1));
  document.getElementById('btnCh2').addEventListener('click', () => PSU.selectChannel(2));

  document.getElementById('voltageKnob').addEventListener('input', e => {
    PSU.setVoltage(+e.target.value / 10);
  });
  document.getElementById('currentKnob').addEventListener('input', e => {
    PSU.setCurrent(+e.target.value / 100);
  });

  document.getElementById('btnSeries').addEventListener('click', () => {
    const cur = PSU.getState().mode;
    PSU.setMode(cur === 'series' ? 'independent' : 'series');
  });
  document.getElementById('btnParallel').addEventListener('click', () => {
    const cur = PSU.getState().mode;
    PSU.setMode(cur === 'parallel' ? 'independent' : 'parallel');
  });

  // OVP + Lock button: short click = toggle OVP enabled if set; long press = lock
  let ovpPressT = 0;
  const btnOvp = document.getElementById('btnOvp');
  btnOvp.addEventListener('mousedown', () => { ovpPressT = Date.now(); });
  btnOvp.addEventListener('mouseup', () => {
    const held = Date.now() - ovpPressT;
    if (held > 500) {
      PSU.toggleLock();
    } else {
      // Short: cycle OVP enabled on selected channel
      const s = PSU.getState();
      const ch = s.selectedChannel === 1 ? s.ch1 : s.ch2;
      if (ch.ovp !== null) {
        PSU.setOvp(s.selectedChannel, null);
      } else {
        openOvpModal();
      }
    }
  });

  document.getElementById('btnOvpSet').addEventListener('click', openOvpModal);

  // ---------- Modal ----------
  function openOvpModal() {
    const modal = document.getElementById('modalOverlay');
    const ch = PSU.getState().selectedChannel;
    document.getElementById('modalCh').textContent = 'CH' + ch;
    const current = (ch === 1 ? PSU.getState().ch1 : PSU.getState().ch2).ovp;
    const slider = document.getElementById('modalOvpSlider');
    slider.value = current ?? 10;
    document.getElementById('modalOvpVal').textContent = slider.value;
    modal.hidden = false;
  }
  function closeOvpModal() { document.getElementById('modalOverlay').hidden = true; }
  document.getElementById('modalCancel').addEventListener('click', closeOvpModal);
  document.getElementById('modalDisable').addEventListener('click', () => {
    PSU.setOvp(PSU.getState().selectedChannel, null);
    closeOvpModal();
  });
  document.getElementById('modalApply').addEventListener('click', () => {
    const v = +document.getElementById('modalOvpSlider').value;
    PSU.setOvp(PSU.getState().selectedChannel, v);
    closeOvpModal();
  });
  document.getElementById('modalOvpSlider').addEventListener('input', e => {
    document.getElementById('modalOvpVal').textContent = e.target.value;
  });

  // ---------- Palette & presets ----------
  document.querySelectorAll('.palette-item').forEach(btn => {
    btn.addEventListener('click', () => {
      const type = btn.getAttribute('data-add');
      // place at a fresh-ish spot
      const n = Workbench.getParts().length;
      const x = 220 + (n % 4) * 120;
      const y = 220 + Math.floor(n / 4) * 90;
      Workbench.addPart(type, x, y);
    });
  });

  document.querySelectorAll('.preset-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      const name = btn.getAttribute('data-preset');
      Presets.load(name);
    });
  });

  document.getElementById('btnClear').addEventListener('click', () => Workbench.clearAll());
  document.getElementById('btnDeleteSel').addEventListener('click', () => {
    const sel = Workbench.getSelected();
    if (!sel) return;
    if (sel.kind === 'part') Workbench.deletePart(sel.id);
    else if (sel.kind === 'wire') Workbench.deleteWire(sel.id);
  });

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
      PSU.updateDisplay(result);
      // OVP trip check
      for (const [chId, r] of result.channelResults.entries()) {
        let ovp = null;
        if (chId === 1 || chId === 12) ovp = psu.ch1.ovp;
        else if (chId === 2) ovp = psu.ch2.ovp;
        if (ovp !== null && r.V >= ovp - 1e-6 && psu.outputOn) {
          PSU.trip(chId, `OVP ${ovp}V exceeded`);
          Workbench.setStatus(`OVP tripped on CH${chId}: output off for safety.`);
          return;
        }
      }
      // Update inspector live readings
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
      body.innerHTML = `<p class="muted">Select a part or wire to see details. Hover a component on the workbench to see its live V and I.</p>
        <h3 style="margin-top:14px;font-size:11px;color:#6b7280;">Channels</h3>
        ${renderChannelSummary()}`;
      return;
    }
    if (sel.kind === 'part') {
      const part = Workbench.getParts().find(p => p.id === sel.id);
      if (!part) return;
      const def = Components.types[part.type];
      const result = Workbench._lastResult?.partResults?.get(part.id);
      const fields = def.editFields(part, scheduleSolve);
      const html = `
        <h3 style="margin:0 0 10px 0;">${def.name}</h3>
        ${fields.map((f, i) => renderField(f, i)).join('')}
        <div class="inspector-readout">
          <div><span class="k">Voltage:</span> ${result ? Components.fmtV(result.V) : '—'}</div>
          <div><span class="k">Current:</span> ${result ? Components.fmtA(result.I) : '—'}</div>
          <div><span class="k">Power:</span> ${result ? (Math.abs(result.V * result.I) * 1000).toFixed(1) + ' mW' : '—'}</div>
        </div>
        <div style="margin-top:12px;">
          <button class="wb-btn" id="inspDelete">Delete part</button>
        </div>
        <h3 style="margin-top:14px;font-size:11px;color:#6b7280;">Channels</h3>
        ${renderChannelSummary()}
      `;
      body.innerHTML = html;
      fields.forEach((f, i) => {
        const el = document.getElementById(`field_${i}`);
        if (!el) return;
        el.addEventListener('input', e => f.change(e.target.value));
        el.addEventListener('change', e => f.change(e.target.value));
      });
      document.getElementById('inspDelete').addEventListener('click', () => Workbench.deletePart(part.id));
    } else if (sel.kind === 'wire') {
      body.innerHTML = `
        <h3>Wire</h3>
        <p class="muted">A wire is a zero-resistance connection.</p>
        <div style="margin-top:12px;">
          <button class="wb-btn" id="inspDelete">Delete wire</button>
        </div>
        <h3 style="margin-top:14px;font-size:11px;color:#6b7280;">Channels</h3>
        ${renderChannelSummary()}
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

  function renderChannelSummary() {
    const r = Workbench._lastResult;
    const psu = PSU.getState();
    const rows = [];
    function row(label, V, I, mode) {
      return `<div class="inspector-readout" style="margin-bottom:6px;">
        <div><strong>${label}</strong> <span style="float:right;color:${mode === 'CC' ? '#ff6a4a' : '#6adb6a'};">${mode}</span></div>
        <div><span class="k">V out:</span> ${V.toFixed(2)} V</div>
        <div><span class="k">I out:</span> ${I.toFixed(3)} A</div>
      </div>`;
    }
    const outOn = psu.outputOn && psu.powerOn;
    if (!outOn) return '<p class="muted">Outputs off.</p>';
    if (psu.mode === 'independent') {
      const r1 = r?.channelResults?.get(1);
      const r2 = r?.channelResults?.get(2);
      const r3 = r?.channelResults?.get(3);
      rows.push(row('CH1', r1?.V ?? psu.ch1.setV, r1?.I ?? 0, r1?.mode ?? 'CV'));
      rows.push(row('CH2', r2?.V ?? psu.ch2.setV, r2?.I ?? 0, r2?.mode ?? 'CV'));
      rows.push(row('CH3', r3?.V ?? 5, r3?.I ?? 0, r3?.mode ?? 'CV'));
    } else if (psu.mode === 'series') {
      const r1 = r?.channelResults?.get(1);
      const r3 = r?.channelResults?.get(3);
      const total = (r1?.V ?? psu.ch1.setV) * 2;
      rows.push(row('Series (CH1 + CH2)', total, r1?.I ?? 0, r1?.mode ?? 'CV'));
      rows.push(row('CH3', r3?.V ?? 5, r3?.I ?? 0, r3?.mode ?? 'CV'));
    } else {
      const r12 = r?.channelResults?.get(12);
      const r3 = r?.channelResults?.get(3);
      rows.push(row('Parallel (CH1 ∥ CH2)', r12?.V ?? psu.ch1.setV, r12?.I ?? 0, r12?.mode ?? 'CV'));
      rows.push(row('CH3', r3?.V ?? 5, r3?.I ?? 0, r3?.mode ?? 'CV'));
    }
    return rows.join('');
  }

  // Inject _lastResult passthrough so inspector can read it
  const origUpdate = Workbench.updateResults;
  Workbench.updateResults = function(r) { Workbench._lastResult = r; origUpdate(r); };

  // Initial solve + inspector
  doSolve();
  updateInspector(null);
})();
