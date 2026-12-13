# CyberSecure Parallel Disaster Evacuation System
**Proposed Title:** *CyberSecure Parallel Disaster Evacuation: A Resilient GPU-Accelerated Routing System Against Manipulated Emergency Infrastructure Data*

---

## 1. Overview & Problem Statement
Modern emergency evacuation systems rely on digitally connected IoT smoke/thermal sensors, occupancy counters, corridor status beacons, and networked route-update servers. When these inputs are compromised via cyberattacks (false smoke readings, spoofed corridor blockages, manipulated exit congestion, or forged emergency alerts), even a mathematically optimal shortest-path algorithm produces unsafe or bottlenecked evacuation routes.

This project implements and evaluates a **Cyber-Resilient Parallel Evacuation Engine** combining:
1. **Sensor Trust Scoring** ($T_i = w_1 C_i + w_2 H_i + w_3 P_i$) with spatial-temporal consistency and conservative safety rules (distinguishing compromised single-sensor outliers from uncertain/confirmed hazards).
2. **Authenticated Emergency Updates** via **HMAC-SHA256** (`crypto.timingSafeEqual` / standalone C++17 SHA-256) with anti-replay nonce verification, quarantine logging, and last-trusted-state fallback.
3. **Trust-Weighted Dynamic Route Costing**:
   $$C(r) = D(r) + \alpha G(r) + \beta H(r) + \gamma U(r)$$
   where confirmed hazards remain hard constraints ($\infty$), while uncorroborated anomalies incur proportional uncertainty penalties $U(r)$.
4. **Parallel CPU & GPU Acceleration (PAGP)**:
   - **Multi-Core CPU Parallelism** (`worker_threads` over `SharedArrayBuffer` CSR arrays in Node.js + **C++17 OpenMP** in `cpp/src/cpu_openmp_engine.cpp`) across 1, 2, 4, and 8 threads.
   - **GPU Parallel Compute** (**CUDA C++** kernels in `cpp/cuda/evacuation_kernels.cu` + **WebGPU WGSL** compute shader in `public/app.js`) for parallel edge-cost scoring (20,000+ edges), 5-scenario evaluation, congestion analysis, and candidate-route scoring.
5. **Dual-Mode Comparative Simulation & Interactive Dashboard** running **CyberSecure** vs **Conventional (Vulnerable)** engines side-by-side across all attack & disaster scenarios.

---

## 2. Project Structure
```text
cybersecure-evacuation/
├── engine/
│   ├── graph.js             # Campus floorplan (~100 nodes) & 20,000-edge CSR benchmark graph
│   ├── crypto_auth.js       # HMAC-SHA256 message signing, replay protection & quarantine audit
│   ├── trust_model.js       # Sensor Trust Scoring, Blockage Confidence, Congestion Cross-Check
│   ├── attacks.js           # Controlled Disaster & Attack Scenarios (A, B, C, D, Combined, Fire)
│   ├── routing.js           # Edge-cost kernel, reverse exit distance fields, A* & Exit Allocation
│   ├── simulation.js        # Dual-mode CyberSecure vs Conventional evacuation engine
│   ├── parallel_worker.js   # Persistent Worker Thread Pool kernels over SharedArrayBuffer
│   ├── benchmark.js         # 1, 2, 4, 8-thread CPU scaling benchmark
│   └── run_experiments.js   # Full 7-scenario & parallel scaling experiment runner
├── cpp/
│   ├── include/
│   │   ├── graph_csr.hpp    # CSR SoA graph structure
│   │   ├── hmac_sha256.hpp  # Standalone C++17 SHA-256 & HMAC-SHA256
│   │   └── trust_engine.hpp # C++ sensor trust scoring engine
│   ├── src/
│   │   └── cpu_openmp_engine.cpp  # OpenMP multicore CPU engine (1, 2, 4, 8 threads)
│   ├── cuda/
│   │   └── evacuation_kernels.cu  # CUDA C++ kernels (4 GPU tasks + cudaEvent timing)
│   ├── CMakeLists.txt
│   └── Makefile
├── public/
│   ├── index.html           # Interactive Operations Center Dashboard
│   ├── styles.css
│   └── app.js               # Dual Canvas Maps, Trust/HMAC Inspector & WebGPU Compute Runner
├── tests/
│   └── run_tests.js         # Automated unit & integration test suite
├── results/                 # Generated JSON & Markdown experiment reports
└── server.js                # Zero-dependency Node.js HTTP server & REST API
```

---

## 3. Running Locally

### Prerequisites
- **Node.js 20+** (verified on Node.js v24.12.0, zero external npm packages required)
- *(Optional for native C++/GPU binaries)*: `g++` with OpenMP (`-fopenmp`) and NVIDIA CUDA Toolkit (`nvcc`)

### Commands
```bash
# 1. Run automated unit & integration tests
npm test

# 2. Run the multi-core parallel CPU benchmark (1, 2, 4, 8 threads on 20,000 CSR edges)
npm run benchmark

# 3. Run all 7 cybersecurity + parallel scaling experiments (writes to results/)
npm run experiments

# 4. Launch the interactive Web Dashboard (http://localhost:3080)
npm start
```

### Building C++ / OpenMP & CUDA Targets (on a C++/CUDA-equipped host)
```bash
cd cpp
make cpu    # Compiles cpu_openmp_engine with -fopenmp
make cuda   # Compiles cuda_evac_engine with nvcc
```
