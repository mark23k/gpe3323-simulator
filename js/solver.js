// Circuit solver: Modified Nodal Analysis with iterative handling of nonlinear
// elements (LEDs) and PSU current limits (CV ↔ CC mode).

const Solver = (() => {

  // --- Linear algebra: Gaussian elimination with partial pivoting ---
  function solveLinear(A, b) {
    const n = A.length;
    // Augmented matrix
    const M = A.map((row, i) => row.concat([b[i]]));
    for (let i = 0; i < n; i++) {
      // Pivot
      let maxRow = i, maxVal = Math.abs(M[i][i]);
      for (let k = i + 1; k < n; k++) {
        if (Math.abs(M[k][i]) > maxVal) {
          maxVal = Math.abs(M[k][i]);
          maxRow = k;
        }
      }
      if (maxVal < 1e-15) return null; // singular
      [M[i], M[maxRow]] = [M[maxRow], M[i]];
      // Eliminate
      for (let k = i + 1; k < n; k++) {
        const f = M[k][i] / M[i][i];
        for (let j = i; j <= n; j++) M[k][j] -= f * M[i][j];
      }
    }
    const x = new Array(n).fill(0);
    for (let i = n - 1; i >= 0; i--) {
      let s = M[i][n];
      for (let j = i + 1; j < n; j++) s -= M[i][j] * x[j];
      x[i] = s / M[i][i];
    }
    return x;
  }

  // --- Union-find for wire merging ---
  function makeUF() {
    const parent = new Map();
    function find(x) {
      if (!parent.has(x)) parent.set(x, x);
      let p = parent.get(x);
      if (p === x) return x;
      const r = find(p);
      parent.set(x, r);
      return r;
    }
    function union(a, b) {
      const ra = find(a), rb = find(b);
      if (ra !== rb) parent.set(ra, rb);
    }
    return { find, union, parent };
  }

  /**
   * Solve a circuit.
   * @param {Object} psu - power supply state, from PSU.getState()
   * @param {Object} circuit - { parts: [...], wires: [...] }
   *   Each part: { id, type, nodes:[nA,nB], props:{...} }
   *   Each wire: { id, a: nodeId, b: nodeId }
   *   A node ID can be 'psu:CH1+' / 'psu:CH1-' / 'psu:CH2+' etc, or 'part:<id>:0' / 'part:<id>:1', or 'wire-anchor:<id>'.
   * @returns per-part voltages/currents, per-channel actualV/actualI, mode (CV/CC), warnings.
   */
  function solve(psu, circuit) {
    // 1. Build union-find from wires
    const uf = makeUF();
    for (const w of circuit.wires) uf.union(w.a, w.b);
    // Also add every part terminal as a node
    for (const p of circuit.parts) {
      for (const n of p.nodes) uf.find(n);
    }

    // 2. Build logical nodes (each root = one node)
    const nodeMap = new Map(); // root -> index
    const getNode = (n) => {
      const r = uf.find(n);
      if (!nodeMap.has(r)) nodeMap.set(r, nodeMap.size);
      return nodeMap.get(r);
    };

    // 3. Determine which PSU channels are involved and what's their effective voltage source
    //    In Independent: CH1, CH2, CH3 each a separate source
    //    In Series: CH1+ (top) to CH2- (bottom), with CH1- = CH2+ internal junction (COM)
    //    In Parallel: CH1+ and CH2+ tied, CH1- and CH2- tied, output = CH1 setting but 2x current
    const sources = []; // { posNode, negNode, voltage, currentLimit, channelId, isPsu }

    const mode = psu.mode; // 'independent' | 'series' | 'parallel'
    const outputOn = psu.powerOn && psu.outputOn;

    if (outputOn) {
      if (mode === 'independent') {
        sources.push({ posNode: 'psu:CH1+', negNode: 'psu:CH1-', voltage: psu.ch1.setV, currentLimit: Math.max(psu.ch1.setI, 0.001), channelId: 1, isPsu: true });
        sources.push({ posNode: 'psu:CH2+', negNode: 'psu:CH2-', voltage: psu.ch2.setV, currentLimit: Math.max(psu.ch2.setI, 0.001), channelId: 2, isPsu: true });
        sources.push({ posNode: 'psu:CH3+', negNode: 'psu:CH3-', voltage: 5.0, currentLimit: 5.0, channelId: 3, isPsu: true });
      } else if (mode === 'series') {
        // Tie CH1- and CH2+ internally -> COM
        uf.union('psu:CH1-', 'psu:CH2+');
        const limI = Math.max(psu.ch1.setI, 0.001);
        sources.push({ posNode: 'psu:CH1+', negNode: 'psu:CH1-', voltage: psu.ch1.setV, currentLimit: limI, channelId: 1, isPsu: true });
        sources.push({ posNode: 'psu:CH2+', negNode: 'psu:CH2-', voltage: psu.ch1.setV, currentLimit: limI, channelId: 2, isPsu: true });
        sources.push({ posNode: 'psu:CH3+', negNode: 'psu:CH3-', voltage: 5.0, currentLimit: 5.0, channelId: 3, isPsu: true });
      } else if (mode === 'parallel') {
        // Tie CH1+ to CH2+, CH1- to CH2-
        uf.union('psu:CH1+', 'psu:CH2+');
        uf.union('psu:CH1-', 'psu:CH2-');
        const limI = Math.max(psu.ch1.setI * 2, 0.001);
        sources.push({ posNode: 'psu:CH1+', negNode: 'psu:CH1-', voltage: psu.ch1.setV, currentLimit: limI, channelId: 12, isPsu: true });
        sources.push({ posNode: 'psu:CH3+', negNode: 'psu:CH3-', voltage: 5.0, currentLimit: 5.0, channelId: 3, isPsu: true });
      }
    }

    // Re-collect nodeMap after possible union of PSU internal nodes
    nodeMap.clear();
    for (const p of circuit.parts) for (const n of p.nodes) getNode(n);
    for (const w of circuit.wires) { getNode(w.a); getNode(w.b); }
    for (const s of sources) { getNode(s.posNode); getNode(s.negNode); }

    // 4. Find connected components so we isolate each independent sub-circuit.
    //    Then within each, we pick a reference node (first negative terminal of a source, or just the first node).
    const compId = new Map(); // root -> component index
    let compCount = 0;
    for (const root of nodeMap.keys()) {
      // Group by union-find root = already same node.
      // Build adjacency through parts + wires to find connectivity BETWEEN logical nodes.
      // Actually we need to merge logical nodes connected via parts (for components).
    }

    // Build edges between logical nodes via parts (but NOT merge for solving — just for component discovery)
    const adj = new Map(); // nodeIdx -> Set<nodeIdx>
    const addAdj = (a, b) => {
      if (!adj.has(a)) adj.set(a, new Set());
      if (!adj.has(b)) adj.set(b, new Set());
      adj.get(a).add(b);
      adj.get(b).add(a);
    };
    for (const p of circuit.parts) {
      if (p.nodes.length >= 2) {
        addAdj(getNode(p.nodes[0]), getNode(p.nodes[1]));
      }
    }
    for (const s of sources) {
      addAdj(getNode(s.posNode), getNode(s.negNode));
    }

    // BFS to find connected components
    const nodeComp = new Array(nodeMap.size).fill(-1);
    let nextComp = 0;
    for (const idx of Array.from(nodeMap.values())) {
      if (nodeComp[idx] !== -1) continue;
      const queue = [idx];
      nodeComp[idx] = nextComp;
      while (queue.length) {
        const cur = queue.shift();
        const neigh = adj.get(cur);
        if (!neigh) continue;
        for (const nb of neigh) {
          if (nodeComp[nb] === -1) {
            nodeComp[nb] = nextComp;
            queue.push(nb);
          }
        }
      }
      nextComp++;
    }

    // 5. For each component, solve
    const partResults = new Map(); // partId -> { V, I, extra }
    const channelResults = new Map(); // channelId -> { V, I, mode }
    const warnings = [];
    const nodeVoltages = new Array(nodeMap.size).fill(0);

    for (let c = 0; c < nextComp; c++) {
      const localNodes = [];
      for (let i = 0; i < nodeMap.size; i++) if (nodeComp[i] === c) localNodes.push(i);
      if (localNodes.length === 0) continue;

      const localParts = circuit.parts.filter(p => p.nodes.length >= 2 && nodeComp[getNode(p.nodes[0])] === c);
      const localSources = sources.filter(s => nodeComp[getNode(s.posNode)] === c);

      if (localSources.length === 0) {
        // No source in this component — all voltages 0, all currents 0
        for (const p of localParts) partResults.set(p.id, { V: 0, I: 0 });
        continue;
      }

      // Pick reference node (ground) — prefer negative of first source in independent CH1 or lowest-numbered source
      const refNodeIdx = getNode(localSources[0].negNode);

      // Map local node indices to matrix indices, skipping reference
      const nodeIdxToMat = new Map();
      let mi = 0;
      for (const n of localNodes) {
        if (n !== refNodeIdx) {
          nodeIdxToMat.set(n, mi++);
        }
      }
      const N = mi;

      // Iterative solver loop (for LEDs and current limits)
      // State: for each LED, 'on' or 'off'. For each source, 'cv' or 'cc'.
      const ledStates = new Map(); // partId -> 'on' | 'off'
      for (const p of localParts) if (p.type === 'led') ledStates.set(p.id, 'on');
      const srcStates = new Map(); // sourceIdx -> 'cv' | 'cc'
      localSources.forEach((s, i) => srcStates.set(i, 'cv'));

      let lastSolution = null;
      let finalSources = null;
      const maxIter = 25;
      for (let iter = 0; iter < maxIter; iter++) {
        // Build MNA for this iteration
        // Unknowns: N node voltages + m voltage source currents
        // Voltage sources: any CV-mode source + any 'on' LED (treated as Vf)
        const vSources = []; // { posNode(mat idx or -1 for ref), negNode(mat idx or -1), value }
        const iSources = []; // injected currents: { node (mat idx), current (positive = flowing out of node) } — we will add to RHS

        // PSU sources
        for (let si = 0; si < localSources.length; si++) {
          const s = localSources[si];
          if (srcStates.get(si) === 'cv') {
            vSources.push({
              posNode: nodeIdxToMat.get(getNode(s.posNode)) ?? -1,
              negNode: nodeIdxToMat.get(getNode(s.negNode)) ?? -1,
              value: s.voltage,
              srcIdx: si,
              kind: 'psu',
            });
          } else {
            // CC — current source: setI from + to -
            // In KCL, pos node has current leaving = +I, neg node has current entering = -I
            iSources.push({ node: nodeIdxToMat.get(getNode(s.posNode)) ?? -1, current: -s.currentLimit });
            iSources.push({ node: nodeIdxToMat.get(getNode(s.negNode)) ?? -1, current: +s.currentLimit });
          }
        }

        // LED sources
        for (const p of localParts) {
          if (p.type === 'led') {
            const state = ledStates.get(p.id);
            if (state === 'on') {
              const Vf = p.props.Vf ?? 2.0;
              // Treat as voltage source: node0 -> node1 drop of Vf
              // We take the convention: posNode = node[0] (anode), negNode = node[1] (cathode)
              vSources.push({
                posNode: nodeIdxToMat.get(getNode(p.nodes[0])) ?? -1,
                negNode: nodeIdxToMat.get(getNode(p.nodes[1])) ?? -1,
                value: Vf,
                partId: p.id,
                kind: 'led',
              });
            }
            // 'off' LED = open circuit, nothing to add
          }
        }

        const M = vSources.length;
        const size = N + M;
        const A = Array.from({ length: size }, () => new Array(size).fill(0));
        const b = new Array(size).fill(0);

        // Fill G (conductance) from resistive parts
        const addResistor = (nA, nB, G) => {
          const mA = nodeIdxToMat.get(nA);
          const mB = nodeIdxToMat.get(nB);
          if (mA !== undefined) A[mA][mA] += G;
          if (mB !== undefined) A[mB][mB] += G;
          if (mA !== undefined && mB !== undefined) {
            A[mA][mB] -= G;
            A[mB][mA] -= G;
          }
        };

        for (const p of localParts) {
          const nA = getNode(p.nodes[0]);
          const nB = getNode(p.nodes[1]);
          if (p.type === 'resistor') {
            const R = Math.max(p.props.R ?? 1000, 1e-6);
            addResistor(nA, nB, 1 / R);
          } else if (p.type === 'lamp') {
            const R = Math.max(p.props.R ?? 20, 0.01);
            addResistor(nA, nB, 1 / R);
          } else if (p.type === 'motor') {
            const R = Math.max(p.props.R ?? 8, 0.01);
            addResistor(nA, nB, 1 / R);
          } else if (p.type === 'voltmeter') {
            // Ideal voltmeter = very high R
            addResistor(nA, nB, 1 / 1e7);
          } else if (p.type === 'ammeter') {
            // Ideal ammeter = very low R (treated as voltage source of 0V, but we approximate with tiny R)
            addResistor(nA, nB, 1 / 0.001);
          } else if (p.type === 'wire-part' || p.type === 'junction') {
            addResistor(nA, nB, 1 / 0.001);
          } else if (p.type === 'led') {
            if (ledStates.get(p.id) === 'off') {
              // Off LED: large R (reverse leakage)
              addResistor(nA, nB, 1 / 1e8);
            }
            // On LED handled via voltage source above
          }
        }

        // Fill B, C, D for voltage sources
        for (let vi = 0; vi < M; vi++) {
          const vs = vSources[vi];
          const row = N + vi;
          if (vs.posNode !== -1) {
            A[vs.posNode][row] = 1;
            A[row][vs.posNode] = 1;
          }
          if (vs.negNode !== -1) {
            A[vs.negNode][row] = -1;
            A[row][vs.negNode] = -1;
          }
          b[row] = vs.value;
        }

        // Fill RHS for current sources
        for (const is of iSources) {
          if (is.node !== -1) b[is.node] -= is.current;
        }

        // Solve
        let x;
        if (size === 0) {
          x = [];
        } else {
          x = solveLinear(A, b);
        }
        if (!x) {
          warnings.push('Singular matrix; circuit may have a short or ambiguous topology.');
          break;
        }

        // Extract node voltages (relative to refNode = 0V)
        const nodeV = new Array(nodeMap.size).fill(0);
        for (const [nIdx, mIdx] of nodeIdxToMat.entries()) nodeV[nIdx] = x[mIdx];

        // Extract source currents
        const srcCurrents = [];
        for (let vi = 0; vi < M; vi++) srcCurrents.push(x[N + vi]);

        // Check consistency: LED states and source modes.
        // Snapshot states at the START of this iteration so that flipping one
        // state doesn't let the "reverse" check immediately undo it based on
        // stale node voltages from the previous solve.
        let changed = false;
        const srcStatesStart = new Map(srcStates);
        const ledStatesStart = new Map(ledStates);
        const touchedSources = new Set();
        const touchedLeds = new Set();

        // LEDs: if 'on' but current is reverse (anode→cathode flow negative), switch off.
        for (let vi = 0; vi < M; vi++) {
          const vs = vSources[vi];
          if (vs.kind === 'led' && ledStatesStart.get(vs.partId) === 'on') {
            const current = srcCurrents[vi];
            if (current < -1e-9) {
              ledStates.set(vs.partId, 'off');
              touchedLeds.add(vs.partId);
              changed = true;
            }
          }
        }
        // LEDs: if 'off' but forward V >= Vf, switch on.
        for (const p of localParts) {
          if (p.type === 'led' && ledStatesStart.get(p.id) === 'off' && !touchedLeds.has(p.id)) {
            const vA = nodeV[getNode(p.nodes[0])];
            const vB = nodeV[getNode(p.nodes[1])];
            const Vf = p.props.Vf ?? 2.0;
            if (vA - vB >= Vf - 1e-6) {
              ledStates.set(p.id, 'on');
              touchedLeds.add(p.id);
              changed = true;
            }
          }
        }

        // PSU: CV → CC if drawn current exceeds limit.
        for (let vi = 0; vi < M; vi++) {
          const vs = vSources[vi];
          if (vs.kind === 'psu' && srcStatesStart.get(vs.srcIdx) === 'cv') {
            const current = Math.abs(srcCurrents[vi]);
            const s = localSources[vs.srcIdx];
            if (current > s.currentLimit + 1e-9) {
              srcStates.set(vs.srcIdx, 'cc');
              touchedSources.add(vs.srcIdx);
              changed = true;
            }
          }
        }
        // PSU: CC → CV if circuit demand dropped so that voltage is no longer forced down.
        // Only check sources that were ALREADY CC at start of this iteration.
        for (let si = 0; si < localSources.length; si++) {
          if (srcStatesStart.get(si) !== 'cc') continue;
          if (touchedSources.has(si)) continue;
          const s = localSources[si];
          const vPos = nodeV[getNode(s.posNode)];
          const vNeg = nodeV[getNode(s.negNode)];
          const vAcross = vPos - vNeg;
          // If running at the current source gives a voltage that would actually
          // exceed the set voltage (i.e. circuit no longer needs the limit), go back to CV.
          if (vAcross >= s.voltage - 1e-6) {
            srcStates.set(si, 'cv');
            touchedSources.add(si);
            changed = true;
          }
        }

        lastSolution = { nodeV, srcCurrents, vSources };
        finalSources = { srcStates: new Map(srcStates), ledStates: new Map(ledStates) };

        if (!changed) break;
      }

      if (!lastSolution) continue;
      const { nodeV, srcCurrents, vSources } = lastSolution;

      // Save node voltages
      for (let i = 0; i < nodeV.length; i++) if (nodeComp[i] === c) nodeVoltages[i] = nodeV[i];

      // Compute per-part voltages/currents
      for (const p of localParts) {
        const vA = nodeV[getNode(p.nodes[0])];
        const vB = nodeV[getNode(p.nodes[1])];
        const V = vA - vB;
        let I = 0;
        if (p.type === 'resistor') I = V / Math.max(p.props.R ?? 1000, 1e-6);
        else if (p.type === 'lamp') I = V / Math.max(p.props.R ?? 20, 0.01);
        else if (p.type === 'motor') I = V / Math.max(p.props.R ?? 8, 0.01);
        else if (p.type === 'voltmeter') I = V / 1e7;
        else if (p.type === 'ammeter') I = V / 0.001;
        else if (p.type === 'led') {
          // Current from source index
          let found = 0;
          for (let vi = 0; vi < vSources.length; vi++) {
            if (vSources[vi].kind === 'led' && vSources[vi].partId === p.id) {
              found = srcCurrents[vi];
              break;
            }
          }
          I = found;
        }
        partResults.set(p.id, { V, I });
      }

      // PSU channel results
      for (let si = 0; si < localSources.length; si++) {
        const s = localSources[si];
        const vPos = nodeV[getNode(s.posNode)];
        const vNeg = nodeV[getNode(s.negNode)];
        const V = vPos - vNeg;
        let I = 0;
        // If CV: current from source record. If CC: setI.
        if (srcStates.get(si) === 'cc') {
          I = s.currentLimit;
        } else {
          for (let vi = 0; vi < vSources.length; vi++) {
            if (vSources[vi].kind === 'psu' && vSources[vi].srcIdx === si) {
              I = Math.abs(srcCurrents[vi]);
              break;
            }
          }
        }
        const chMode = srcStates.get(si) === 'cc' ? 'CC' : 'CV';
        // Aggregate for the channel. In parallel mode, source channelId=12.
        const existing = channelResults.get(s.channelId);
        if (!existing) {
          channelResults.set(s.channelId, { V, I, mode: chMode });
        } else {
          // Sum currents, voltages are the same
          existing.I += I;
        }
      }
    }

    // Fill in any missing channels (no circuit connected)
    const fillChannel = (id, setV, setI) => {
      if (!channelResults.has(id) && outputOn) {
        channelResults.set(id, { V: setV, I: 0, mode: 'CV' });
      }
    };
    if (mode === 'independent') {
      fillChannel(1, psu.ch1.setV, psu.ch1.setI);
      fillChannel(2, psu.ch2.setV, psu.ch2.setI);
      fillChannel(3, 5, 5);
    } else if (mode === 'series') {
      fillChannel(1, psu.ch1.setV, psu.ch1.setI);
      fillChannel(2, psu.ch1.setV, psu.ch1.setI);
      fillChannel(3, 5, 5);
    } else {
      fillChannel(12, psu.ch1.setV, psu.ch1.setI * 2);
      fillChannel(3, 5, 5);
    }

    // OVP check
    for (const [id, r] of channelResults.entries()) {
      let ovp = null;
      if (id === 1 || id === 12) ovp = psu.ch1.ovp;
      else if (id === 2) ovp = psu.ch2.ovp;
      if (ovp !== null && ovp !== undefined && r.V >= ovp - 1e-6 && r.V > 0.1) {
        warnings.push(`OVP tripped on CH${id === 12 ? '1+2' : id} (V=${r.V.toFixed(2)} ≥ ${ovp}V)`);
      }
    }

    return {
      partResults,
      channelResults,
      nodeVoltages,
      nodeMap,
      getNode,
      warnings,
      outputOn,
      mode,
    };
  }

  return { solve };
})();
