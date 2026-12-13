/**
 * Automated Experiment Suite for CyberSecure Parallel Disaster Evacuation System.
 * Runs:
 *   Section 8A & 8C: Cybersecurity & Evacuation Safety Experiments across all 7 scenarios
 *                    comparing Conventional vs CyberSecure engines.
 *   Section 8B: Parallel CPU Scaling Benchmark (1, 2, 4, 8 threads).
 * Saves JSON & Markdown reports to `results/`.
 */

const fs = require('fs');
const path = require('path');
const { SingleEngineWorld } = require('./simulation');
const { SCENARIO_PRESETS } = require('./attacks');
const { runParallelBenchmark } = require('./benchmark');

async function runAllExperiments() {
  const scenarioIds = Object.keys(SCENARIO_PRESETS);
  const cyberExperiments = [];

  let baselineConvTicks = null;
  let baselineCyberTicks = null;

  for (const scId of scenarioIds) {
    const conv = new SingleEngineWorld('conventional', scId, 240, 42);
    const cyber = new SingleEngineWorld('cybersecure', scId, 240, 42);

    const convMetrics = conv.runToCompletion(160);
    const cyberMetrics = cyber.runToCompletion(160);

    if (scId === 'normal') {
      baselineConvTicks = convMetrics.completionTick;
      baselineCyberTicks = cyberMetrics.completionTick;
    }

    const convDegradation = baselineConvTicks
      ? Number((((convMetrics.completionTick - baselineConvTicks) / baselineConvTicks) * 100).toFixed(1))
      : 0;
    const cyberDegradation = baselineCyberTicks
      ? Number((((cyberMetrics.completionTick - baselineCyberTicks) / baselineCyberTicks) * 100).toFixed(1))
      : 0;

    cyberExperiments.push({
      scenarioId: scId,
      scenarioName: SCENARIO_PRESETS[scId].name,
      conventional: {
        ...convMetrics,
        routeDegradationPct: convDegradation
      },
      cybersecure: {
        ...cyberMetrics,
        routeDegradationPct: cyberDegradation
      }
    });
  }

  const parallelBench = await runParallelBenchmark({
    numNodes: 1000,
    targetEdges: 20000,
    numQueries: 4000,
    numScenarios: 5,
    iterations: 60,
    threadCounts: [1, 2, 4, 8]
  });

  const report = {
    generatedAt: new Date().toISOString(),
    cyberExperiments,
    parallelBench
  };

  const resultsDir = path.join(__dirname, '..', 'results');
  if (!fs.existsSync(resultsDir)) fs.mkdirSync(resultsDir, { recursive: true });
  fs.writeFileSync(path.join(resultsDir, 'experiment_report.json'), JSON.stringify(report, null, 2));

  // Build Markdown Summary
  const lines = [
    '# CyberSecure Parallel Disaster Evacuation — Experimental Evaluation',
    '',
    `Generated: ${report.generatedAt}`,
    '',
    '## 1. Cybersecurity Resilience & Evacuation Outcomes (Conventional vs CyberSecure)',
    '',
    '| Scenario | Conv. Completion (ticks) | Cyber. Completion (ticks) | Conv. Hazard Exposed | Cyber. Hazard Exposed | Conv. Exit Balance | Cyber. Exit Balance | Cyber. Attack Detection | Cyber. HMAC Integrity |',
    '|---|---:|---:|---:|---:|---:|---:|---:|---:|'
  ];

  for (const row of cyberExperiments) {
    const c1 = row.conventional;
    const c2 = row.cybersecure;
    lines.push(
      `| ${row.scenarioName} | ${c1.completionTick} (${c1.routeDegradationPct >= 0 ? '+' : ''}${c1.routeDegradationPct}%) | ${c2.completionTick} (${c2.routeDegradationPct >= 0 ? '+' : ''}${c2.routeDegradationPct}%) | ${c1.exposedToHazardCount}/${c1.evacueeCount} | ${c2.exposedToHazardCount}/${c2.evacueeCount} | ${c1.exitBalanceIndex} | ${c2.exitBalanceIndex} | ${c2.attackDetectionRate}% | ${c2.messageIntegrityPct}% |`
    );
  }

  lines.push(
    '',
    '## 2. Parallel CPU Performance Scaling (1,000 Nodes, 20,000 Edges, 60,000 Sensors, 4,000 Routes)',
    '',
    `CPU: ${parallelBench.hardware.cpuModel} (${parallelBench.hardware.logicalCores} logical cores)`,
    '',
    '| Configuration | Edge+Trust (ms) | Scenarios (ms) | Routing (ms) | Total (ms) | Speedup | Efficiency | Route Throughput |',
    '|---|---:|---:|---:|---:|---:|---:|---:|'
  );

  for (const r of parallelBench.workerScaling) {
    lines.push(
      `| ${r.label} | ${r.edgeAndSensorMs} | ${r.scenarioEvalMs} | ${r.routingBatchMs} | ${r.totalMs} | ${r.speedup}x | ${r.efficiencyPct}% | ${r.routeThroughputPerSec}/s |`
    );
  }

  fs.writeFileSync(path.join(resultsDir, 'EXPERIMENT_RESULTS.md'), lines.join('\n'));
  return report;
}

if (require.main === module) {
  runAllExperiments()
    .then(report => {
      console.log('\n=== Cybersecurity & Evacuation Comparison ===');
      console.table(report.cyberExperiments.map(r => ({
        Scenario: r.scenarioName,
        'Conv Ticks': r.conventional.completionTick,
        'Cyber Ticks': r.cybersecure.completionTick,
        'Conv Exposed': r.conventional.exposedToHazardCount,
        'Cyber Exposed': r.cybersecure.exposedToHazardCount,
        'Conv Balance': r.conventional.exitBalanceIndex,
        'Cyber Balance': r.cybersecure.exitBalanceIndex,
        'Detect %': r.cybersecure.attackDetectionRate,
        'HMAC %': r.cybersecure.messageIntegrityPct
      })));
      console.log('\n=== Parallel Scaling ===');
      console.table(report.parallelBench.workerScaling.map(r => ({
        Config: r.label,
        'Total (ms)': r.totalMs,
        Speedup: `${r.speedup}x`,
        'Efficiency (%)': `${r.efficiencyPct}%`
      })));
      console.log('\nSaved reports to results/experiment_report.json and results/EXPERIMENT_RESULTS.md');
    })
    .catch(err => {
      console.error(err);
      process.exit(1);
    });
}

module.exports = { runAllExperiments };
