/**
 * Parallel Architecture & Performance Benchmark Suite.
 * Uses a persistent multi-core Worker Thread Pool over SharedArrayBuffer CSR arrays
 * across 1, 2, 4, and 8 threads (mirroring OpenMP persistent threads):
 *   1. Parallel Sensor Trust Scoring & Edge-Cost Computation (20,000 edges, 60,000 sensors)
 *   2. Parallel Multi-Scenario Evaluation (5 scenarios x 20,000 edges)
 *   3. Parallel Evacuee Route Queries (10,000 Dijkstra queries over CSR graph)
 */

const path = require('path');
const os = require('os');
const { Worker } = require('worker_threads');
const { performance } = require('perf_hooks');
const { createBenchmarkGraph } = require('./graph');

const WORKER_PATH = path.join(__dirname, 'parallel_worker.js');

function prepareSharedBenchmarkData(numNodes = 1000, targetEdges = 20000, numQueries = 10000, numScenarios = 5) {
  const graph = createBenchmarkGraph(numNodes, targetEdges);
  const csr = graph.csr;
  const V = csr.V;
  const E = csr.E;

  const rowPtrBuf = new SharedArrayBuffer(csr.rowPtr.byteLength);
  new Int32Array(rowPtrBuf).set(csr.rowPtr);

  const colIdxBuf = new SharedArrayBuffer(csr.colIdx.byteLength);
  new Int32Array(colIdxBuf).set(csr.colIdx);

  const baseDistBuf = new SharedArrayBuffer(E * 4);
  new Float32Array(baseDistBuf).set(csr.baseDist);

  const capacityBuf = new SharedArrayBuffer(E * 4);
  new Float32Array(capacityBuf).set(csr.capacity);

  const occupancyBuf = new SharedArrayBuffer(E * 4);
  const occArr = new Float32Array(occupancyBuf);
  const hazardBuf = new SharedArrayBuffer(E * 4);
  const hazArr = new Float32Array(hazardBuf);
  const uncertaintyBuf = new SharedArrayBuffer(E * 4);
  const uncArr = new Float32Array(uncertaintyBuf);
  const outCostsBuf = new SharedArrayBuffer(E * 4);

  const sensorCount = E * 3;
  const sensorReportedBuf = new SharedArrayBuffer(sensorCount * 4);
  const sensorPrevBuf = new SharedArrayBuffer(sensorCount * 4);
  const sensorHistBuf = new SharedArrayBuffer(sensorCount * 4);
  const sensorTempBuf = new SharedArrayBuffer(sensorCount * 4);
  const outTrustBuf = new SharedArrayBuffer(sensorCount * 4);

  const sRep = new Float32Array(sensorReportedBuf);
  const sPrev = new Float32Array(sensorPrevBuf);
  const sHist = new Float32Array(sensorHistBuf);
  const sTemp = new Float32Array(sensorTempBuf);

  for (let eid = 0; eid < E; eid++) {
    occArr[eid] = (eid * 13) % 45;
    hazArr[eid] = (eid % 97 === 0) ? 1.0 : 0.0;
    uncArr[eid] = (eid % 29 === 0) ? 12.0 : 0.0;
    for (let k = 0; k < 3; k++) {
      const idx = eid * 3 + k;
      const baseSmoke = (eid % 97 === 0) ? 75.0 : 12.0 + k;
      sRep[idx] = (eid % 19 === 0 && k === 1) ? 95.0 : baseSmoke;
      sPrev[idx] = baseSmoke;
      sHist[idx] = 0.94;
      sTemp[idx] = (eid % 97 === 0) ? 110.0 : 23.5;
    }
  }

  const outScenarioCostsBuf = new SharedArrayBuffer(numScenarios * E * 4);
  const queryStartsBuf = new SharedArrayBuffer(numQueries * 4);
  const qStarts = new Int32Array(queryStartsBuf);
  for (let q = 0; q < numQueries; q++) {
    qStarts[q] = (q * 17) % V;
  }
  const outRouteCostsBuf = new SharedArrayBuffer(numQueries * 4);

  return {
    V,
    E,
    numQueries,
    numScenarios,
    exitNodes: graph.exitIds,
    sharedBuffers: {
      rowPtr: rowPtrBuf,
      colIdx: colIdxBuf,
      baseDist: baseDistBuf,
      capacity: capacityBuf,
      occupancy: occupancyBuf,
      hazard: hazardBuf,
      uncertainty: uncertaintyBuf,
      outCosts: outCostsBuf,
      sensorReported: sensorReportedBuf,
      sensorPrev: sensorPrevBuf,
      sensorHist: sensorHistBuf,
      sensorTemp: sensorTempBuf,
      outTrust: outTrustBuf,
      outScenarioCosts: outScenarioCostsBuf,
      queryStarts: queryStartsBuf,
      outRouteCosts: outRouteCostsBuf
    }
  };
}

class PersistentWorkerPool {
  constructor(size, data) {
    this.size = size;
    this.data = data;
    this.jobCounter = 0;
    this.workers = [];
    for (let i = 0; i < size; i++) {
      const w = new Worker(WORKER_PATH, {
        workerData: {
          V: data.V,
          E: data.E,
          numScenarios: data.numScenarios,
          exitNodes: data.exitNodes,
          sharedBuffers: data.sharedBuffers
        }
      });
      this.workers.push(w);
    }
  }

