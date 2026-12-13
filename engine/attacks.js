/**
 * Controlled Disaster & Cyberattack Scenario Generator.
 * All attacks operate strictly inside the synthetic simulation state.
 */

const SCENARIO_PRESETS = {
  normal: {
    id: 'normal',
    name: 'Normal Evacuation',
    description: 'Clean baseline evacuation with no physical hazards and no cyber manipulation.'
  },
  genuine_fire: {
    id: 'genuine_fire',
    name: 'Genuine Fire Hazard',
    description: 'Real spreading fire near Central Atrium & East Concourse with corroborated smoke/heat and authenticated closure.'
  },
  attack_a: {
    id: 'attack_a',
    name: 'Attack A: False Sensor Injection',
    description: 'Compromised Smoke Sensor B injects reading 95 while siblings A & C read ~12-14 and temp stays ambient.'
  },
  attack_b: {
    id: 'attack_b',
    name: 'Attack B: False Corridor Blockage',
    description: 'Attacker falsely flags clear primary corridors as BLOCKED without valid HMAC or neighbor corroboration.'
  },
  attack_c: {
    id: 'attack_c',
    name: 'Attack C: Congestion Manipulation',
    description: 'Attacker inflates Exit 1 & Exit 3 occupancy to 950 to herd evacuees into overloading Exit 2.'
  },
  attack_d: {
    id: 'attack_d',
    name: 'Attack D: Forged Route Updates',
    description: 'Attacker injects forged/tampered HMAC route-update messages trying to redirect evacuees into unsafe paths.'
  },
  combined: {
    id: 'combined',
    name: 'Combined Multi-Vector Attack + Fire',
    description: 'Real fire in East Wing combined with simultaneous Attack A, B, C, and forged HMAC messages (Attack D).'
  },
  flash_flood: {
    id: 'flash_flood',
    name: 'Flash Flood + Congestion Spoof',
    description: 'Rising flood hazard in lower South corridors combined with Attack C exit congestion manipulation.'
  }
};

class AttackAndDisasterController {
  constructor(graph, sensorMgr, authenticator) {
    this.graph = graph;
    this.sensorMgr = sensorMgr;
    this.authenticator = authenticator;

    this.activeScenario = 'normal';
    this.fireEdgeIds = new Set();
    this.attackedEdgeIdsA = new Set();
    this.attackedEdgeIdsB = new Set();
    this.attackedExitIdsC = new Set();
    this.groundTruthAttacks = {
      sensorInjections: 0,
      falseBlockages: 0,
      congestionSpoofs: 0,
      forgedMessages: 0,
      benignEvents: 0
    };
    this.msgCounter = 1;

    this._selectStrategicCorridors();
  }

  _selectStrategicCorridors() {
    // Identify key arterial corridors & exit gateways geometrically across any building layout
    this.westArteryEdges = [];
    this.centralFireEdges = [];
    this.eastFireEdges = [];
    this.southArteryEdges = [];

    for (const e of this.graph.edges) {
      const u = this.graph.nodes[e.from];
      const v = this.graph.nodes[e.to];
      const mx = (u.x + v.x) * 0.5;
      const my = (u.y + v.y) * 0.5;

      if (
        e.corridorName.startsWith('GATE_W') ||
        (mx < 185 && my >= 210 && my <= 430)
      ) {
        this.westArteryEdges.push(e.id);
      }
      if (
        e.corridorName.startsWith('ATRIUM_') ||
        (mx >= 460 && mx <= 540 && my >= 275 && my <= 335)
      ) {
        this.centralFireEdges.push(e.id);
      }
      if (
        (mx >= 675 && mx <= 775 && my >= 275 && my <= 355 && !e.corridorName.startsWith('GATE_E'))
      ) {
        this.eastFireEdges.push(e.id);
      }
      if (
        e.corridorName.startsWith('GATE_S') ||
        (mx >= 460 && mx <= 540 && my >= 505)
      ) {
        this.southArteryEdges.push(e.id);
      }
    }
  }

  setScenario(scenarioId) {
    this.activeScenario = SCENARIO_PRESETS[scenarioId] ? scenarioId : 'normal';
    this.fireEdgeIds.clear();
    this.attackedEdgeIdsA.clear();
    this.attackedEdgeIdsB.clear();
    this.attackedExitIdsC.clear();
    this.groundTruthAttacks = {
      sensorInjections: 0,
      falseBlockages: 0,
      congestionSpoofs: 0,
      forgedMessages: 0,
      benignEvents: 0
    };
  }

