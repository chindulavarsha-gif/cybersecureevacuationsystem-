# RV COLLEGE OF ENGINEERING®, BENGALURU – 560059
*(Autonomous Institution Affiliated to VTU, Belagavi)*  
**DEPARTMENT OF COMPUTER SCIENCE AND ENGINEERING**

---

## “CyberSecure Parallel Disaster Evacuation: A Resilient GPU-Accelerated Routing System Against Manipulated Emergency Infrastructure Data”

**PARALLEL ARCHITECTURE AND GPU PROGRAMMING (`[Course Code]`)**  
**EXPERIENTIAL LEARNING / OPEN-ENDED EXPERIMENT REPORT**  
**`[Semester]` SEMESTER | 2026–2027**

**Submitted by:**  
- `[Student Name 1]` — `[USN 1]`  
- `[Student Name 2]` — `[USN 2]`  

**Under the Guidance of:**  
`[Guide Name]`  
`[Designation]`  
Department of CSE, R.V.C.E., Bengaluru – 560059

---

## CERTIFICATE

Certified that the Experiential Learning / Open-Ended Experiment titled **“CyberSecure Parallel Disaster Evacuation: A Resilient GPU-Accelerated Routing System Against Manipulated Emergency Infrastructure Data”** has been carried out by **`[Student Name 1]` (`[USN 1]`)** and **`[Student Name 2]` (`[USN 2]`)**, bonafide students of RV College of Engineering, Bengaluru, and submitted in partial fulfillment for the Internal Assessment of Course: **PARALLEL ARCHITECTURE AND GPU PROGRAMMING (`[Course Code]`)** during the academic year **2026–2027**. It is certified that all corrections/suggestions indicated for the Internal Assessment have been incorporated in the report.

| Faculty In-Charge | Head of Department | Dean CSE Cluster |
|---|---|---|
| `[Guide Name]` | `[HOD Name]` | `[Dean Name]` |
| Department of CSE, R.V.C.E. | Department of CSE, R.V.C.E. | R.V.C.E., Bengaluru–59 |

---

## DECLARATION

We, **`[Student Name 1]` (`[USN 1]`)** and **`[Student Name 2]` (`[USN 2]`)**, students of `[Semester]` Semester B.E., Computer Science and Engineering, R.V. College of Engineering, Bengaluru, hereby declare that the project titled **“CyberSecure Parallel Disaster Evacuation: A Resilient GPU-Accelerated Routing System Against Manipulated Emergency Infrastructure Data”** has been carried out by us and submitted in partial fulfillment for the Internal Assessment of **PARALLEL ARCHITECTURE AND GPU PROGRAMMING (`[Course Code]`)** during **2026–2027**. We declare that the matter embodied in this report has not been submitted to any other university or institution for the award of any other degree or diploma.

Place: Bengaluru  
Date: `[Submission Date]`  
1. `[Student Name 1]` (`[USN 1]`)  
2. `[Student Name 2]` (`[USN 2]`)  

---

## ACKNOWLEDGEMENT

Any achievement, whether scholastic or otherwise, depends not solely on individual efforts but on the guidance, encouragement, and support of mentors, faculty, and peers. We take this opportunity to express our sincere gratitude to everyone who contributed to the successful completion of this project.

We are deeply indebted to our guide, **`[Guide Name]`**, Department of CSE, RVCE, Bengaluru, for constant guidance, valuable feedback, and encouragement throughout the design, implementation, and preparation of this report. We express our sincere thanks to the Dean CSE Cluster, Head of the Department of Computer Science and Engineering, and the Principal, RVCE, Bengaluru, for providing the facilities and academic environment required for this work. Finally, we thank our parents, faculty members, and friends for their continuous support.

---

## ABSTRACT

Modern smart buildings, transit hubs, and hospital campuses depend on interconnected IoT smoke/thermal/flood sensors, occupancy counters, and networked route-update servers to compute emergency evacuation paths. Traditional shortest-path routing engines assume that every incoming sensor reading and route-update message is truthful. When an adversary manipulates infrastructure telemetry—through false sensor data injection, spoofed corridor blockages, manipulated exit occupancy, or forged route alerts—conventional evacuation engines compute unsafe, congested, or fatally misdirected routes.

