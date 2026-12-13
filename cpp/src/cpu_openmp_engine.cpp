#include "../include/graph_csr.hpp"
#include "../include/hmac_sha256.hpp"
#include "../include/trust_engine.hpp"

#include <chrono>
#include <cmath>
#include <iomanip>
#include <iostream>
#include <queue>
#include <string>
#include <vector>

#ifdef _OPENMP
#include <omp.h>
#endif

using namespace cyber_evac;

namespace {

struct RouteResult {
    int32_t target_exit = -1;
    float cost = 1e9f;
};

RouteResult shortestExitDijkstra(const CSRGraph& g, const std::vector<float>& edge_costs, int32_t start) {
    if (g.is_exit[start]) return {start, 0.0f};

    std::vector<float> dist(g.num_nodes, 1e9f);
    std::vector<uint8_t> visited(g.num_nodes, 0);

    using NodeDist = std::pair<float, int32_t>;
    std::priority_queue<NodeDist, std::vector<NodeDist>, std::greater<NodeDist>> pq;

    dist[start] = 0.0f;
    pq.push({0.0f, start});

    while (!pq.empty()) {
        auto [d, u] = pq.top();
        pq.pop();
        if (visited[u]) continue;
        visited[u] = 1;
        if (g.is_exit[u]) {
            return {u, d};
        }

        int32_t e_begin = g.row_ptr[u];
        int32_t e_end = g.row_ptr[u + 1];
        for (int32_t eid = e_begin; eid < e_end; ++eid) {
            float w = edge_costs[eid];
            if (w >= 1e5f) continue; // Hard hazard constraint
            int32_t v = g.col_idx[eid];
            float nd = d + w;
            if (nd < dist[v]) {
                dist[v] = nd;
                pq.push({nd, v});
            }
        }
    }
    return {-1, 1e9f};
}

} // namespace

