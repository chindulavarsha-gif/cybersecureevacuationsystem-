/**
 * Complete Frontend Controller for CyberSecure Parallel Disaster Evacuation Dashboard.
 * Features:
 *   - Dual Interactive Canvas Maps (CyberSecure vs Conventional) with click-to-inspect corridors
 *   - Multi-environment map switching (Campus, Railway Station, Hospital)
 *   - Real-time Evacuation Progress & Trust Timeline SVG Chart
 *   - Pipeline Telemetry Strip & Live Trust/Cost Weight Tuning
 *   - Security Operations Center (Sensor Trust Table, Blockage/Congestion Cross-Check, HMAC Log)
 *   - PAGP Parallel CPU Benchmark & All 4 Browser WebGPU WGSL Compute Kernels
 */

let latestState = null;
let prevState = null;
let lastTickTime = performance.now();
let tickDurationMs = 550;
let selectedEdgeId = null;
let hoveredEdgeId = null;
let playing = false;
let timerId = null;
let autoLoopTimer = null;
let stepInFlight = false;
let currentSeed = 42;

// Per-canvas visual particle & ripple effects for 60 FPS animation
const fxPools = {
  cyber: { embers: [], ripples: [] },
  conv: { embers: [], ripples: [] }
};

const els = {
  envSelect: document.getElementById('envSelect'),
  scenarioSelect: document.getElementById('scenarioSelect'),
  evacueeInput: document.getElementById('evacueeInput'),
  playBtn: document.getElementById('playBtn'),
  stepBtn: document.getElementById('stepBtn'),
  resetBtn: document.getElementById('resetBtn'),
  seedBtn: document.getElementById('seedBtn'),
  autoLoopChk: document.getElementById('autoLoopChk'),
  viewSelect: document.getElementById('viewSelect'),
  speedRange: document.getElementById('speedRange'),
  scenarioBanner: document.getElementById('scenarioBanner'),
  cyberCanvas: document.getElementById('cyberCanvas'),
  convCanvas: document.getElementById('convCanvas'),
  sensorFilter: document.getElementById('sensorFilter')
};

// Tab navigation
document.querySelectorAll('.tab-btn').forEach(btn => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('.tab-btn').forEach(b => b.classList.remove('active'));
    document.querySelectorAll('.tab-panel').forEach(p => p.classList.remove('active'));
    btn.classList.add('active');
    document.getElementById(`tab-${btn.dataset.tab}`).classList.add('active');
    if (btn.dataset.tab === 'pagp') {
      loadExperimentMatrix(false);
    }
  });
});

async function apiGet(url) {
  const res = await fetch(url);
  return res.json();
}

async function apiPost(url, body = {}) {
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body)
  });
  return res.json();
}

function pointToSegmentDist(px, py, x1, y1, x2, y2) {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const lenSq = dx * dx + dy * dy;
  if (lenSq === 0) return Math.hypot(px - x1, py - y1);
  let t = ((px - x1) * dx + (py - y1) * dy) / lenSq;
  t = Math.max(0, Math.min(1, t));
  return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
}

function findNearestEdge(canvas, evt) {
  if (!latestState) return null;
  const rect = canvas.getBoundingClientRect();
  const scaleX = canvas.width / rect.width;
  const scaleY = canvas.height / rect.height;
  const px = (evt.clientX - rect.left) * scaleX;
  const py = (evt.clientY - rect.top) * scaleY;

  let bestEdge = null;
  let bestDist = 18;
  for (const e of latestState.cybersecure.edges) {
    const u = latestState.nodes[e.from];
    const v = latestState.nodes[e.to];
    if (!u || !v || e.corridorName.endsWith('_REV')) continue;
    const d = pointToSegmentDist(px, py, u.x, u.y, v.x, v.y);
    if (d < bestDist) {
      bestDist = d;
      bestEdge = e;
    }
  }
  return bestEdge;
}

function handleCanvasClick(canvas, evt) {
  const bestEdge = findNearestEdge(canvas, evt);
  if (bestEdge) {
    selectedEdgeId = bestEdge.id;
    renderCorridorInspector();
  }
}

function handleCanvasMove(canvas, evt) {
  const bestEdge = findNearestEdge(canvas, evt);
  hoveredEdgeId = bestEdge ? bestEdge.id : null;
}

els.cyberCanvas.addEventListener('click', (e) => handleCanvasClick(els.cyberCanvas, e));
els.convCanvas.addEventListener('click', (e) => handleCanvasClick(els.convCanvas, e));
els.cyberCanvas.addEventListener('mousemove', (e) => handleCanvasMove(els.cyberCanvas, e));
els.convCanvas.addEventListener('mousemove', (e) => handleCanvasMove(els.convCanvas, e));
els.cyberCanvas.addEventListener('mouseleave', () => { hoveredEdgeId = null; });
els.convCanvas.addEventListener('mouseleave', () => { hoveredEdgeId = null; });

function renderCorridorInspector() {
  const box = document.getElementById('corridorInspector');
  const badge = document.getElementById('inspectorBadge');
  if (!latestState || selectedEdgeId === null) {
    badge.textContent = 'Click a corridor';
    return;
  }
  const edge = latestState.cybersecure.edges.find(e => e.id === selectedEdgeId);
  if (!edge) return;

  badge.textContent = edge.corridorName;
  const sibRows = (edge.siblings || []).map((s, idx) => {
    const label = ['A', 'B', 'C'][idx] || idx;
    const cls = s.status === 'TRUSTED' ? 'pill-good' : (s.status === 'UNCERTAIN' ? 'pill-warn' : 'pill-danger');
    return `
      <tr>
        <td>Sensor ${label} (<code>${s.id}</code>)</td>
        <td>${s.actual}</td>
        <td><b>${s.reported}</b></td>
        <td>${s.temp}&deg;C</td>
        <td><b>${s.trust}</b></td>
        <td><span class="pill ${cls}">${s.status}</span></td>
      </tr>
    `;
  }).join('');

  box.innerHTML = `
    <div class="inspector-grid">
      <div class="inspector-kv"><span>Status</span><b>${edge.status}</b></div>
      <div class="inspector-kv"><span>Smoke (True / Trust)</span><b>${edge.trueSmoke} / ${edge.trustedSmoke}</b></div>
      <div class="inspector-kv"><span>Temp / Flood</span><b>${edge.trueTemp}&deg;C / ${edge.trueFlood}m</b></div>
      <div class="inspector-kv"><span>Occ (Sim / Rep)</span><b>${edge.trueOccupancy} / ${edge.reportedOccupancy}</b></div>
      <div class="inspector-kv"><span>Blockage Conf.</span><b>${edge.blockageConfidence}</b></div>
      <div class="inspector-kv"><span>Route Cost</span><b>${edge.cost >= 9999 ? 'BLOCKED' : edge.cost}</b></div>
    </div>
    <table>
      <thead><tr><th>Sibling</th><th>Actual</th><th>Reported</th><th>Temp</th><th>Trust</th><th>State</th></tr></thead>
      <tbody>${sibRows}</tbody>
    </table>
  `;
}