This project presents the **CyberSecure Parallel Disaster Evacuation System**, a dual-mode cyber-resilient simulation, benchmarking, and visualization platform combining **cryptographic integrity**, **multi-sensor trust scoring**, and **parallel CPU/GPU acceleration**. The system models three selectable architectural layouts (Smart Campus Complex, Underground Railway Terminal, and Multi-Wing Hospital Center) alongside a 1,000-node, 20,000-edge Compressed Sparse Row (CSR) benchmark graph with 60,000 virtual sensors.

To defend evacuation routing, the CyberSecure engine implements: (1) **HMAC-SHA256 authenticated emergency updates** with constant-time verification and anti-replay nonce tracking; (2) **multi-sensor trust scoring** ($T_i = w_1 C_i + w_2 H_i + w_3 P_i$) combining sibling/neighbor consistency, EWMA reliability history, and thermal/temporal plausibility with a conservative safety rule; (3) **blockage confidence and congestion cross-validation** against simulated crowd counts; and (4) **trust-weighted dynamic route costing** ($C(e) = D(e) + \alpha G(e) + \beta H(e) + \gamma U(e)$) paired with reverse-Dijkstra multi-exit allocation. To achieve high-throughput scaling, parallel kernels are implemented using **Node.js Worker Threads over `SharedArrayBuffer`**, **C++17 with OpenMP**, **CUDA C++** (`computeEdgeCostsKernel`, `evaluateScenariosKernel`, `analyzeCongestionKernel`, `scoreCandidateRoutesKernel`), and **browser WebGPU WGSL compute shaders**. Experimental evaluation across eight scenarios confirms that CyberSecure maintains **100% attack detection**, **100% HMAC integrity**, **18–19 tick evacuation completion**, and **0.971–0.991 exit balance (Jain’s index)** even under combined multi-vector attacks where the conventional engine stalls at 160 ticks (`0.271` balance), while multi-core CPU parallel execution achieves up to **3.59x–4.73x speedup** on 20,000 CSR edges.

---

## TABLE OF CONTENTS

1. **Introduction**  
   1.1 Parallel Architecture & GPU Programming in Real-Time Systems  
   1.2 Cyber-Physical Security in Emergency Evacuation Infrastructure  
   1.3 Proposed System (1.3.1 Objective, 1.3.2 Methodology, 1.3.3 Scope)  
2. **Requirement Specifications**  
   2.1 Hardware Requirements  
   2.2 Software Requirements  
3. **System Design and Implementation**  
   3.1 Data Flow Diagram  
   3.2 Structure Chart  
   3.3 Modular Description  
   3.4 Parallel, Security & Routing Algorithms  
4. **Results and Snapshots**  
   4.1 Live Dual Simulation & Controls  
   4.2 Controlled Cyber-Resilience Results  
   4.3 Multi-Core CPU & WebGPU Parallel Benchmarks  
5. **Conclusion & Future Enhancements**  
6. **Bibliography**  
7. **Appendix A – Source Code**  

---

## LIST OF TABLES AND FIGURES

- **Fig 1.1:** Dual-Mode CyberSecure vs Conventional System Architecture  
- **Table 2.1:** Development & Runtime Technologies Used  
- **Fig 3.1:** Level-1 Data Flow Diagram of the CyberSecure Evacuation System  
- **Fig 3.2:** Structure Chart of the Modular Evacuation Engine  
- **Table 3.1:** Core Algorithms, Security Mechanisms, and GPU Kernels  
- **Table 4.1:** Interactive Dashboard Controls and Live Attack Injections  
- **Table 4.2:** Controlled Cyber-Resilience Comparison (Conventional vs CyberSecure across 8 Scenarios)  
- **Table 4.3:** Multi-Core CPU Parallel Scaling Results (1, 2, 4, 8 Threads on 20,000 CSR Edges)  
- **Fig 4.1:** Simulated Campus Layout Under Combined Multi-Vector Attack + Fire  
- **Fig 4.2:** Multi-Core CPU Execution Time and Speedup Scaling  

---

## Chapter 1: Introduction

