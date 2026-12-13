#pragma once

#include <cmath>
#include <cstdint>
#include <vector>

namespace cyber_evac {

struct CSRGraph {
    int32_t num_nodes = 0;
    int32_t num_edges = 0;
    int32_t num_regions = 4;

    // Compressed Sparse Row topology
    std::vector<int32_t> row_ptr;   // size: num_nodes + 1
    std::vector<int32_t> col_idx;   // size: num_edges
    std::vector<int32_t> edge_from; // size: num_edges
    std::vector<int32_t> region_id; // size: num_edges

    // Edge physical & dynamic attributes (SoA layout for coalesced GPU memory access)
    std::vector<float> base_distance;
    std::vector<float> capacity;
    std::vector<float> true_occupancy;
    std::vector<float> reported_occupancy;
    std::vector<float> true_hazard;
    std::vector<float> uncertainty;
    std::vector<uint8_t> is_confirmed_blocked;
    std::vector<uint8_t> is_reported_blocked;

    std::vector<int32_t> exit_nodes;
    std::vector<uint8_t> is_exit;
};

inline CSRGraph generateSyntheticCSRGraph(int32_t num_nodes = 1000, int32_t target_edges = 20000, uint32_t seed = 1337) {
    CSRGraph g;
    g.num_nodes = num_nodes;
    g.num_regions = 8;
    g.is_exit.assign(num_nodes, 0);

    int32_t side = static_cast<int32_t>(std::ceil(std::sqrt(static_cast<double>(num_nodes))));
    g.exit_nodes = {0, side - 1, num_nodes - side, num_nodes - 1, num_nodes / 2};
    for (int32_t ex : g.exit_nodes) {
        if (ex >= 0 && ex < num_nodes) g.is_exit[ex] = 1;
    }

    std::vector<std::vector<int32_t>> adj(num_nodes);
    std::vector<std::vector<float>> adj_dist(num_nodes);
    std::vector<std::vector<float>> adj_cap(num_nodes);

    uint32_t s = seed;
    auto next_rand = [&]() -> float {
        s = s * 1664525u + 1013904223u;
        return static_cast<float>(s & 0x00FFFFFFu) / static_cast<float>(0x01000000u);
    };

    auto add_edge = [&](int32_t u, int32_t v, float d, float cap) {
        adj[u].push_back(v);
        adj_dist[u].push_back(d);
        adj_cap[u].push_back(cap);
    };

    for (int32_t i = 0; i < num_nodes; ++i) {
        int32_t r = i / side;
        int32_t c = i % side;
        if (c + 1 < side && i + 1 < num_nodes) {
            add_edge(i, i + 1, 14.0f, 50.0f);
            add_edge(i + 1, i, 14.0f, 50.0f);
        }
        if (r + 1 < side && i + side < num_nodes) {
            add_edge(i, i + side, 14.0f, 50.0f);
            add_edge(i + side, i, 14.0f, 50.0f);
        }
    }

    int32_t edge_count = 0;
    for (const auto& list : adj) edge_count += static_cast<int32_t>(list.size());

    while (edge_count < target_edges) {
        int32_t u = static_cast<int32_t>(next_rand() * num_nodes) % num_nodes;
        int32_t hop = 1 + (static_cast<int32_t>(next_rand() * 24) % 24);
        int32_t v = (u + hop) % num_nodes;
        if (u == v) continue;
        add_edge(u, v, 8.0f + next_rand() * 35.0f, 30.0f + next_rand() * 60.0f);
        ++edge_count;
    }

    g.num_edges = edge_count;
    g.row_ptr.resize(num_nodes + 1);
    g.col_idx.resize(edge_count);
    g.edge_from.resize(edge_count);
    g.region_id.resize(edge_count);
    g.base_distance.resize(edge_count);
    g.capacity.resize(edge_count);
    g.true_occupancy.resize(edge_count);
    g.reported_occupancy.resize(edge_count);
    g.true_hazard.resize(edge_count);
    g.uncertainty.resize(edge_count);
    g.is_confirmed_blocked.resize(edge_count);
    g.is_reported_blocked.resize(edge_count);

    int32_t offset = 0;
    for (int32_t u = 0; u < num_nodes; ++u) {
        g.row_ptr[u] = offset;
        for (size_t k = 0; k < adj[u].size(); ++k) {
            g.col_idx[offset] = adj[u][k];
            g.edge_from[offset] = u;
            g.region_id[offset] = u % g.num_regions;
            g.base_distance[offset] = adj_dist[u][k];
            g.capacity[offset] = adj_cap[u][k];
            g.true_occupancy[offset] = static_cast<float>((offset * 13) % 40);
            g.reported_occupancy[offset] = g.true_occupancy[offset];
            g.true_hazard[offset] = (offset % 97 == 0) ? 1.0f : 0.0f;
            g.uncertainty[offset] = (offset % 29 == 0) ? 10.0f : 0.0f;
            g.is_confirmed_blocked[offset] = (offset % 97 == 0) ? 1 : 0;
            g.is_reported_blocked[offset] = g.is_confirmed_blocked[offset];
            ++offset;
        }
    }
    g.row_ptr[num_nodes] = offset;
    return g;
}

} // namespace cyber_evac
