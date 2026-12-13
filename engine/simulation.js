/**
 * Dual-Mode Disaster & Cyberattack Evacuation Simulation Engine.
 * Runs identical physical evacuees and disaster/attack timelines through both:
 *   1. CyberSecure Resilient Engine (HMAC + Trust Scoring + Uncertainty-Aware Routing)
 *   2. Conventional Engine (Blindly trusts raw sensor & route updates)
 *
 * Computes full evacuation, safety, and cyber-resilience metrics.
 */

const { performance } = require('perf_hooks');
const { createEnvironmentGraph, ENVIRONMENT_PRESETS } = require('./graph');
const { EmergencyMessageAuthenticator } = require('./crypto_auth');
const { SensorClusterManager } = require('./trust_model');
const { AttackAndDisasterController, SCENARIO_PRESETS } = require('./attacks');
const { computeEdgeCosts, computeExitDistanceFields, selectBestRouteForNode } = require('./routing');

function spawnEvacuees(graph, count = 240, seed = 99) {
  let s = seed;
  const rand = () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };

  const nonExitNodes = graph.nodes.filter(n => !n.isExit);
  const evacuees = [];
  for (let i = 0; i < count; i++) {
    const startNode = nonExitNodes[Math.floor(rand() * nonExitNodes.length)].id;
    evacuees.push({
      id: i,
      currentNode: startNode,
      nextNode: -1,
      activeEdge: -1,
      progress: 0,
      speed: 0.85 + rand() * 0.45, // baseline movement speed
      targetExit: -1,
      evacuated: false,
      evacuatedAtTick: -1,
      hazardExposureTicks: 0,
      exposedToHazard: false,
      reroutes: 0,
      distanceTraveled: 0,
      path: [startNode]
    });
  }
  return evacuees;
}

class SingleEngineWorld {
  constructor(mode, scenarioId, evacueeCount = 240, seed = 42, envId = 'campus', params = {}) {
    this.mode = mode; // 'cybersecure' | 'conventional'
    this.scenarioId = scenarioId;
    this.evacueeCount = evacueeCount;
    this.seed = seed;
    this.envId = envId;
    this.trustWeights = params.trustWeights || { w1: 0.45, w2: 0.25, w3: 0.30 };
    this.costWeights = params.costWeights || { alpha: 1.25, beta: 1.50, gamma: 1.00 };

    this.graph = createEnvironmentGraph(envId, seed);
    this.authenticator = new EmergencyMessageAuthenticator();
    this.sensorMgr = new SensorClusterManager(this.graph, this.trustWeights);
    this.attackCtrl = new AttackAndDisasterController(this.graph, this.sensorMgr, this.authenticator);
    this.attackCtrl.setScenario(scenarioId);

    this.evacuees = spawnEvacuees(this.graph, evacueeCount, seed + 57);
    this.tick = 0;
    this.completed = false;
    this.completionTick = -1;

    this.authenticatedBlocks = new Set();
    this.unverifiedBlocks = new Set();
    this.exitArrivals = new Map();
    for (const exitId of this.graph.exitIds) {
      this.exitArrivals.set(exitId, 0);
    }

    // Timing & cyber metrics
    this.totalValidationMs = 0;
    this.totalRoutingMs = 0;
    this.totalStepMs = 0;
    this.detectedAttacks = {
      sensorInjections: 0,
      falseBlockages: 0,
      congestionSpoofs: 0,
      forgedMessages: 0,
      falsePositives: 0
    };
    this.firstAttackTick = -1;
    this.firstRecoveryTick = -1;
    this.recoveryTimeMs = 0;
    this.latestEnvelopes = [];
    this.latestAlerts = [];
    this.latestEdgeCosts = new Float64Array(this.graph.edges.length);
    this.timeline = [];
  }

  setWeights({ w1, w2, w3, alpha, beta, gamma } = {}) {
    if (w1 !== undefined && w2 !== undefined && w3 !== undefined) {
      const sum = Number(w1) + Number(w2) + Number(w3);
      if (sum > 0) {
        this.trustWeights = {
          w1: Number(w1) / sum,
          w2: Number(w2) / sum,
          w3: Number(w3) / sum
        };
        this.sensorMgr.weights = this.trustWeights;
      }
    }
    if (alpha !== undefined) this.costWeights.alpha = Number(alpha);
    if (beta !== undefined) this.costWeights.beta = Number(beta);
    if (gamma !== undefined) this.costWeights.gamma = Number(gamma);
  }

