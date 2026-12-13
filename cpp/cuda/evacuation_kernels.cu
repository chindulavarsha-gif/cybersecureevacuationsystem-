#include "../include/graph_csr.hpp"
#include "../include/trust_engine.hpp"

#include <cuda_runtime.h>
#include <cstdio>
#include <cstdlib>
#include <iomanip>
#include <iostream>
#include <vector>

#define CUDA_CHECK(call)                                                                          \
    do {                                                                                          \
        cudaError_t err = (call);                                                                 \
        if (err != cudaSuccess) {                                                                 \
            std::fprintf(stderr, "CUDA error at %s:%d: %s\n", __FILE__, __LINE__,                 \
                         cudaGetErrorString(err));                                                \
            std::exit(EXIT_FAILURE);                                                              \
        }                                                                                         \
    } while (0)

namespace {

// ============================================================================
// GPU Task 1: Parallel Sensor Trust Scoring & Weighted Edge-Cost Computation
// One CUDA thread per graph edge (scales to 20,000+ edges simultaneously).
// C(e) = D(e) + alpha * G(e) + beta * H(e) + gamma * U(e)
// ============================================================================
__global__ void computeEdgeCostsKernel(
    int32_t num_edges,
    const float* __restrict__ base_dist,
    const float* __restrict__ capacity,
    const float* __restrict__ occupancy,
    const float* __restrict__ hazard,
    const uint8_t* __restrict__ confirmed_blocked,
    const float* __restrict__ sensor_smoke, // 3 sensors per edge
    const float* __restrict__ sensor_prev,
    const float* __restrict__ sensor_hist,
    const float* __restrict__ sensor_temp,
    float* __restrict__ out_trust,
    float* __restrict__ out_edge_costs,
    float alpha,
    float beta,
    float gamma
) {
    int32_t eid = blockIdx.x * blockDim.x + threadIdx.x;
    if (eid >= num_edges) return;

    int32_t base = eid * 3;
    float r0 = sensor_smoke[base + 0];
    float r1 = sensor_smoke[base + 1];
    float r2 = sensor_smoke[base + 2];

    float med = r0;
    if ((r0 <= r1 && r1 <= r2) || (r2 <= r1 && r1 <= r0)) med = r1;
    else if ((r0 <= r2 && r2 <= r1) || (r1 <= r2 && r2 <= r0)) med = r2;

    float weighted_smoke = 0.0f;
    float weight_sum = 0.0f;
    int compromised = 0;

    #pragma unroll
    for (int k = 0; k < 3; ++k) {
        int32_t idx = base + k;
        float r = sensor_smoke[idx];
        float prev = sensor_prev[idx];
        float h = sensor_hist[idx];
        float temp = sensor_temp[idx];

        float c = expf(-fabsf(r - med) / 18.0f);
        float delta = fabsf(r - prev);
        float p_jump = (delta > 45.0f) ? expf(-(delta - 45.0f) / 25.0f) : 1.0f;
        float p_temp = (r > 55.0f && temp < 28.0f) ? 0.25f : 1.0f;
        float p = fmaxf(0.05f, fminf(1.0f, p_jump * p_temp));

        float trust = 0.45f * c + 0.25f * h + 0.30f * p;
        out_trust[idx] = trust;
        if (trust < 0.52f) compromised++;

        float w = trust * trust + 0.01f;
        weighted_smoke += r * w;
        weight_sum += w;
    }

    if (confirmed_blocked[eid]) {
        out_edge_costs[eid] = 1e9f; // Hard safety constraint
        return;
    }

    float trusted_smoke = weighted_smoke / weight_sum;
    float ratio = occupancy[eid] / fmaxf(1.0f, capacity[eid]);
    float g_cost = base_dist[eid] * 1.2f * ratio * ratio;
    float h_cost = (hazard[eid] >= 0.95f)
        ? 1e6f
        : (trusted_smoke > 30.0f ? (trusted_smoke - 20.0f) * 3.5f : 0.0f);
    float u_cost = (compromised > 0) ? 6.0f : 0.0f;

    out_edge_costs[eid] = base_dist[eid] + alpha * g_cost + beta * h_cost + gamma * u_cost;
}

// ============================================================================
// GPU Task 2: Parallel Evacuation Scenario Evaluation
// 2D Grid: blockIdx.y = scenario index, thread x = edge index
// Evaluates Exit 1 blocked, Exit 2 blocked, congestion spike, manipulation, etc.
// ============================================================================
__global__ void evaluateScenariosKernel(
    int32_t num_edges,
    int32_t num_scenarios,
    const float* __restrict__ base_dist,
    const float* __restrict__ capacity,
    const float* __restrict__ occupancy,
    const float* __restrict__ hazard,
    float* __restrict__ out_scenario_costs
) {
    int32_t sc = blockIdx.y;
    int32_t eid = blockIdx.x * blockDim.x + threadIdx.x;
    if (sc >= num_scenarios || eid >= num_edges) return;

    float mult = 1.0f;
    float extra_hazard = 0.0f;
    if (sc == 1 && (eid % 7 == 0)) extra_hazard = 1e6f;       // Scenario 1: Exit 1 wing blocked
    else if (sc == 2 && (eid % 11 == 0)) extra_hazard = 1e6f; // Scenario 2: Exit 2 wing blocked
    else if (sc == 3) mult = 1.65f;                           // Scenario 3: Corridor congestion surge
    else if (sc == 4) extra_hazard = 35.0f;                   // Scenario 4: Sensor uncertainty spike

    float ratio = (occupancy[eid] * mult) / fmaxf(1.0f, capacity[eid]);
    float cost = base_dist[eid] * (1.0f + 1.2f * ratio * ratio) + hazard[eid] * 50.0f + extra_hazard;
    out_scenario_costs[static_cast<size_t>(sc) * num_edges + eid] = cost;
}

// ============================================================================
// GPU Task 3: Parallel Congestion & Queue Buildup Analysis
// Computes crowd density, queue buildup, and BPR capacity penalties per corridor.
// ============================================================================
__global__ void analyzeCongestionKernel(
    int32_t num_edges,
    const float* __restrict__ occupancy,
    const float* __restrict__ capacity,
    const float* __restrict__ base_dist,
    float* __restrict__ out_density,
    float* __restrict__ out_queue_buildup,
    float* __restrict__ out_congestion_penalty
) {
    int32_t eid = blockIdx.x * blockDim.x + threadIdx.x;
    if (eid >= num_edges) return;

    float cap = fmaxf(1.0f, capacity[eid]);
    float occ = occupancy[eid];
    float density = occ / cap;
    float queue = fmaxf(0.0f, occ - cap * 0.8f);
    float penalty = base_dist[eid] * 1.2f * density * density + queue * 1.5f;

    out_density[eid] = density;
    out_queue_buildup[eid] = queue;
    out_congestion_penalty[eid] = penalty;
}

// ============================================================================
// GPU Task 4: Parallel Candidate-Route Scoring
// Evaluates candidate routes simultaneously while enforcing hard safety constraints.
// ============================================================================
__global__ void scoreCandidateRoutesKernel(
    int32_t num_routes,
    int32_t route_stride,
    const int32_t* __restrict__ route_edges, // flattened [num_routes * route_stride], -1 padded
    const float* __restrict__ edge_costs,
    const uint8_t* __restrict__ confirmed_blocked,
    float* __restrict__ out_route_scores,
    uint8_t* __restrict__ out_route_safe
) {
    int32_t rid = blockIdx.x * blockDim.x + threadIdx.x;
    if (rid >= num_routes) return;

    float total = 0.0f;
    uint8_t safe = 1;
    int32_t base = rid * route_stride;

    for (int32_t step = 0; step < route_stride; ++step) {
        int32_t eid = route_edges[base + step];
        if (eid < 0) break;
        if (confirmed_blocked[eid] || edge_costs[eid] >= 1e8f) {
            safe = 0;
            total = 1e9f;
            break;
        }
        total += edge_costs[eid];
    }

    out_route_scores[rid] = total;
    out_route_safe[rid] = safe;
}

} // namespace

