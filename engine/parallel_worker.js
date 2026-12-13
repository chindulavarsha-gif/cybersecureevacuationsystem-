/**
 * Persistent Worker Thread Pool Kernel for Multi-Core CPU Parallelism (1, 2, 4, 8 threads).
 * Operates directly on SharedArrayBuffer typed arrays, mirroring OpenMP's persistent
 * thread pool without per-stage V8 isolate spawn overhead.
 */

const { parentPort, workerData } = require('worker_threads');

const {
  V,
  E,
  numScenarios,
  exitNodes,
  sharedBuffers
} = workerData;

const rowPtr = new Int32Array(sharedBuffers.rowPtr);
const colIdx = new Int32Array(sharedBuffers.colIdx);
const baseDist = new Float32Array(sharedBuffers.baseDist);
const capacity = new Float32Array(sharedBuffers.capacity);
const occupancy = new Float32Array(sharedBuffers.occupancy);
const hazard = new Float32Array(sharedBuffers.hazard);
const uncertainty = new Float32Array(sharedBuffers.uncertainty);
const outCosts = new Float32Array(sharedBuffers.outCosts);

const sensorReported = new Float32Array(sharedBuffers.sensorReported);
const sensorPrev = new Float32Array(sharedBuffers.sensorPrev);
const sensorHist = new Float32Array(sharedBuffers.sensorHist);
const sensorTemp = new Float32Array(sharedBuffers.sensorTemp);
const outTrust = new Float32Array(sharedBuffers.outTrust);

const outScenarioCosts = new Float32Array(sharedBuffers.outScenarioCosts);
const queryStarts = new Int32Array(sharedBuffers.queryStarts);
const outRouteCosts = new Float32Array(sharedBuffers.outRouteCosts);

const dist = new Float32Array(V);
const visited = new Uint8Array(V);
const heapNode = new Int32Array(V * 2);
const heapDist = new Float32Array(V * 2);
const exitSet = new Uint8Array(V);
for (const ex of exitNodes) exitSet[ex] = 1;

function runSensorAndEdgeKernel(edgeStart, edgeEnd, iterations) {
  const alpha = 1.25;
  const beta = 1.50;
  const gamma = 1.00;
  const w1 = 0.45;
  const w2 = 0.25;
  const w3 = 0.30;

  let checksum = 0;
  for (let iter = 0; iter < iterations; iter++) {
    for (let eid = edgeStart; eid < edgeEnd; eid++) {
      const base = eid * 3;
      const r0 = sensorReported[base];
      const r1 = sensorReported[base + 1];
      const r2 = sensorReported[base + 2];

      let med = r0;
      if ((r0 <= r1 && r1 <= r2) || (r2 <= r1 && r1 <= r0)) med = r1;
      else if ((r0 <= r2 && r2 <= r1) || (r1 <= r2 && r2 <= r0)) med = r2;

      let trustedSmokeSum = 0;
      let weightSum = 0;

      for (let k = 0; k < 3; k++) {
        const idx = base + k;
        const r = sensorReported[idx];
        const prev = sensorPrev[idx];
        const h = sensorHist[idx];
        const temp = sensorTemp[idx];

        const diff = Math.abs(r - med);
        const c = Math.exp(-diff / 18.0);
        const delta = Math.abs(r - prev);
        const pJump = delta > 45 ? Math.exp(-(delta - 45) / 25.0) : 1.0;
        const pTemp = (r > 55 && temp < 28) ? 0.25 : 1.0;
        const trust = w1 * c + w2 * h + w3 * (pJump * pTemp);
        outTrust[idx] = trust;

        const w = trust * trust + 0.01;
        trustedSmokeSum += r * w;
        weightSum += w;
      }

      const trustedSmoke = trustedSmokeSum / weightSum;
      const ratio = occupancy[eid] / Math.max(1.0, capacity[eid]);
      const gCost = baseDist[eid] * 1.2 * ratio * ratio;
      const hCost = hazard[eid] >= 0.95 ? 1e6 : (trustedSmoke > 30 ? (trustedSmoke - 20) * 3.5 : 0);
      const total = baseDist[eid] + alpha * gCost + beta * hCost + gamma * uncertainty[eid];
      outCosts[eid] = total;
      checksum += total * 1e-5;
    }
  }
  return checksum;
}