  step() {
    if (this.completed) return this.getSnapshot();
    const stepStart = performance.now();
    this.tick++;

    // 1. Update physical occupancy counts on edges and exits
    for (const e of this.graph.edges) e.trueOccupancy = 0;
    const exitQueueCounts = new Map();
    for (const exitId of this.graph.exitIds) exitQueueCounts.set(exitId, 0);

    for (const p of this.evacuees) {
      if (p.evacuated) continue;
      if (p.activeEdge >= 0) {
        this.graph.edges[p.activeEdge].trueOccupancy++;
      }
      if (p.targetExit >= 0 && exitQueueCounts.has(p.targetExit)) {
        // Count evacuees within active transit toward exit + recent arrivals to reflect exit load
        exitQueueCounts.set(p.targetExit, exitQueueCounts.get(p.targetExit) + 1);
      }
    }
    for (const exitId of this.graph.exitIds) {
      // Combine active approaching load + recent arrival flow
      const approaching = exitQueueCounts.get(exitId) || 0;
      const arrived = this.exitArrivals.get(exitId) || 0;
      exitQueueCounts.set(exitId, Math.round(approaching + arrived * 0.15));
    }

    // 2. Physical disaster evolution & baseline envelopes
    const envelopes = this.attackCtrl.step(this.tick);
    this.sensorMgr.syncFromGroundTruth(exitQueueCounts);

    // 3. Inject simulated cyberattacks
    this.attackCtrl.applyCyberAttacks(this.tick, envelopes);
    if (
      this.firstAttackTick === -1 &&
      (this.attackCtrl.groundTruthAttacks.sensorInjections > 0 ||
        this.attackCtrl.groundTruthAttacks.falseBlockages > 0 ||
        this.attackCtrl.groundTruthAttacks.congestionSpoofs > 0 ||
        this.attackCtrl.groundTruthAttacks.forgedMessages > 0)
    ) {
      this.firstAttackTick = this.tick;
    }

    // 4. Security validation (HMAC + Sensor Trust Scoring)
    const valStart = performance.now();
    this.latestEnvelopes = [];
    for (const env of envelopes) {
      if (this.mode === 'cybersecure') {
        const res = this.authenticator.verifyUpdate(env);
        this.latestEnvelopes.push(res.record);
        if (res.valid) {
          if (env.payload.action === 'BLOCK') {
            this.authenticatedBlocks.add(env.payload.targetId);
          }
        } else {
          this.detectedAttacks.forgedMessages++;
        }
      } else {
        // Conventional blindly accepts any route update message without HMAC verification!
        const p = env.payload;
        if (p.action === 'BLOCK' && p.value !== 'SAFE') {
          this.unverifiedBlocks.add(p.targetId);
        } else if (p.value === 'SAFE') {
          this.unverifiedBlocks.delete(p.targetId);
        }
        this.latestEnvelopes.push({
          tick: p.tick,
          msgId: p.msgId,
          issuer: p.issuer,
          action: p.action,
          targetId: p.targetId,
          status: 'UNVERIFIED_ACCEPTED',
          reason: 'NO_HMAC_CHECK',
          quarantined: false
        });
      }
    }

    const alerts = this.sensorMgr.evaluateRegion(null, this.tick, this.authenticatedBlocks);
    this.latestAlerts = alerts;

    if (this.mode === 'cybersecure') {
      let detectedThisTick = false;
      for (const a of alerts) {
        if (a.type === 'ATTACK_A_SENSOR_ANOMALY') {
          // Verify whether this edge is actually attacked vs benign
          if (this.attackCtrl.attackedEdgeIdsA.has(this.sensorMgr.sensors.find(s => s.id === a.sensorId)?.edgeId)) {
            this.detectedAttacks.sensorInjections++;
            detectedThisTick = true;
          } else if (!this.attackCtrl.fireEdgeIds.has(this.sensorMgr.sensors.find(s => s.id === a.sensorId)?.edgeId)) {
            this.detectedAttacks.falsePositives++;
          }
        } else if (a.type === 'ATTACK_B_FALSE_BLOCKAGE') {
          if (this.attackCtrl.attackedEdgeIdsB.has(a.edgeId)) {
            this.detectedAttacks.falseBlockages++;
            detectedThisTick = true;
          } else {
            this.detectedAttacks.falsePositives++;
          }
        } else if (a.type === 'ATTACK_C_EXIT_CONGESTION_SPOOF' || a.type === 'ATTACK_C_EDGE_CONGESTION_SPOOF') {
          this.detectedAttacks.congestionSpoofs++;
          detectedThisTick = true;
        }
      }
      if (detectedThisTick && this.firstRecoveryTick === -1) {
        this.firstRecoveryTick = this.tick;
      }
    } else {
      // Count benign false flags in normal/clean state if any
      for (const s of this.sensorMgr.sensors) {
        if (s.flaggedAnomalous && !s.isAttacked) {
          this.detectedAttacks.falsePositives++;
        }
      }
    }

    const valEnd = performance.now();
    this.totalValidationMs += (valEnd - valStart);

    // 5. Parallelizable edge-cost computation & dynamic exit field routing
    const routeStart = performance.now();
    const edgeCosts = computeEdgeCosts(this.graph, this.sensorMgr, this.mode, this.unverifiedBlocks, this.costWeights);
    this.latestEdgeCosts = edgeCosts;
    const exitFields = computeExitDistanceFields(this.graph, edgeCosts, this.sensorMgr, this.mode);

    // Route & advance evacuees
    for (const p of this.evacuees) {
      if (p.evacuated) continue;

      if (this.graph.nodes[p.currentNode].isExit) {
        p.evacuated = true;
        p.evacuatedAtTick = this.tick;
        this.exitArrivals.set(p.currentNode, (this.exitArrivals.get(p.currentNode) || 0) + 1);
        continue;
      }

      // Re-evaluate route from current node or upcoming node
      if (p.activeEdge < 0 || p.progress >= 1.0) {
        if (p.progress >= 1.0 && p.nextNode >= 0) {
          p.currentNode = p.nextNode;
          p.activeEdge = -1;
          p.progress = 0;

          if (this.graph.nodes[p.currentNode].isExit) {
            p.evacuated = true;
            p.evacuatedAtTick = this.tick;
            this.exitArrivals.set(p.currentNode, (this.exitArrivals.get(p.currentNode) || 0) + 1);
            continue;
          }
        }

        const sel = selectBestRouteForNode(this.graph, p.currentNode, exitFields, edgeCosts);
        if (p.targetExit !== -1 && sel.targetExit !== p.targetExit) {
          p.reroutes++;
        }
        p.targetExit = sel.targetExit;
        p.nextNode = sel.nextNode;
        p.activeEdge = sel.nextEdge;
        p.path = sel.path;
      } else {
        // Check if current activeEdge just became confirmed blocked/impassable mid-corridor -> emergency reroute if early
        const curCost = edgeCosts[p.activeEdge];
        if (curCost >= 1e8 && p.progress < 0.45) {
          p.activeEdge = -1;
          p.progress = 0;
          const sel = selectBestRouteForNode(this.graph, p.currentNode, exitFields, edgeCosts);
          p.targetExit = sel.targetExit;
          p.nextNode = sel.nextNode;
          p.activeEdge = sel.nextEdge;
          p.path = sel.path;
          p.reroutes++;
        }
      }

      // Advance evacuee physically along activeEdge
      if (p.activeEdge >= 0) {
        const edge = this.graph.edges[p.activeEdge];
        // Physical slowdown from real occupancy & exit bottlenecking
        const exitCongestion = p.targetExit >= 0
          ? (exitQueueCounts.get(p.targetExit) || 0) / Math.max(1, this.graph.nodes[p.targetExit].capacity)
          : 0;
        const edgeRatio = edge.trueOccupancy / Math.max(1, edge.capacity);
        const speedFactor = 1.0 / (1.0 + 1.15 * edgeRatio * edgeRatio + 0.85 * Math.pow(exitCongestion, 1.6));
        const stepDist = (p.speed * 8.0 * speedFactor);
        const progressDelta = stepDist / Math.max(4, edge.distance);
        p.progress = Math.min(1.0, p.progress + progressDelta);
        p.distanceTraveled += stepDist;

        // Check physical hazard exposure!
        if (edge.trueHazardLevel >= 0.35 || edge.trueSmoke >= 55 || edge.trueFlood >= 0.9) {
          p.hazardExposureTicks++;
          p.exposedToHazard = true;
        }
      }
    }

    const routeEnd = performance.now();
    this.totalRoutingMs += (routeEnd - routeStart);

    if (this.firstRecoveryTick !== -1 && this.recoveryTimeMs === 0) {
      this.recoveryTimeMs = Number((routeEnd - valStart).toFixed(3));
    }

    // Check completion & record timeline telemetry
    let remaining = 0;
    let exposedNow = 0;
    for (const p of this.evacuees) {
      if (!p.evacuated) remaining++;
      if (p.exposedToHazard) exposedNow++;
    }
    if (remaining === 0 && !this.completed) {
      this.completed = true;
      this.completionTick = this.tick;
    }

    let trustSum = 0;
    for (const s of this.sensorMgr.sensors) trustSum += s.trustScore;
    const avgTrust = this.sensorMgr.sensors.length > 0 ? trustSum / this.sensorMgr.sensors.length : 1;
    const stepMs = performance.now() - stepStart;
    this.totalStepMs += stepMs;

    this.timeline.push({
      tick: this.tick,
      evacuated: this.evacueeCount - remaining,
      exposed: exposedNow,
      avgTrust: Number(avgTrust.toFixed(3)),
      alertsCount: this.latestAlerts.length,
      validationMs: Number((valEnd - valStart).toFixed(2)),
      routingMs: Number((routeEnd - routeStart).toFixed(2)),
      stepMs: Number(stepMs.toFixed(2))
    });

    return this.getSnapshot();
  }

