/**
 * Complete HTTP Backend & REST API for the CyberSecure Parallel Disaster Evacuation System.
 */

const http = require('http');
const fs = require('fs');
const path = require('path');
const os = require('os');
const { DualSimulationSession } = require('./engine/simulation');
const { ENVIRONMENT_PRESETS } = require('./engine/graph');
const { SCENARIO_PRESETS } = require('./engine/attacks');
const { runParallelBenchmark } = require('./engine/benchmark');
const { runAllExperiments } = require('./engine/run_experiments');

const PORT = process.env.PORT || 3080;
const PUBLIC_DIR = path.join(__dirname, 'public');

let session = new DualSimulationSession('combined', 240, 42, 'campus');
let cachedExperiments = null;

const reportPath = path.join(__dirname, 'results', 'experiment_report.json');
if (fs.existsSync(reportPath)) {
  try {
    cachedExperiments = JSON.parse(fs.readFileSync(reportPath, 'utf8'));
  } catch (_) {
    cachedExperiments = null;
  }
}

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.csv': 'text/csv; charset=utf-8',
  '.svg': 'image/svg+xml'
};

function sendJson(res, status, data) {
  const body = JSON.stringify(data);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'Access-Control-Allow-Origin': '*'
  });
  res.end(body);
}

function readJsonBody(req) {
  return new Promise((resolve) => {
    let raw = '';
    req.on('data', chunk => { raw += chunk; });
    req.on('end', () => {
      if (!raw) return resolve({});
      try { resolve(JSON.parse(raw)); }
      catch (_) { resolve({}); }
    });
  });
}

function injectManualEvent(eventType) {
  const worlds = [session.cyberWorld, session.convWorld];
  for (const w of worlds) {
    if (eventType === 'false_smoke') {
      if (w.attackCtrl.activeScenario === 'normal') w.attackCtrl.activeScenario = 'attack_a';
      for (const eid of w.attackCtrl.westArteryEdges.slice(0, 6)) {
        w.attackCtrl.attackedEdgeIdsA.add(eid);
        const sIds = w.sensorMgr.edgeSensors.get(eid);
        if (sIds && sIds[1] !== undefined) {
          w.sensorMgr.sensors[sIds[1]].reportedValue = 95;
          w.sensorMgr.sensors[sIds[1]].reportedTemp = 23.2;
          w.sensorMgr.sensors[sIds[1]].isAttacked = true;
          w.attackCtrl.groundTruthAttacks.sensorInjections++;
        }
      }
    } else if (eventType === 'false_blockage') {
      if (w.attackCtrl.activeScenario === 'normal') w.attackCtrl.activeScenario = 'attack_b';
      for (const eid of w.attackCtrl.southArteryEdges.slice(0, 6)) {
        w.attackCtrl.attackedEdgeIdsB.add(eid);
        w.sensorMgr.edgeAssessments.get(eid).reportedBlocked = true;
        w.attackCtrl.groundTruthAttacks.falseBlockages++;
      }
    } else if (eventType === 'congestion_spoof') {
      if (w.attackCtrl.activeScenario === 'normal') w.attackCtrl.activeScenario = 'attack_c';
      const ex0 = w.graph.exitIds[0];
      if (ex0 !== undefined) {
        w.attackCtrl.attackedExitIdsC.add(ex0);
        const ea = w.sensorMgr.exitAssessments.get(ex0);
        ea.reportedOccupancy = 950;
        w.sensorMgr.sensors[w.sensorMgr.exitSensors.get(ex0)[0]].reportedValue = 950;
        w.attackCtrl.groundTruthAttacks.congestionSpoofs++;
      }
    } else if (eventType === 'ignite_fire') {
      for (const eid of w.attackCtrl.centralFireEdges) {
        w.attackCtrl.fireEdgeIds.add(eid);
        const e = w.graph.edges[eid];
        e.trueSmoke = 88;
        e.trueTemp = 145;
        e.trueHazardLevel = 1.0;
        e.trueBlocked = true;
      }
    }
  }

  if (eventType === 'forged_hmac') {
    const forged = session.cyberWorld.authenticator.createForgedUpdate({
      msgId: `MANUAL-FORGED-${Date.now() % 10000}`,
      tick: session.cyberWorld.tick,
      nonce: `MAN-${Date.now()}`,
      issuer: 'ROGUE-TERMINAL',
      action: 'BLOCK',
      targetType: 'CORRIDOR',
      targetId: 'GATE_W1',
      value: 'EVACUATE_AWAY_FROM_WEST',
      reason: 'Manual forged test'
    }, 'forged_tag');

    const res = session.cyberWorld.authenticator.verifyUpdate(forged);
    session.cyberWorld.latestEnvelopes = [res.record];
    session.cyberWorld.detectedAttacks.forgedMessages++;
    session.cyberWorld.attackCtrl.groundTruthAttacks.forgedMessages++;

    session.convWorld.unverifiedBlocks.add('GATE_W1');
    session.convWorld.attackCtrl.groundTruthAttacks.forgedMessages++;
  }
}