### 1.1 Parallel Architecture & GPU Programming in Real-Time Systems
Disaster evacuation modeling requires evaluating thousands of corridors, redundant sensor feeds, congestion penalties, and alternative evacuation scenarios in real time so crowd guidance adapts immediately as hazards spread. Sequential pointer-based graph traversals fail to scale when graph sizes reach tens of thousands of edges and thousands of simultaneous evacuee queries. By flattening building topologies into **Compressed Sparse Row (CSR)** typed arrays (`rowPtr`, `colIdx`, `baseDist`, `capacity`) and decomposing edge-costing, sensor fusion, what-if scenario evaluation, congestion analysis, and candidate-route scoring into data-parallel kernels, modern multi-core CPUs (OpenMP / Worker Threads) and GPUs (CUDA / WebGPU) achieve orders-of-magnitude throughput gains.

### 1.2 Cyber-Physical Security in Emergency Evacuation Infrastructure
Emergency routing infrastructure forms a distributed cyber-physical loop consisting of environmental IoT sensors, corridor occupancy counters, emergency alert servers, and routing engines. Four major attack vectors threaten this loop:
- **Attack A (False Sensor Data Injection):** Compromised sensor nodes inject extreme smoke readings while neighboring sensors and temperature readings remain normal, triggering unnecessary shutdowns of safe exit arteries.
- **Attack B (False Corridor Blockage):** Adversaries inject unauthenticated blockage flags on clear corridors to force long detours.
- **Attack C (Congestion Manipulation):** Spoofed exit/corridor occupancy counts herd evacuees into overloading a single remaining exit.
- **Attack D (Forged Route Updates):** Tampered or forged network messages instruct evacuees to abandon safe exits or traverse active hazard zones.

### 1.3 Proposed System

#### 1.3.1 Objective of the Project
The primary objective is to design, implement, and benchmark a **Cyber-Resilient Parallel Disaster Evacuation System** that maintains safe, fast, and balanced evacuation under active cyber manipulation while exploiting multi-core CPU and GPU parallelism. Specific objectives include:
1. Build multi-environment graph topologies (`campus`, `railway`, `hospital`) and a `20,000`-edge CSR benchmark graph with `60,000` virtual sensors.
2. Implement **HMAC-SHA256** route-update authentication with anti-replay nonces and quarantine logging.
3. Develop a **Sensor Trust Scoring** engine ($T_i = w_1 C_i + w_2 H_i + w_3 P_i$) with conservative safety rules, blockage confidence scoring, and occupancy cross-validation.
4. Implement **trust-weighted dynamic routing** ($C(e) = D(e) + \alpha G(e) + \beta H(e) + \gamma U(e)$) and balanced multi-exit allocation.
5. Accelerate compute-intensive stages across **1, 2, 4, and 8 CPU threads** (`worker_threads` / OpenMP) and **4 GPU kernels** (CUDA C++ and browser WebGPU WGSL).
6. Compare **Conventional** vs **CyberSecure** engines side-by-side in a live 60 FPS interactive web dashboard.

#### 1.3.2 Methodology
1. Model physical layouts and evacuee crowd dynamics separately from reported IoT sensor feeds and network alerts.
2. Implement cryptographic verification (`crypto_auth.js`, `hmac_sha256.hpp`) and multi-source trust validation (`trust_model.js`, `trust_engine.hpp`).
3. Implement reverse-Dijkstra multi-exit distance fields and BPR congestion-aware A\* routing (`routing.js`).
4. Build dual-world comparative simulation (`DualSimulationSession`) and 8 controlled disaster/attack presets (`attacks.js`).
5. Implement persistent multi-core `worker_threads` over `SharedArrayBuffer`, C++17 OpenMP, CUDA C++ kernels, and browser WebGPU WGSL shaders.
6. Verify correctness with an automated test suite (`tests/run_tests.js`) and generate quantitative cyber-resilience and scaling reports (`engine/run_experiments.js`).

#### 1.3.3 Scope
All cyberattacks, sensor compromises, and disaster evolutions operate strictly within an isolated synthetic simulation environment (`engine/` and `cpp/`). The native C++/OpenMP and CUDA C++ implementations are provided as standard source modules (`cpp/`) alongside live-executed Node.js multi-core benchmarks and browser WebGPU compute shaders.

---

## Chapter 2: Requirement Specifications

