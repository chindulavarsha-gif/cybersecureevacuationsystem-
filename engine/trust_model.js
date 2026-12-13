/**
 * Sensor Trust Scoring, Anomaly Detection, Blockage Confidence,
 * and Congestion Cross-Validation Engine.
 *
 * Implements:
 *   T_i = w1 * C_i + w2 * H_i + w3 * P_i   (w1 + w2 + w3 = 1)
 *   - C_i: Consistency with sibling & neighboring sensors
 *   - H_i: Historical reliability (EWMA)
 *   - P_i: Temporal & physical plausibility
 *
 * Preserves conservative safety rules: a physically plausible single-sensor
 * anomaly raises UNCERTAINTY rather than blindly dismissing a nascent fire,
 * whereas physically implausible/contradicted spikes lower trust & prevent
 * single-sensor hijacking of evacuation routes.
 */

const SENSOR_TYPES = {
  SMOKE: 'smoke',
  TEMP: 'temp',
  OCCUPANCY: 'occupancy',
  BLOCKAGE: 'blockage'
};

const VALIDATION_STATE = {
  CLEAR: 'CLEAR',
  UNCERTAIN: 'UNCERTAIN',
  CONFIRMED_HAZARD: 'CONFIRMED_HAZARD',
  COMPROMISED_SENSOR: 'COMPROMISED_SENSOR'
};

class SensorClusterManager {
  constructor(graph, weights = { w1: 0.45, w2: 0.25, w3: 0.30 }) {
    this.graph = graph;
    this.weights = weights; // w1 + w2 + w3 = 1.0
    this.sensors = []; // array of sensor objects
    this.edgeSensors = new Map(); // edgeId -> [sensorIndices]
    this.exitSensors = new Map(); // exitNodeId -> [sensorIndices]
    this.edgeAssessments = new Map(); // edgeId -> { status, hazardRisk, uncertainty, blockageConfidence, trustedOccupancy }
    this.exitAssessments = new Map(); // exitId -> { trustedOccupancy, reportedOccupancy, simulatedOccupancy, spoofDetected }
    this.alerts = [];

    this._initSensors();
  }

  _initSensors() {
    let sid = 0;
    // Install 3 redundant smoke/environmental sensors on every unique bidirectional corridor pair
    // and congestion/occupancy sensors on corridors & exits
    for (let eid = 0; eid < this.graph.edges.length; eid++) {
      const e = this.graph.edges[eid];
      const list = [];
      for (let slot = 0; slot < 3; slot++) {
        const sensor = {
          id: `S_${eid}_${slot}`,
          numericId: sid++,
          edgeId: eid,
          corridorName: e.corridorName,
          region: e.region,
          slot, // 0=A, 1=B, 2=C
          type: SENSOR_TYPES.SMOKE,
          actualValue: e.trueSmoke,
          reportedValue: e.trueSmoke,
          prevReportedValue: e.trueSmoke,
          actualTemp: e.trueTemp,
          reportedTemp: e.trueTemp,
          consistency: 0.96,
          history: 0.96,
          plausibility: 0.96,
          trustScore: 0.96,
          status: 'TRUSTED', // TRUSTED | UNCERTAIN | COMPROMISED
          isAttacked: false,
          flaggedAnomalous: false
        };
        this.sensors.push(sensor);
        list.push(sensor.numericId);
      }
      this.edgeSensors.set(eid, list);
      this.edgeAssessments.set(eid, {
        edgeId: eid,
        status: VALIDATION_STATE.CLEAR,
        hazardRisk: 0,
        uncertainty: 0,
        blockageConfidence: 0,
        reportedBlocked: false,
        confirmedBlocked: false,
        suspiciousBlockage: false,
        trustedSmoke: e.trueSmoke,
        rawMaxSmoke: e.trueSmoke,
        trustedOccupancy: 0,
        reportedOccupancy: 0,
        simulatedOccupancy: 0,
        congestionSpoofed: false
      });
    }

    for (const exitId of this.graph.exitIds) {
      const exitNode = this.graph.nodes[exitId];
      const sensor = {
        id: `EXIT_OCC_${exitId}`,
        numericId: sid++,
        exitId,
        edgeId: -1,
        corridorName: exitNode.label,
        region: exitNode.region,
        slot: 0,
        type: SENSOR_TYPES.OCCUPANCY,
        actualValue: 0,
        reportedValue: 0,
        prevReportedValue: 0,
        consistency: 0.98,
        history: 0.98,
        plausibility: 0.98,
        trustScore: 0.98,
        status: 'TRUSTED',
        isAttacked: false,
        flaggedAnomalous: false
      };
      this.sensors.push(sensor);
      this.exitSensors.set(exitId, [sensor.numericId]);
      this.exitAssessments.set(exitId, {
        exitId,
        label: exitNode.label,
        capacity: exitNode.capacity,
        simulatedOccupancy: 0,
        reportedOccupancy: 0,
        trustedOccupancy: 0,
        spoofDetected: false,
        trustScore: 0.98
      });
    }
  }