function buildCsvExport() {
  const cyberTl = session.cyberWorld.timeline;
  const convTl = session.convWorld.timeline;
  const rows = [
    'tick,cyber_evacuated,conv_evacuated,cyber_exposed,conv_exposed,cyber_avg_trust,cyber_alerts,cyber_val_ms,cyber_route_ms'
  ];
  const len = Math.max(cyberTl.length, convTl.length);
  for (let i = 0; i < len; i++) {
    const c = cyberTl[i] || {};
    const v = convTl[i] || {};
    rows.push([
      c.tick ?? v.tick ?? i + 1,
      c.evacuated ?? '',
      v.evacuated ?? '',
      c.exposed ?? '',
      v.exposed ?? '',
      c.avgTrust ?? '',
      c.alertsCount ?? '',
      c.validationMs ?? '',
      c.routingMs ?? ''
    ].join(','));
  }
  return rows.join('\n');
}

const server = http.createServer(async (req, res) => {
  if (req.method === 'OPTIONS') {
    res.writeHead(204, {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type'
    });
    return res.end();
  }

  const url = new URL(req.url, `http://localhost:${PORT}`);
  const pathname = url.pathname;

  if (pathname === '/api/health' && req.method === 'GET') {
    return sendJson(res, 200, {
      status: 'ok',
      cpuModel: os.cpus()[0]?.model || 'Unknown',
      logicalCores: os.cpus().length,
      nodeVersion: process.version
    });
  }

  if (pathname === '/api/environments' && req.method === 'GET') {
    return sendJson(res, 200, { environments: Object.values(ENVIRONMENT_PRESETS) });
  }

  if (pathname === '/api/scenarios' && req.method === 'GET') {
    return sendJson(res, 200, { scenarios: Object.values(SCENARIO_PRESETS) });
  }

  if (pathname === '/api/state' && req.method === 'GET') {
    return sendJson(res, 200, session.getState());
  }

  if (pathname === '/api/reset' && req.method === 'POST') {
    const body = await readJsonBody(req);
    const scenario = body.scenario || session.scenarioId || 'combined';
    const envId = body.envId || session.envId || 'campus';
    const evacueeCount = Math.max(40, Math.min(600, Number(body.evacueeCount) || 240));
    session.reset(scenario, evacueeCount, Number(body.seed) || 42, envId);
    if (body.weights) session.setWeights(body.weights);
    const state = session.step();
    return sendJson(res, 200, state);
  }

  if (pathname === '/api/config' && req.method === 'POST') {
    const body = await readJsonBody(req);
    session.setWeights(body);
    return sendJson(res, 200, session.getState());
  }

  if (pathname === '/api/step' && req.method === 'POST') {
    const body = await readJsonBody(req);
    const steps = Math.max(1, Math.min(20, Number(body.steps) || 1));
    let state = null;
    for (let i = 0; i < steps; i++) {
      state = session.step();
    }
    return sendJson(res, 200, state);
  }

  if (pathname === '/api/inject' && req.method === 'POST') {
    const body = await readJsonBody(req);
    injectManualEvent(body.type);
    const state = session.step();
    return sendJson(res, 200, state);
  }

  if (pathname === '/api/benchmark' && req.method === 'POST') {
    try {
      const body = await readJsonBody(req);
      const result = await runParallelBenchmark({
        numNodes: Number(body.nodes) || 1000,
        targetEdges: Number(body.edges) || 20000,
        numQueries: Number(body.queries) || 8000,
        edgeIterations: 120,
        scenarioIterations: 30,
        threadCounts: [1, 2, 4, 8]
      });
      return sendJson(res, 200, result);
    } catch (err) {
      return sendJson(res, 500, { error: err.message });
    }
  }

  if (pathname === '/api/experiments' && req.method === 'GET') {
    const refresh = url.searchParams.get('refresh') === '1';
    if (!cachedExperiments || refresh) {
      cachedExperiments = await runAllExperiments();
    }
    return sendJson(res, 200, cachedExperiments);
  }

  if (pathname === '/api/export' && req.method === 'GET') {
    const format = url.searchParams.get('format') || 'json';
    if (format === 'csv') {
      const csv = buildCsvExport();
      res.writeHead(200, {
        'Content-Type': 'text/csv; charset=utf-8',
        'Content-Disposition': 'attachment; filename="evacuation_telemetry.csv"'
      });
      return res.end(csv);
    }
    const payload = {
      exportedAt: new Date().toISOString(),
      environment: session.envId,
      scenario: session.scenarioId,
      cybersecureMetrics: session.cyberWorld.getMetrics(),
      conventionalMetrics: session.convWorld.getMetrics(),
      cyberTimeline: session.cyberWorld.timeline,
      convTimeline: session.convWorld.timeline,
      hmacAuditLog: session.cyberWorld.authenticator.auditLog
    };
    res.writeHead(200, {
      'Content-Type': 'application/json; charset=utf-8',
      'Content-Disposition': 'attachment; filename="evacuation_report.json"'
    });
    return res.end(JSON.stringify(payload, null, 2));
  }

  // Static files
  const safePath = pathname === '/' ? '/index.html' : pathname;
  const fullPath = path.normalize(path.join(PUBLIC_DIR, safePath));
  if (!fullPath.startsWith(PUBLIC_DIR) || !fs.existsSync(fullPath)) {
    res.writeHead(404);
    return res.end('Not found');
  }
  const ext = path.extname(fullPath);
  res.writeHead(200, { 'Content-Type': MIME_TYPES[ext] || 'application/octet-stream' });
  fs.createReadStream(fullPath).pipe(res);
});

if (require.main === module) {
  session.step();
  server.listen(PORT, () => {
    console.log(`CyberSecure Parallel Disaster Evacuation Dashboard running at http://localhost:${PORT}`);
  });
}

module.exports = { server };