function renderTimelineChart(cyberTl, convTl) {
  const host = document.getElementById('timelineChart');
  if (!cyberTl || cyberTl.length === 0) {
    host.innerHTML = '<div class="muted">Run simulation steps to view timeline.</div>';
    return;
  }
  const W = 540;
  const H = 160;
  const padL = 36;
  const padR = 16;
  const padT = 14;
  const padB = 24;
  const plotW = W - padL - padR;
  const plotH = H - padT - padB;

  const maxTicks = Math.max(10, cyberTl.length, convTl.length);
  const totalEvac = latestState?.cybersecure?.metrics?.evacueeCount || 240;

  const toPoints = (tl, getter) => tl.map((pt, i) => {
    const x = padL + (i / Math.max(1, maxTicks - 1)) * plotW;
    const y = padT + (1 - Math.min(1, Math.max(0, getter(pt)))) * plotH;
    return `${x.toFixed(1)},${y.toFixed(1)}`;
  }).join(' ');

  const cyberPts = toPoints(cyberTl, p => p.evacuated / totalEvac);
  const convPts = toPoints(convTl, p => p.evacuated / totalEvac);
  const trustPts = toPoints(cyberTl, p => p.avgTrust);

  host.innerHTML = `
    <svg viewBox="0 0 ${W} ${H}" width="100%" height="160">
      <line x1="${padL}" y1="${padT}" x2="${padL}" y2="${H - padB}" stroke="#253451" />
      <line x1="${padL}" y1="${H - padB}" x2="${W - padR}" y2="${H - padB}" stroke="#253451" />
      <text x="6" y="${padT + 8}" fill="#8fa3c2" font-size="10">100%</text>
      <text x="12" y="${H - padB}" fill="#8fa3c2" font-size="10">0%</text>
      <text x="${W / 2 - 25}" y="${H - 6}" fill="#8fa3c2" font-size="10">Ticks (1..${maxTicks})</text>
      <polyline fill="none" stroke="#a855f7" stroke-width="1.6" stroke-dasharray="4,3" points="${trustPts}" />
      <polyline fill="none" stroke="#f59e0b" stroke-width="2.2" points="${convPts}" />
      <polyline fill="none" stroke="#38bdf8" stroke-width="2.6" points="${cyberPts}" />
      <text x="${padL + 10}" y="${padT + 12}" fill="#38bdf8" font-size="10">CyberSecure Evac %</text>
      <text x="${padL + 130}" y="${padT + 12}" fill="#f59e0b" font-size="10">Conventional Evac %</text>
      <text x="${padL + 260}" y="${padT + 12}" fill="#d8b4fe" font-size="10">Avg Trust (dashed)</text>
    </svg>
  `;
}

function spawnExitRipples(pool, nodes, prevSnap, currSnap) {
  if (!prevSnap || !currSnap) return;
  for (let i = 0; i < currSnap.evacuees.length; i++) {
    const pCurr = currSnap.evacuees[i];
    const pPrev = prevSnap.evacuees[i];
    if (pCurr && pPrev && !pPrev.evacuated && pCurr.evacuated && pCurr.targetExit >= 0) {
      const ex = nodes[pCurr.targetExit];
      if (ex && pool.ripples.length < 36) {
        pool.ripples.push({ x: ex.x, y: ex.y, r: 12, alpha: 0.9 });
      }
    }
  }
}