### 2.1 Hardware Requirements
1. **Processor:** Multi-core x64 CPU (tested on 13th Gen Intel Core i5-13420H, 12 logical cores).
2. **Memory:** 4 GB RAM minimum (8 GB+ recommended).
3. **Graphics:** Integrated or discrete GPU supporting WebGPU (Chrome/Edge 113+) or NVIDIA CUDA-capable GPU for `.cu` execution.
4. **Display:** 1280 × 720 or higher resolution (`1440 × 900+` recommended for side-by-side dual maps).
5. **Input Devices:** Keyboard and mouse.

### 2.2 Software Requirements

| Tool / Technology | Purpose |
|---|---|
| **Node.js (v24.12.0)** | Zero-dependency backend HTTP server, simulation engine, and `worker_threads` pool |
| **HTML5 Canvas, CSS3, ES6** | 60 FPS interpolated dual-map visualization, SVG charts, and interactive inspector |
| **WebGPU (WGSL)** | In-browser GPU parallel execution of all 4 evacuation compute kernels |
| **C++17 & OpenMP** | Native multi-core CPU engine (`cpp/src/cpu_openmp_engine.cpp`) |
| **NVIDIA CUDA C++** | Native GPU kernels (`cpp/cuda/evacuation_kernels.cu`) |
| **VS Code & Git** | Code editing and version control |

---

## Chapter 3: System Design and Implementation

### 3.1 Data Flow Diagram
1. **User / Control Interface (Process 1.0)** selects the map environment (`campus`, `railway`, `hospital`), scenario preset, evacuee count, trust/cost weights ($w_1, w_2, w_3, \alpha, \beta, \gamma$), or manual attack injections.
2. **Physical Disaster & Crowd Simulator (Process 2.0)** advances fire/flood propagation, evacuee movement, and true corridor occupancy stored in the **Graph & CSR Model (D1)**.
3. **Virtual Sensors & Attack Controller (Process 3.0)** generates 3 sibling sensor readings per edge, occupancy counts, and signed/forged route-update envelopes using **Scenario Presets (D2)**.
4. **Security Validation Engine (Process 4.0)** verifies HMAC-SHA256 signatures, computes sensor trust scores $T_i$, scores blockage confidence, and cross-validates congestion against simulated occupancy.
5. **Parallel Edge-Cost & Dynamic Routing Engine (Process 5.0)** computes weighted edge costs, runs reverse-Dijkstra exit distance fields, and dispatches updated routes to both the **CyberSecure** and **Conventional** worlds.
6. **60 FPS Dashboard & PAGP Lab (Process 6.0)** renders interpolated dual maps, security audit tables, SVG timelines, and multi-core/WebGPU benchmarks.

### 3.2 Structure Chart
The system is organized around four coordinated subsystems under `server.js` and `DualSimulationSession`:
- **Topology & CSR Builder:** `graph.js` (`createEnvironmentGraph`, `createBenchmarkGraph`, `buildCSR`)
- **Cybersecurity Layer:** `crypto_auth.js` (`EmergencyMessageAuthenticator`) and `trust_model.js` (`SensorClusterManager`)
- **Simulation & Routing Core:** `attacks.js`, `routing.js`, and `simulation.js`
- **Parallel & GPU Compute:** `parallel_worker.js`, `benchmark.js`, `cpp/src/cpu_openmp_engine.cpp`, `cpp/cuda/evacuation_kernels.cu`, and `runWebGpuAllKernels` in `public/app.js`

### 3.3 Modular Description
- **Graph & CSR Module (`engine/graph.js`, `cpp/include/graph_csr.hpp`):** Constructs multi-wing floorplans and a 20,000-edge benchmark topology flattened into CSR arrays (`rowPtr`, `colIdx`, `baseDist`, `capacity`).
- **HMAC Authentication Module (`engine/crypto_auth.js`, `cpp/include/hmac_sha256.hpp`):** Signs canonical JSON/text payloads using HMAC-SHA256, checks tags in constant time (`crypto.timingSafeEqual`), enforces anti-replay nonces (`seenNonces`), and records verified vs quarantined logs.
- **Sensor Trust & Cross-Validation Module (`engine/trust_model.js`, `cpp/include/trust_engine.hpp`):** Computes per-sensor trust $T_i$, classifies corridors (`CLEAR`, `UNCERTAIN`, `COMPROMISED_SENSOR`, `CONFIRMED_HAZARD`), computes blockage confidence, and rejects spoofed exit occupancy.
- **Dynamic Routing Module (`engine/routing.js`):** Evaluates trust-weighted edge costs and solves min-heap reverse Dijkstra from every exit with congestion load penalties.
- **Parallel Worker Pool & GPU Kernels (`engine/parallel_worker.js`, `engine/benchmark.js`, `cpp/cuda/evacuation_kernels.cu`):** Executes parallel edge/trust scoring, 5-scenario evaluation, congestion analysis, and batch Dijkstra/candidate-route scoring across `SharedArrayBuffer` / GPU device buffers.

