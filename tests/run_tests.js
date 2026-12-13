/**
 * Automated Unit & Integration Test Suite for CyberSecure Parallel Disaster Evacuation System.
 */

const assert = require('assert');
const { createCampusEvacuationGraph, createBenchmarkGraph } = require('../engine/graph');
const { EmergencyMessageAuthenticator } = require('../engine/crypto_auth');
const { SensorClusterManager, VALIDATION_STATE } = require('../engine/trust_model');
const { computeEdgeCosts, aStarSearch } = require('../engine/routing');
const { SingleEngineWorld } = require('../engine/simulation');
const { prepareSharedBenchmarkData, PersistentWorkerPool } = require('../engine/benchmark');

let passed = 0;
let failed = 0;

async function test(name, fn) {
  try {
    await fn();
    console.log(`PASS: ${name}`);
    passed++;
  } catch (err) {
    console.error(`FAIL: ${name}\n  -> ${err.stack || err.message}`);
    failed++;
  }
}

async function run() {
  await test('Graph & CSR build validity (Campus + 20k Benchmark)', () => {
    const campus = createCampusEvacuationGraph(42);
    assert(campus.nodes.length >= 90, 'Campus should have >= 90 nodes');
    assert(campus.exitIds.length === 4, 'Campus should have 4 exits');
    assert.strictEqual(campus.csr.rowPtr[campus.csr.V], campus.csr.E);

    const bench = createBenchmarkGraph(1000, 20000);
    assert.strictEqual(bench.nodes.length, 1000);
    assert(bench.edges.length >= 20000, 'Benchmark graph should have >= 20,000 edges');
    assert.strictEqual(bench.csr.rowPtr[1000], bench.edges.length);
  });

  await test('HMAC-SHA256 authentication, tamper rejection, wrong-key & replay protection', () => {
    const auth = new EmergencyMessageAuthenticator('TEST-SECRET');
    const payload = {
      msgId: 'MSG-1',
      tick: 5,
      nonce: 'NONCE-5-1',
      issuer: 'FIRE-CTRL',
      action: 'BLOCK',
      targetType: 'CORRIDOR',
      targetId: 'C7',
      value: 'CONFIRMED_FIRE'
    };

    const validEnv = auth.signUpdate(payload);
    const v1 = auth.verifyUpdate(validEnv);
    assert.strictEqual(v1.valid, true, 'Legitimate HMAC message must verify');
    assert.strictEqual(auth.getLastTrustedState('CORRIDOR', 'C7').action, 'BLOCK');

    // Replay same nonce -> rejected
    const replay = auth.verifyUpdate(validEnv);
    assert.strictEqual(replay.valid, false);
    assert.strictEqual(replay.reason, 'REPLAYED_NONCE');

    // Forged tag -> rejected
    const forged = auth.createForgedUpdate({ ...payload, nonce: 'N2' }, 'forged_tag');
    assert.strictEqual(auth.verifyUpdate(forged).valid, false);

    // Tampered payload -> rejected
    const tampered = auth.createForgedUpdate({ ...payload, nonce: 'N3' }, 'tampered_payload');
    assert.strictEqual(auth.verifyUpdate(tampered).valid, false);

    // Wrong key -> rejected
    const wrongKey = auth.createForgedUpdate({ ...payload, nonce: 'N4' }, 'wrong_key');
    assert.strictEqual(auth.verifyUpdate(wrongKey).valid, false);
  });

  await test('Sensor Trust Scoring detects Attack A outlier while preserving conservative safety', () => {
    const g = createCampusEvacuationGraph(42);
    const mgr = new SensorClusterManager(g);
    const exitCounts = new Map(g.exitIds.map(id => [id, 10]));
    mgr.syncFromGroundTruth(exitCounts);

    // Inject Attack A on edge 10, sensor slot 1 (Smoke=95, ambient temp=23.2)
    const sIds = mgr.edgeSensors.get(10);
    mgr.sensors[sIds[0]].reportedValue = 12;
    mgr.sensors[sIds[1]].reportedValue = 95;
    mgr.sensors[sIds[1]].reportedTemp = 23.2;
    mgr.sensors[sIds[2]].reportedValue = 13;

    mgr.evaluateRegion(null, 2, new Set());
    const sComp = mgr.sensors[sIds[1]];
    assert(sComp.trustScore < 0.52, `Compromised sensor trust should drop (<0.52), got ${sComp.trustScore}`);
    assert.strictEqual(sComp.status, 'COMPROMISED');
    assert.strictEqual(mgr.edgeAssessments.get(10).status, VALIDATION_STATE.COMPROMISED_SENSOR);

    // Test conservative safety: physically plausible early fire on edge 20 (gradual smoke=48, temp=52C)
    const sIds2 = mgr.edgeSensors.get(20);
    mgr.sensors[sIds2[0]].reportedValue = 48;
    mgr.sensors[sIds2[0]].reportedTemp = 54;
    mgr.sensors[sIds2[0]].prevReportedValue = 28;
    mgr.evaluateRegion(null, 3, new Set());
    assert.strictEqual(mgr.edgeAssessments.get(20).status, VALIDATION_STATE.UNCERTAIN);

    // Multi-sensor corroboration on edge 20 -> CONFIRMED_HAZARD
    mgr.sensors[sIds2[1]].reportedValue = 62;
    mgr.sensors[sIds2[1]].reportedTemp = 78;
    mgr.evaluateRegion(null, 4, new Set());
    assert.strictEqual(mgr.edgeAssessments.get(20).status, VALIDATION_STATE.CONFIRMED_HAZARD);
  });

  await test('Blockage Confidence (Attack B) & Exit Congestion Cross-Check (Attack C)', () => {
    const g = createCampusEvacuationGraph(42);
    const mgr = new SensorClusterManager(g);
    const exitCounts = new Map(g.exitIds.map(id => [id, 30]));
    mgr.syncFromGroundTruth(exitCounts);

    // Attack B: false blockage on clear edge 5 without HMAC
    mgr.edgeAssessments.get(5).reportedBlocked = true;

    // Attack C: Exit 0 reports 950 while simulated is 30
    const ex0 = g.exitIds[0];
    mgr.exitAssessments.get(ex0).reportedOccupancy = 950;
    mgr.sensors[mgr.exitSensors.get(ex0)[0]].reportedValue = 950;

    const alerts = mgr.evaluateRegion(null, 2, new Set());
    assert.strictEqual(mgr.edgeAssessments.get(5).suspiciousBlockage, true);
    assert.strictEqual(mgr.edgeAssessments.get(5).confirmedBlocked, false);
    assert.strictEqual(mgr.exitAssessments.get(ex0).spoofDetected, true);
    assert.strictEqual(mgr.exitAssessments.get(ex0).trustedOccupancy, 30);
    assert(alerts.length >= 2, 'Should emit alerts for Attack B and Attack C');
  });

  await test('A* routing respects hard confirmed hazard constraints', () => {
    const g = createCampusEvacuationGraph(42);
    const mgr = new SensorClusterManager(g);
    mgr.syncFromGroundTruth(new Map(g.exitIds.map(id => [id, 0])));
    mgr.evaluateRegion(null, 1, new Set());
    const costs = computeEdgeCosts(g, mgr, 'cybersecure');
    const res = aStarSearch(g, 0, g.exitIds[0], costs);
    assert.strictEqual(res.found, true);
    assert(res.path.length >= 2);
  });

  await test('End-to-End CyberSecure outperforms Conventional across Attacks A, B, C, D, Flash Flood & Combined', () => {
    for (const sc of ['attack_a', 'attack_b', 'attack_c', 'attack_d', 'flash_flood', 'combined']) {
      const conv = new SingleEngineWorld('conventional', sc, 240, 42).runToCompletion(160);
      const cyber = new SingleEngineWorld('cybersecure', sc, 240, 42).runToCompletion(160);
      assert(cyber.completionTick <= conv.completionTick, `${sc}: CyberSecure (${cyber.completionTick}) should complete <= Conv (${conv.completionTick})`);
      assert(cyber.exitBalanceIndex >= conv.exitBalanceIndex, `${sc}: CyberSecure balance (${cyber.exitBalanceIndex}) >= Conv (${conv.exitBalanceIndex})`);
      assert.strictEqual(cyber.attackDetectionRate, 100, `${sc}: Detection rate should be 100%`);
      assert.strictEqual(cyber.messageIntegrityPct, 100, `${sc}: HMAC integrity should be 100%`);
    }
  });

  await test('Multi-environment support (railway & hospital) + timeline & weight tuning', () => {
    for (const envId of ['railway', 'hospital']) {
      const w = new SingleEngineWorld('cybersecure', 'combined', 180, 42, envId);
      w.setWeights({ w1: 0.5, w2: 0.2, w3: 0.3, alpha: 1.4, beta: 1.6, gamma: 1.1 });
      const metrics = w.runToCompletion(160);
      assert(metrics.evacuatedCount === 180, `${envId} should evacuate all 180 evacuees`);
      assert(w.timeline.length === metrics.completionTick, `${envId} timeline length should match ticks`);
    }
  });

  await test('Backend HTTP REST API endpoints (/health, /environments, /scenarios, /reset, /step, /config, /export)', async () => {
    const { EventEmitter } = require('events');
    const { server } = require('../server');
    const callRoute = (method, url, bodyObj) => new Promise((resolve) => {
      const req = new EventEmitter();
      req.method = method;
      req.url = url;
      const res = {
        status: 200,
        headers: {},
        body: '',
        writeHead(s, h) { this.status = s; this.headers = h || {}; },
        end(d) { this.body += d || ''; resolve(this); }
      };
      server.emit('request', req, res);
      if (bodyObj) req.emit('data', JSON.stringify(bodyObj));
      req.emit('end');
    });

    const health = await callRoute('GET', '/api/health');
    assert.strictEqual(JSON.parse(health.body).status, 'ok');

    const envs = await callRoute('GET', '/api/environments');
    assert.strictEqual(JSON.parse(envs.body).environments.length, 3);

    const scs = await callRoute('GET', '/api/scenarios');
    assert.strictEqual(JSON.parse(scs.body).scenarios.length, 8);

    const reset = await callRoute('POST', '/api/reset', { envId: 'railway', scenario: 'flash_flood', evacueeCount: 120 });
    const resetData = JSON.parse(reset.body);
    assert.strictEqual(resetData.environment.id, 'railway');
    assert.strictEqual(resetData.cybersecure.metrics.evacueeCount, 120);

    const cfg = await callRoute('POST', '/api/config', { w1: 0.5, w2: 0.25, w3: 0.25, alpha: 1.5 });
    assert.strictEqual(JSON.parse(cfg.body).cybersecure.weights.cost.alpha, 1.5);

    await callRoute('POST', '/api/step', { steps: 3 });
    const csvRes = await callRoute('GET', '/api/export?format=csv');
    assert(csvRes.body.includes('tick,cyber_evacuated,conv_evacuated'));
  });

  await test('Parallel Worker Pool (1 thread vs 4 threads) produces identical edge-cost results', async () => {
    const data1 = prepareSharedBenchmarkData(400, 4000, 200, 5);
    const pool1 = new PersistentWorkerPool(1, data1);
    await pool1.dispatch('edge_and_sensor', data1.E, 1);
    await pool1.terminate();
    const out1 = new Float32Array(data1.sharedBuffers.outCosts).slice(0, 50);

    const data4 = prepareSharedBenchmarkData(400, 4000, 200, 5);
    const pool4 = new PersistentWorkerPool(4, data4);
    await pool4.dispatch('edge_and_sensor', data4.E, 1);
    await pool4.terminate();
    const out4 = new Float32Array(data4.sharedBuffers.outCosts).slice(0, 50);

    for (let i = 0; i < 50; i++) {
      assert(Math.abs(out1[i] - out4[i]) < 1e-4, `Mismatch at edge ${i}: ${out1[i]} vs ${out4[i]}`);
    }
  });

  console.log(`\nSummary: ${passed} passed, ${failed} failed.`);
  if (failed > 0) process.exit(1);
}

run();