  /**
   * Synchronizes sensor ground-truth readings from the physical graph before cyberattacks are applied.
   */
  syncFromGroundTruth(exitSimulatedCounts) {
    for (let eid = 0; eid < this.graph.edges.length; eid++) {
      const e = this.graph.edges[eid];
      const sIds = this.edgeSensors.get(eid);
      for (let k = 0; k < sIds.length; k++) {
        const s = this.sensors[sIds[k]];
        s.prevReportedValue = s.reportedValue;
        // Natural minor sensor noise (+/- 1.5)
        const jitter = ((eid * 7 + k * 13) % 5 - 2) * 0.45;
        s.actualValue = Math.max(0, e.trueSmoke + jitter);
        s.actualTemp = e.trueTemp + jitter * 0.3;
        s.reportedValue = s.actualValue;
        s.reportedTemp = s.actualTemp;
        s.isAttacked = false;
      }
      const assess = this.edgeAssessments.get(eid);
      assess.simulatedOccupancy = e.trueOccupancy;
      assess.reportedOccupancy = e.trueOccupancy;
      assess.reportedBlocked = e.trueBlocked;
    }

    for (const exitId of this.graph.exitIds) {
      const simCount = exitSimulatedCounts.get(exitId) || 0;
      const sIds = this.exitSensors.get(exitId);
      for (const sid of sIds) {
        const s = this.sensors[sid];
        s.prevReportedValue = s.reportedValue;
        s.actualValue = simCount;
        s.reportedValue = simCount;
        s.isAttacked = false;
      }
      const ea = this.exitAssessments.get(exitId);
      ea.simulatedOccupancy = simCount;
      ea.reportedOccupancy = simCount;
    }
  }