  runToCompletion(maxTicks = 160) {
    while (!this.completed && this.tick < maxTicks) {
      this.step();
    }
    return this.getMetrics();
  }

  getMetrics() {
    let evacuatedCount = 0;
    let exposedCount = 0;
    let totalEvacTime = 0;
    let totalReroutes = 0;
    let totalDistance = 0;

    for (const p of this.evacuees) {
      if (p.evacuated) {
        evacuatedCount++;
        totalEvacTime += p.evacuatedAtTick;
      }
      if (p.exposedToHazard) exposedCount++;
      totalReroutes += p.reroutes;
      totalDistance += p.distanceTraveled;
    }

    const exitDistribution = {};
    const exitCounts = [];
    for (const exitId of this.graph.exitIds) {
      const c = this.exitArrivals.get(exitId) || 0;
      exitDistribution[this.graph.nodes[exitId].label] = c;
      exitCounts.push(c);
    }

    // Jain's Fairness Index for exit load balance (1.0 = perfectly balanced)
    const sum = exitCounts.reduce((a, b) => a + b, 0);
    const sumSq = exitCounts.reduce((a, b) => a + b * b, 0);
    const exitBalanceIndex = sumSq > 0 ? Number(((sum * sum) / (exitCounts.length * sumSq)).toFixed(3)) : 1;

    const gt = this.attackCtrl.groundTruthAttacks;
    const totalAttacks = gt.sensorInjections + gt.falseBlockages + gt.congestionSpoofs + gt.forgedMessages;
    const totalDetected = this.detectedAttacks.sensorInjections +
      this.detectedAttacks.falseBlockages +
      this.detectedAttacks.congestionSpoofs +
      this.detectedAttacks.forgedMessages;

    const attackDetectionRate = totalAttacks > 0
      ? Number((Math.min(1, totalDetected / totalAttacks) * 100).toFixed(1))
      : 100.0;

    const authStats = this.authenticator.getStats();
    const messageIntegrityPct = gt.forgedMessages > 0
      ? Number(((this.detectedAttacks.forgedMessages / gt.forgedMessages) * 100).toFixed(1))
      : 100.0;

    const totalSensorReads = Math.max(1, this.sensorMgr.sensors.length * Math.max(1, this.tick));
    const falsePositiveRate = Number(((this.detectedAttacks.falsePositives / totalSensorReads) * 100).toFixed(3));

    const sensorSummary = this.sensorMgr.getSummary();

    return {
      mode: this.mode,
      scenario: this.scenarioId,
      tick: this.tick,
      completed: this.completed,
      completionTick: this.completed ? this.completionTick : this.tick,
      evacueeCount: this.evacueeCount,
      evacuatedCount,
      remainingCount: this.evacueeCount - evacuatedCount,
      avgEvacuationTicks: evacuatedCount > 0 ? Number((totalEvacTime / evacuatedCount).toFixed(2)) : this.tick,
      avgDistance: Number((totalDistance / this.evacueeCount).toFixed(1)),
      totalReroutes,
      exposedToHazardCount: exposedCount,
      evacuationSafetyPct: Number((((this.evacueeCount - exposedCount) / this.evacueeCount) * 100).toFixed(1)),
      exitDistribution,
      exitBalanceIndex,
      attackDetectionRate,
      falsePositiveRate,
      messageIntegrityPct,
      forgedRejected: authStats.forgedRejected,
      verifiedAccepted: authStats.accepted,
      recoveryTicks: (this.firstAttackTick !== -1 && this.firstRecoveryTick !== -1)
        ? Math.max(0, this.firstRecoveryTick - this.firstAttackTick)
        : 0,
      recoveryTimeMs: this.recoveryTimeMs,
      totalValidationMs: Number(this.totalValidationMs.toFixed(2)),
      totalRoutingMs: Number(this.totalRoutingMs.toFixed(2)),
      totalStepMs: Number(this.totalStepMs.toFixed(2)),
      sensors: {
        total: sensorSummary.totalSensors,
        trusted: sensorSummary.trusted,
        uncertain: sensorSummary.uncertain,
        compromised: sensorSummary.compromised
      }
    };
  }