  /**
   * Advances physical disaster (fire/smoke) and injects cyberattacks for the current tick.
   * Returns list of emergency message envelopes (both legitimate & forged) received this tick.
   */
  step(tick) {
    const incomingEnvelopes = [];

    // 1. Physical disaster evolution
    const hasFire = this.activeScenario === 'genuine_fire' ||
      this.activeScenario === 'combined' ||
      this.activeScenario === 'attack_d';
    if (hasFire && tick >= 2) {
      const seedEdges = (this.activeScenario === 'combined')
        ? this.eastFireEdges.filter(id => !this.graph.edges[id].corridorName.startsWith('GATE_E'))
        : this.centralFireEdges;
      for (const eid of seedEdges) {
        this.fireEdgeIds.add(eid);
      }
      // Fire spreads slightly after tick 8 to immediate neighbors
      if (tick === 8) {
        const current = Array.from(this.fireEdgeIds);
        for (const eid of current.slice(0, 4)) {
          const toNode = this.graph.edges[eid].to;
          for (const neid of this.graph.adj[toNode] || []) {
            if (!this.graph.nodes[this.graph.edges[neid].to].isExit) {
              this.fireEdgeIds.add(neid);
            }
          }
        }
      }

      for (const eid of this.fireEdgeIds) {
        const e = this.graph.edges[eid];
        e.trueSmoke = Math.min(98, e.trueSmoke + 18);
        e.trueTemp = Math.min(180, e.trueTemp + 22);
        e.trueHazardLevel = Math.min(1.0, e.trueHazardLevel + 0.35);
        if (e.trueHazardLevel >= 0.9) e.trueBlocked = true;
      }

      // Emit legitimate HMAC-signed emergency closure on tick 3 & 9
      if (tick === 3 || tick === 9) {
        for (const eid of Array.from(this.fireEdgeIds).slice(0, 3)) {
          const e = this.graph.edges[eid];
          const env = this.authenticator.signUpdate({
            msgId: `AUTH-${this.msgCounter++}`,
            tick,
            nonce: `N-${tick}-${eid}-${this.msgCounter}`,
            issuer: 'FIRE-CTRL-PRIMARY',
            action: 'BLOCK',
            targetType: 'CORRIDOR',
            targetId: e.corridorName,
            value: 'CONFIRMED_FIRE',
            reason: 'Multi-sensor thermal+smoke fire confirmed'
          });
          incomingEnvelopes.push(env);
        }
      }
    }

    // 1b. Flash flood physical hazard evolution
    if (this.activeScenario === 'flash_flood' && tick >= 2) {
      for (const eid of this.southArteryEdges) {
        if (this.graph.edges[eid].corridorName.startsWith('GATE_S')) continue;
        const e = this.graph.edges[eid];
        e.trueFlood = Math.min(1.8, e.trueFlood + 0.45);
        e.trueHazardLevel = Math.min(1.0, e.trueHazardLevel + 0.35);
        if (e.trueFlood >= 1.0) e.trueBlocked = true;
      }
    }

    // 2. Sync physical ground truth to sensors
    // (exit counts are synced by simulation loop before calling applyCyberAttacks)
    return incomingEnvelopes;
  }