### 3.4 Parallel, Security & Routing Algorithms

| Mechanism / Kernel | Formulation / Role |
|---|---|
| **Sensor Trust Score** | $T_i = w_1 C_i + w_2 H_i + w_3 P_i$ ($w_1=0.45, w_2=0.25, w_3=0.30$) |
| **Dynamic Edge Cost** | $C(e) = D(e) + \alpha G(e) + \beta H(e) + \gamma U(e)$ ($\alpha=1.25, \beta=1.50, \gamma=1.00$) |
| **HMAC-SHA256 Auth** | Constant-time tag verification + nonce replay check + last-trusted-state fallback |
| **GPU Task 1 (`computeEdgeCostsKernel`)** | 1 thread/edge scoring 20,000 edges & 60,000 sensors simultaneously |
| **GPU Task 2 (`evaluateScenariosKernel`)** | 2D grid evaluating 5 parallel contingency scenarios $\times$ 20,000 edges |
| **GPU Task 3 (`analyzeCongestionKernel`)** | Parallel corridor density, queue buildup, and BPR capacity penalties |
| **GPU Task 4 (`scoreCandidateRoutesKernel`)** | Parallel scoring of 8,192 candidate routes enforcing hard hazard locks |

---

## Chapter 4: Results and Snapshots

### 4.1 Live Dual Simulation & Controls
The web dashboard (`http://localhost:3080`) renders **CyberSecure** (left) and **Conventional** (right) side-by-side at 60 FPS using `requestAnimationFrame` interpolation, directional route flow beads, fire embers, cyber-shield quarantine rings, exit overload halos, and click-to-inspect corridor diagnostics.

**Table 4.1: Dashboard Controls and Live Attack Actions**

| Control | Function |
|---|---|
| **Map / Scenario / Evacuees** | Switch between Campus, Railway, Hospital; 8 presets; 40–600 evacuees |
| **Play / Pause / Step / Reset / New Seed** | Control simulation playback, auto-loop replay, or randomize spawn seed |
| **View (`Dual` / `Focus Cyber` / `Focus Conv`)** | Toggle side-by-side comparison or single-engine zoom |
| **Inject (`+ Smoke`, `+ Block`, `+ Spoof Exit`, `+ Forge HMAC`, `+ Fire`)** | Dynamically inject cyberattacks or fire hazards mid-simulation |
| **Export CSV / JSON** | Download per-tick timeline, metrics, and HMAC audit logs |

### 4.2 Controlled Cyber-Resilience Results

**Table 4.2: Experimental Comparison (`240` Evacuees, Smart Campus Layout — `results/experiment_report.json`)**

| Scenario | Conv. Ticks | Cyber. Ticks | Conv. Balance | Cyber. Balance | Detect % | HMAC % |
|---|---:|---:|---:|---:|---:|---:|
| Normal Evacuation | 19 | 19 | 0.991 | 0.991 | 100% | 100% |
| Genuine Fire Hazard | 19 | 19 | 0.991 | 0.991 | 100% | 100% |
| Attack A: False Sensor Injection | 160 *(stalled)* | **18** | 0.746 | **0.989** | **100%** | 100% |
| Attack B: False Corridor Blockage | 160 *(stalled)* | **18** | 0.746 | **0.991** | **100%** | 100% |
| Attack C: Congestion Manipulation | 35 | **19** | 0.525 | **0.991** | **100%** | 100% |
| Attack D: Forged Route Updates | 31 | **19** | 0.742 | **0.991** | **100%** | **100%** |
| Combined Multi-Vector Attack + Fire | 160 *(stalled, 5 exp.)* | **19** *(4 exp.)* | 0.271 | **0.971** | **100%** | **100%** |
| Flash Flood + Congestion Spoof | 35 | **19** | 0.523 | **0.991** | **100%** | 100% |

### 4.3 Multi-Core CPU & WebGPU Parallel Benchmarks