  getSnapshot() {
    // Snapshot for real-time Web Dashboard rendering & interactive corridor inspection
    const edges = this.graph.edges.map((e, idx) => {
      const a = this.sensorMgr.edgeAssessments.get(idx);
      const sIds = this.sensorMgr.edgeSensors.get(idx) || [];
      const siblings = sIds.map(sid => {
        const s = this.sensorMgr.sensors[sid];
        return {
          id: s.id,
          actual: Number(s.actualValue.toFixed(1)),
          reported: Number(s.reportedValue.toFixed(1)),
          temp: Number(s.reportedTemp.toFixed(1)),
          trust: s.trustScore,
          status: s.status
        };
      });
      return {
        id: e.id,
        from: e.from,
        to: e.to,
        corridorName: e.corridorName,
        distance: Number(e.distance.toFixed(1)),
        capacity: e.capacity,
        trueSmoke: Number(e.trueSmoke.toFixed(1)),
        trueTemp: Number(e.trueTemp.toFixed(1)),
        trueFlood: Number(e.trueFlood.toFixed(2)),
        trueHazardLevel: Number(e.trueHazardLevel.toFixed(2)),
        trueBlocked: e.trueBlocked,
        trueOccupancy: e.trueOccupancy,
        status: a.status,
        trustedSmoke: Number(a.trustedSmoke.toFixed(1)),
        rawMaxSmoke: Number(a.rawMaxSmoke.toFixed(1)),
        reportedBlocked: a.reportedBlocked,
        confirmedBlocked: a.confirmedBlocked,
        suspiciousBlockage: a.suspiciousBlockage,
        blockageConfidence: a.blockageConfidence,
        reportedOccupancy: a.reportedOccupancy,
        trustedOccupancy: Number(a.trustedOccupancy.toFixed(1)),
        congestionSpoofed: a.congestionSpoofed,
        uncertainty: a.uncertainty,
        siblings,
        cost: Number(Math.min(9999, this.latestEdgeCosts[idx]).toFixed(1))
      };
    });

    const evacuees = this.evacuees.map(p => {
      const u = this.graph.nodes[p.currentNode];
      let x = u.x;
      let y = u.y;
      if (!p.evacuated && p.nextNode >= 0 && p.activeEdge >= 0) {
        const v = this.graph.nodes[p.nextNode];
        x = u.x + (v.x - u.x) * p.progress;
        y = u.y + (v.y - u.y) * p.progress;
      }
      return {
        id: p.id,
        x: Number(x.toFixed(1)),
        y: Number(y.toFixed(1)),
        evacuated: p.evacuated,
        exposed: p.exposedToHazard,
        targetExit: p.targetExit,
        path: p.path.slice(0, 10)
      };
    });

    // Collect top anomalous + sample trusted sensors
    const anomalousSensors = this.sensorMgr.sensors
      .filter(s => s.status !== 'TRUSTED' || s.isAttacked)
      .slice(0, 24);
    const sampleTrusted = this.sensorMgr.sensors
      .filter(s => s.status === 'TRUSTED')
      .slice(0, 12);

    const sensorTable = [...anomalousSensors, ...sampleTrusted].map(s => ({
      id: s.id,
      corridor: s.corridorName,
      type: s.type,
      actual: Number(s.actualValue.toFixed(1)),
      reported: Number(s.reportedValue.toFixed(1)),
      consistency: Number(s.consistency.toFixed(2)),
      history: Number(s.history.toFixed(2)),
      plausibility: Number(s.plausibility.toFixed(2)),
      trustScore: s.trustScore,
      status: s.status
    }));

    const blockageAndCongestionTable = edges
      .filter(e => !e.corridorName.endsWith('_REV') && (e.reportedBlocked || e.confirmedBlocked || e.suspiciousBlockage || e.congestionSpoofed || e.trueOccupancy > 4))
      .slice(0, 20)
      .map(e => ({
        corridor: e.corridorName,
        reportedBlocked: e.reportedBlocked,
        blockageConfidence: e.blockageConfidence,
        confirmedBlocked: e.confirmedBlocked,
        suspiciousBlockage: e.suspiciousBlockage,
        simOccupancy: e.trueOccupancy,
        reportedOccupancy: e.reportedOccupancy,
        trustedOccupancy: e.trustedOccupancy,
        congestionSpoofed: e.congestionSpoofed,
        decision: e.confirmedBlocked ? 'HARD_BLOCK' : (e.suspiciousBlockage ? 'QUARANTINE_FLAG' : (e.congestionSpoofed ? 'USE_SIM_OCC' : 'PASS'))
      }));

    const exitStatus = this.graph.exitIds.map(exitId => {
      const ea = this.sensorMgr.exitAssessments.get(exitId);
      return {
        exitId,
        label: ea.label,
        capacity: ea.capacity,
        arrived: this.exitArrivals.get(exitId) || 0,
        simulatedOccupancy: ea.simulatedOccupancy,
        reportedOccupancy: ea.reportedOccupancy,
        trustedOccupancy: ea.trustedOccupancy,
        spoofDetected: ea.spoofDetected,
        trustScore: ea.trustScore
      };
    });

    return {
      metrics: this.getMetrics(),
      edges,
      evacuees,
      sensorTable,
      blockageAndCongestionTable,
      exitStatus,
      timeline: this.timeline,
      weights: {
        trust: this.trustWeights,
        cost: this.costWeights
      },
      alerts: this.latestAlerts.slice(0, 14),
      messageAudit: this.authenticator.auditLog.slice(-14).reverse(),
      recentEnvelopes: this.latestEnvelopes
    };
  }
}