  dispatch(taskType, totalItems, iterations = 1) {
    return new Promise((resolve, reject) => {
      const jobId = ++this.jobCounter;
      const chunk = Math.ceil(totalItems / this.size);
      let completed = 0;
      const t0 = performance.now();

      const onMsg = (msg) => {
        if (msg.jobId !== jobId) return;
        completed++;
        if (completed === this.size) {
          const elapsed = performance.now() - t0;
          for (const w of this.workers) w.removeListener('message', onMsg);
          resolve(elapsed);
        }
      };

      for (let i = 0; i < this.size; i++) {
        const start = i * chunk;
        const end = Math.min(totalItems, start + chunk);
        const w = this.workers[i];
        w.on('message', onMsg);
        w.once('error', reject);
        w.postMessage({ jobId, taskType, start, end, iterations });
      }
    });
  }

  async terminate() {
    await Promise.all(this.workers.map(w => w.terminate()));
  }
}

async function runParallelBenchmark(options = {}) {
  const numNodes = options.numNodes || 1000;
  const targetEdges = options.targetEdges || 20000;
  const numQueries = options.numQueries || 10000;
  const numScenarios = options.numScenarios || 5;
  const edgeIterations = options.edgeIterations || 150;
  const scenarioIterations = options.scenarioIterations || 40;
  const threadCounts = options.threadCounts || [1, 2, 4, 8];

  const data = prepareSharedBenchmarkData(numNodes, targetEdges, numQueries, numScenarios);

  const results = [];
  let t1Total = null;

  for (const threads of threadCounts) {
    const pool = new PersistentWorkerPool(threads, data);
    // Warmup JIT inside persistent workers
    await pool.dispatch('edge_and_sensor', data.E, 4);
    await pool.dispatch('scenarios', data.E, 2);
    await pool.dispatch('routing_batch', Math.min(200, numQueries), 1);

    const edgeMs = await pool.dispatch('edge_and_sensor', data.E, edgeIterations);
    const scenarioMs = await pool.dispatch('scenarios', data.E, scenarioIterations);
    const routingMs = await pool.dispatch('routing_batch', numQueries, 1);

    await pool.terminate();

    const totalMs = edgeMs + scenarioMs + routingMs;
    if (threads === 1) t1Total = totalMs;
    const baseline = t1Total || totalMs;
    const speedup = Number((baseline / totalMs).toFixed(2));
    const efficiency = Number(((speedup / threads) * 100).toFixed(1));
    const edgeThroughput = Math.round((data.E * edgeIterations) / (edgeMs / 1000));
    const routeThroughput = Math.round(numQueries / (routingMs / 1000));

    results.push({
      threads,
      label: threads === 1 ? 'Sequential CPU (1 Thread)' : `Parallel CPU (${threads} Threads)`,
      edgeAndSensorMs: Number(edgeMs.toFixed(2)),
      scenarioEvalMs: Number(scenarioMs.toFixed(2)),
      routingBatchMs: Number(routingMs.toFixed(2)),
      totalMs: Number(totalMs.toFixed(2)),
      speedup,
      efficiencyPct: efficiency,
      edgeThroughputPerSec: edgeThroughput,
      routeThroughputPerSec: routeThroughput
    });
  }

  return {
    hardware: {
      cpuModel: os.cpus()[0]?.model || 'Unknown CPU',
      logicalCores: os.cpus().length,
      platform: os.platform(),
      arch: os.arch(),
      nodeVersion: process.version
    },
    workload: {
      nodes: data.V,
      edges: data.E,
      sensors: data.E * 3,
      edgeIterations,
      scenarioIterations,
      scenariosEvaluated: numScenarios,
      routingQueries: numQueries
    },
    workerScaling: results
  };
}

if (require.main === module) {
  runParallelBenchmark()
    .then(res => {
      console.log('\n=== CyberSecure Parallel Evacuation — CPU Scaling Benchmark ===');
      console.log(`CPU: ${res.hardware.cpuModel} (${res.hardware.logicalCores} logical cores)`);
      console.log(`Workload: ${res.workload.nodes} nodes, ${res.workload.edges} edges, ${res.workload.sensors} sensors, ${res.workload.routingQueries} route queries, ${res.workload.scenariosEvaluated} scenarios\n`);
      console.table(res.workerScaling.map(r => ({
        Config: r.label,
        'Edge+Trust (ms)': r.edgeAndSensorMs,
        'Scenarios (ms)': r.scenarioEvalMs,
        'Routing (ms)': r.routingBatchMs,
        'Total (ms)': r.totalMs,
        Speedup: `${r.speedup}x`,
        'Efficiency (%)': `${r.efficiencyPct}%`,
        'Edges/sec': r.edgeThroughputPerSec,
        'Routes/sec': r.routeThroughputPerSec
      })));
    })
    .catch(err => {
      console.error('Benchmark failed:', err);
      process.exit(1);
    });
}

module.exports = {
  prepareSharedBenchmarkData,
  PersistentWorkerPool,
  runParallelBenchmark
};