int main() {
    using namespace cyber_evac;

    int device_count = 0;
    if (cudaGetDeviceCount(&device_count) != cudaSuccess || device_count == 0) {
        std::cerr << "No CUDA-capable GPU detected on host.\n";
        return 1;
    }

    cudaDeviceProp prop{};
    CUDA_CHECK(cudaGetDeviceProperties(&prop, 0));
    std::cout << "=== CyberSecure Parallel Disaster Evacuation (CUDA C++ GPU Engine) ===\n";
    std::cout << "GPU Device: " << prop.name << " (SMs=" << prop.multiProcessorCount << ")\n";

    CSRGraph g = generateSyntheticCSRGraph(1000, 20000, 1337);
    SensorTripletSoA sensors = createSyntheticSensors(g);

    const int32_t E = g.num_edges;
    const int32_t S = 5;
    const int32_t num_routes = 8192;
    const int32_t route_stride = 16;

    std::vector<int32_t> h_route_edges(static_cast<size_t>(num_routes) * route_stride, -1);
    for (int32_t r = 0; r < num_routes; ++r) {
        for (int32_t k = 0; k < 10; ++k) {
            h_route_edges[static_cast<size_t>(r) * route_stride + k] = (r * 7 + k * 13) % E;
        }
    }

    // Device allocations
    float *d_dist, *d_cap, *d_occ, *d_haz, *d_smoke, *d_prev, *d_hist, *d_temp;
    float *d_trust, *d_costs, *d_sc_costs, *d_density, *d_queue, *d_cong_pen, *d_route_scores;
    uint8_t *d_blocked, *d_route_safe;
    int32_t *d_route_edges;

    CUDA_CHECK(cudaMalloc(&d_dist, E * sizeof(float)));
    CUDA_CHECK(cudaMalloc(&d_cap, E * sizeof(float)));
    CUDA_CHECK(cudaMalloc(&d_occ, E * sizeof(float)));
    CUDA_CHECK(cudaMalloc(&d_haz, E * sizeof(float)));
    CUDA_CHECK(cudaMalloc(&d_blocked, E * sizeof(uint8_t)));
    CUDA_CHECK(cudaMalloc(&d_smoke, E * 3 * sizeof(float)));
    CUDA_CHECK(cudaMalloc(&d_prev, E * 3 * sizeof(float)));
    CUDA_CHECK(cudaMalloc(&d_hist, E * 3 * sizeof(float)));
    CUDA_CHECK(cudaMalloc(&d_temp, E * 3 * sizeof(float)));
    CUDA_CHECK(cudaMalloc(&d_trust, E * 3 * sizeof(float)));
    CUDA_CHECK(cudaMalloc(&d_costs, E * sizeof(float)));
    CUDA_CHECK(cudaMalloc(&d_sc_costs, static_cast<size_t>(S) * E * sizeof(float)));
    CUDA_CHECK(cudaMalloc(&d_density, E * sizeof(float)));
    CUDA_CHECK(cudaMalloc(&d_queue, E * sizeof(float)));
    CUDA_CHECK(cudaMalloc(&d_cong_pen, E * sizeof(float)));
    CUDA_CHECK(cudaMalloc(&d_route_edges, h_route_edges.size() * sizeof(int32_t)));
    CUDA_CHECK(cudaMalloc(&d_route_scores, num_routes * sizeof(float)));
    CUDA_CHECK(cudaMalloc(&d_route_safe, num_routes * sizeof(uint8_t)));

    cudaEvent_t ev_start, ev_h2d, ev_k_end, ev_d2h;
    CUDA_CHECK(cudaEventCreate(&ev_start));
    CUDA_CHECK(cudaEventCreate(&ev_h2d));
    CUDA_CHECK(cudaEventCreate(&ev_k_end));
    CUDA_CHECK(cudaEventCreate(&ev_d2h));

    CUDA_CHECK(cudaEventRecord(ev_start));
    CUDA_CHECK(cudaMemcpy(d_dist, g.base_distance.data(), E * sizeof(float), cudaMemcpyHostToDevice));
    CUDA_CHECK(cudaMemcpy(d_cap, g.capacity.data(), E * sizeof(float), cudaMemcpyHostToDevice));
    CUDA_CHECK(cudaMemcpy(d_occ, g.true_occupancy.data(), E * sizeof(float), cudaMemcpyHostToDevice));
    CUDA_CHECK(cudaMemcpy(d_haz, g.true_hazard.data(), E * sizeof(float), cudaMemcpyHostToDevice));
    CUDA_CHECK(cudaMemcpy(d_blocked, g.is_confirmed_blocked.data(), E * sizeof(uint8_t), cudaMemcpyHostToDevice));
    CUDA_CHECK(cudaMemcpy(d_smoke, sensors.reported_smoke.data(), E * 3 * sizeof(float), cudaMemcpyHostToDevice));
    CUDA_CHECK(cudaMemcpy(d_prev, sensors.prev_smoke.data(), E * 3 * sizeof(float), cudaMemcpyHostToDevice));
    CUDA_CHECK(cudaMemcpy(d_hist, sensors.history_score.data(), E * 3 * sizeof(float), cudaMemcpyHostToDevice));
    CUDA_CHECK(cudaMemcpy(d_temp, sensors.reported_temp.data(), E * 3 * sizeof(float), cudaMemcpyHostToDevice));
    CUDA_CHECK(cudaMemcpy(d_route_edges, h_route_edges.data(), h_route_edges.size() * sizeof(int32_t), cudaMemcpyHostToDevice));
    CUDA_CHECK(cudaEventRecord(ev_h2d));

    const int block = 256;
    const int grid_e = (E + block - 1) / block;
    const dim3 grid_sc(grid_e, S);
    const int grid_r = (num_routes + block - 1) / block;

    for (int iter = 0; iter < 50; ++iter) {
        computeEdgeCostsKernel<<<grid_e, block>>>(
            E, d_dist, d_cap, d_occ, d_haz, d_blocked,
            d_smoke, d_prev, d_hist, d_temp, d_trust, d_costs,
            1.25f, 1.50f, 1.00f
        );
    }
    evaluateScenariosKernel<<<grid_sc, block>>>(E, S, d_dist, d_cap, d_occ, d_haz, d_sc_costs);
    analyzeCongestionKernel<<<grid_e, block>>>(E, d_occ, d_cap, d_dist, d_density, d_queue, d_cong_pen);
    scoreCandidateRoutesKernel<<<grid_r, block>>>(num_routes, route_stride, d_route_edges, d_costs, d_blocked, d_route_scores, d_route_safe);
    CUDA_CHECK(cudaGetLastError());
    CUDA_CHECK(cudaEventRecord(ev_k_end));

    std::vector<float> h_costs(E);
    std::vector<float> h_route_scores(num_routes);
    CUDA_CHECK(cudaMemcpy(h_costs.data(), d_costs, E * sizeof(float), cudaMemcpyDeviceToHost));
    CUDA_CHECK(cudaMemcpy(h_route_scores.data(), d_route_scores, num_routes * sizeof(float), cudaMemcpyDeviceToHost));
    CUDA_CHECK(cudaEventRecord(ev_d2h));
    CUDA_CHECK(cudaEventSynchronize(ev_d2h));

    float h2d_ms = 0, kernel_ms = 0, d2h_ms = 0;
    CUDA_CHECK(cudaEventElapsedTime(&h2d_ms, ev_start, ev_h2d));
    CUDA_CHECK(cudaEventElapsedTime(&kernel_ms, ev_h2d, ev_k_end));
    CUDA_CHECK(cudaEventElapsedTime(&d2h_ms, ev_k_end, ev_d2h));

    std::cout << std::fixed << std::setprecision(3)
              << "Edges=" << E << ", Scenarios=" << S << ", CandidateRoutes=" << num_routes << "\n"
              << "H2D Transfer: " << h2d_ms << " ms\n"
              << "GPU Kernels : " << kernel_ms << " ms\n"
              << "D2H Transfer: " << d2h_ms << " ms\n"
              << "Total CUDA  : " << (h2d_ms + kernel_ms + d2h_ms) << " ms\n";

    cudaFree(d_dist); cudaFree(d_cap); cudaFree(d_occ); cudaFree(d_haz);
    cudaFree(d_blocked); cudaFree(d_smoke); cudaFree(d_prev); cudaFree(d_hist);
    cudaFree(d_temp); cudaFree(d_trust); cudaFree(d_costs); cudaFree(d_sc_costs);
    cudaFree(d_density); cudaFree(d_queue); cudaFree(d_cong_pen);
    cudaFree(d_route_edges); cudaFree(d_route_scores); cudaFree(d_route_safe);
    return 0;
}