function renderMap(canvas, nodes, snap, prevSnap, isCyber, now, interp) {
  const ctx = canvas.getContext('2d');
  const W = canvas.width;
  const H = canvas.height;
  const pool = isCyber ? fxPools.cyber : fxPools.conv;
  const pulse = 0.5 + 0.5 * Math.sin(now * 0.006);
  const fastPulse = 0.5 + 0.5 * Math.sin(now * 0.013);

  ctx.clearRect(0, 0, W, H);

  // Subtle architectural grid
  ctx.strokeStyle = 'rgba(37, 52, 81, 0.24)';
  ctx.lineWidth = 1;
  for (let x = 0; x < W; x += 60) {
    ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, H); ctx.stroke();
  }
  for (let y = 0; y < H; y += 60) {
    ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke();
  }

  // Draw corridors + animated hazard / cyberattack overlays
  const fireEdges = [];
  const attackEdges = [];
  const fooledEdges = [];

  for (const e of snap.edges) {
    const u = nodes[e.from];
    const v = nodes[e.to];
    if (!u || !v || e.corridorName.endsWith('_REV')) continue;

    let color = '#2b3e63';
    let width = Math.min(5.5, 1.6 + e.trueOccupancy * 0.14);
    let dashed = false;
    let dashOffset = 0;

    if (e.trueFlood >= 0.9) {
      color = '#2563eb';
      width = 4.5 + pulse * 1.2;
      dashed = true;
      dashOffset = -(now * 0.035);
    } else if (e.trueHazardLevel >= 0.35 || e.trueBlocked) {
      color = '#ef4444';
      width = 4.2 + fastPulse * 1.4;
      fireEdges.push({ e, u, v });
    } else if (isCyber && (e.status === 'COMPROMISED_SENSOR' || e.suspiciousBlockage || e.congestionSpoofed)) {
      color = '#a855f7';
      width = 3.2 + pulse * 0.9;
      dashed = true;
      dashOffset = -(now * 0.028);
      attackEdges.push({ e, u, v });
    } else if (!isCyber && (e.reportedBlocked || e.rawMaxSmoke >= 70)) {
      color = '#f59e0b';
      width = 3.5 + pulse * 0.8;
      dashed = true;
      dashOffset = now * 0.025;
      fooledEdges.push({ e, u, v });
    } else if (e.status === 'UNCERTAIN') {
      color = '#f59e0b';
      width = 2.8;
    } else if (e.trueOccupancy > 8) {
      color = '#38bdf8';
    }

    ctx.save();
    if (e.id === selectedEdgeId || e.id === hoveredEdgeId) {
      ctx.strokeStyle = e.id === selectedEdgeId ? 'rgba(255,255,255,0.95)' : 'rgba(56,189,248,0.55)';
      ctx.lineWidth = width + (e.id === selectedEdgeId ? 4 : 2.5);
      ctx.beginPath();
      ctx.moveTo(u.x, u.y);
      ctx.lineTo(v.x, v.y);
      ctx.stroke();
    }
    if (e.trueHazardLevel >= 0.35 || e.trueBlocked) {
      ctx.shadowColor = 'rgba(239, 68, 68, 0.7)';
      ctx.shadowBlur = 10 + fastPulse * 8;
    } else if (isCyber && (e.status === 'COMPROMISED_SENSOR' || e.suspiciousBlockage || e.congestionSpoofed)) {
      ctx.shadowColor = 'rgba(168, 85, 247, 0.65)';
      ctx.shadowBlur = 8 + pulse * 6;
    }
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    if (dashed) {
      ctx.setLineDash([7, 5]);
      ctx.lineDashOffset = dashOffset;
    }
    ctx.beginPath();
    ctx.moveTo(u.x, u.y);
    ctx.lineTo(v.x, v.y);
    ctx.stroke();
    ctx.restore();
  }

  // Spawn & animate rising fire embers/smoke particles
  if (fireEdges.length > 0 && pool.embers.length < 70 && Math.random() < 0.65) {
    const pick = fireEdges[Math.floor(Math.random() * fireEdges.length)];
    const t = Math.random();
    pool.embers.push({
      x: pick.u.x + (pick.v.x - pick.u.x) * t + (Math.random() - 0.5) * 8,
      y: pick.u.y + (pick.v.y - pick.u.y) * t + (Math.random() - 0.5) * 8,
      vy: -0.35 - Math.random() * 0.55,
      vx: (Math.random() - 0.5) * 0.25,
      r: 2 + Math.random() * 3.5,
      life: 1.0,
      isSmoke: Math.random() < 0.45
    });
  }
  for (let i = pool.embers.length - 1; i >= 0; i--) {
    const pt = pool.embers[i];
    pt.x += pt.vx;
    pt.y += pt.vy;
    pt.life -= 0.022;
    if (pt.life <= 0) {
      pool.embers.splice(i, 1);
      continue;
    }
    ctx.beginPath();
    ctx.arc(pt.x, pt.y, pt.r * (pt.isSmoke ? 1.5 - pt.life * 0.5 : pt.life), 0, Math.PI * 2);
    ctx.fillStyle = pt.isSmoke
      ? `rgba(148, 163, 184, ${(pt.life * 0.35).toFixed(2)})`
      : `rgba(251, 146, 60, ${(pt.life * 0.85).toFixed(2)})`;
    ctx.fill();
  }

  // Animated cyber-shield quarantine rings at attacked corridors
  for (const { u, v } of attackEdges) {
    const mx = (u.x + v.x) * 0.5;
    const my = (u.y + v.y) * 0.5;
    const ringR = 7 + pulse * 7;
    ctx.save();
    ctx.strokeStyle = `rgba(192, 132, 252, ${(0.8 - pulse * 0.5).toFixed(2)})`;
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.arc(mx, my, ringR, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  // Animated warning strobes on fooled corridors in Conventional mode
  for (const { u, v } of fooledEdges) {
    const mx = (u.x + v.x) * 0.5;
    const my = (u.y + v.y) * 0.5;
    ctx.save();
    ctx.strokeStyle = `rgba(251, 191, 36, ${(0.85 - fastPulse * 0.55).toFixed(2)})`;
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.arc(mx, my, 6 + fastPulse * 6, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  // Animated directional "marching ants" evacuation route flows + moving route beads
  ctx.save();
  ctx.strokeStyle = isCyber ? 'rgba(56, 189, 248, 0.42)' : 'rgba(245, 158, 11, 0.36)';
  ctx.lineWidth = 2;
  ctx.setLineDash([8, 8]);
  ctx.lineDashOffset = -(now * 0.045);
  let pathCount = 0;
  const activePaths = [];
  for (const p of snap.evacuees) {
    if (p.evacuated || !p.path || p.path.length < 2) continue;
    activePaths.push(p.path);
    ctx.beginPath();
    for (let i = 0; i < p.path.length; i++) {
      const n = nodes[p.path[i]];
      if (!n) continue;
      if (i === 0) ctx.moveTo(n.x, n.y);
      else ctx.lineTo(n.x, n.y);
    }
    ctx.stroke();
    pathCount++;
    if (pathCount >= 22) break;
  }
  ctx.restore();

  // Luminous flow beads gliding along active evacuation routes
  const beadPhase = (now * 0.0012) % 1;
  for (let i = 0; i < Math.min(12, activePaths.length); i++) {
    const path = activePaths[i];
    const prog = (beadPhase + i * 0.19) % 1;
    const segFloat = prog * (path.length - 1);
    const idx = Math.floor(segFloat);
    const frac = segFloat - idx;
    const a = nodes[path[idx]];
    const b = nodes[path[Math.min(path.length - 1, idx + 1)]];
    if (a && b) {
      const bx = a.x + (b.x - a.x) * frac;
      const by = a.y + (b.y - a.y) * frac;
      ctx.beginPath();
      ctx.arc(bx, by, 2.3, 0, Math.PI * 2);
      ctx.fillStyle = isCyber ? 'rgba(125, 211, 252, 0.85)' : 'rgba(252, 211, 77, 0.85)';
      ctx.fill();
    }
  }

  // Draw nodes & animated exit beacons
  for (const n of nodes) {
    if (n.isExit) {
      const exitInfo = snap.exitStatus.find(ex => ex.exitId === n.id);
      const spoofed = exitInfo && exitInfo.spoofDetected;
      const overloaded = !isCyber && exitInfo && exitInfo.simulatedOccupancy > exitInfo.capacity * 0.55;
      const exitColor = spoofed && !isCyber ? '#a855f7' : (overloaded ? '#f97316' : '#10b981');

      if (overloaded) {
        ctx.save();
        ctx.fillStyle = `rgba(249, 115, 22, ${(0.28 + fastPulse * 0.22).toFixed(2)})`;
        ctx.beginPath();
        ctx.arc(n.x, n.y, 26 + fastPulse * 8, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      // Breathing beacon halo around each exit
      ctx.save();
      ctx.strokeStyle = spoofed && !isCyber
        ? `rgba(168, 85, 247, ${(0.65 - pulse * 0.45).toFixed(2)})`
        : (overloaded
          ? `rgba(249, 115, 22, ${(0.75 - fastPulse * 0.4).toFixed(2)})`
          : `rgba(16, 185, 129, ${(0.65 - pulse * 0.45).toFixed(2)})`);
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(n.x, n.y, 16 + pulse * 7, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();

      ctx.fillStyle = exitColor;
      ctx.beginPath();
      ctx.arc(n.x, n.y, 13, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 2;
      ctx.stroke();

      ctx.fillStyle = '#e6edf7';
      ctx.font = 'bold 11px Segoe UI';
      ctx.textAlign = 'center';
      ctx.fillText(n.label, n.x, n.y - 19);
      if (exitInfo) {
        const occTxt = isCyber
          ? `Arr:${exitInfo.arrived} (Trust:${exitInfo.trustedOccupancy})`
          : `Arr:${exitInfo.arrived} (Rep:${exitInfo.reportedOccupancy})`;
        ctx.fillStyle = overloaded ? '#fdba74' : (spoofed ? '#d8b4fe' : '#94a3b8');
        ctx.font = '10px Segoe UI';
        ctx.fillText(occTxt, n.x, n.y + 26);
      }
    } else {
      ctx.fillStyle = n.type === 'stair' ? '#60a5fa' : (n.type === 'room' ? '#475569' : '#334155');
      ctx.beginPath();
      ctx.arc(n.x, n.y, n.type === 'junction' ? 4.5 : 3.2, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Exit arrival ripple particles
  for (let i = pool.ripples.length - 1; i >= 0; i--) {
    const rp = pool.ripples[i];
    rp.r += 0.65;
    rp.alpha -= 0.03;
    if (rp.alpha <= 0) {
      pool.ripples.splice(i, 1);
      continue;
    }
    ctx.beginPath();
    ctx.arc(rp.x, rp.y, rp.r, 0, Math.PI * 2);
    ctx.strokeStyle = `rgba(52, 211, 153, ${rp.alpha.toFixed(2)})`;
    ctx.lineWidth = 2;
    ctx.stroke();
  }

  // Smoothly interpolated evacuees with motion trails
  const prevList = prevSnap ? prevSnap.evacuees : null;
  for (let i = 0; i < snap.evacuees.length; i++) {
    const p = snap.evacuees[i];
    if (p.evacuated) continue;
    const prev = prevList && prevList[i];
    const px = prev && !prev.evacuated ? prev.x + (p.x - prev.x) * interp : p.x;
    const py = prev && !prev.evacuated ? prev.y + (p.y - prev.y) * interp : p.y;

    // Subtle velocity tail when moving
    if (prev && !prev.evacuated) {
      const dx = p.x - prev.x;
      const dy = p.y - prev.y;
      const dist = Math.hypot(dx, dy);
      if (dist > 1.5 && dist < 80) {
        ctx.beginPath();
        ctx.moveTo(px - dx * 0.35, py - dy * 0.35);
        ctx.lineTo(px, py);
        ctx.strokeStyle = p.exposed
          ? 'rgba(251, 113, 133, 0.55)'
          : (isCyber ? 'rgba(56, 189, 248, 0.45)' : 'rgba(251, 191, 36, 0.45)');
        ctx.lineWidth = 2.4;
        ctx.stroke();
      }
    }

    if (p.exposed) {
      ctx.beginPath();
      ctx.arc(px, py, 6.5 + fastPulse * 3, 0, Math.PI * 2);
      ctx.strokeStyle = `rgba(251, 113, 133, ${(0.85 - fastPulse * 0.5).toFixed(2)})`;
      ctx.lineWidth = 1.6;
      ctx.stroke();
    }

    ctx.beginPath();
    ctx.arc(px, py, p.exposed ? 5 : 3.7, 0, Math.PI * 2);
    ctx.fillStyle = p.exposed ? '#fb7185' : (isCyber ? '#38bdf8' : '#fbbf24');
    ctx.fill();
    if (p.exposed) {
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 1.5;
      ctx.stroke();
    }
  }

  // On-canvas floating event badges (FIRE / QUARANTINED / FOOLED)
  const drawBadge = (x, y, text, bg, border) => {
    ctx.save();
    ctx.font = 'bold 10px Segoe UI';
    const w = ctx.measureText(text).width + 12;
    ctx.fillStyle = bg;
    ctx.strokeStyle = border;
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.roundRect(x - w * 0.5, y - 9, w, 18, 5);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#ffffff';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, x, y);
    ctx.restore();
  };

  if (fireEdges.length > 0) {
    const f = fireEdges[0];
    drawBadge((f.u.x + f.v.x) * 0.5, (f.u.y + f.v.y) * 0.5 - 14, 'FIRE HAZARD', 'rgba(153, 27, 27, 0.9)', '#ef4444');
  }
  if (isCyber && attackEdges.length > 0) {
    const a = attackEdges[0];
    drawBadge((a.u.x + a.v.x) * 0.5, (a.u.y + a.v.y) * 0.5 - 14, 'ATTACK QUARANTINED', 'rgba(88, 28, 135, 0.9)', '#a855f7');
  }
  if (!isCyber && fooledEdges.length > 0) {
    const fl = fooledEdges[0];
    drawBadge((fl.u.x + fl.v.x) * 0.5, (fl.u.y + fl.v.y) * 0.5 - 14, 'FOOLED BLOCK', 'rgba(146, 64, 14, 0.9)', '#f59e0b');
  }

  // Live HUD status pill in top-left corner of each engine map
  const m = snap.metrics;
  const hudText = `${isCyber ? 'CYBERSECURE' : 'CONVENTIONAL'}  |  T=${m.tick}  |  EVAC ${m.evacuatedCount}/${m.evacueeCount}  |  ${m.completed ? 'DONE' : (playing ? 'LIVE' : 'PAUSED')}`;
  ctx.save();
  ctx.font = 'bold 11px Segoe UI';
  const hudW = ctx.measureText(hudText).width + 20;
  ctx.fillStyle = 'rgba(11, 17, 30, 0.84)';
  ctx.strokeStyle = isCyber ? '#10b981' : '#ef4444';
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.roundRect(12, 12, hudW, 24, 6);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = isCyber ? '#6ee7b7' : '#fca5a5';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(hudText, 22, 24);
  ctx.restore();
}

function animationLoop(now) {
  if (latestState) {
    const simTabActive = document.getElementById('tab-sim').classList.contains('active');
    if (simTabActive) {
      const elapsed = now - lastTickTime;
      const interp = Math.min(1, Math.max(0, elapsed / Math.max(80, tickDurationMs)));
      renderMap(
        els.cyberCanvas,
        latestState.nodes,
        latestState.cybersecure,
        prevState ? prevState.cybersecure : null,
        true,
        now,
        interp
      );
      renderMap(
        els.convCanvas,
        latestState.nodes,
        latestState.conventional,
        prevState ? prevState.conventional : null,
        false,
        now,
        interp
      );
    }
  }
  requestAnimationFrame(animationLoop);
}

function renderSensorTable(cyber) {
  const filter = els.sensorFilter.value;
  const rows = cyber.sensorTable.filter(s => filter === 'ALL' || s.status === filter);
  document.getElementById('sensorTableBody').innerHTML = rows.map(s => {
    const cls = s.status === 'TRUSTED' ? 'pill-good' : (s.status === 'UNCERTAIN' ? 'pill-warn' : 'pill-danger');
    return `
      <tr>
        <td><code>${s.id}</code></td>
        <td>${s.corridor}</td>
        <td>${s.actual}</td>
        <td><b>${s.reported}</b></td>
        <td>${s.consistency}</td>
        <td>${s.history}</td>
        <td>${s.plausibility}</td>
        <td><b>${s.trustScore}</b></td>
        <td><span class="pill ${cls}">${s.status}</span></td>
      </tr>
    `;
  }).join('');
}

function updateUI(state, resetHistory = false) {
  if (resetHistory) {
    prevState = null;
    fxPools.cyber.embers = [];
    fxPools.cyber.ripples = [];
    fxPools.conv.embers = [];
    fxPools.conv.ripples = [];
  } else if (latestState) {
    prevState = latestState;
    spawnExitRipples(fxPools.cyber, state.nodes, prevState.cybersecure, state.cybersecure);
    spawnExitRipples(fxPools.conv, state.nodes, prevState.conventional, state.conventional);
  }
  latestState = state;
  lastTickTime = performance.now();
  const cyber = state.cybersecure;
  const conv = state.conventional;
  const cm = cyber.metrics;
  const vm = conv.metrics;

  els.scenarioBanner.innerHTML = `<strong>${state.environment?.name || 'Campus'} &bull; ${state.scenario.name}:</strong> ${state.scenario.description}`;

  // Pipeline Telemetry Strip
  document.getElementById('pipeEnv').textContent = state.environment?.name?.split(' ')[0] || 'Campus';
  document.getElementById('pipeSensors').textContent = `${cm.sensors.total} active`;
  document.getElementById('pipeAttack').textContent = `${cm.sensors.compromised} flagged / ${cm.forgedRejected} forged`;
  document.getElementById('pipeVal').textContent = `${cm.totalValidationMs} ms`;
  document.getElementById('pipeRoute').textContent = `${cm.totalRoutingMs} ms`;
  document.getElementById('pipeReroutes').textContent = `${cm.totalReroutes} reroutes`;

  document.getElementById('kpiTick').textContent = cm.tick;
  document.getElementById('kpiStatus').textContent = (cm.completed && vm.completed) ? 'Both Completed' : 'Simulating...';
  document.getElementById('kpiCyberEvac').textContent = `${cm.evacuatedCount} / ${cm.evacueeCount}`;
  document.getElementById('kpiCyberSafe').textContent = `Safety: ${cm.evacuationSafetyPct}% (${cm.exposedToHazardCount} exposed)`;
  document.getElementById('kpiConvEvac').textContent = `${vm.evacuatedCount} / ${vm.evacueeCount}`;
  document.getElementById('kpiConvSafe').textContent = `Safety: ${vm.evacuationSafetyPct}% (${vm.exposedToHazardCount} exposed)`;
  document.getElementById('kpiBalance').textContent = cm.exitBalanceIndex;
  document.getElementById('kpiConvBalance').textContent = `Conv. Balance: ${vm.exitBalanceIndex}`;
  document.getElementById('kpiDetect').textContent = `${cm.attackDetectionRate}%`;
  document.getElementById('kpiHmac').textContent = `Forged Rejected: ${cm.forgedRejected} | Verified: ${cm.verifiedAccepted}`;
  document.getElementById('kpiRecovery').textContent = `${cm.recoveryTimeMs} ms`;
  document.getElementById('kpiTiming').textContent = `Val: ${cm.totalValidationMs} ms | Route: ${cm.totalRoutingMs} ms`;

  document.getElementById('cyberMapMeta').textContent =
    `Evacuated ${cm.evacuatedCount}/${cm.evacueeCount} | Exposed: ${cm.exposedToHazardCount} | Done: ${cm.completed ? cm.completionTick + 't' : 'Active'}`;
  document.getElementById('convMapMeta').textContent =
    `Evacuated ${vm.evacuatedCount}/${vm.evacueeCount} | Exposed: ${vm.exposedToHazardCount} | Done: ${vm.completed ? vm.completionTick + 't' : 'Active'}`;

  // Side-by-Side Live Race Progress Bar
  const cyberPct = Math.round((cm.evacuatedCount / Math.max(1, cm.evacueeCount)) * 100);
  const convPct = Math.round((vm.evacuatedCount / Math.max(1, vm.evacueeCount)) * 100);
  document.getElementById('raceCyberFill').style.width = `${cyberPct}%`;
  document.getElementById('raceCyberPct').textContent = `${cyberPct}% (${cm.completed ? cm.completionTick + 't DONE' : cm.evacuatedCount + '/' + cm.evacueeCount})`;
  document.getElementById('raceConvFill').style.width = `${convPct}%`;
  document.getElementById('raceConvPct').textContent = `${convPct}% (${vm.completed ? vm.completionTick + 't DONE' : vm.evacuatedCount + '/' + vm.evacueeCount})`;

  renderCorridorInspector();
  renderTimelineChart(cyber.timeline || [], conv.timeline || []);

  // Exit bars
  document.getElementById('exitStatusPanel').innerHTML = cyber.exitStatus.map(ex => {
    const convEx = conv.exitStatus.find(c => c.exitId === ex.exitId);
    const pct = Math.min(100, Math.round((ex.arrived / Math.max(1, cm.evacueeCount / 2)) * 100));
    return `
      <div class="exit-row">
        <div class="exit-row-top">
          <strong>${ex.label} ${ex.spoofDetected ? '<span class="pill pill-purple">SPOOF DETECTED</span>' : ''}</strong>
          <span>Cyber: <b>${ex.arrived}</b> | Conv: <b>${convEx ? convEx.arrived : 0}</b> | Rep: ${ex.reportedOccupancy} vs Sim: ${ex.simulatedOccupancy}</span>
        </div>
        <div class="bar-track"><div class="bar-fill ${ex.spoofDetected ? 'spoofed' : ''}" style="width:${pct}%"></div></div>
      </div>
    `;
  }).join('');

  // Alerts
  const alertsPanel = document.getElementById('alertsPanel');
  if (!cyber.alerts || cyber.alerts.length === 0) {
    alertsPanel.innerHTML = '<div class="muted">No active cyberattack alerts at this tick.</div>';
  } else {
    alertsPanel.innerHTML = cyber.alerts.map(a => `
      <div class="alert-item"><strong>[${a.type}]</strong> ${a.message}</div>
    `).join('');
  }

  // Security Tab
  document.getElementById('sensorCountsBadge').textContent =
    `${cm.sensors.trusted} Trusted / ${cm.sensors.uncertain} Uncertain / ${cm.sensors.compromised} Compromised`;
  renderSensorTable(cyber);

  document.getElementById('hmacSummaryBadge').textContent =
    `${cm.messageIntegrityPct}% Integrity (${cm.forgedRejected} Rejected)`;
  document.getElementById('hmacTableBody').innerHTML = (cyber.messageAudit || []).map(m => {
    const cls = m.status === 'VERIFIED' ? 'pill-good' : 'pill-danger';
    return `
      <tr>
        <td>${m.tick}</td>
        <td><code>${m.msgId}</code></td>
        <td>${m.issuer || '-'}</td>
        <td>${m.targetId || '-'}</td>
        <td>${m.action || '-'}</td>
        <td><code>${m.hmacPrefix || '-'}</code></td>
        <td><span class="pill ${cls}">${m.status} (${m.reason})</span></td>
      </tr>
    `;
  }).join('');

  document.getElementById('blockageTableBody').innerHTML = (cyber.blockageAndCongestionTable || []).map(row => {
    const cls = row.decision === 'HARD_BLOCK' ? 'pill-danger' : (row.decision === 'PASS' ? 'pill-good' : 'pill-purple');
    return `
      <tr>
        <td><b>${row.corridor}</b></td>
        <td>${row.reportedBlocked ? 'YES' : 'NO'}</td>
        <td>${row.blockageConfidence}</td>
        <td>${row.simOccupancy}</td>
        <td><b>${row.reportedOccupancy}</b></td>
        <td>${row.trustedOccupancy}</td>
        <td><span class="pill ${cls}">${row.decision}</span></td>
      </tr>
    `;
  }).join('');

  const finishedRun = cm.completed && (vm.completed || cm.tick >= 48);
  if (finishedRun && playing) {
    togglePlay(false);
    if (els.autoLoopChk && els.autoLoopChk.checked) {
      if (autoLoopTimer) clearTimeout(autoLoopTimer);
      autoLoopTimer = setTimeout(() => {
        if (els.autoLoopChk.checked) resetSim(true);
      }, 2200);
    }
  }
}

async function stepSim() {
  if (stepInFlight) return;
  stepInFlight = true;
  try {
    const state = await apiPost('/api/step', { steps: 1 });
    updateUI(state);
  } finally {
    stepInFlight = false;
  }
}

function togglePlay(forceState) {
  if (autoLoopTimer) {
    clearTimeout(autoLoopTimer);
    autoLoopTimer = null;
  }
  playing = forceState !== undefined ? forceState : !playing;
  els.playBtn.textContent = playing ? 'Pause' : 'Play';
  if (timerId) clearInterval(timerId);
  tickDurationMs = Math.max(110, 1000 - Number(els.speedRange.value));
  if (playing) {
    stepSim();
    timerId = setInterval(stepSim, tickDurationMs);
  }
}

els.playBtn.addEventListener('click', () => togglePlay());
els.stepBtn.addEventListener('click', () => {
  tickDurationMs = 320;
  stepSim();
});
els.speedRange.addEventListener('input', () => {
  tickDurationMs = Math.max(110, 1000 - Number(els.speedRange.value));
  if (playing) {
    clearInterval(timerId);
    timerId = setInterval(stepSim, tickDurationMs);
  }
});
els.sensorFilter.addEventListener('change', () => {
  if (latestState) renderSensorTable(latestState.cybersecure);
});

els.viewSelect.addEventListener('change', () => {
  const mode = els.viewSelect.value;
  const dualMaps = document.getElementById('dualMaps');
  const cyberPanel = document.getElementById('cyberPanel');
  const convPanel = document.getElementById('convPanel');
  dualMaps.classList.toggle('focus-one', mode !== 'dual');
  cyberPanel.classList.toggle('hidden', mode === 'conv');
  convPanel.classList.toggle('hidden', mode === 'cyber');
});

async function resetSim(autoPlayAfter = true) {
  togglePlay(false);
  selectedEdgeId = null;
  const state = await apiPost('/api/reset', {
    envId: els.envSelect.value,
    scenario: els.scenarioSelect.value,
    evacueeCount: Number(els.evacueeInput.value) || 240,
    seed: currentSeed
  });
  updateUI(state, true);
  if (autoPlayAfter) togglePlay(true);
}

els.resetBtn.addEventListener('click', () => resetSim(true));
els.seedBtn.addEventListener('click', () => {
  currentSeed = Math.floor(1 + Math.random() * 9999);
  resetSim(true);
});
els.scenarioSelect.addEventListener('change', () => resetSim(true));
els.envSelect.addEventListener('change', () => resetSim(true));

document.querySelectorAll('.inject-btn').forEach(btn => {
  btn.addEventListener('click', async () => {
    const state = await apiPost('/api/inject', { type: btn.dataset.inject });
    updateUI(state);
  });
});

document.getElementById('applyWeightsBtn').addEventListener('click', async () => {
  const state = await apiPost('/api/config', {
    w1: Number(document.getElementById('w1Input').value),
    w2: Number(document.getElementById('w2Input').value),
    w3: Number(document.getElementById('w3Input').value),
    alpha: Number(document.getElementById('alphaInput').value),
    beta: Number(document.getElementById('betaInput').value),
    gamma: Number(document.getElementById('gammaInput').value)
  });
  updateUI(state);
});

// ============================================================================
// PAGP: Multi-Core CPU Benchmark + SVG Charts
// ============================================================================
function renderCpuCharts(scaling) {
  const maxTime = Math.max(...scaling.map(s => s.totalMs));
  const maxSpeedup = Math.max(8, ...scaling.map(s => s.speedup));

  const timeBars = scaling.map((s, i) => {
    const barW = Math.max(12, Math.round((s.totalMs / maxTime) * 210));
    const y = 18 + i * 32;
    return `
      <text x="4" y="${y + 13}" fill="#8fa3c2" font-size="11">${s.threads}T</text>
      <rect x="34" y="${y}" width="${barW}" height="18" rx="4" fill="#38bdf8"/>
      <text x="${40 + barW}" y="${y + 13}" fill="#e6edf7" font-size="11">${s.totalMs} ms</text>
    `;
  }).join('');

  const spBars = scaling.map((s, i) => {
    const barW = Math.max(12, Math.round((s.speedup / maxSpeedup) * 200));
    const y = 18 + i * 32;
    return `
      <text x="4" y="${y + 13}" fill="#8fa3c2" font-size="11">${s.threads}T</text>
      <rect x="34" y="${y}" width="${barW}" height="18" rx="4" fill="#10b981"/>
      <text x="${40 + barW}" y="${y + 13}" fill="#e6edf7" font-size="11">${s.speedup}x (${s.efficiencyPct}%)</text>
    `;
  }).join('');

  document.getElementById('cpuCharts').innerHTML = `
    <div class="chart-box">
      <div class="muted" style="margin-bottom:4px;">Execution Time (ms, lower is better)</div>
      <svg viewBox="0 0 340 150" width="100%" height="145">${timeBars}</svg>
    </div>
    <div class="chart-box">
      <div class="muted" style="margin-bottom:4px;">Speedup &amp; Parallel Efficiency</div>
      <svg viewBox="0 0 340 150" width="100%" height="145">${spBars}</svg>
    </div>
  `;
}

document.getElementById('runBenchBtn').addEventListener('click', async (e) => {
  const btn = e.target;
  btn.disabled = true;
  document.getElementById('cpuBenchStatus').textContent = 'Running 1, 2, 4, 8-thread Worker Pool benchmark on 20,000 CSR edges...';
  try {
    const res = await apiPost('/api/benchmark', { nodes: 1000, edges: 20000, queries: 8000 });
    document.getElementById('cpuBenchStatus').textContent =
      `CPU: ${res.hardware.cpuModel} (${res.hardware.logicalCores} logical cores) | ${res.workload.edges} edges, ${res.workload.sensors} sensors, ${res.workload.routingQueries} queries`;
    renderCpuCharts(res.workerScaling);
    document.getElementById('cpuBenchBody').innerHTML = res.workerScaling.map(r => `
      <tr>
        <td><b>${r.label}</b></td>
        <td>${r.edgeAndSensorMs}</td>
        <td>${r.scenarioEvalMs}</td>
        <td>${r.routingBatchMs}</td>
        <td><b>${r.totalMs}</b></td>
        <td><span class="pill pill-good">${r.speedup}x</span></td>
        <td>${r.efficiencyPct}%</td>
        <td>${r.routeThroughputPerSec.toLocaleString()}/s</td>
      </tr>
    `).join('');
  } finally {
    btn.disabled = false;
  }
});

// ============================================================================
// PAGP: All 4 Browser WebGPU WGSL Compute Kernels
// ============================================================================
async function runWebGpuAllKernels() {
  const out = document.getElementById('webGpuOutput');
  if (!navigator.gpu) {
    out.textContent = 'WebGPU API (navigator.gpu) is not available in this browser.\nUse Chrome/Edge 113+ with hardware acceleration enabled, or run cpp/cuda/evacuation_kernels.cu on an NVIDIA CUDA GPU.';
    return;
  }

  out.textContent = 'Initializing WebGPU adapter & running all 4 GPU compute kernels...';
  try {
    const adapter = await navigator.gpu.requestAdapter();
    if (!adapter) {
      out.textContent = 'No WebGPU GPU adapter found on this system.';
      return;
    }
    const device = await adapter.requestDevice();
    const E = 20000;
    const S = 5;
    const R = 8192;
    const STRIDE = 8;

    const packedEdges = new Float32Array(E * 4);
    const uncertainty = new Float32Array(E);
    for (let i = 0; i < E; i++) {
      packedEdges[i * 4 + 0] = 12 + (i % 25);
      packedEdges[i * 4 + 1] = 45;
      packedEdges[i * 4 + 2] = (i * 7) % 40;
      packedEdges[i * 4 + 3] = (i % 97 === 0) ? 1.0 : 0.0;
      uncertainty[i] = (i % 29 === 0) ? 8.0 : 0.0;
    }
    const routeEdges = new Int32Array(R * STRIDE);
    for (let r = 0; r < R; r++) {
      for (let k = 0; k < STRIDE; k++) routeEdges[r * STRIDE + k] = (r * 7 + k * 13) % E;
    }

    const wgslCode = `
      struct EdgeInput { dist: f32, cap: f32, occ: f32, haz: f32 };
      @group(0) @binding(0) var<storage, read> edges: array<EdgeInput>;
      @group(0) @binding(1) var<storage, read> uncert: array<f32>;
      @group(0) @binding(2) var<storage, read_write> outCosts: array<f32>;
      @group(0) @binding(3) var<storage, read_write> outScenarios: array<f32>;
      @group(0) @binding(4) var<storage, read_write> outCongestion: array<f32>;
      @group(0) @binding(5) var<storage, read> routeEdges: array<i32>;
      @group(0) @binding(6) var<storage, read_write> outRoutes: array<f32>;

      @compute @workgroup_size(256)
      fn edgeCosts(@builtin(global_invocation_id) gid: vec3<u32>) {
        let eid = gid.x;
        if (eid >= ${E}u) { return; }
        let e = edges[eid];
        if (e.haz >= 0.95) { outCosts[eid] = 1000000000.0; return; }
        let ratio = e.occ / max(1.0, e.cap);
        outCosts[eid] = e.dist * (1.0 + 1.5 * ratio * ratio) + 1.5 * (e.haz * 50.0) + uncert[eid];
      }

      @compute @workgroup_size(256)
      fn evalScenarios(@builtin(global_invocation_id) gid: vec3<u32>) {
        let eid = gid.x;
        let sc = gid.y;
        if (eid >= ${E}u || sc >= ${S}u) { return; }
        let e = edges[eid];
        var mult: f32 = 1.0;
        var extra: f32 = 0.0;
        if (sc == 1u && (eid % 7u == 0u)) { extra = 1000000.0; }
        else if (sc == 2u && (eid % 11u == 0u)) { extra = 1000000.0; }
        else if (sc == 3u) { mult = 1.65; }
        else if (sc == 4u) { extra = 35.0; }
        let ratio = (e.occ * mult) / max(1.0, e.cap);
        outScenarios[sc * ${E}u + eid] = e.dist * (1.0 + 1.2 * ratio * ratio) + extra;
      }

      @compute @workgroup_size(256)
      fn analyzeCongestion(@builtin(global_invocation_id) gid: vec3<u32>) {
        let eid = gid.x;
        if (eid >= ${E}u) { return; }
        let e = edges[eid];
        let density = e.occ / max(1.0, e.cap);
        let queue = max(0.0, e.occ - e.cap * 0.8);
        outCongestion[eid] = e.dist * 1.2 * density * density + queue * 1.5;
      }

      @compute @workgroup_size(256)
      fn scoreRoutes(@builtin(global_invocation_id) gid: vec3<u32>) {
        let rid = gid.x;
        if (rid >= ${R}u) { return; }
        var total: f32 = 0.0;
        for (var k: u32 = 0u; k < ${STRIDE}u; k++) {
          let eid = routeEdges[rid * ${STRIDE}u + k];
          let c = outCosts[eid];
          if (c >= 100000000.0) { total = 1000000000.0; break; }
          total += c;
        }
        outRoutes[rid] = total;
      }
    `;

    const mkBuf = (bytes, usage) => device.createBuffer({ size: bytes, usage });
    const t0 = performance.now();
    const edgeBuf = mkBuf(packedEdges.byteLength, GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST);
    const uncBuf = mkBuf(uncertainty.byteLength, GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST);
    const outCostsBuf = mkBuf(E * 4, GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC);
    const outScBuf = mkBuf(S * E * 4, GPUBufferUsage.STORAGE);
    const outCongBuf = mkBuf(E * 4, GPUBufferUsage.STORAGE);
    const routeEdgesBuf = mkBuf(routeEdges.byteLength, GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST);
    const outRoutesBuf = mkBuf(R * 4, GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC);
    const readBuf = mkBuf(R * 4, GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST);

    device.queue.writeBuffer(edgeBuf, 0, packedEdges);
    device.queue.writeBuffer(uncBuf, 0, uncertainty);
    device.queue.writeBuffer(routeEdgesBuf, 0, routeEdges);

    const mod = device.createShaderModule({ code: wgslCode });
    const bgl = device.createBindGroupLayout({
      entries: [0, 1, 2, 3, 4, 5, 6].map(b => ({
        binding: b,
        visibility: GPUShaderStage.COMPUTE,
        buffer: { type: (b === 0 || b === 1 || b === 5) ? 'read-only-storage' : 'storage' }
      }))
    });
    const layout = device.createPipelineLayout({ bindGroupLayouts: [bgl] });
    const mkPipe = (entryPoint) => device.createComputePipeline({ layout, compute: { module: mod, entryPoint } });

    const pEdge = mkPipe('edgeCosts');
    const pSc = mkPipe('evalScenarios');
    const pCong = mkPipe('analyzeCongestion');
    const pRoute = mkPipe('scoreRoutes');

    const bg = device.createBindGroup({
      layout: bgl,
      entries: [edgeBuf, uncBuf, outCostsBuf, outScBuf, outCongBuf, routeEdgesBuf, outRoutesBuf].map((buf, i) => ({
        binding: i, resource: { buffer: buf }
      }))
    });

    const tGpu0 = performance.now();
    const enc = device.createCommandEncoder();
    const pass = enc.beginComputePass();
    pass.setBindGroup(0, bg);
    pass.setPipeline(pEdge);
    for (let i = 0; i < 50; i++) pass.dispatchWorkgroups(Math.ceil(E / 256));
    pass.setPipeline(pSc);
    pass.dispatchWorkgroups(Math.ceil(E / 256), S);
    pass.setPipeline(pCong);
    pass.dispatchWorkgroups(Math.ceil(E / 256));
    pass.setPipeline(pRoute);
    pass.dispatchWorkgroups(Math.ceil(R / 256));
    pass.end();
    enc.copyBufferToBuffer(outRoutesBuf, 0, readBuf, 0, R * 4);
    device.queue.submit([enc.finish()]);
    await device.queue.onSubmittedWorkDone();
    const tGpu1 = performance.now();

    await readBuf.mapAsync(GPUMapMode.READ);
    const sampleRoutes = new Float32Array(readBuf.getMappedRange()).slice(0, 5);
    readBuf.unmap();
    const totalMs = performance.now() - t0;

    out.textContent = [
      `WebGPU Adapter           : ${adapter.info?.description || adapter.info?.architecture || 'GPU Device Active'}`,
      `Task 1 (edgeCosts x50)   : 1,000,000 edge-cost evaluations`,
      `Task 2 (evalScenarios)   : ${S} scenarios x ${E.toLocaleString()} edges (${(S * E).toLocaleString()} evals)`,
      `Task 3 (analyzeCongestion): ${E.toLocaleString()} corridors density/queue/BPR`,
      `Task 4 (scoreRoutes)     : ${R.toLocaleString()} candidate routes`,
      `GPU Compute + Copy       : ${(tGpu1 - tGpu0).toFixed(3)} ms`,
      `End-to-End (H2D+GPU+D2H) : ${totalMs.toFixed(3)} ms`,
      `Sample Route Scores [0..4]: [${Array.from(sampleRoutes).map(v => v >= 1e8 ? 'HAZARD' : v.toFixed(1)).join(', ')}]`
    ].join('\n');
  } catch (err) {
    out.textContent = `WebGPU execution failed: ${err.message}`;
  }
}

document.getElementById('runWebGpuBtn').addEventListener('click', runWebGpuAllKernels);

async function loadExperimentMatrix(refresh = false) {
  const data = await apiGet(`/api/experiments${refresh ? '?refresh=1' : ''}`);
  document.getElementById('expMatrixBody').innerHTML = data.cyberExperiments.map(r => {
    const c1 = r.conventional;
    const c2 = r.cybersecure;
    return `
      <tr>
        <td><b>${r.scenarioName}</b></td>
        <td>${c1.completionTick} (${c1.routeDegradationPct >= 0 ? '+' : ''}${c1.routeDegradationPct}%)</td>
        <td><b>${c2.completionTick}</b> (${c2.routeDegradationPct >= 0 ? '+' : ''}${c2.routeDegradationPct}%)</td>
        <td>${c1.exposedToHazardCount}/${c1.evacueeCount}</td>
        <td><b>${c2.exposedToHazardCount}/${c2.evacueeCount}</b></td>
        <td>${c1.exitBalanceIndex}</td>
        <td><b>${c2.exitBalanceIndex}</b></td>
        <td><span class="pill pill-good">${c2.attackDetectionRate}%</span></td>
        <td><span class="pill pill-good">${c2.messageIntegrityPct}%</span></td>
      </tr>
    `;
  }).join('');

  if (data.parallelBench && document.getElementById('cpuBenchBody').children.length === 0) {
    renderCpuCharts(data.parallelBench.workerScaling);
    document.getElementById('cpuBenchBody').innerHTML = data.parallelBench.workerScaling.map(r => `
      <tr>
        <td><b>${r.label}</b></td>
        <td>${r.edgeAndSensorMs}</td>
        <td>${r.scenarioEvalMs}</td>
        <td>${r.routingBatchMs}</td>
        <td><b>${r.totalMs}</b></td>
        <td><span class="pill pill-good">${r.speedup}x</span></td>
        <td>${r.efficiencyPct}%</td>
        <td>${r.routeThroughputPerSec.toLocaleString()}/s</td>
      </tr>
    `).join('');
  }
}

document.getElementById('refreshExpBtn').addEventListener('click', () => loadExperimentMatrix(true));

async function init() {
  const [{ environments }, { scenarios }, state] = await Promise.all([
    apiGet('/api/environments'),
    apiGet('/api/scenarios'),
    apiGet('/api/state')
  ]);
  els.envSelect.innerHTML = environments.map(e => `<option value="${e.id}">${e.name}</option>`).join('');
  els.envSelect.value = state.environment?.id || 'campus';

  els.scenarioSelect.innerHTML = scenarios.map(s => `<option value="${s.id}">${s.name}</option>`).join('');
  els.scenarioSelect.value = state.scenario?.id || 'combined';

  if (state.cybersecure.metrics.completed && state.conventional.metrics.completed) {
    const fresh = await apiPost('/api/reset', {
      envId: els.envSelect.value,
      scenario: els.scenarioSelect.value,
      evacueeCount: Number(els.evacueeInput.value) || 240
    });
    updateUI(fresh, true);
  } else {
    updateUI(state, true);
  }
  requestAnimationFrame(animationLoop);
  togglePlay(true);
}

init();