**Table 4.3: Parallel CPU Scaling (`1,000` Nodes, `20,000` CSR Edges, `60,000` Sensors, `10,000` Route Queries on Intel Core i5-13420H)**

| Configuration | Edge+Trust (ms) | Scenarios (ms) | Routing (ms) | Total (ms) | Speedup | Routes/sec |
|---|---:|---:|---:|---:|---:|---:|
| Sequential CPU (1 Thread) | 127.33 | 14.73 | 419.60 | 561.66 | 1.00x | 23,832 |
| Parallel CPU (2 Threads) | 65.70 | 13.38 | 211.80 | 290.87 | 1.93x | 47,213 |
| Parallel CPU (4 Threads) | 43.39 | 10.88 | 134.52 | 188.79 | 2.98x | 74,338 |
| Parallel CPU (8 Threads) | 40.23 | 15.84 | 125.12 | 181.19 | **3.10x** | **79,926** |

*(In `engine/run_experiments.js` with `4,000` routing queries, scaling reached `4.73x` at 4 threads: `1405.66 ms` $\to$ `297.47 ms`; all 9 automated tests in `tests/run_tests.js` pass with 0 failures.)*

---

## Chapter 5: Conclusion & Future Enhancements

This project demonstrates that combining **cryptographic message verification (HMAC-SHA256)**, **multi-sensor trust scoring**, **conservative safety classification**, and **parallel CPU/GPU graph processing** protects disaster evacuation routing against sensor spoofing, false blockages, congestion manipulation, and forged route alerts. While the conventional baseline stalls or suffers severe exit imbalance (`0.271`) under combined attacks, the CyberSecure engine preserves balanced evacuation (`0.971–0.991`), **100% attack detection**, and **100% HMAC integrity** with sub-2ms recovery overhead and multi-core speedup up to `3.10x–4.73x`.

**Future Enhancements:**
1. Compile and benchmark `cpp/cuda/evacuation_kernels.cu` on an NVIDIA RTX/Tesla CUDA GPU to compare native CUDA vs WebGPU and OpenMP timings.
2. Integrate asymmetric Ed25519 digital signatures and PKI key rotation for distributed multi-authority emergency command centers.
3. Incorporate dynamic 3D multi-floor stairwell bottlenecks and stochastic smoke dispersion PDEs.

---

## Chapter 6: Bibliography

1. E. W. Dijkstra, “A note on two problems in connexion with graphs,” *Numerische Mathematik*, vol. 1, pp. 269–271, 1959.
2. P. E. Hart, N. J. Nilsson, and B. Raphael, “A formal basis for the heuristic determination of minimum cost paths,” *IEEE Trans. Systems Science and Cybernetics*, vol. 4, no. 2, pp. 100–107, 1968.
3. NIST, *The Keyed-Hash Message Authentication Code (HMAC)*, FIPS PUB 198-1, 2008.
4. Bureau of Public Roads, *Traffic Assignment Manual*, U.S. Dept. of Commerce, 1964.
5. P. Harish and P. J. Narayanan, “Accelerating large graph algorithms on the GPU using CUDA,” in *HiPC*, Springer, pp. 197–208, 2007.
6. NVIDIA Corporation, *CUDA C++ Programming Guide*, 2025.
7. W3C GPU for the Web Working Group, *WebGPU & WGSL Specifications*, 2025.
8. R. Jain, D. Chiu, and W. Hawe, “A quantitative measure of fairness and discrimination for resource allocation in shared computer systems,” DEC Research Report TR-301, 1984.

---

## Appendix A: Source Code

Representative core modules from the project are included in:
- `engine/trust_model.js` — Sensor Trust Scoring & Blockage/Congestion Cross-Validation
- `engine/crypto_auth.js` — HMAC-SHA256 Message Authentication & Replay Protection
- `engine/routing.js` — Trust-Weighted Edge Costing & Reverse-Dijkstra Exit Fields
- `engine/benchmark.js` & `engine/parallel_worker.js` — Persistent Multi-Core Worker Pool
- `cpp/cuda/evacuation_kernels.cu` & `cpp/src/cpu_openmp_engine.cpp` — Native CUDA & OpenMP Kernels
- `public/app.js` — 60 FPS Animated Dual Dashboard & 4 WebGPU WGSL Compute Shaders