int main() {
    std::cout << "=== CyberSecure Parallel Disaster Evacuation (C++17 / OpenMP Engine) ===\n";

    // 1. Verify HMAC-SHA256 Emergency Route Update Integrity
    const std::string secret_key = "CYBERSECURE-EVAC-MASTER-HMAC-KEY-2026";
    const std::string legit_msg = "MSG-101|TICK=3|CORRIDOR=C7|ACTION=BLOCK|REASON=FIRE";
    const std::string valid_tag = hmac_sha256_hex(secret_key, legit_msg);
    const std::string forged_msg = "MSG-101|TICK=3|CORRIDOR=C7|ACTION=SAFE|REASON=OVERRIDE";

    bool legit_ok = constant_time_equal(valid_tag, hmac_sha256_hex(secret_key, legit_msg));
    bool tamper_ok = constant_time_equal(valid_tag, hmac_sha256_hex(secret_key, forged_msg));
    std::cout << "[Security] HMAC-SHA256 legit verify=" << (legit_ok ? "VERIFIED" : "FAIL")
              << ", tampered verify=" << (tamper_ok ? "FAIL" : "REJECTED") << "\n";

    // 2. Build CSR Graph (1,000 nodes, 20,000 edges) & 60,000 Virtual Sensors
    CSRGraph g = generateSyntheticCSRGraph(1000, 20000, 1337);
    SensorTripletSoA sensors = createSyntheticSensors(g);

    const int32_t num_queries = 10000;
    const int32_t num_scenarios = 5;
    std::vector<int32_t> query_starts(num_queries);
    for (int32_t i = 0; i < num_queries; ++i) {
        query_starts[i] = (i * 17) % g.num_nodes;
    }

    std::vector<float> edge_costs(g.num_edges, 0.0f);
    std::vector<float> scenario_costs(static_cast<size_t>(num_scenarios) * g.num_edges, 0.0f);
    std::vector<RouteResult> route_results(num_queries);

    const int thread_configs[] = {1, 2, 4, 8};
    double t1_ms = 0.0;

    std::cout << "\nGraph: " << g.num_nodes << " nodes, " << g.num_edges << " edges, "
              << (g.num_edges * 3) << " sensors, " << num_queries << " evacuee queries\n\n";
    std::cout << std::left << std::setw(12) << "Threads"
              << std::setw(16) << "Edge+Trust(ms)"
              << std::setw(16) << "Scenarios(ms)"
              << std::setw(16) << "Routing(ms)"
              << std::setw(14) << "Total(ms)"
              << std::setw(12) << "Speedup"
              << "Efficiency\n";

    for (int threads : thread_configs) {
#ifdef _OPENMP
        omp_set_num_threads(threads);
#endif
        auto t_start = std::chrono::high_resolution_clock::now();

        // Stage A: Region/Edge parallel sensor trust scoring & edge-cost calculation
        auto t_edge0 = std::chrono::high_resolution_clock::now();
        for (int iter = 0; iter < 50; ++iter) {
#ifdef _OPENMP
            #pragma omp parallel for schedule(static)
#endif
            for (int32_t eid = 0; eid < g.num_edges; ++eid) {
                evaluateEdgeSensorTrust(eid, sensors);
                float ratio = g.true_occupancy[eid] / std::max(1.0f, g.capacity[eid]);
                float g_cost = g.base_distance[eid] * 1.2f * ratio * ratio;
                float h_cost = g.is_confirmed_blocked[eid]
                    ? 1e6f
                    : (sensors.edge_trusted_smoke[eid] > 30.0f ? (sensors.edge_trusted_smoke[eid] - 20.0f) * 3.5f : 0.0f);
                edge_costs[eid] = g.base_distance[eid] + 1.25f * g_cost + 1.50f * h_cost + sensors.edge_uncertainty[eid];
            }
        }
        auto t_edge1 = std::chrono::high_resolution_clock::now();

        // Stage B: Parallel evacuation scenario evaluation
#ifdef _OPENMP
        #pragma omp parallel for collapse(2) schedule(static)
#endif
        for (int sc = 0; sc < num_scenarios; ++sc) {
            for (int32_t eid = 0; eid < g.num_edges; ++eid) {
                float mult = (sc == 3) ? 1.65f : 1.0f;
                float extra = (sc == 1 && eid % 7 == 0) ? 1e6f : ((sc == 2 && eid % 11 == 0) ? 1e6f : 0.0f);
                float ratio = (g.true_occupancy[eid] * mult) / std::max(1.0f, g.capacity[eid]);
                scenario_costs[static_cast<size_t>(sc) * g.num_edges + eid] =
                    g.base_distance[eid] * (1.0f + 1.2f * ratio * ratio) + g.true_hazard[eid] * 50.0f + extra;
            }
        }
        auto t_sc1 = std::chrono::high_resolution_clock::now();

        // Stage C: Parallel evacuee routing queries
#ifdef _OPENMP
        #pragma omp parallel for schedule(dynamic, 64)
#endif
        for (int32_t q = 0; q < num_queries; ++q) {
            route_results[q] = shortestExitDijkstra(g, edge_costs, query_starts[q]);
        }
        auto t_end = std::chrono::high_resolution_clock::now();

        double edge_ms = std::chrono::duration<double, std::milli>(t_edge1 - t_edge0).count();
        double sc_ms = std::chrono::duration<double, std::milli>(t_sc1 - t_edge1).count();
        double route_ms = std::chrono::duration<double, std::milli>(t_end - t_sc1).count();
        double total_ms = std::chrono::duration<double, std::milli>(t_end - t_start).count();

        if (threads == 1) t1_ms = total_ms;
        double speedup = t1_ms / total_ms;
        double eff = (speedup / threads) * 100.0;

        std::cout << std::left << std::setw(12) << threads
                  << std::setw(16) << std::fixed << std::setprecision(2) << edge_ms
                  << std::setw(16) << sc_ms
                  << std::setw(16) << route_ms
                  << std::setw(14) << total_ms
                  << std::setw(12) << (std::to_string(speedup).substr(0, 4) + "x")
                  << std::setprecision(1) << eff << "%\n";
    }

    return 0;
}