function runScenarioEvaluationKernel(edgeStart, edgeEnd, iterations) {
  let checksum = 0;
  for (let iter = 0; iter < iterations; iter++) {
    for (let sc = 0; sc < numScenarios; sc++) {
      const scOffset = sc * E;
      for (let eid = edgeStart; eid < edgeEnd; eid++) {
        let mult = 1.0;
        let extraHazard = 0;
        if (sc === 1 && (eid % 7 === 0)) extraHazard = 1e6;
        else if (sc === 2 && (eid % 11 === 0)) extraHazard = 1e6;
        else if (sc === 3) mult = 1.65;
        else if (sc === 4) extraHazard = 35.0;

        const ratio = (occupancy[eid] * mult) / Math.max(1.0, capacity[eid]);
        const cost = baseDist[eid] * (1.0 + 1.2 * ratio * ratio) + hazard[eid] * 50.0 + extraHazard;
        outScenarioCosts[scOffset + eid] = cost;
        checksum += cost * 1e-6;
      }
    }
  }
  return checksum;
}

function runDijkstraBatchKernel(queryStart, queryEnd) {
  let completed = 0;
  for (let q = queryStart; q < queryEnd; q++) {
    const start = queryStarts[q];
    dist.fill(1e9);
    visited.fill(0);

    let heapSize = 0;
    const push = (n, d) => {
      let i = heapSize++;
      heapNode[i] = n;
      heapDist[i] = d;
      while (i > 0) {
        const p = (i - 1) >> 1;
        if (heapDist[p] <= heapDist[i]) break;
        const tn = heapNode[p]; heapNode[p] = heapNode[i]; heapNode[i] = tn;
        const td = heapDist[p]; heapDist[p] = heapDist[i]; heapDist[i] = td;
        i = p;
      }
    };
    const pop = () => {
      const n = heapNode[0];
      const d = heapDist[0];
      heapSize--;
      if (heapSize > 0) {
        heapNode[0] = heapNode[heapSize];
        heapDist[0] = heapDist[heapSize];
        let i = 0;
        while (true) {
          let s = i;
          const l = 2 * i + 1;
          const r = 2 * i + 2;
          if (l < heapSize && heapDist[l] < heapDist[s]) s = l;
          if (r < heapSize && heapDist[r] < heapDist[s]) s = r;
          if (s === i) break;
          const tn = heapNode[i]; heapNode[i] = heapNode[s]; heapNode[s] = tn;
          const td = heapDist[i]; heapDist[i] = heapDist[s]; heapDist[s] = td;
          i = s;
        }
      }
      return { n, d };
    };

    dist[start] = 0;
    push(start, 0);
    let bestExitDist = 1e9;

    while (heapSize > 0) {
      const { n: u, d } = pop();
      if (visited[u]) continue;
      visited[u] = 1;
      if (exitSet[u]) {
        bestExitDist = d;
        break;
      }
      const startE = rowPtr[u];
      const endE = rowPtr[u + 1];
      for (let eIdx = startE; eIdx < endE; eIdx++) {
        const v = colIdx[eIdx];
        const w = outCosts[eIdx];
        if (w >= 1e5) continue;
        const nd = d + w;
        if (nd < dist[v]) {
          dist[v] = nd;
          push(v, nd);
        }
      }
    }

    outRouteCosts[q] = bestExitDist;
    completed++;
  }
  return completed;
}

parentPort.on('message', (msg) => {
  if (msg.cmd === 'shutdown') {
    process.exit(0);
  }
  let result = 0;
  if (msg.taskType === 'edge_and_sensor') {
    result = runSensorAndEdgeKernel(msg.start, msg.end, msg.iterations);
  } else if (msg.taskType === 'scenarios') {
    result = runScenarioEvaluationKernel(msg.start, msg.end, msg.iterations);
  } else if (msg.taskType === 'routing_batch') {
    result = runDijkstraBatchKernel(msg.start, msg.end);
  }
  parentPort.postMessage({ jobId: msg.jobId, result });
});