  /**
   * Evaluates a region (or all edges) — structured so it can be partitioned across CPU threads.
   */
  evaluateRegion(regionFilter = null, tick = 0, authenticatedBlocks = new Set()) {
    const { w1, w2, w3 } = this.weights;
    const regionAlerts = [];

    for (let eid = 0; eid < this.graph.edges.length; eid++) {
      const e = this.graph.edges[eid];
      if (regionFilter !== null && e.region !== regionFilter) continue;

      const sIds = this.edgeSensors.get(eid);
      const group = sIds.map(id => this.sensors[id]);

      // Compute median smoke & temp among sibling sensors on this corridor
      const sortedSmoke = group.map(s => s.reportedValue).sort((a, b) => a - b);
      const medianSmoke = sortedSmoke[Math.floor(sortedSmoke.length / 2)];
      const sortedTemp = group.map(s => s.reportedTemp).sort((a, b) => a - b);
      const medianTemp = sortedTemp[Math.floor(sortedTemp.length / 2)];

      // Neighboring edges average smoke for spatial corroboration
      let neighborSmokeSum = 0;
      let neighborCount = 0;
      const outEdges = this.graph.adj[e.from] || [];
      for (const neid of outEdges) {
        if (neid !== eid) {
          neighborSmokeSum += this.graph.edges[neid].trueSmoke;
          neighborCount++;
        }
      }
      const toEdges = this.graph.adj[e.to] || [];
      for (const neid of toEdges) {
        if (neid !== eid) {
          neighborSmokeSum += this.graph.edges[neid].trueSmoke;
          neighborCount++;
        }
      }
      const neighborAvgSmoke = neighborCount > 0 ? neighborSmokeSum / neighborCount : medianSmoke;

      let highSmokeTrustedCount = 0;
      let highSmokeUntrustedCount = 0;
      let highThermalSmokeCount = 0;
      let weightedSmokeSum = 0;
      let trustWeightSum = 0;
      let rawMaxSmoke = 0;
      let anyUncertain = false;

      for (const s of group) {
        if (s.reportedValue > rawMaxSmoke) rawMaxSmoke = s.reportedValue;

        // 1. C_i: Consistency with sibling sensors & spatial neighbors
        const diffSibling = Math.abs(s.reportedValue - medianSmoke);
        const diffNeighbor = Math.abs(s.reportedValue - neighborAvgSmoke);
        // If 2 siblings agree on high smoke, consistency is high; if 1 outlier spikes, consistency drops
        const cSibling = Math.exp(-diffSibling / 18.0);
        const cNeighbor = Math.exp(-diffNeighbor / 35.0);
        s.consistency = Math.max(0.05, Math.min(1.0, 0.75 * cSibling + 0.25 * cNeighbor));

        // 2. P_i: Temporal & physical plausibility
        const delta = Math.abs(s.reportedValue - s.prevReportedValue);
        // Physically, smoke rarely jumps > 45 units in 1 second without temperature also rising above 32C
        let pTempCorroboration = 1.0;
        if (s.reportedValue > 55 && s.reportedTemp < 28 && medianTemp < 28) {
          pTempCorroboration = 0.25; // High smoke claimed with ambient room temperature
        }
        const thermallyCorroborated = s.reportedTemp >= 40 && medianTemp >= 35;
        const pJump = (delta > 45 && !thermallyCorroborated) ? Math.exp(-(delta - 45) / 25.0) : 1.0;
        const pBounds = (s.reportedValue < 0 || s.reportedValue > 100) ? 0.05 : 1.0;
        s.plausibility = Math.max(0.05, Math.min(1.0, pJump * pTempCorroboration * pBounds));

        // 3. H_i: Historical reliability (EWMA)
        const instantAgreement = 0.55 * s.consistency + 0.45 * s.plausibility;
        const alphaHist = instantAgreement < s.history ? 0.35 : 0.08; // punish anomalies faster than recovery
        s.history = Math.max(0.05, Math.min(1.0, (1 - alphaHist) * s.history + alphaHist * instantAgreement));

        // Combined Trust Score T_i
        s.trustScore = Number((w1 * s.consistency + w2 * s.history + w3 * s.plausibility).toFixed(3));

        if (s.trustScore < 0.52 || (s.consistency < 0.35 && s.plausibility < 0.45)) {
          s.status = 'COMPROMISED';
          s.flaggedAnomalous = true;
          regionAlerts.push({
            tick,
            type: 'ATTACK_A_SENSOR_ANOMALY',
            severity: 'HIGH',
            sensorId: s.id,
            corridor: e.corridorName,
            reported: Number(s.reportedValue.toFixed(1)),
            siblingMedian: Number(medianSmoke.toFixed(1)),
            trustScore: s.trustScore,
            message: `Sensor ${s.id} anomalous reading (${s.reportedValue.toFixed(1)} vs median ${medianSmoke.toFixed(1)}), trust T=${s.trustScore}`
          });
        } else if (s.trustScore < 0.75) {
          s.status = 'UNCERTAIN';
          s.flaggedAnomalous = true;
          anyUncertain = true;
        } else {
          s.status = 'TRUSTED';
          s.flaggedAnomalous = false;
        }

        if (s.reportedValue >= 45) {
          if (s.reportedTemp >= 40) highThermalSmokeCount++;
          if (s.status === 'TRUSTED') highSmokeTrustedCount++;
          else highSmokeUntrustedCount++;
        }

        const w = Math.max(0.02, s.trustScore * s.trustScore);
        weightedSmokeSum += s.reportedValue * w;
        trustWeightSum += w;
      }

      const trustedSmoke = trustWeightSum > 0 ? weightedSmokeSum / trustWeightSum : medianSmoke;
      const assess = this.edgeAssessments.get(eid);
      assess.rawMaxSmoke = rawMaxSmoke;
      assess.trustedSmoke = trustedSmoke;

      // Blockage Confidence Validation (Scenario B)
      const baseCorridorName = e.corridorName.replace(/_REV$/, '');
      const hasAuthBlock = authenticatedBlocks.has(e.corridorName) ||
        authenticatedBlocks.has(baseCorridorName) ||
        authenticatedBlocks.has(String(eid));
      let blockageConfidence = 0;
      if (assess.reportedBlocked) {
        if (hasAuthBlock) {
          blockageConfidence = 0.99;
        } else {
          // Corroborate blockage against trusted smoke/temp & neighbor smoke
          const sensorEvidence = trustedSmoke >= 45 ? 0.75 : (rawMaxSmoke >= 55 ? 0.25 : 0.08);
          const neighborEvidence = neighborAvgSmoke >= 35 ? 0.20 : 0.02;
          blockageConfidence = Math.min(1.0, sensorEvidence + neighborEvidence);
        }
      }
      assess.blockageConfidence = Number(blockageConfidence.toFixed(3));
      assess.confirmedBlocked = blockageConfidence >= 0.72 || e.trueHazardLevel >= 0.95;
      assess.suspiciousBlockage = assess.reportedBlocked && blockageConfidence < 0.50;

      if (assess.suspiciousBlockage) {
        regionAlerts.push({
          tick,
          type: 'ATTACK_B_FALSE_BLOCKAGE',
          severity: 'HIGH',
          corridor: e.corridorName,
          edgeId: eid,
          blockageConfidence: assess.blockageConfidence,
          message: `Suspicious uncorroborated blockage on ${e.corridorName} (confidence=${assess.blockageConfidence})`
        });
      }

      // Congestion Cross-Validation on Edge (Scenario C)
      const simOcc = assess.simulatedOccupancy;
      const repOcc = assess.reportedOccupancy;
      const occDiff = Math.abs(repOcc - simOcc);
      if (occDiff > Math.max(18, simOcc * 1.4 + 12)) {
        assess.congestionSpoofed = true;
        assess.trustedOccupancy = simOcc;
        regionAlerts.push({
          tick,
          type: 'ATTACK_C_EDGE_CONGESTION_SPOOF',
          severity: 'MEDIUM',
          corridor: e.corridorName,
          reportedOccupancy: repOcc,
          simulatedOccupancy: simOcc,
          message: `Corridor ${e.corridorName} congestion spoofed (${repOcc} reported vs ${simOcc} simulated)`
        });
      } else {
        assess.congestionSpoofed = false;
        assess.trustedOccupancy = 0.65 * simOcc + 0.35 * repOcc;
      }

      // Final Trust-Weighted Hazard & Uncertainty Assessment (Conservative Safety Rule)
      if (assess.confirmedBlocked || highSmokeTrustedCount >= 2 || highThermalSmokeCount >= 2 || trustedSmoke >= 60) {
        assess.status = VALIDATION_STATE.CONFIRMED_HAZARD;
        assess.hazardRisk = assess.confirmedBlocked ? 1e6 : Math.min(500, (trustedSmoke - 20) * 6.5);
        assess.uncertainty = 0;
      } else if (highSmokeUntrustedCount === 1 && highSmokeTrustedCount === 0) {
        // Distinguish physically plausible early fire vs compromised single outlier
        const outlier = group.find(s => s.reportedValue >= 45);
        if (outlier && outlier.status === 'COMPROMISED') {
          assess.status = VALIDATION_STATE.COMPROMISED_SENSOR;
          assess.hazardRisk = 0;
          // Mild caution penalty only — prevents single compromised sensor from hijacking main routes
          assess.uncertainty = 6.0;
        } else {
          // Physically plausible single reading -> UNCERTAIN, apply conservative caution penalty
          assess.status = VALIDATION_STATE.UNCERTAIN;
          assess.hazardRisk = 25;
          assess.uncertainty = 45.0;
        }
      } else if (assess.suspiciousBlockage || anyUncertain || trustedSmoke >= 32) {
        assess.status = VALIDATION_STATE.UNCERTAIN;
        assess.hazardRisk = trustedSmoke >= 32 ? (trustedSmoke - 20) * 2.5 : 0;
        assess.uncertainty = assess.suspiciousBlockage ? 18.0 : 22.0;
      } else {
        assess.status = VALIDATION_STATE.CLEAR;
        assess.hazardRisk = 0;
        assess.uncertainty = 0;
      }
    }

    // Exit Congestion Cross-Validation (Scenario C)
    if (regionFilter === null || regionFilter === 0) {
      for (const exitId of this.graph.exitIds) {
        const ea = this.exitAssessments.get(exitId);
        const sIds = this.exitSensors.get(exitId);
        const s = this.sensors[sIds[0]];
        const simOcc = ea.simulatedOccupancy;
        const repOcc = ea.reportedOccupancy;
        const delta = Math.abs(repOcc - s.prevReportedValue);
        const discrepancy = Math.abs(repOcc - simOcc);

        // Consistency with simulated occupancy + temporal plausibility
        const cExit = Math.exp(-discrepancy / Math.max(25, simOcc * 0.6 + 15));
        const pExit = delta > 120 ? Math.exp(-(delta - 120) / 80) : 1.0;
        s.consistency = Number(cExit.toFixed(3));
        s.plausibility = Number(pExit.toFixed(3));
        const inst = 0.6 * cExit + 0.4 * pExit;
        s.history = Number((0.7 * s.history + 0.3 * inst).toFixed(3));
        s.trustScore = Number((w1 * s.consistency + w2 * s.history + w3 * s.plausibility).toFixed(3));
        ea.trustScore = s.trustScore;

        if (discrepancy > Math.max(35, simOcc * 1.2 + 20) || s.trustScore < 0.55) {
          s.status = 'COMPROMISED';
          s.flaggedAnomalous = true;
          ea.spoofDetected = true;
          ea.trustedOccupancy = simOcc; // Anchor to simulated physical count
          regionAlerts.push({
            tick,
            type: 'ATTACK_C_EXIT_CONGESTION_SPOOF',
            severity: 'HIGH',
            exitId,
            label: ea.label,
            reportedOccupancy: repOcc,
            simulatedOccupancy: simOcc,
            trustScore: s.trustScore,
            message: `${ea.label} congestion manipulation detected: ${repOcc} reported vs ${simOcc} actual (T=${s.trustScore})`
          });
        } else {
          s.status = 'TRUSTED';
          s.flaggedAnomalous = false;
          ea.spoofDetected = false;
          ea.trustedOccupancy = Math.round(0.6 * simOcc + 0.4 * repOcc);
        }
      }
    }

    if (regionFilter === null) {
      this.alerts = regionAlerts;
    }
    return regionAlerts;
  }

  getSummary() {
    let trusted = 0;
    let uncertain = 0;
    let compromised = 0;
    for (const s of this.sensors) {
      if (s.status === 'TRUSTED') trusted++;
      else if (s.status === 'UNCERTAIN') uncertain++;
      else compromised++;
    }
    return {
      totalSensors: this.sensors.length,
      trusted,
      uncertain,
      compromised,
      alerts: this.alerts
    };
  }
}

module.exports = {
  SENSOR_TYPES,
  VALIDATION_STATE,
  SensorClusterManager
};