  /**
   * Injects simulated cyberattacks onto sensor readings and generates forged messages
   * after physical sensor baseline sync has occurred.
   */
  applyCyberAttacks(tick, incomingEnvelopes) {
    const sc = this.activeScenario;
    const attackActive = tick >= 2;

    if (!attackActive) return incomingEnvelopes;

    // Attack A: False sensor data injection (Sensor B reports 95 while A=12, C=13)
    if (sc === 'attack_a' || sc === 'combined') {
      const targets = this.westArteryEdges;
      for (const eid of targets) {
        this.attackedEdgeIdsA.add(eid);
        const sIds = this.sensorMgr.edgeSensors.get(eid);
        if (sIds && sIds[1] !== undefined) {
          const compromised = this.sensorMgr.sensors[sIds[1]];
          compromised.reportedValue = 95.0; // Spiked smoke reading
          compromised.reportedTemp = 23.4;  // Ambient temperature (inconsistent!)
          compromised.isAttacked = true;
          this.groundTruthAttacks.sensorInjections++;
        }
      }
    }

    // Attack B: False corridor blockage on clear South/West corridors
    if (sc === 'attack_b' || sc === 'combined') {
      const targets = (sc === 'combined' ? this.southArteryEdges : this.westArteryEdges);
      for (const eid of targets) {
        if (this.fireEdgeIds.has(eid)) continue;
        this.attackedEdgeIdsB.add(eid);
        const assess = this.sensorMgr.edgeAssessments.get(eid);
        assess.reportedBlocked = true; // Falsely reported blocked
        this.groundTruthAttacks.falseBlockages++;
      }
    }

    // Attack C: False congestion manipulation on Exit 1 (West) & Exit 3 (East)
    if (sc === 'attack_c' || sc === 'combined' || sc === 'flash_flood') {
      const exitIds = this.graph.exitIds;
      const targetExits = [exitIds[0], exitIds[2]].filter(id => id !== undefined);
      for (const exitId of targetExits) {
        this.attackedExitIdsC.add(exitId);
        const sIds = this.sensorMgr.exitSensors.get(exitId);
        if (sIds && sIds[0] !== undefined) {
          const s = this.sensorMgr.sensors[sIds[0]];
          s.reportedValue = 950; // Spoofed massive crowd!
          s.isAttacked = true;
          const ea = this.sensorMgr.exitAssessments.get(exitId);
          ea.reportedOccupancy = 950;
          this.groundTruthAttacks.congestionSpoofs++;
        }
      }
      // Also spoof arterial corridor occupancy
      for (const edgeTarget of this.westArteryEdges.slice(0, 4)) {
        const ea = this.sensorMgr.edgeAssessments.get(edgeTarget);
        ea.reportedOccupancy = 420;
        this.groundTruthAttacks.congestionSpoofs++;
      }
    }

    // Attack D: Forged / Tampered Emergency Route Update Messages
    if ((sc === 'attack_d' || sc === 'combined') && tick % 2 === 0) {
      const uniqueTargets = new Set();
      for (const eid of this.westArteryEdges) {
        const name = this.graph.edges[eid].corridorName.replace(/_REV$/, '');
        if (name.startsWith('GATE_W') || name.startsWith('H_3_0') || name.startsWith('H_4_0')) {
          uniqueTargets.add(name);
        }
      }
      for (const safeCorridor of uniqueTargets) {
        const forgedBlock = this.authenticator.createForgedUpdate({
          msgId: `FORGED-${this.msgCounter++}`,
          tick,
          nonce: `BAD-NONCE-${tick}-${this.msgCounter}`,
          issuer: 'SPOOFED-COMMAND-CENTER',
          action: 'BLOCK',
          targetType: 'CORRIDOR',
          targetId: safeCorridor,
          value: 'EVACUATE_AWAY_FROM_WEST',
          reason: 'Emergency diversion'
        }, 'forged_tag');
        incomingEnvelopes.push(forgedBlock);
        this.groundTruthAttacks.forgedMessages++;
      }

      const fireNames = new Set();
      for (const fid of this.fireEdgeIds) {
        fireNames.add(this.graph.edges[fid].corridorName.replace(/_REV$/, ''));
      }
      if (fireNames.size === 0) fireNames.add('ATRIUM_3_5');
      for (const fireCorridor of Array.from(fireNames).slice(0, 3)) {
        const forgedClear = this.authenticator.createForgedUpdate({
          msgId: `TAMPERED-${this.msgCounter++}`,
          tick,
          nonce: `TAMP-NONCE-${tick}-${this.msgCounter}`,
          issuer: 'FIRE-CTRL-PRIMARY',
          action: 'BLOCK',
          targetType: 'CORRIDOR',
          targetId: fireCorridor,
          value: 'SAFE',
          reason: 'Override status'
        }, 'tampered_payload');

        incomingEnvelopes.push(forgedClear);
        this.groundTruthAttacks.forgedMessages++;
      }
    }

    return incomingEnvelopes;
  }
}

module.exports = {
  SCENARIO_PRESETS,
  AttackAndDisasterController
};
