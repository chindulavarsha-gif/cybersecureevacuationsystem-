const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const exp = JSON.parse(fs.readFileSync(path.join(ROOT, 'results', 'experiment_report.json'), 'utf8'));

function esc(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function readSlice(relPath, startLine, endLine) {
  const lines = fs.readFileSync(path.join(ROOT, relPath), 'utf8').split(/\r?\n/);
  return lines.slice(startLine - 1, endLine).join('\n');
}

const snippets = {
  trust: readSlice('engine/trust_model.js', 1, 68),
  crypto: readSlice('engine/crypto_auth.js', 1, 70),
  routing: readSlice('engine/routing.js', 55, 100),
  cuda: readSlice('cpp/cuda/evacuation_kernels.cu', 23, 98)
};

// Measured 5-repetition median CPU parallel scaling (1000 nodes, 20000 edges, 60000 sensors, 10000 queries)
const cpuMedian5 = [
  { threads: 1, edgeMs: 424.65, scenMs: 49.30, routeMs: 1062.77, totalMs: 1546.70, speedup: 1.00, eff: 100.0 },
  { threads: 2, edgeMs: 196.52, scenMs: 20.40, routeMs: 513.08, totalMs: 729.99, speedup: 2.12, eff: 106.0 },
  { threads: 4, edgeMs: 165.17, scenMs: 29.43, routeMs: 335.21, totalMs: 557.37, speedup: 2.77, eff: 69.3 },
  { threads: 8, edgeMs: 166.84, scenMs: 36.95, routeMs: 316.06, totalMs: 543.79, speedup: 2.84, eff: 35.5 }
];

function renderPageHeader(leftText, rightText) {
  return `
    <div class="running-header">
      <span>${esc(leftText)}</span>
      <span>${esc(rightText)}</span>
    </div>`;
}

function renderPageFooter(pageNum) {
  return `
    <div class="running-footer">
      <span>Dept. of CSE, R.V.C.E., Bengaluru – 560059</span>
      <span>Page ${pageNum}</span>
    </div>`;
}

function buildCyberTableRows() {
  return exp.cyberExperiments.map(row => {
    const c = row.conventional;
    const s = row.cybersecure;
    const convStatus = c.completed ? `${c.completionTick}` : `${c.completionTick} <span class="muted">(stalled)</span>`;
    const cyberStatus = `<strong>${s.completionTick}</strong>`;
    return `
      <tr>
        <td>${esc(row.scenarioName)}</td>
        <td class="num">${convStatus}</td>
        <td class="num">${cyberStatus}</td>
        <td class="num">${c.exitBalanceIndex.toFixed(3)}</td>
        <td class="num"><strong>${s.exitBalanceIndex.toFixed(3)}</strong></td>
        <td class="num">${c.exposedToHazardCount}</td>
        <td class="num">${s.exposedToHazardCount}</td>
        <td class="num"><strong>${s.attackDetectionRate}%</strong></td>
        <td class="num"><strong>${s.messageIntegrityPct}%</strong></td>
        <td class="num">${s.recoveryTimeMs.toFixed(3)} ms</td>
      </tr>`;
  }).join('\n');
}

function buildMedianCpuRows() {
  return cpuMedian5.map(w => `
    <tr>
      <td>${w.threads === 1 ? '1 (Sequential)' : w.threads}</td>
      <td class="num">${w.edgeMs.toFixed(2)}</td>
      <td class="num">${w.scenMs.toFixed(2)}</td>
      <td class="num">${w.routeMs.toFixed(2)}</td>
      <td class="num"><strong>${w.totalMs.toFixed(2)}</strong></td>
      <td class="num"><strong>${w.speedup.toFixed(2)}</strong></td>
      <td class="num">${w.eff.toFixed(1)}%</td>
    </tr>`).join('\n');
}

function buildExpJsonBenchRows() {
  return exp.parallelBench.workerScaling.map(w => `
    <tr>
      <td>${esc(w.label)}</td>
      <td class="num">${w.edgeAndSensorMs.toFixed(2)}</td>
      <td class="num">${w.scenarioEvalMs.toFixed(2)}</td>
      <td class="num">${w.routingBatchMs.toFixed(2)}</td>
      <td class="num"><strong>${w.totalMs.toFixed(2)}</strong></td>
      <td class="num"><strong>${w.speedup.toFixed(2)}x</strong></td>
      <td class="num">${w.efficiencyPct}%</td>
      <td class="num">${w.routeThroughputPerSec.toLocaleString('en-US')}</td>
    </tr>`).join('\n');
}

function svgArchitecture() {
  return `
  <svg viewBox="0 0 760 350" class="diagram-svg" xmlns="http://www.w3.org/2000/svg">
    <defs>
      <marker id="arr" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
        <path d="M 0 1 L 10 5 L 0 9 z" fill="#1e3a5f"/>
      </marker>
    </defs>
    <rect x="8" y="8" width="744" height="334" rx="8" fill="#f8fafc" stroke="#cbd5e1"/>
    <rect x="24" y="20" width="712" height="60" rx="6" fill="#eff6ff" stroke="#1d4ed8" stroke-width="1.5"/>
    <text x="380" y="39" text-anchor="middle" font-size="11.5" font-weight="bold" fill="#1e3a5f">PRESENTATION &amp; GPU VISUALIZATION LAYER (public/index.html, public/app.js)</text>
    <text x="380" y="56" text-anchor="middle" font-size="10" fill="#334155">60 FPS Dual HTML5 Canvas (CyberSecure vs Conventional) | Live Attack Controls | WebGPU WGSL Compute Lab</text>
    <text x="380" y="71" text-anchor="middle" font-size="9.5" fill="#475569">HTTP REST (/api/state, /api/step, /api/inject, /api/benchmark) &amp; Server-Sent Events (/api/stream)</text>

    <rect x="24" y="102" width="220" height="116" rx="6" fill="#f1f5f9" stroke="#334155" stroke-width="1.5"/>
    <text x="134" y="121" text-anchor="middle" font-size="10.8" font-weight="bold" fill="#0f172a">PHYSICAL WORLD &amp; ATTACKS</text>
    <text x="134" y="140" text-anchor="middle" font-size="9.8" fill="#334155">graph.js (Campus / Railway / Hospital)</text>
    <text x="134" y="157" text-anchor="middle" font-size="9.8" fill="#334155">Fire / Flood Diffusion &amp; Crowd</text>
    <text x="134" y="174" text-anchor="middle" font-size="9.8" fill="#334155">True vs Reported Occupancy</text>
    <text x="134" y="191" text-anchor="middle" font-size="9.8" fill="#1e3a5f">attacks.js: Attack A, B, C, D</text>
    <text x="134" y="207" text-anchor="middle" font-size="9.2" fill="#475569">3 Redundant Sibling Sensors / Edge</text>

    <rect x="270" y="102" width="220" height="116" rx="6" fill="#ecfeff" stroke="#0e7490" stroke-width="1.5"/>
    <text x="380" y="121" text-anchor="middle" font-size="10.8" font-weight="bold" fill="#0e7490">CYBERSECURITY VALIDATION</text>
    <text x="380" y="140" text-anchor="middle" font-size="9.8" fill="#0f172a">crypto_auth.js: HMAC-SHA256</text>
    <text x="380" y="157" text-anchor="middle" font-size="9.8" fill="#334155">timingSafeEqual + seenNonces</text>
    <text x="380" y="174" text-anchor="middle" font-size="9.8" fill="#0f172a">trust_model.js: Ti = w1Ci+w2Hi+w3Pi</text>
    <text x="380" y="191" text-anchor="middle" font-size="9.8" fill="#334155">Blockage Confidence (&gt;= 0.72)</text>
    <text x="380" y="207" text-anchor="middle" font-size="9.2" fill="#0369a1">Occupancy Cross-Validation</text>

    <rect x="516" y="102" width="220" height="116" rx="6" fill="#f0fdf4" stroke="#15803d" stroke-width="1.5"/>
    <text x="626" y="121" text-anchor="middle" font-size="10.8" font-weight="bold" fill="#166534">DUAL ROUTING ENGINES</text>
    <text x="626" y="140" text-anchor="middle" font-size="9.8" fill="#15803d">CyberSecure: C(e)=D+aG+bH+gU</text>
    <text x="626" y="157" text-anchor="middle" font-size="9.8" fill="#334155">Reverse-Dijkstra Exit Fields</text>
    <text x="626" y="174" text-anchor="middle" font-size="9.8" fill="#334155">Conventional: Blind Raw Trust</text>
    <text x="626" y="191" text-anchor="middle" font-size="9.8" fill="#475569">Unverified Alerts &amp; Raw Smoke</text>
    <text x="626" y="207" text-anchor="middle" font-size="9.2" fill="#475569">simulation.js: DualSimulationSession</text>

    <rect x="24" y="242" width="712" height="84" rx="6" fill="#eff6ff" stroke="#1e3a5f" stroke-width="1.5"/>
    <text x="380" y="262" text-anchor="middle" font-size="11" font-weight="bold" fill="#0f172a">PARALLEL ARCHITECTURE &amp; GPU ACCELERATION LAYER (1,000 Nodes / 20,000 CSR Edges)</text>
    <text x="145" y="286" text-anchor="middle" font-size="9.8" fill="#1e293b">Node.js Worker Threads Pool</text>
    <text x="145" y="303" text-anchor="middle" font-size="9.2" fill="#475569">SharedArrayBuffer (1/2/4/8 Threads)</text>
    <text x="380" y="286" text-anchor="middle" font-size="9.8" fill="#1e293b">Native C++17 &amp; OpenMP</text>
    <text x="380" y="303" text-anchor="middle" font-size="9.2" fill="#475569">cpp/src/cpu_openmp_engine.cpp</text>
    <text x="615" y="286" text-anchor="middle" font-size="9.8" fill="#1e293b">CUDA C++ &amp; WebGPU WGSL</text>
    <text x="615" y="303" text-anchor="middle" font-size="9.2" fill="#475569">4 Data-Parallel Kernels (8,192 Routes)</text>

    <line x1="380" y1="80" x2="380" y2="101" stroke="#1e3a5f" stroke-width="1.5" marker-end="url(#arr)"/>
    <line x1="244" y1="160" x2="269" y2="160" stroke="#1e3a5f" stroke-width="1.5" marker-end="url(#arr)"/>
    <line x1="490" y1="160" x2="515" y2="160" stroke="#1e3a5f" stroke-width="1.5" marker-end="url(#arr)"/>
    <line x1="380" y1="218" x2="380" y2="241" stroke="#1e3a5f" stroke-width="1.5" marker-end="url(#arr)"/>
  </svg>`;
}

function svgDfd() {
  return `
  <svg viewBox="0 0 760 310" class="diagram-svg" xmlns="http://www.w3.org/2000/svg">
    <defs>
      <marker id="arr2" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
        <path d="M 0 1 L 10 5 L 0 9 z" fill="#1e3a5f"/>
      </marker>
    </defs>
    <rect x="8" y="8" width="744" height="294" rx="8" fill="#ffffff" stroke="#cbd5e1"/>
    <rect x="22" y="28" width="128" height="44" fill="#dbeafe" stroke="#1d4ed8" stroke-width="1.5"/>
    <text x="86" y="47" text-anchor="middle" font-size="10.5" font-weight="bold" fill="#1e3a5f">Operator / User</text>
    <text x="86" y="62" text-anchor="middle" font-size="9.2" fill="#334155">UI &amp; Attack Controls</text>

    <rect x="610" y="28" width="128" height="44" fill="#dbeafe" stroke="#1d4ed8" stroke-width="1.5"/>
    <text x="674" y="47" text-anchor="middle" font-size="10.5" font-weight="bold" fill="#1e3a5f">Dashboard View</text>
    <text x="674" y="62" text-anchor="middle" font-size="9.2" fill="#334155">60 FPS Dual Canvas</text>

    <ellipse cx="240" cy="50" rx="70" ry="25" fill="#f1f5f9" stroke="#1e3a5f" stroke-width="1.5"/>
    <text x="240" y="47" text-anchor="middle" font-size="10" font-weight="bold" fill="#1e3a5f">1.0 Configure</text>
    <text x="240" y="61" text-anchor="middle" font-size="9.2" fill="#334155">Map / Presets / Weights</text>

    <ellipse cx="240" cy="144" rx="78" ry="27" fill="#f1f5f9" stroke="#1e3a5f" stroke-width="1.5"/>
    <text x="240" y="140" text-anchor="middle" font-size="10" font-weight="bold" fill="#1e3a5f">2.0 Physical Sim</text>
    <text x="240" y="154" text-anchor="middle" font-size="9.2" fill="#334155">Hazards &amp; True Crowd</text>

    <ellipse cx="430" cy="144" rx="82" ry="27" fill="#ecfeff" stroke="#0e7490" stroke-width="1.5"/>
    <text x="430" y="140" text-anchor="middle" font-size="10" font-weight="bold" fill="#0e7490">3.0 Sensors &amp; Attacks</text>
    <text x="430" y="154" text-anchor="middle" font-size="9.2" fill="#334155">Spoof / Block / Forge</text>

    <ellipse cx="430" cy="242" rx="86" ry="27" fill="#ecfeff" stroke="#0e7490" stroke-width="1.5"/>
    <text x="430" y="238" text-anchor="middle" font-size="10" font-weight="bold" fill="#0e7490">4.0 Security Engine</text>
    <text x="430" y="252" text-anchor="middle" font-size="9.2" fill="#334155">HMAC + Trust Ti + CrossVal</text>

    <ellipse cx="645" cy="242" rx="84" ry="27" fill="#f0fdf4" stroke="#15803d" stroke-width="1.5"/>
    <text x="645" y="238" text-anchor="middle" font-size="10" font-weight="bold" fill="#166534">5.0 Parallel Routing</text>
    <text x="645" y="252" text-anchor="middle" font-size="9.2" fill="#334155">Edge Cost + Rev-Dijkstra</text>

    <path d="M 30 224 L 175 224 M 30 260 L 175 260" stroke="#334155" stroke-width="1.5"/>
    <text x="102" y="240" text-anchor="middle" font-size="10" font-weight="bold" fill="#0f172a">D1: CSR Graph &amp;</text>
    <text x="102" y="254" text-anchor="middle" font-size="9.2" fill="#475569">Sensor State Store</text>

    <path d="M 355 32 L 505 32 M 355 68 L 505 68" stroke="#334155" stroke-width="1.5"/>
    <text x="430" y="48" text-anchor="middle" font-size="10" font-weight="bold" fill="#0f172a">D2: Attack Presets &amp;</text>
    <text x="430" y="62" text-anchor="middle" font-size="9.2" fill="#475569">HMAC Audit Log</text>

    <line x1="150" y1="50" x2="169" y2="50" stroke="#1e3a5f" stroke-width="1.4" marker-end="url(#arr2)"/>
    <line x1="240" y1="75" x2="240" y2="116" stroke="#1e3a5f" stroke-width="1.4" marker-end="url(#arr2)"/>
    <line x1="318" y1="144" x2="347" y2="144" stroke="#1e3a5f" stroke-width="1.4" marker-end="url(#arr2)"/>
    <line x1="430" y1="171" x2="430" y2="214" stroke="#1e3a5f" stroke-width="1.4" marker-end="url(#arr2)"/>
    <line x1="516" y1="242" x2="560" y2="242" stroke="#1e3a5f" stroke-width="1.4" marker-end="url(#arr2)"/>
    <line x1="665" y1="215" x2="674" y2="73" stroke="#1e3a5f" stroke-width="1.4" marker-end="url(#arr2)"/>
    <line x1="190" y1="166" x2="120" y2="223" stroke="#475569" stroke-width="1.2" marker-end="url(#arr2)"/>
    <line x1="175" y1="242" x2="343" y2="242" stroke="#475569" stroke-width="1.2" marker-end="url(#arr2)"/>
    <line x1="430" y1="68" x2="430" y2="116" stroke="#475569" stroke-width="1.2" marker-end="url(#arr2)"/>
  </svg>`;
}

function svgStructureChart() {
  return `
  <svg viewBox="0 0 760 250" class="diagram-svg" xmlns="http://www.w3.org/2000/svg">
    <rect x="8" y="8" width="744" height="234" rx="8" fill="#ffffff" stroke="#cbd5e1"/>
    <rect x="260" y="18" width="240" height="36" rx="5" fill="#1e3a5f"/>
    <text x="380" y="40" text-anchor="middle" font-size="11.5" font-weight="bold" fill="#ffffff">server.js &amp; DualSimulationSession</text>

    <line x1="380" y1="54" x2="380" y2="74" stroke="#334155" stroke-width="1.5"/>
    <line x1="98" y1="74" x2="662" y2="74" stroke="#334155" stroke-width="1.5"/>

    <line x1="98" y1="74" x2="98" y2="92" stroke="#334155" stroke-width="1.5"/>
    <line x1="286" y1="74" x2="286" y2="92" stroke="#334155" stroke-width="1.5"/>
    <line x1="474" y1="74" x2="474" y2="92" stroke="#334155" stroke-width="1.5"/>
    <line x1="662" y1="74" x2="662" y2="92" stroke="#334155" stroke-width="1.5"/>

    <rect x="18" y="92" width="160" height="34" rx="5" fill="#f1f5f9" stroke="#1e3a5f" stroke-width="1.5"/>
    <text x="98" y="113" text-anchor="middle" font-size="10.5" font-weight="bold" fill="#1e3a5f">Topology &amp; CSR</text>
    <rect x="18" y="140" width="160" height="84" rx="4" fill="#f8fafc" stroke="#94a3b8"/>
    <text x="98" y="160" text-anchor="middle" font-size="9.5" fill="#0f172a">graph.js / graph_csr.hpp</text>
    <text x="98" y="178" text-anchor="middle" font-size="9" fill="#475569">- createEnvironmentGraph()</text>
    <text x="98" y="194" text-anchor="middle" font-size="9" fill="#475569">- createBenchmarkGraph()</text>
    <text x="98" y="210" text-anchor="middle" font-size="9" fill="#475569">- buildCSR()</text>

    <rect x="206" y="92" width="160" height="34" rx="5" fill="#ecfeff" stroke="#0e7490" stroke-width="1.5"/>
    <text x="286" y="113" text-anchor="middle" font-size="10.5" font-weight="bold" fill="#0e7490">Cybersecurity Layer</text>
    <rect x="206" y="140" width="160" height="84" rx="4" fill="#f8fafc" stroke="#94a3b8"/>
    <text x="286" y="160" text-anchor="middle" font-size="9.5" fill="#0f172a">crypto_auth.js / trust_model.js</text>
    <text x="286" y="178" text-anchor="middle" font-size="9" fill="#475569">- verifyUpdate() + Nonce</text>
    <text x="286" y="194" text-anchor="middle" font-size="9" fill="#475569">- evaluateRegion() Trust Ti</text>
    <text x="286" y="210" text-anchor="middle" font-size="9" fill="#475569">- Cross-Val &amp; Block Conf.</text>

    <rect x="394" y="92" width="160" height="34" rx="5" fill="#f0fdf4" stroke="#15803d" stroke-width="1.5"/>
    <text x="474" y="113" text-anchor="middle" font-size="10.5" font-weight="bold" fill="#166534">Simulation &amp; Routing</text>
    <rect x="394" y="140" width="160" height="84" rx="4" fill="#f8fafc" stroke="#94a3b8"/>
    <text x="474" y="160" text-anchor="middle" font-size="9.5" fill="#0f172a">attacks.js / routing.js</text>
    <text x="474" y="178" text-anchor="middle" font-size="9" fill="#475569">- computeEdgeCosts()</text>
    <text x="474" y="194" text-anchor="middle" font-size="9" fill="#475569">- computeExitDistanceFields()</text>
    <text x="474" y="210" text-anchor="middle" font-size="9" fill="#475569">- 8 Attack Presets</text>

    <rect x="582" y="92" width="160" height="34" rx="5" fill="#eff6ff" stroke="#1d4ed8" stroke-width="1.5"/>
    <text x="662" y="113" text-anchor="middle" font-size="10.5" font-weight="bold" fill="#1e3a5f">Parallel &amp; GPU Compute</text>
    <rect x="582" y="140" width="160" height="84" rx="4" fill="#f8fafc" stroke="#94a3b8"/>
    <text x="662" y="160" text-anchor="middle" font-size="9.5" fill="#0f172a">Workers / OpenMP / CUDA</text>
    <text x="662" y="178" text-anchor="middle" font-size="9" fill="#475569">- parallel_worker.js (SAB)</text>
    <text x="662" y="194" text-anchor="middle" font-size="9" fill="#475569">- evacuation_kernels.cu</text>
    <text x="662" y="210" text-anchor="middle" font-size="9" fill="#475569">- WebGPU WGSL Shaders</text>
  </svg>`;
}

function svgDualSimulationSnapshot() {
  return `
  <svg viewBox="0 0 760 265" class="diagram-svg" xmlns="http://www.w3.org/2000/svg">
    <rect x="6" y="6" width="748" height="253" rx="8" fill="#0b1322" stroke="#1e293b"/>
    <rect x="16" y="16" width="356" height="233" rx="6" fill="#0f172a" stroke="#10b981" stroke-width="1.5"/>
    <text x="28" y="34" font-size="10.5" font-weight="bold" fill="#34d399">CYBERSECURE ENGINE (19 Ticks | Balance: 0.971)</text>
    <text x="28" y="48" font-size="9.2" fill="#94a3b8">240/240 Evacuated | Detect: 100% | 63 Forged Rejected</text>

    <line x1="70" y1="140" x2="145" y2="140" stroke="#10b981" stroke-width="3"/>
    <line x1="145" y1="140" x2="195" y2="82" stroke="#10b981" stroke-width="3"/>
    <line x1="145" y1="140" x2="195" y2="198" stroke="#06b6d4" stroke-width="2.5" stroke-dasharray="4,3"/>
    <line x1="195" y1="82" x2="265" y2="140" stroke="#f59e0b" stroke-width="2.5"/>
    <line x1="195" y1="198" x2="265" y2="140" stroke="#10b981" stroke-width="3"/>
    <line x1="265" y1="140" x2="335" y2="140" stroke="#10b981" stroke-width="3"/>
    <circle cx="242" cy="110" r="13" fill="rgba(245,158,11,0.28)" stroke="#f59e0b" stroke-width="1.5"/>
    <text x="242" y="113" text-anchor="middle" font-size="8" font-weight="bold" fill="#fde68a">FIRE</text>
    <circle cx="170" cy="170" r="11" fill="#083344" stroke="#22d3ee" stroke-width="1.5"/>
    <text x="170" y="173" text-anchor="middle" font-size="8" font-weight="bold" fill="#67e8f9">OK</text>
    <rect x="44" y="129" width="32" height="21" rx="4" fill="#065f46" stroke="#34d399"/>
    <text x="60" y="143" text-anchor="middle" font-size="8.5" font-weight="bold" fill="#ecfdf5">EX1</text>
    <rect x="179" y="61" width="32" height="20" rx="4" fill="#065f46" stroke="#34d399"/>
    <text x="195" y="74" text-anchor="middle" font-size="8.5" font-weight="bold" fill="#ecfdf5">EX2</text>
    <rect x="320" y="129" width="34" height="21" rx="4" fill="#065f46" stroke="#34d399"/>
    <text x="337" y="143" text-anchor="middle" font-size="8.5" font-weight="bold" fill="#ecfdf5">EX3</text>
    <rect x="179" y="208" width="32" height="20" rx="4" fill="#065f46" stroke="#34d399"/>
    <text x="195" y="221" text-anchor="middle" font-size="8.5" font-weight="bold" fill="#ecfdf5">EX4</text>
    <circle cx="98" cy="140" r="3.2" fill="#38bdf8"/>
    <circle cx="118" cy="140" r="3.2" fill="#38bdf8"/>
    <circle cx="172" cy="108" r="3.2" fill="#38bdf8"/>
    <circle cx="295" cy="140" r="3.2" fill="#38bdf8"/>
    <circle cx="228" cy="170" r="3.2" fill="#38bdf8"/>

    <rect x="388" y="16" width="356" height="233" rx="6" fill="#0f172a" stroke="#f59e0b" stroke-width="1.5"/>
    <text x="400" y="34" font-size="10.5" font-weight="bold" fill="#fbbf24">CONVENTIONAL ENGINE (160 Stalled | Bal: 0.271)</text>
    <text x="400" y="48" font-size="9.2" fill="#94a3b8">223/240 Evacuated | Detect: 0% | Exit 2 Overload (214)</text>

    <line x1="442" y1="140" x2="517" y2="140" stroke="#64748b" stroke-width="2.5" stroke-dasharray="5,3"/>
    <line x1="517" y1="140" x2="567" y2="82" stroke="#f59e0b" stroke-width="3"/>
    <line x1="517" y1="140" x2="567" y2="198" stroke="#64748b" stroke-width="2.5" stroke-dasharray="5,3"/>
    <line x1="567" y1="82" x2="637" y2="140" stroke="#f59e0b" stroke-width="3"/>
    <line x1="567" y1="198" x2="637" y2="140" stroke="#64748b" stroke-width="2.5" stroke-dasharray="5,3"/>
    <line x1="637" y1="140" x2="707" y2="140" stroke="#64748b" stroke-width="2.5" stroke-dasharray="5,3"/>

    <rect x="416" y="129" width="32" height="21" rx="4" fill="#334155" stroke="#94a3b8"/>
    <text x="432" y="143" text-anchor="middle" font-size="8.5" font-weight="bold" fill="#e2e8f0">EX1*</text>
    <circle cx="567" cy="71" r="19" fill="none" stroke="#f59e0b" stroke-width="2" stroke-dasharray="3,2"/>
    <rect x="551" y="61" width="32" height="20" rx="4" fill="#78350f" stroke="#fbbf24"/>
    <text x="567" y="74" text-anchor="middle" font-size="8.5" font-weight="bold" fill="#fef08a">EX2!</text>
    <rect x="692" y="129" width="34" height="21" rx="4" fill="#334155" stroke="#94a3b8"/>
    <text x="709" y="143" text-anchor="middle" font-size="8.5" font-weight="bold" fill="#e2e8f0">EX3*</text>
    <rect x="551" y="208" width="32" height="20" rx="4" fill="#334155" stroke="#94a3b8"/>
    <text x="567" y="221" text-anchor="middle" font-size="8.5" font-weight="bold" fill="#e2e8f0">EX4*</text>
    <circle cx="561" cy="96" r="3.4" fill="#fbbf24"/>
    <circle cx="573" cy="96" r="3.4" fill="#fbbf24"/>
    <circle cx="567" cy="105" r="3.4" fill="#fbbf24"/>
    <circle cx="556" cy="89" r="3.4" fill="#fbbf24"/>
    <circle cx="578" cy="89" r="3.4" fill="#fbbf24"/>
    <text x="567" y="241" text-anchor="middle" font-size="8.5" fill="#cbd5e1">* Spoof-Blocked Arteries -&gt; 214/223 Herded to EX2</text>
  </svg>`;
}

function svgScalingChart() {
  const maxTime = Math.max(...cpuMedian5.map(r => r.totalMs));
  const bars = cpuMedian5.map((r, i) => {
    const x = 75 + i * 165;
    const h = Math.round((r.totalMs / maxTime) * 135);
    const y = 180 - h;
    return `
      <rect x="${x}" y="${y}" width="66" height="${h}" rx="4" fill="${i === 0 ? '#64748b' : '#2563eb'}"/>
      <text x="${x + 33}" y="${y - 6}" text-anchor="middle" font-size="10" font-weight="bold" fill="#0f172a">${r.totalMs.toFixed(1)} ms</text>
      <text x="${x + 33}" y="${y + 15}" text-anchor="middle" font-size="9.5" font-weight="bold" fill="#ffffff">${r.speedup.toFixed(2)}x</text>
      <text x="${x + 33}" y="198" text-anchor="middle" font-size="10" font-weight="bold" fill="#334155">${r.threads} Thread${r.threads > 1 ? 's' : ''}</text>
    `;
  }).join('');

  return `
  <svg viewBox="0 0 760 218" class="diagram-svg" xmlns="http://www.w3.org/2000/svg">
    <rect x="8" y="8" width="744" height="202" rx="8" fill="#f8fafc" stroke="#cbd5e1"/>
    <text x="380" y="27" text-anchor="middle" font-size="11" font-weight="bold" fill="#1e3a5f">5-Run Median CPU Execution Time &amp; Speedup (1,000 Nodes, 20,000 CSR Edges, 10,000 Queries)</text>
    <line x1="48" y1="40" x2="48" y2="180" stroke="#475569" stroke-width="1.2"/>
    <line x1="48" y1="180" x2="725" y2="180" stroke="#475569" stroke-width="1.2"/>
    ${bars}
  </svg>`;
}

const html = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<title>RVCE Project Report - CyberSecure Parallel Disaster Evacuation</title>
<style>
  @page {
    size: A4;
    margin: 10mm;
  }
  * {
    box-sizing: border-box;
  }
  body {
    margin: 0;
    padding: 0;
    background: #e2e8f0;
    font-family: Georgia, "Times New Roman", Times, serif;
    color: #111827;
    line-height: 1.48;
  }
  .toolbar {
    position: sticky;
    top: 0;
    z-index: 100;
    background: #1e3a5f;
    color: #fff;
    padding: 10px 20px;
    display: flex;
    justify-content: space-between;
    align-items: center;
    font-family: system-ui, -apple-system, sans-serif;
    box-shadow: 0 2px 10px rgba(0,0,0,0.25);
  }
  .toolbar button {
    background: #2563eb;
    color: #fff;
    border: none;
    padding: 8px 16px;
    border-radius: 6px;
    font-weight: 600;
    cursor: pointer;
  }
  .page {
    width: 210mm;
    min-height: 297mm;
    margin: 14px auto;
    background: #ffffff;
    padding: 12mm;
    box-shadow: 0 4px 18px rgba(15, 23, 42, 0.16);
    page-break-after: always;
  }
  .page:last-child {
    page-break-after: auto;
  }
  .frame {
    border: 2px solid #000000;
    min-height: 268mm;
    padding: 9.5mm 11mm;
    display: flex;
    flex-direction: column;
    justify-content: space-between;
  }
  .running-header {
    display: flex;
    justify-content: space-between;
    font-size: 9pt;
    color: #475569;
    border-bottom: 1px solid #cbd5e1;
    padding-bottom: 4px;
    margin-bottom: 10px;
  }
  .running-footer {
    display: flex;
    justify-content: space-between;
    font-size: 9pt;
    color: #475569;
    border-top: 1px solid #cbd5e1;
    padding-top: 4px;
    margin-top: 8px;
  }
  .center { text-align: center; }
  .rv-title {
    color: #1e3a5f;
    font-size: 17pt;
    font-weight: bold;
    letter-spacing: 0.4px;
    margin: 4px 0;
  }
  .rv-sub {
    color: #1f2937;
    font-size: 11pt;
    margin: 2px 0;
  }
  .rv-dept {
    color: #1e3a5f;
    font-size: 12.5pt;
    font-weight: bold;
    margin-top: 8px;
  }
  .emblem {
    width: 78px;
    height: 78px;
    margin: 14px auto;
    border: 3px solid #1e3a5f;
    border-radius: 50%;
    display: flex;
    align-items: center;
    justify-content: center;
    font-weight: bold;
    color: #1e3a5f;
    font-size: 13pt;
    background: #eff6ff;
  }
  .proj-title {
    color: #1e3a5f;
    font-size: 15.5pt;
    font-weight: bold;
    line-height: 1.38;
    margin: 16px 8px;
  }
  .course-meta {
    font-size: 11pt;
    font-weight: bold;
    margin: 10px 0;
    color: #111827;
  }
  .placeholder {
    background: #fef3c7;
    padding: 0 3px;
    border-radius: 2px;
    font-family: Consolas, monospace;
    font-size: 9.5pt;
  }
  h2.chapter {
    color: #1e3a5f;
    font-size: 13.8pt;
    border-bottom: none;
    padding-bottom: 2px;
    margin: 4px 0 10px;
  }
  h3.section {
    color: #1e3a5f;
    font-size: 11.2pt;
    margin: 10px 0 5px;
  }
  p, li {
    font-size: 10.2pt;
    text-align: justify;
    margin: 4.5px 0;
  }
  ul, ol {
    margin: 4px 0 8px 20px;
    padding: 0;
  }
  table {
    width: 100%;
    border-collapse: collapse;
    margin: 7px 0 10px;
    font-size: 9pt;
  }
  th, td {
    border: 1px solid #64748b;
    padding: 4.5px 6px;
    text-align: left;
  }
  th {
    background: #dbeafe;
    color: #1e3a5f;
    font-weight: bold;
  }
  td.num, th.num {
    text-align: right;
  }
  .sig-table td {
    border: none;
    text-align: center;
    padding-top: 34px;
    font-size: 10pt;
  }
  .diagram-svg {
    width: 100%;
    height: auto;
    display: block;
    margin: 6px auto 4px;
  }
  .fig-cap {
    text-align: center;
    font-size: 9.3pt;
    font-weight: bold;
    color: #1e3a5f;
    margin-bottom: 8px;
  }
  .formula-box {
    background: #f8fafc;
    border-left: 3px solid #1e3a5f;
    padding: 7px 10px;
    margin: 7px 0;
    font-family: Consolas, monospace;
    font-size: 9pt;
    line-height: 1.42;
  }
  pre.code {
    background: #f8fafc;
    border: 1px solid #cbd5e1;
    padding: 5px 8px;
    font-family: Consolas, "Courier New", monospace;
    font-size: 6.7pt;
    line-height: 1.18;
    white-space: pre-wrap;
    word-break: break-word;
    margin: 4px 0 6px;
  }
  .muted { color: #475569; font-size: 8pt; font-style: italic; }
  @media print {
    body { background: #ffffff; }
    .toolbar { display: none !important; }
    .page {
      margin: 0;
      padding: 0;
      box-shadow: none;
      width: auto;
      min-height: auto;
    }
    .placeholder { background: transparent; }
  }
</style>
</head>
<body>

<div class="toolbar">
  <span><strong>RVCE Report Preview:</strong> CyberSecure Parallel Disaster Evacuation (Edit bracketed placeholders before submission)</span>
  <button onclick="window.print()">Print / Save as PDF (Ctrl+P)</button>
</div>

<!-- PAGE 1: COVER PAGE -->
<div class="page">
  <div class="frame center">
    <div>
      <div class="rv-title">RV COLLEGE OF ENGINEERING®</div>
      <div class="rv-sub">BENGALURU – 560059</div>
      <div class="rv-sub"><em>(Autonomous Institution Affiliated to VTU, Belagavi)</em></div>
      <div class="rv-dept">DEPARTMENT OF COMPUTER SCIENCE AND ENGINEERING</div>

      <div class="emblem">RVCE<br>CSE</div>

      <div class="course-meta">
        PARALLEL ARCHITECTURE AND GPU PROGRAMMING (<span class="placeholder">[Course Code]</span>)<br>
        EXPERIENTIAL LEARNING / OPEN-ENDED EXPERIMENT REPORT
      </div>

      <div class="proj-title">
        “CyberSecure Parallel Disaster Evacuation: A Resilient GPU-Accelerated Routing System Against Manipulated Emergency Infrastructure Data”
      </div>
    </div>

    <div>
      <p class="center"><strong>Submitted in partial fulfillment of the requirements for the Internal Assessment during</strong><br>
      <span class="placeholder">[Semester]</span> Semester | Academic Year 2026–2027</p>

      <table style="margin-top:16px;">
        <thead>
          <tr><th>Team Member Name</th><th>USN</th></tr>
        </thead>
        <tbody>
          <tr><td><span class="placeholder">[Student Name 1]</span></td><td><span class="placeholder">[USN 1]</span></td></tr>
          <tr><td><span class="placeholder">[Student Name 2]</span></td><td><span class="placeholder">[USN 2]</span></td></tr>
        </tbody>
      </table>

      <div style="margin-top:20px; font-size:10.5pt;">
        <strong>Under the Guidance of</strong><br>
        <span class="placeholder">[Guide Name]</span><br>
        <span class="placeholder">[Designation]</span>, Department of CSE<br>
        R.V. College of Engineering, Bengaluru – 560059
      </div>
    </div>

    <div class="running-footer">
      <span>R.V. College of Engineering, Bengaluru</span>
      <span>2026–2027</span>
    </div>
  </div>
</div>

<!-- PAGE 2: CERTIFICATE -->
<div class="page">
  <div class="frame">
    <div>
      <div class="center">
        <div class="rv-title" style="font-size:15pt;">RV COLLEGE OF ENGINEERING®</div>
        <div class="rv-sub">BENGALURU – 560059 | DEPARTMENT OF COMPUTER SCIENCE AND ENGINEERING</div>
        <h2 class="chapter" style="text-align:center; margin-top:18px;">CERTIFICATE</h2>
      </div>
      <p style="margin-top:24px; line-height:1.8;">
        Certified that the Experiential Learning / Open-Ended Experiment work titled
        <strong>“CyberSecure Parallel Disaster Evacuation: A Resilient GPU-Accelerated Routing System Against Manipulated Emergency Infrastructure Data”</strong>
        has been carried out by <strong><span class="placeholder">[Student Name 1]</span> (<span class="placeholder">[USN 1]</span>)</strong>
        and <strong><span class="placeholder">[Student Name 2]</span> (<span class="placeholder">[USN 2]</span>)</strong>,
        bonafide students of R.V. College of Engineering, Bengaluru, in partial fulfillment for the Internal Assessment of
        <strong>Parallel Architecture and GPU Programming (<span class="placeholder">[Course Code]</span>)</strong> during the academic year <strong>2026–2027</strong>.
      </p>
      <p style="margin-top:16px; line-height:1.8;">
        It is certified that all corrections and suggestions indicated for the Internal Assessment have been incorporated in the report deposited in the departmental library. The report has been approved as it satisfies the academic requirements in respect of the Open-Ended Experiment prescribed for the course.
      </p>
    </div>

    <table class="sig-table">
      <tr>
        <td>_________________________<br><strong><span class="placeholder">[Guide Name]</span></strong><br>Faculty In-Charge<br>Dept. of CSE, R.V.C.E.</td>
        <td>_________________________<br><strong><span class="placeholder">[HOD Name]</span></strong><br>Head of Department<br>Dept. of CSE, R.V.C.E.</td>
        <td>_________________________<br><strong><span class="placeholder">[Dean Name]</span></strong><br>Dean CSE Cluster<br>R.V.C.E., Bengaluru–59</td>
      </tr>
    </table>
    ${renderPageFooter(2)}
  </div>
</div>

<!-- PAGE 3: DECLARATION & ACKNOWLEDGEMENT -->
<div class="page">
  <div class="frame">
    <div>
      ${renderPageHeader('CyberSecure Parallel Disaster Evacuation', 'Declaration & Acknowledgement')}
      <h2 class="chapter center">DECLARATION</h2>
      <p style="line-height:1.7;">
        We, <strong><span class="placeholder">[Student Name 1]</span> (<span class="placeholder">[USN 1]</span>)</strong> and
        <strong><span class="placeholder">[Student Name 2]</span> (<span class="placeholder">[USN 2]</span>)</strong>,
        students of <span class="placeholder">[Semester]</span> Semester B.E., Department of Computer Science and Engineering, R.V. College of Engineering, Bengaluru, hereby declare that the project titled
        <strong>“CyberSecure Parallel Disaster Evacuation: A Resilient GPU-Accelerated Routing System Against Manipulated Emergency Infrastructure Data”</strong>
        has been carried out by us and submitted in partial fulfillment for the Internal Assessment of
        <strong>Parallel Architecture and GPU Programming (<span class="placeholder">[Course Code]</span>)</strong> during 2026–2027.
        The matter embodied in this report has not been submitted to any other university or institution for the award of any degree or diploma.
      </p>
      <p style="margin-top:10px;">
        <strong>Place:</strong> Bengaluru &nbsp;&nbsp;|&nbsp;&nbsp; <strong>Date:</strong> <span class="placeholder">[Submission Date]</span>
      </p>
      <p style="margin-top:18px;">
        1. _________________________ (<span class="placeholder">[Student Name 1]</span>, <span class="placeholder">[USN 1]</span>)<br><br>
        2. _________________________ (<span class="placeholder">[Student Name 2]</span>, <span class="placeholder">[USN 2]</span>)
      </p>

      <h2 class="chapter center" style="margin-top:26px;">ACKNOWLEDGEMENT</h2>
      <p style="line-height:1.7;">
        Any achievement, whether scholastic or otherwise, depends not solely on individual efforts but on the guidance, encouragement, and support of mentors, faculty, and peers. We take this opportunity to express our sincere gratitude to everyone who contributed to the completion of this project.
      </p>
      <p style="line-height:1.7;">
        We are deeply indebted to our guide, <strong><span class="placeholder">[Guide Name]</span></strong>, Department of Computer Science and Engineering, R.V. College of Engineering, Bengaluru, for constant guidance, insightful technical feedback, and encouragement throughout design, implementation, benchmarking, and documentation. We express our sincere thanks to <strong><span class="placeholder">[HOD Name]</span></strong>, Head of Department, <strong><span class="placeholder">[Dean Name]</span></strong>, Dean CSE Cluster, and the Principal, R.V.C.E., Bengaluru, for providing computing resources and an inspiring research environment.
      </p>
    </div>
    ${renderPageFooter(3)}
  </div>
</div>

<!-- PAGE 4: ABSTRACT -->
<div class="page">
  <div class="frame">
    <div>
      ${renderPageHeader('CyberSecure Parallel Disaster Evacuation', 'Abstract')}
      <h2 class="chapter center">ABSTRACT</h2>
      <p style="line-height:1.68;">
        Modern smart campuses, underground transit terminals, and multi-wing hospitals increasingly rely on networked IoT smoke, thermal, flood, and occupancy sensors coupled with dynamic routing servers to compute emergency evacuation paths. Conventional shortest-path evacuation engines implicitly trust every incoming sensor value and control-plane alert. Consequently, cyberattacks such as false sensor data injection, spoofed corridor blockages, manipulated exit occupancy, or forged route updates cause conventional routers to close safe corridors, overload single exits, or stall evacuation completely.
      </p>
      <p style="line-height:1.68;">
        This report presents the <strong>CyberSecure Parallel Disaster Evacuation System</strong>, a dual-mode cyber-resilient simulation, benchmarking, and 60 FPS visualization platform built around a <strong>Compressed Sparse Row (CSR)</strong> graph architecture. The platform supports three interactive facility layouts (Smart Campus Complex with 100 nodes, 324 directed edges, and 976 sensors; Underground Railway Terminal; and Multi-Wing Hospital Center) alongside a 1,000-node, 20,000-edge synthetic benchmark graph equipped with 60,000 virtual sensors.
      </p>
      <p style="line-height:1.68;">
        On the cybersecurity plane, the engine combines: (1) <strong>HMAC-SHA256 authentication</strong> with constant-time comparison (<code>crypto.timingSafeEqual</code>) and anti-replay nonce tracking; (2) <strong>multi-sensor trust scoring</strong> (<code>Ti = w1*Ci + w2*Hi + w3*Pi</code>) integrating sibling consistency, asymmetric EWMA historical reliability, and thermal/temporal plausibility with a conservative safety rule; (3) <strong>blockage confidence scoring</strong> and occupancy cross-validation against simulated counts; and (4) <strong>trust-weighted dynamic routing</strong> (<code>C(e) = D(e) + alpha*G(e) + beta*H(e) + gamma*U(e)</code>) paired with per-exit reverse-Dijkstra distance fields. On the parallel architecture plane, compute pipelines are implemented using persistent <strong>Node.js Worker Threads over <code>SharedArrayBuffer</code></strong>, <strong>C++17 with OpenMP</strong>, <strong>NVIDIA CUDA C++</strong>, and <strong>browser WebGPU WGSL shaders</strong>. Measured across eight controlled presets and five benchmark repetitions on an Intel Core i5-13420H system, CyberSecure detects 100% of injected attacks (396/396 smoke spoofs, 144/144 false blockages, 108/108 exit spoofs, 63/63 forged updates, 0 false positives), evacuates 240/240 people in 19 ticks with 0.971 exit balance (versus 223/240 and 0.271 for Conventional), and achieves 2.84x median 8-thread CPU speedup (up to 3.98x–4.73x single-run).
      </p>
    </div>
    ${renderPageFooter(4)}
  </div>
</div>

<!-- PAGE 5: TOC & LIST OF FIGURES & TABLES -->
<div class="page">
  <div class="frame">
    <div>
      ${renderPageHeader('CyberSecure Parallel Disaster Evacuation', 'Contents')}
      <h2 class="chapter">TABLE OF CONTENTS</h2>
      <table>
        <thead><tr><th>Section</th><th>Title</th><th class="num">Page</th></tr></thead>
        <tbody>
          <tr><td>Front Matter</td><td>Certificate, Declaration, Acknowledgement, Abstract</td><td class="num">2–4</td></tr>
          <tr><td>Chapter 1</td><td>Introduction (Parallel CSR Architecture, Threat Vectors, Objectives, Architecture)</td><td class="num">6–8</td></tr>
          <tr><td>Chapter 2</td><td>Requirement Specifications (Hardware Testbed, Software Stack, Design Constraints)</td><td class="num">9–10</td></tr>
          <tr><td>Chapter 3</td><td>System Design &amp; Implementation (DFD, Structure Chart, Modules, Algorithms)</td><td class="num">11–14</td></tr>
          <tr><td>Chapter 4</td><td>Results &amp; Discussion (Procedure, Parallel CPU/GPU, Cyber Detection, Evacuation)</td><td class="num">15–18</td></tr>
          <tr><td>Chapter 5</td><td>Verification, Conclusion &amp; Future Enhancements</td><td class="num">19</td></tr>
          <tr><td>Chapter 6</td><td>Bibliography</td><td class="num">19</td></tr>
          <tr><td>Appendix A</td><td>Representative Core Source Code</td><td class="num">20–23</td></tr>
        </tbody>
      </table>

      <h2 class="chapter" style="margin-top:14px;">LIST OF FIGURES &amp; TABLES</h2>
      <table>
        <thead><tr><th>Ref.</th><th>Caption</th><th class="num">Page</th></tr></thead>
        <tbody>
          <tr><td>Fig 1.1</td><td>Dual-Mode CyberSecure vs Conventional System Architecture</td><td class="num">8</td></tr>
          <tr><td>Table 2.1</td><td>Development and Runtime Technologies Used</td><td class="num">9</td></tr>
          <tr><td>Fig 3.1</td><td>Level-1 Data Flow Diagram (DFD) of the Evacuation Engine</td><td class="num">11</td></tr>
          <tr><td>Fig 3.2</td><td>Modular Structure Chart (<code>server.js</code> &amp; <code>DualSimulationSession</code>)</td><td class="num">12</td></tr>
          <tr><td>Table 3.1</td><td>Core Mathematical Formulations, Security Modules, and GPU Kernels</td><td class="num">14</td></tr>
          <tr><td>Table 4.1</td><td>CPU Parallel Performance (5-Run Median, 1–8 Threads)</td><td class="num">15</td></tr>
          <tr><td>Table 4.2</td><td>GPU Kernel Implementation &amp; Execution Status</td><td class="num">16</td></tr>
          <tr><td>Fig 4.1</td><td>5-Run Median Execution Time &amp; Multi-Core Speedup Chart</td><td class="num">16</td></tr>
          <tr><td>Table 4.3</td><td>Cyberattack Detection Breakdown (Combined Multi-Vector Scenario)</td><td class="num">17</td></tr>
          <tr><td>Table 4.4</td><td>Controlled Cyber-Resilience Matrix Across 8 Disaster/Attack Scenarios</td><td class="num">17</td></tr>
          <tr><td>Table 4.5</td><td>Evacuation Comparison &amp; Dashboard Controls + Dual Campus View (Fig 4.2)</td><td class="num">18</td></tr>
        </tbody>
      </table>
    </div>
    ${renderPageFooter(5)}
  </div>
</div>

<!-- PAGE 6: CHAPTER 1 PART 1 -->
<div class="page">
  <div class="frame">
    <div>
      ${renderPageHeader('Chapter 1: Introduction', 'CyberSecure Parallel Disaster Evacuation')}
      <h2 class="chapter">CHAPTER 1: INTRODUCTION</h2>

      <h3 class="section">1.1 Parallel Architecture &amp; GPU Programming in Real-Time Evacuation</h3>
      <p>
        Large-scale building, transit terminal, and hospital evacuation systems operate under stringent real-time latency constraints. Whenever a localized hazard such as fire, toxic smoke, or flash flooding develops, the routing engine must fuse thousands of environmental and occupancy streams, evaluate multiple contingency scenarios (e.g., loss of specific wings or primary exits), model congestion bottlenecks, and recompute optimal escape paths for hundreds to thousands of occupants within milliseconds.
      </p>
      <p>
        Conventional sequential implementations built on object-oriented adjacency lists suffer from pointer-chasing stalls, poor CPU cache locality, and linear bottlenecks as corridor counts grow. To overcome these limitations, this project flattens facility graphs into <strong>Compressed Sparse Row (CSR)</strong> contiguous typed arrays—<code>rowPtr</code> (node offset pointers), <code>colIdx</code> (target vertex indices), <code>baseDist</code> (corridor lengths), and <code>capacity</code> (crowd limits)—and pairs them with Struct-of-Arrays (SoA) sensor buffers. This data-oriented layout allows sensor trust fusion, scenario evaluation, congestion calculation, and batched shortest-path queries to execute in parallel across <strong>multi-core CPU Worker Threads over <code>SharedArrayBuffer</code></strong>, <strong>C++17 OpenMP threads</strong>, <strong>NVIDIA CUDA C++ warps</strong>, and <strong>browser WebGPU WGSL workgroups</strong>.
      </p>

      <h3 class="section">1.2 Cyber-Physical Security Threats in Emergency Infrastructure</h3>
      <p>
        Modern smart facilities link physical smoke/temperature detectors, pedestrian counters, and emergency signage into an automated feedback loop. While beneficial during legitimate hazards, this connectivity creates high-impact cyberattack surfaces. Without validation, routing servers accept false telemetry at face value:
      </p>
      <ul>
        <li><strong>Attack A — False Sensor Data Injection:</strong> A compromised sensor node (e.g., Sensor slot B on a primary artery) injects an extreme smoke value of <code>95</code> while its redundant sibling sensors A and C remain near ambient levels (<code>12–14</code>) and local temperature remains cool (<code>~23°C</code>). A conventional max-reading router immediately treats the corridor as impassable.</li>
        <li><strong>Attack B — False Corridor Blockage Injection:</strong> Adversaries inject unauthenticated blockage flags (<code>reportedBlocked = true</code>) on clear main corridors without valid cryptographic signatures or corroborating thermal/neighbor evidence, forcing evacuees onto longer, perilous detours.</li>
        <li><strong>Attack C — Congestion Manipulation (Exit Spoofing):</strong> Spoofed occupancy counters report inflated exit populations (e.g., <code>950</code> at Exit 1 and Exit 3), causing conventional exit-selection penalties to herd nearly the entire crowd into overloading a single remaining exit (Exit 2).</li>
        <li><strong>Attack D — Forged Route Updates:</strong> Adversaries transmit forged, tampered, wrong-key, or replayed route-update control envelopes attempting to seal safe corridors or direct occupants into active hazard zones.</li>
      </ul>
    </div>
    ${renderPageFooter(6)}
  </div>
</div>

<!-- PAGE 7: CHAPTER 1 PART 2 -->
<div class="page">
  <div class="frame">
    <div>
      ${renderPageHeader('Chapter 1: Introduction', 'Objectives, Methodology & Scope')}
      <h3 class="section">1.3 Proposed System</h3>
      <h3 class="section">1.3.1 Objectives of the Project</h3>
      <ol>
        <li>Design multi-wing physical facility graphs (Smart Campus Complex, Underground Railway Terminal, Multi-Wing Hospital Center) alongside a 1,000-node, 20,000-edge CSR synthetic benchmark graph with 60,000 virtual sensors.</li>
        <li>Implement an <strong>HMAC-SHA256 authentication layer</strong> (<code>EmergencyMessageAuthenticator</code>) with canonical payload serialization, constant-time tag comparison, anti-replay nonce tracking, and last-trusted-state fallback.</li>
        <li>Develop a <strong>three-factor Sensor Trust Scoring engine</strong> (<code>Ti = w1*Ci + w2*Hi + w3*Pi</code>) coupled with blockage confidence scoring, occupancy cross-validation against simulated counts, and a conservative safety rule that distinguishes plausible nascent fires from physically contradicted single-sensor spikes.</li>
        <li>Implement <strong>trust-weighted dynamic edge costing</strong> (<code>C(e) = D(e) + alpha*G(e) + beta*H(e) + gamma*U(e)</code>) and per-exit reverse-Dijkstra routing, comparing CyberSecure against Conventional execution side-by-side at 60 FPS.</li>
        <li>Accelerate edge trust fusion, 5-scenario evaluation, congestion analysis, and batch route scoring across 1, 2, 4, and 8 CPU threads and 4 GPU compute kernels (CUDA C++ and WebGPU WGSL).</li>
      </ol>

      <h3 class="section">1.3.2 Methodology</h3>
      <p>
        The system enforces strict architectural isolation between physical ground truth and cyber telemetry inside <code>SingleEngineWorld</code>:
      </p>
      <ul>
        <li><strong>Ground-Truth Physics Layer:</strong> Maintains <code>trueSmoke</code>, <code>trueTemp</code>, <code>trueFlood</code>, <code>trueBlocked</code>, and <code>trueOccupancy</code> using deterministic seeded evacuee movement (LCG seed <code>42</code>) and fire/flood spread rules.</li>
        <li><strong>Sensor &amp; Attack Simulation Layer:</strong> <code>SensorClusterManager</code> installs 3 redundant sibling sensors per corridor and occupancy counters at exits, while <code>AttackAndDisasterController</code> applies 8 reproducible presets (including Combined Multi-Vector Attack + Fire).</li>
        <li><strong>Dual Comparative Execution:</strong> <code>DualSimulationSession</code> runs two parallel worlds (<code>cybersecure</code> and <code>conventional</code>) identically initialized and exposed to identical disasters and attacks, isolating the exact safety, exit-fairness (Jain's index), and completion improvements.</li>
      </ul>

      <h3 class="section">1.3.3 Scope</h3>
      <p>
        All cyberattacks, spoofed readings, and disaster propagations execute strictly inside an isolated simulation workbench (<code>engine/</code> and <code>cpp/</code>). Live experimental metrics in Chapter 4 capture real multi-core <code>worker_threads</code> benchmarks and full-scenario simulations executed on the host workstation. The native C++17 OpenMP (<code>cpp/src/cpu_openmp_engine.cpp</code>) and CUDA C++ (<code>cpp/cuda/evacuation_kernels.cu</code>) implementations mirror the exact data structures and formulas, while browser WebGPU WGSL shaders execute interactively inside Chrome/Edge via the dashboard PAGP Lab.
      </p>
    </div>
    ${renderPageFooter(7)}
  </div>
</div>

<!-- PAGE 8: CHAPTER 1 ARCHITECTURE DIAGRAM -->
<div class="page">
  <div class="frame">
    <div>
      ${renderPageHeader('Chapter 1: System Architecture', 'CyberSecure Parallel Disaster Evacuation')}
      <h3 class="section">1.4 Dual-Mode System Architecture</h3>
      <p>
        Figure 1.1 presents the four-tier architecture of the CyberSecure Parallel Disaster Evacuation System. At the top tier, the browser client renders both routing worlds simultaneously at 60 FPS using HTML5 Canvas interpolation and streams user commands over REST and Server-Sent Events (SSE). Below the presentation layer, the Node.js engine cleanly separates physical simulation and attack injection from cryptographic verification and trust scoring before dispatching trust-weighted costs to reverse-Dijkstra routing and parallel CPU/GPU kernels.
      </p>
      ${svgArchitecture()}
      <div class="fig-cap">Fig 1.1: Dual-Mode CyberSecure vs Conventional Evacuation System Architecture</div>
      <p>
        Because both the CyberSecure and Conventional solvers share the same initial evacuee spawn positions, corridor capacities, physical hazards, and attack timeline on every tick, any divergence in completion time, hazard exposure, or exit crowding directly reflects the protective impact of HMAC verification, multi-sensor fusion, and cross-validated occupancy weighting.
      </p>
    </div>
    ${renderPageFooter(8)}
  </div>
</div>

<!-- PAGE 9: CHAPTER 2 REQUIREMENTS PART 1 -->
<div class="page">
  <div class="frame">
    <div>
      ${renderPageHeader('Chapter 2: Requirement Specifications', 'Hardware & Software Stack')}
      <h2 class="chapter">CHAPTER 2: REQUIREMENT SPECIFICATIONS</h2>

      <h3 class="section">2.1 Hardware Requirements &amp; Evaluation Testbed</h3>
      <p>
        Both simulation fidelity and parallel scaling throughput were verified on a multi-core x64 host workstation. Minimum requirements and the exact measured hardware configuration are detailed below:
      </p>
      <ul>
        <li><strong>Processor:</strong> Multi-core x64 CPU with at least 4 logical threads; tested on <strong>13th Gen Intel(R) Core(TM) i5-13420H</strong> featuring <strong>12 logical cores</strong>.</li>
        <li><strong>System Memory:</strong> 4 GB RAM minimum (8 GB+ recommended to allocate contiguous <code>SharedArrayBuffer</code> SoA/CSR arrays for 60,000 sensors and 10,000 concurrent route queries without GC pressure).</li>
        <li><strong>Graphics / GPU Accelerator:</strong> Integrated or discrete GPU supporting WebGPU (tested display adapter: <strong>Intel(R) UHD Graphics</strong>; Chrome/Edge 113+ for in-browser WGSL execution), or NVIDIA CUDA-capable GPU (SM 7.5+) for native <code>.cu</code> execution.</li>
        <li><strong>Display &amp; Input:</strong> 1280 × 720 minimum resolution (1440 × 900+ recommended for dual side-by-side floorplan inspection), keyboard and mouse.</li>
      </ul>

      <h3 class="section">2.2 Software Requirements</h3>
      <table>
        <thead>
          <tr><th>Component / Technology</th><th>Version / Specification &amp; Role in Project</th></tr>
        </thead>
        <tbody>
          <tr><td><strong>Operating System</strong></td><td>Microsoft Windows 11 Home Single Language (<code>10.0.26200</code>, 64-bit x64)</td></tr>
          <tr><td><strong>Node.js Runtime</strong></td><td><code>v24.12.0</code> — Zero-dependency HTTP/SSE backend server, simulation engine, and persistent <code>worker_threads</code> pool</td></tr>
          <tr><td><strong>HTML5 Canvas, CSS3, ES6</strong></td><td>60 FPS interpolated dual-map rendering, animated flow beads, fire embers, cyber-shield rings, and SVG charts</td></tr>
          <tr><td><strong>WebGPU API &amp; WGSL</strong></td><td>In-browser GPU execution of <code>edgeCosts</code>, <code>evalScenarios</code>, <code>analyzeCongestion</code>, and <code>scoreRoutes</code></td></tr>
          <tr><td><strong>C++17 &amp; OpenMP</strong></td><td>Native multi-core parallel engine (<code>cpp/src/cpu_openmp_engine.cpp</code>) using static loop scheduling</td></tr>
          <tr><td><strong>NVIDIA CUDA C++</strong></td><td>Native SIMT device kernels (<code>cpp/cuda/evacuation_kernels.cu</code>) using <code>__global__</code> parallel thread grids</td></tr>
          <tr><td><strong>Node Crypto (HMAC-SHA256)</strong></td><td>Canonical message signing, constant-time tag verification (<code>crypto.timingSafeEqual</code>), and anti-replay nonces</td></tr>
        </tbody>
      </table>
      <div class="fig-cap">Table 2.1: Development and Runtime Technologies Used</div>
    </div>
    ${renderPageFooter(9)}
  </div>
</div>

<!-- PAGE 10: CHAPTER 2 REQUIREMENTS PART 2 -->
<div class="page">
  <div class="frame">
    <div>
      ${renderPageHeader('Chapter 2: Requirement Specifications', 'Functional & Non-Functional Requirements')}
      <h3 class="section">2.3 Functional Requirements</h3>
      <ul>
        <li><strong>Multi-Environment Graph Modeling:</strong> Dynamically switch between Smart Campus Complex (<code>campus</code>: 100 nodes, 324 directed edges, 4 exits, 976 sensors), Underground Railway Terminal (<code>railway</code>), and Multi-Wing Hospital Center (<code>hospital</code>), configurable between 40 and 600 evacuees.</li>
        <li><strong>Live Attack Injection &amp; Disaster Control:</strong> Support both deterministic 8-scenario evaluation and ad-hoc manual injection (<code>+ Smoke</code>, <code>+ Block</code>, <code>+ Spoof Exit</code>, <code>+ Forge HMAC</code>, <code>+ Fire</code>) at any simulation tick via UI buttons and REST endpoints.</li>
        <li><strong>Interactive Diagnostics &amp; Data Export:</strong> Provide click-to-inspect corridor sibling sensor tables, HMAC quarantine audit logs, live weight tuning (<code>w1, w2, w3, alpha, beta, gamma</code>), and downloadable CSV/JSON experiment reports.</li>
        <li><strong>Automated Regression Verification:</strong> Validate CSR layout, HMAC integrity, trust thresholds, cross-validation, routing hard constraints, REST APIs, and worker parity via <code>tests/run_tests.js</code>.</li>
      </ul>

      <h3 class="section">2.4 Non-Functional Requirements &amp; Engineering Constraints</h3>
      <ul>
        <li><strong>Security Fail-Safety:</strong> No single compromised sensor may falsely block a vital corridor; conversely, plausible early anomalies must raise cautious uncertainty penalties rather than blindly ignoring genuine nascent fires.</li>
        <li><strong>Timing Constant-Time Integrity:</strong> HMAC digests must be compared via <code>crypto.timingSafeEqual</code> on equal-length hex buffers to eliminate timing side-channels, while nonces prevent replay attacks.</li>
        <li><strong>Zero-Dependency Portability:</strong> The Node.js backend uses strictly built-in core modules (<code>http</code>, <code>crypto</code>, <code>worker_threads</code>, <code>perf_hooks</code>, <code>fs</code>, <code>os</code>), ensuring reproducible execution without external npm package failures.</li>
        <li><strong>Deterministic Reproducibility:</strong> Evacuee spawning and benchmark synthetic graph generation rely on seeded LCG pseudo-random generators (<code>seed = 42</code>, <code>1337</code>) so repeated runs across engines remain strictly comparable.</li>
      </ul>
    </div>
    ${renderPageFooter(10)}
  </div>
</div>

<!-- PAGE 11: CHAPTER 3 DFD & TICK PIPELINE -->
<div class="page">
  <div class="frame">
    <div>
      ${renderPageHeader('Chapter 3: System Design & Implementation', 'Data Flow & Execution Pipeline')}
      <h2 class="chapter">CHAPTER 3: SYSTEM DESIGN AND IMPLEMENTATION</h2>
      <h3 class="section">3.1 Level-1 Data Flow Diagram &amp; Per-Tick Pipeline</h3>
      <p>
        Figure 3.1 captures end-to-end data movement across the evacuation platform. Each simulation tick executes a strict six-stage pipeline inside <code>SingleEngineWorld.step()</code>: (1) tally physical crowd occupancy across edges and exit queues; (2) evolve fire/flood state and inject scenario or manual attacks inside <code>AttackAndDisasterController</code>; (3) validate incoming route envelopes via <code>EmergencyMessageAuthenticator.verifyUpdate()</code> and fuse 3-sensor clusters via <code>SensorClusterManager.evaluateRegion()</code>; (4) compute edge traversal weights via <code>computeEdgeCosts()</code>; (5) solve reverse-Dijkstra distance fields from all exits via <code>computeExitDistanceFields()</code>; and (6) assign next hops and advance evacuees proportionally to speed and corridor congestion.
      </p>
      ${svgDfd()}
      <div class="fig-cap">Fig 3.1: Level-1 Data Flow Diagram of the CyberSecure Evacuation System</div>
      <p>
        Crucially, Process 2.0 (true disaster physics) and Process 3.0 (sensor reports &amp; network alerts) are decoupled: neither routing engine has oracle access to ground-truth hazard flags when scoring corridors.
      </p>
    </div>
    ${renderPageFooter(11)}
  </div>
</div>

<!-- PAGE 12: CHAPTER 3 STRUCTURE CHART & MODULES -->
<div class="page">
  <div class="frame">
    <div>
      ${renderPageHeader('Chapter 3: System Design & Implementation', 'Structure Chart & Modular Breakdown')}
      <h3 class="section">3.2 Structure Chart</h3>
      ${svgStructureChart()}
      <div class="fig-cap">Fig 3.2: Modular Structure Chart of the Evacuation Engine</div>

      <h3 class="section">3.3 Detailed Modular Description</h3>
      <ul>
        <li><strong>Graph &amp; CSR Builder (<code>engine/graph.js</code>, <code>cpp/include/graph_csr.hpp</code>):</strong> Constructs spatial facility floorplans (Campus, Railway, Hospital) with bidirectional corridors and generates the 1,000-node, 20,000-edge synthetic benchmark CSR graph via <code>buildCSR()</code> (<code>rowPtr</code>, <code>colIdx</code>, <code>baseDist</code>, <code>capacity</code>).</li>
        <li><strong>HMAC Authentication (<code>engine/crypto_auth.js</code>, <code>cpp/include/hmac_sha256.hpp</code>):</strong> Serializes payloads canonically (<code>msgId, tick, nonce, issuer, action, targetType, targetId, value, reason</code>), signs with SHA-256 HMAC, verifies tags in constant time, rejects duplicate nonces via <code>seenNonces</code>, and logs every accepted or quarantined message.</li>
        <li><strong>Sensor Trust &amp; Cross-Validation (<code>engine/trust_model.js</code>, <code>cpp/include/trust_engine.hpp</code>):</strong> Evaluates 3 redundant smoke/thermal sensors per edge and exit counters, detecting single-sensor outliers, uncorroborated blockages, and inflated exit occupancy.</li>
        <li><strong>Dynamic Routing (<code>engine/routing.js</code>):</strong> Uses a binary <code>MinHeap</code> to compute reverse-Dijkstra shortest-cost distance fields from each exit simultaneously, combining path cost with exit queue penalties (<code>selectBestRouteForNode</code>).</li>
        <li><strong>Parallel CPU &amp; GPU Backends (<code>engine/benchmark.js</code>, <code>engine/parallel_worker.js</code>, <code>cpp/</code>, <code>public/app.js</code>):</strong> Partitions edges, scenarios, and batch Dijkstra queries across 1–8 persistent Worker Threads sharing <code>SharedArrayBuffer</code> memory, mirrored in OpenMP and 4 CUDA/WebGPU kernels.</li>
      </ul>
    </div>
    ${renderPageFooter(12)}
  </div>
</div>

<!-- PAGE 13: CHAPTER 3 FORMULAS & SECURITY LOGIC -->
<div class="page">
  <div class="frame">
    <div>
      ${renderPageHeader('Chapter 3: System Design & Implementation', 'Security & Trust Formulations')}
      <h3 class="section">3.4 Mathematical Formulations &amp; Validation Rules</h3>
      <p>
        Every corridor sensor <em>i</em> in a 3-sensor edge cluster produces a composite trust score <strong><code>Ti</code></strong> updated on each tick:
      </p>
      <div class="formula-box">
        Ti = w1 * Ci + w2 * Hi + w3 * Pi &nbsp;&nbsp;(default weights: w1 = 0.45, w2 = 0.25, w3 = 0.30)<br>
        Ci = 0.75 * exp(-|r_i - med_smoke| / 18.0) + 0.25 * exp(-|r_i - avg_neighbor| / 35.0)<br>
        Pi = clamp(p_jump * p_temp * p_bounds, 0.05, 1.0)<br>
        Hi(t) = (1 - alpha_h) * Hi(t-1) + alpha_h * (0.55*Ci + 0.45*Pi) &nbsp;[alpha_h = 0.35 down / 0.08 up]
      </div>
      <p>
        <strong>Physical Corroboration &amp; Asymmetric EWMA:</strong> When a sensor claims high smoke (<code>reportedValue &gt; 55</code>) while local and median temperatures remain near ambient (<code>&lt; 28°C</code>), <code>p_temp</code> drops to <code>0.25</code>. Rapid uncorroborated jumps (<code>delta &gt; 45</code>) decay exponentially. Asymmetric EWMA learning rates (<code>0.35</code> penalty vs <code>0.08</code> recovery) drop failing sensors rapidly while requiring sustained honesty to regain trust. Any sensor with <code>Ti &lt; 0.52</code> (or <code>Ci &lt; 0.35</code> and <code>Pi &lt; 0.45</code>) is quarantined as <code>COMPROMISED</code>.
      </p>
      <p>
        <strong>Conservative Safety Rule:</strong> A single-sensor reading that stays physically plausible raises corridor status to <code>UNCERTAIN</code> with caution penalty <code>U(e) = 45.0</code> so nascent fires are not ignored. Conversely, a <code>COMPROMISED</code> single outlier incurs only <code>U(e) = 6.0</code> with zero hazard shutdown, preventing false corridor closure. Two trusted/thermally corroborated high readings (or <code>trustedSmoke &gt;= 60</code>) trigger <code>CONFIRMED_HAZARD</code>.
      </p>
      <p>
        <strong>Blockage &amp; Exit Cross-Validation:</strong> Reported blockages require either an HMAC-verified alert (<code>confidence = 0.99</code>) or physical sensor corroboration yielding <code>blockageConfidence &gt;= 0.72</code>; uncorroborated blockages (<code>&lt; 0.50</code>) are rejected. Exit and corridor occupancy spoofs exceeding <code>max(18, 1.4 * simOcc + 12)</code> (or <code>max(12, 1.35 * simOcc + 8)</code> at exits) fall back cleanly to <code>simulatedOccupancy</code>.
      </p>
    </div>
    ${renderPageFooter(13)}
  </div>
</div>

<!-- PAGE 14: CHAPTER 3 ROUTING & GPU KERNELS -->
<div class="page">
  <div class="frame">
    <div>
      ${renderPageHeader('Chapter 3: System Design & Implementation', 'Dynamic Routing & GPU Kernels')}
      <h3 class="section">3.5 Trust-Weighted Dynamic Routing &amp; Fairness Metric</h3>
      <div class="formula-box">
        C(e) = D(e) + alpha * G(e) + beta * H(e) + gamma * U(e) &nbsp;&nbsp;(alpha=1.25, beta=1.50, gamma=1.00)<br>
        G(e) = D(e) * 1.2 * (trustedOccupancy / capacity)^2 &nbsp;|&nbsp; ExitScore(x) = dist[u] + 160 * (occ_x / cap_x)^1.8<br>
        Jain's Fairness Index = (Sum_k A_k)^2 / (N_exits * Sum_k A_k^2) &nbsp;&nbsp;(1.000 = perfectly equal exit load)
      </div>
      <p>
        Confirmed hazards and impassable corridors receive a hard constraint cost of <code>1e9</code> so reverse-Dijkstra skips them unconditionally (<code>w &gt;= 1e8</code>). In contrast, the Conventional engine ignores trust weights, sets <code>rawBlocked = true</code> on unverified blockage messages or <code>rawMaxSmoke &gt;= 70</code>, and multiplies raw reported exit counts by <code>220</code>—making it trivially hijackable via Attack A, B, C, or D.
      </p>

      <h3 class="section">3.6 Parallel CPU &amp; GPU Compute Kernels</h3>
      <table>
        <thead>
          <tr><th>Kernel / Component</th><th>Grid / Parallel Mapping &amp; Engineering Role</th></tr>
        </thead>
        <tbody>
          <tr><td><strong><code>EmergencyMessageAuthenticator</code></strong></td><td>Canonical JSON serialization, HMAC-SHA256 verification, <code>timingSafeEqual</code>, <code>seenNonces</code></td></tr>
          <tr><td><strong><code>computeEdgeCostsKernel</code></strong></td><td>1D grid (1 thread/edge across 20,000 CSR edges &amp; 60,000 sensors) evaluating <code>Ti</code> and <code>C(e)</code></td></tr>
          <tr><td><strong><code>evaluateScenariosKernel</code></strong></td><td>2D grid (5 scenarios × 20,000 edges) computing Wing-1/Wing-2 blocks, surge, and uncertainty</td></tr>
          <tr><td><strong><code>analyzeCongestionKernel</code></strong></td><td>1D grid evaluating normalized corridor density, queue buildup above 80% capacity, and BPR penalties</td></tr>
          <tr><td><strong><code>scoreCandidateRoutesKernel</code></strong></td><td>1D grid across 8,192 candidate paths checking hard hazard constraints and summing edge costs</td></tr>
        </tbody>
      </table>
      <div class="fig-cap">Table 3.1: Core Mathematical Formulations, Security Modules, and GPU Kernels</div>
    </div>
    ${renderPageFooter(14)}
  </div>
</div>

<!-- PAGE 15: CHAPTER 4 MEASUREMENT PROCEDURE & PARALLEL CPU -->
<div class="page">
  <div class="frame">
    <div>
      ${renderPageHeader('Chapter 4: Results and Discussion', 'Measurement Procedure & Parallel CPU')}
      <h2 class="chapter">CHAPTER 4: RESULTS AND DISCUSSION</h2>

      <h3 class="section">4.1 Measurement Procedure</h3>
      <p>
        Both CyberSecure and Conventional engines are evaluated inside <code>DualSimulationSession</code> under identical graph topology, initial evacuee distribution (deterministic LCG seed <code>42</code>), physical disaster spread, and attack injection timeline. Host measurements were collected on a <strong>13th Gen Intel(R) Core(TM) i5-13420H</strong> CPU (12 logical cores), <strong>Intel(R) UHD Graphics</strong> integrated GPU, running <strong>Microsoft Windows 11 Home Single Language (10.0.26200, 64-bit)</strong> and <strong>Node.js v24.12.0</strong>. Cyber-resilience and evacuation experiments use the Smart Campus Complex (<code>100</code> nodes, <code>324</code> directed edges, <code>4</code> exits, <code>976</code> sensors) with <code>240</code> evacuees up to a 160-tick timeout. Parallel CPU scaling benchmarks run <strong>5 repetitions</strong> of <code>engine/benchmark.js</code> over the synthetic CSR benchmark graph (<code>1,000</code> nodes, <code>20,000</code> edges, <code>60,000</code> sensors, <code>150</code> edge-scoring iterations, <code>40</code> 5-scenario iterations, and <code>10,000</code> Dijkstra route queries), reporting exact median values across repetitions.
      </p>

      <h3 class="section">4.2 Parallel Performance</h3>
      <p>
        Table 4.1 presents the <strong>5-repetition median</strong> multi-core CPU scaling across 1, 2, 4, and 8 persistent Worker Threads sharing <code>SharedArrayBuffer</code> CSR buffers (unloaded single-run timings from <code>benchmark.js</code> and <code>experiment_report.json</code> are noted below for comparison).
      </p>
      <table>
        <thead>
          <tr>
            <th>Threads</th>
            <th class="num">Edge+Sensor (ms)</th>
            <th class="num">Scenarios (ms)</th>
            <th class="num">Routing (ms)</th>
            <th class="num">Total Time (ms)</th>
            <th class="num">Speedup</th>
            <th class="num">Efficiency (%)</th>
          </tr>
        </thead>
        <tbody>
          ${buildMedianCpuRows()}
        </tbody>
      </table>
      <div class="fig-cap">Table 4.1: CPU Parallel Performance (5-Run Median on 20,000 CSR Edges &amp; 10,000 Queries)</div>
      <p>
        Across 5 repetitions, median execution improves from <code>1546.70 ms</code> (1 thread) to <code>729.99 ms</code> (2 threads, <code>2.12x</code>, <code>106.0%</code> efficiency due to warm cache/JIT locality), <code>557.37 ms</code> (4 threads, <code>2.77x</code>), and <code>543.79 ms</code> (8 threads, <code>2.84x</code>). Under single-run unloaded conditions on the same machine, <code>node engine/benchmark.js</code> achieved <code>522.46 ms &rarr; 131.22 ms</code> (<strong><code>3.98x</code></strong> at 8 threads, <code>124,560</code> routes/s), while the 4,000-query configuration in <code>results/experiment_report.json</code> scaled from <code>1405.66 ms &rarr; 297.47 ms</code> (<strong><code>4.73x</code></strong> at 4 threads). Beyond 4 threads, shared memory bandwidth and hybrid P/E-core scheduling yield diminishing returns on routing queries.
      </p>
    </div>
    ${renderPageFooter(15)}
  </div>
</div>

<!-- PAGE 16: CHAPTER 4 GPU & SCALING CHART -->
<div class="page">
  <div class="frame">
    <div>
      ${renderPageHeader('Chapter 4: Results and Discussion', 'GPU Kernel Status & Scaling Chart')}
      ${svgScalingChart()}
      <div class="fig-cap">Fig 4.1: 5-Run Median Execution Time and Multi-Core Speedup (1, 2, 4, and 8 Threads)</div>

      <h3 class="section">4.2.1 GPU Kernel Performance &amp; Execution Environment</h3>
      <p>
        The four data-parallel kernels—<code>computeEdgeCostsKernel</code>, <code>evaluateScenariosKernel</code>, <code>analyzeCongestionKernel</code>, and <code>scoreCandidateRoutesKernel</code>—are implemented in both NVIDIA CUDA C++ (<code>cpp/cuda/evacuation_kernels.cu</code>) and browser WebGPU WGSL (<code>runWebGpuAllKernels</code> in <code>public/app.js</code>). Because this host carries an integrated <strong>Intel(R) UHD Graphics</strong> adapter without an NVIDIA CUDA GPU or installed <code>nvcc</code> toolchain—and automated headless browser GPU capture was not enabled in the sandbox—measured GPU kernel millisecond rows remain marked as pending interactive browser/CUDA execution below rather than extrapolated.
      </p>
      <table>
        <thead>
          <tr><th>Kernel (20,000 Edges / 8,192 Routes)</th><th class="num">Kernel Time (ms)</th><th class="num">End-to-End (ms)</th><th class="num">Speedup</th></tr>
        </thead>
        <tbody>
          <tr><td>Edge Cost (<code>computeEdgeCostsKernel</code> / <code>edgeCosts</code>)</td><td class="num">— <span class="muted">(run in browser/CUDA)</span></td><td class="num">—</td><td class="num">—</td></tr>
          <tr><td>Scenario Evaluation (<code>evaluateScenariosKernel</code> / <code>evalScenarios</code>)</td><td class="num">— <span class="muted">(run in browser/CUDA)</span></td><td class="num">—</td><td class="num">—</td></tr>
          <tr><td>Congestion Analysis (<code>analyzeCongestionKernel</code>)</td><td class="num">— <span class="muted">(run in browser/CUDA)</span></td><td class="num">—</td><td class="num">—</td></tr>
          <tr><td>Route Scoring (<code>scoreCandidateRoutesKernel</code> / <code>scoreRoutes</code>)</td><td class="num">— <span class="muted">(run in browser/CUDA)</span></td><td class="num">—</td><td class="num">—</td></tr>
        </tbody>
      </table>
      <div class="fig-cap">Table 4.2: GPU Kernel Performance Status (Live WebGPU via <code>http://localhost:3080</code> PAGP Lab / CUDA GPU)</div>
    </div>
    ${renderPageFooter(16)}
  </div>
</div>

<!-- PAGE 17: CHAPTER 4 CYBERATTACK DETECTION & 8-SCENARIO MATRIX -->
<div class="page">
  <div class="frame">
    <div>
      ${renderPageHeader('Chapter 4: Results and Discussion', 'Cyberattack Detection Results')}
      <h3 class="section">4.3 Cyberattack Detection</h3>
      <p>
        Table 4.3 reports exact event-level attack injection, detection, and false-positive counts measured across the <strong>Combined Multi-Vector Attack + Fire</strong> scenario (240 evacuees, Smart Campus layout, 976 sensors, 19 ticks in CyberSecure mode). In standalone scenarios, CyberSecure likewise achieved <code>374/374</code> (Fake smoke), <code>374/374</code> (Fake blockage), <code>108/108</code> (Exit spoofing), and <code>63/63</code> (Forged messages), all with <strong>0 false positives</strong>.
      </p>
      <table>
        <thead>
          <tr><th>Attack Vector</th><th class="num">Injected Events</th><th class="num">Detected Events</th><th class="num">Detection Rate</th><th class="num">False Positives</th></tr>
        </thead>
        <tbody>
          <tr><td>Fake smoke (Attack A: Sensor Injection)</td><td class="num">396</td><td class="num"><strong>396</strong></td><td class="num"><strong>100.0%</strong></td><td class="num"><strong>0</strong></td></tr>
          <tr><td>Fake blockage (Attack B: Uncorroborated Block)</td><td class="num">144</td><td class="num"><strong>144</strong></td><td class="num"><strong>100.0%</strong></td><td class="num"><strong>0</strong></td></tr>
          <tr><td>Exit spoofing (Attack C: Congestion Manipulation)</td><td class="num">108</td><td class="num"><strong>108</strong></td><td class="num"><strong>100.0%</strong></td><td class="num"><strong>0</strong></td></tr>
          <tr><td>Forged messages (Attack D: Invalid HMAC / Replay)</td><td class="num">63</td><td class="num"><strong>63</strong></td><td class="num"><strong>100.0%</strong></td><td class="num"><strong>0</strong></td></tr>
        </tbody>
      </table>
      <div class="fig-cap">Table 4.3: Cyberattack Detection Breakdown (Combined Multi-Vector Attack + Fire)</div>

      <p>
        Table 4.4 expands the comparison across all eight controlled presets stored in <code>results/experiment_report.json</code>:
      </p>
      <table>
        <thead>
          <tr>
            <th>Scenario</th>
            <th class="num">Conv Ticks</th>
            <th class="num">Cyber Ticks</th>
            <th class="num">Conv Bal.</th>
            <th class="num">Cyber Bal.</th>
            <th class="num">Conv Exp.</th>
            <th class="num">Cyber Exp.</th>
            <th class="num">Detect</th>
            <th class="num">HMAC</th>
            <th class="num">Recovery</th>
          </tr>
        </thead>
        <tbody>
          ${buildCyberTableRows()}
        </tbody>
      </table>
      <div class="fig-cap">Table 4.4: Controlled Cyber-Resilience Matrix Across 8 Scenarios (<code>results/experiment_report.json</code>)</div>
    </div>
    ${renderPageFooter(17)}
  </div>
</div>

<!-- PAGE 18: CHAPTER 4 EVACUATION COMPARISON & SNAPSHOT -->
<div class="page">
  <div class="frame">
    <div>
      ${renderPageHeader('Chapter 4: Results and Discussion', 'Evacuation Comparison & Live View')}
      <h3 class="section">4.4 Evacuation Comparison &amp; Interactive Dashboard</h3>
      <p>
        Table 4.5 directly compares evacuation outcomes on the <strong>Combined Multi-Vector Attack + Fire</strong> scenario (240 evacuees, Smart Campus, 1 tick = 1 simulated second). Under simultaneous smoke injection, fake corridor closures, exit spoofing, and forged route alerts, Conventional closes three safe exit arteries and forces 214 of 223 arriving evacuees through Exit 2, leaving 17 stranded at the 160-tick timeout. CyberSecure quarantines every spoofed feed within <code>1.209 ms</code>, routes around the real East Wing fire, and evacuates all 240 occupants evenly across all 4 exits in 19 ticks.
      </p>
      <table>
        <thead>
          <tr><th>Evacuation Performance Parameter</th><th class="num">Conventional Engine</th><th class="num">CyberSecure Engine</th></tr>
        </thead>
        <tbody>
          <tr><td><strong>Completion time</strong> <span class="muted">(1 tick = 1 simulated second; engine CPU time in parens)</span></td><td class="num">160 s <span class="muted">(stalled; 178.23 ms CPU)</span></td><td class="num"><strong>19 s</strong> <span class="muted">(completed; 34.36 ms CPU)</span></td></tr>
          <tr><td><strong>Evacuees evacuated</strong></td><td class="num">223 / 240 <span class="muted">(92.9%, 17 stranded)</span></td><td class="num"><strong>240 / 240</strong> <span class="muted">(100.0%)</span></td></tr>
          <tr><td><strong>Peak exit congestion</strong> <span class="muted">(max exit arrivals / peak simultaneous queue)</span></td><td class="num">214 arrivals <span class="muted">(215 peak queue at Exit 2)</span></td><td class="num"><strong>75 arrivals</strong> <span class="muted">(72 peak queue)</span></td></tr>
          <tr><td><strong>Exit balance (Jain's index)</strong></td><td class="num">0.271</td><td class="num"><strong>0.971</strong></td></tr>
        </tbody>
      </table>
      <div class="fig-cap">Table 4.5: Evacuation Comparison on Combined Multi-Vector Attack + Fire (240 Evacuees)</div>

      ${svgDualSimulationSnapshot()}
      <div class="fig-cap">Fig 4.2: Side-by-Side Campus View — CyberSecure Balanced Escape vs Conventional Exit 2 Overload</div>
    </div>
    ${renderPageFooter(18)}
  </div>
</div>

<!-- PAGE 19: CHAPTER 5 VERIFICATION, CONCLUSION & BIBLIOGRAPHY -->
<div class="page">
  <div class="frame">
    <div>
      ${renderPageHeader('Chapters 5 & 6: Verification, Conclusion & Bibliography', 'CyberSecure Parallel Disaster Evacuation')}
      <h2 class="chapter">CHAPTER 5: VERIFICATION, CONCLUSION &amp; FUTURE ENHANCEMENTS</h2>
      <h3 class="section">5.1 Automated Verification Suite</h3>
      <p>
        End-to-end correctness was verified via <code>node tests/run_tests.js</code>, passing all <strong>9 automated test cases with 0 failures</strong>: (1) Campus and 20,000-edge CSR validity; (2) HMAC-SHA256 tamper, wrong-key, and replay rejection; (3) Sensor Trust outlier detection with conservative safety preservation; (4) Blockage Confidence and Exit Cross-Validation; (5) hard hazard avoidance in routing; (6) CyberSecure outperforming Conventional across Attacks A–D, Flash Flood, and Combined; (7) Railway &amp; Hospital multi-environment and weight tuning; (8) REST API endpoint checks; and (9) 1-thread vs 4-thread Worker Pool bit-exact edge-cost parity.
      </p>
      <h3 class="section">5.2 Conclusion &amp; Future Enhancements</h3>
      <p>
        This project demonstrates that combining HMAC-SHA256 authenticated alerts, three-factor sensor trust fusion, cross-validated occupancy scoring, and CSR parallel graph execution protects emergency evacuation routing against multi-vector cyberattacks while scaling across multi-core CPUs (<code>2.84x</code> 5-run median, up to <code>3.98x–4.73x</code> single-run). Future enhancements include benchmarking compiled <code>evacuation_kernels.cu</code> on discrete NVIDIA RTX/Tesla GPUs, deploying Ed25519 asymmetric PKI rotation across multi-agency command centers, and extending 2D layouts to 3D multi-floor stairwell graphs.
      </p>

      <h2 class="chapter" style="margin-top:14px;">CHAPTER 6: BIBLIOGRAPHY</h2>
      <ol style="font-size:9.4pt;">
        <li>E. W. Dijkstra, “A note on two problems in connexion with graphs,” <em>Numerische Mathematik</em>, vol. 1, pp. 269–271, 1959.</li>
        <li>P. E. Hart, N. J. Nilsson, and B. Raphael, “A formal basis for the heuristic determination of minimum cost paths,” <em>IEEE Trans. Syst. Sci. Cybern.</em>, vol. 4, no. 2, pp. 100–107, 1968.</li>
        <li>NIST, <em>The Keyed-Hash Message Authentication Code (HMAC)</em>, FIPS PUB 198-1, 2008.</li>
        <li>U.S. Bureau of Public Roads, <em>Traffic Assignment Manual</em>, Dept. of Commerce, 1964.</li>
        <li>P. Harish and P. J. Narayanan, “Accelerating large graph algorithms on the GPU using CUDA,” in <em>HiPC</em>, Springer, pp. 197–208, 2007.</li>
        <li>NVIDIA Corporation, <em>CUDA C++ Programming Guide</em>, 2025.</li>
        <li>W3C GPU for the Web Working Group, <em>WebGPU &amp; WGSL Specifications</em>, 2025.</li>
        <li>R. Jain, D. Chiu, and W. Hawe, “A quantitative measure of fairness and discrimination for resource allocation,” DEC-TR-301, 1984.</li>
      </ol>
    </div>
    ${renderPageFooter(19)}
  </div>
</div>

<!-- PAGE 20: APPENDIX A PART 1 -->
<div class="page">
  <div class="frame">
    <div>
      ${renderPageHeader('Appendix A: Source Code', 'Sensor Trust Model')}
      <h2 class="chapter">APPENDIX A: REPRESENTATIVE SOURCE CODE</h2>
      <h3 class="section">A.1 Sensor Trust Scoring (<code>engine/trust_model.js</code>, lines 1–68)</h3>
      <pre class="code">${esc(snippets.trust)}</pre>
    </div>
    ${renderPageFooter(20)}
  </div>
</div>

<!-- PAGE 21: APPENDIX A PART 2 -->
<div class="page">
  <div class="frame">
    <div>
      ${renderPageHeader('Appendix A: Source Code', 'HMAC Authentication')}
      <h3 class="section">A.2 HMAC-SHA256 Update Authentication (<code>engine/crypto_auth.js</code>, lines 1–70)</h3>
      <pre class="code">${esc(snippets.crypto)}</pre>
    </div>
    ${renderPageFooter(21)}
  </div>
</div>

<!-- PAGE 22: APPENDIX A PART 3 -->
<div class="page">
  <div class="frame">
    <div>
      ${renderPageHeader('Appendix A: Source Code', 'Dynamic Edge Costing')}
      <h3 class="section">A.3 Dual Edge Cost Computation (<code>engine/routing.js</code>, lines 55–100)</h3>
      <pre class="code">${esc(snippets.routing)}</pre>
    </div>
    ${renderPageFooter(22)}
  </div>
</div>

<!-- PAGE 23: APPENDIX A PART 4 -->
<div class="page">
  <div class="frame">
    <div>
      ${renderPageHeader('Appendix A: Source Code', 'CUDA Parallel Edge Cost Kernel')}
      <h3 class="section">A.4 CUDA C++ Parallel Kernel (<code>cpp/cuda/evacuation_kernels.cu</code>, lines 23–98)</h3>
      <pre class="code">${esc(snippets.cuda)}</pre>
    </div>
    ${renderPageFooter(23)}
  </div>
</div>

</body>
</html>
`;

const outPath = path.join(__dirname, 'Project_Report.html');
fs.writeFileSync(outPath, html, 'utf8');
console.log(`Generated ${outPath} (${Buffer.byteLength(html, 'utf8')} bytes)`);
