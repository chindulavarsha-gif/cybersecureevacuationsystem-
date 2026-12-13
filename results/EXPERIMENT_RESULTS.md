# CyberSecure Parallel Disaster Evacuation — Experimental Evaluation

Generated: 2026-11-30T14:13:20.703Z

## 1. Cybersecurity Resilience & Evacuation Outcomes (Conventional vs CyberSecure)

| Scenario | Conv. Completion (ticks) | Cyber. Completion (ticks) | Conv. Hazard Exposed | Cyber. Hazard Exposed | Conv. Exit Balance | Cyber. Exit Balance | Cyber. Attack Detection | Cyber. HMAC Integrity |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| Normal Evacuation | 19 (+0%) | 19 (+0%) | 0/240 | 0/240 | 0.991 | 0.991 | 100% | 100% |
| Genuine Fire Hazard | 19 (+0%) | 19 (+0%) | 0/240 | 0/240 | 0.991 | 0.991 | 100% | 100% |
| Attack A: False Sensor Injection | 160 (+742.1%) | 18 (-5.3%) | 0/240 | 0/240 | 0.746 | 0.989 | 100% | 100% |
| Attack B: False Corridor Blockage | 160 (+742.1%) | 18 (-5.3%) | 0/240 | 0/240 | 0.746 | 0.991 | 100% | 100% |
| Attack C: Congestion Manipulation | 35 (+84.2%) | 19 (+0%) | 0/240 | 0/240 | 0.525 | 0.991 | 100% | 100% |
| Attack D: Forged Route Updates | 31 (+63.2%) | 19 (+0%) | 0/240 | 0/240 | 0.742 | 0.991 | 100% | 100% |
| Combined Multi-Vector Attack + Fire | 160 (+742.1%) | 19 (+0%) | 5/240 | 4/240 | 0.271 | 0.971 | 100% | 100% |
| Flash Flood + Congestion Spoof | 35 (+84.2%) | 19 (+0%) | 12/240 | 12/240 | 0.523 | 0.991 | 100% | 100% |

## 2. Parallel CPU Performance Scaling (1,000 Nodes, 20,000 Edges, 60,000 Sensors, 4,000 Routes)

CPU: 13th Gen Intel(R) Core(TM) i5-13420H (12 logical cores)

| Configuration | Edge+Trust (ms) | Scenarios (ms) | Routing (ms) | Total (ms) | Speedup | Efficiency | Route Throughput |
|---|---:|---:|---:|---:|---:|---:|---:|
| Sequential CPU (1 Thread) | 894.97 | 124.21 | 386.48 | 1405.66 | 1x | 100% | 10350/s |
| Parallel CPU (2 Threads) | 163.22 | 17.05 | 151.03 | 331.3 | 4.24x | 212% | 26485/s |
| Parallel CPU (4 Threads) | 124.33 | 30.02 | 143.12 | 297.47 | 4.73x | 118.3% | 27949/s |
| Parallel CPU (8 Threads) | 131.54 | 46.67 | 147.32 | 325.52 | 4.32x | 54% | 27152/s |