class DualSimulationSession {
  constructor(scenarioId = 'combined', evacueeCount = 240, seed = 42, envId = 'campus') {
    this.scenarioId = scenarioId;
    this.evacueeCount = evacueeCount;
    this.seed = seed;
    this.envId = envId;
    this.reset(scenarioId, evacueeCount, seed, envId);
  }

  reset(scenarioId = this.scenarioId, evacueeCount = this.evacueeCount, seed = this.seed, envId = this.envId) {
    this.scenarioId = scenarioId;
    this.evacueeCount = evacueeCount;
    this.seed = seed;
    this.envId = envId || 'campus';
    this.cyberWorld = new SingleEngineWorld('cybersecure', scenarioId, evacueeCount, seed, this.envId);
    this.convWorld = new SingleEngineWorld('conventional', scenarioId, evacueeCount, seed, this.envId);
  }

  setWeights(weights) {
    this.cyberWorld.setWeights(weights);
    this.convWorld.setWeights(weights);
  }

  step() {
    const cyberSnap = this.cyberWorld.step();
    const convSnap = this.convWorld.step();
    return {
      environment: ENVIRONMENT_PRESETS[this.envId] || ENVIRONMENT_PRESETS.campus,
      scenario: SCENARIO_PRESETS[this.scenarioId],
      nodes: this.cyberWorld.graph.nodes,
      cybersecure: cyberSnap,
      conventional: convSnap
    };
  }

  getState() {
    return {
      environment: ENVIRONMENT_PRESETS[this.envId] || ENVIRONMENT_PRESETS.campus,
      scenario: SCENARIO_PRESETS[this.scenarioId],
      nodes: this.cyberWorld.graph.nodes,
      cybersecure: this.cyberWorld.getSnapshot(),
      conventional: this.convWorld.getSnapshot()
    };
  }
}

module.exports = {
  spawnEvacuees,
  SingleEngineWorld,
  DualSimulationSession
};
