#pragma once

#include "graph_csr.hpp"
#include <algorithm>
#include <cmath>
#include <cstdint>
#include <vector>

namespace cyber_evac {

struct SensorTripletSoA {
    int32_t num_edges = 0;
    // 3 sensors per edge: index = eid * 3 + k
    std::vector<float> reported_smoke;
    std::vector<float> prev_smoke;
    std::vector<float> history_score;
    std::vector<float> reported_temp;
    std::vector<float> trust_score;
    std::vector<float> edge_trusted_smoke;
    std::vector<float> edge_uncertainty;
    std::vector<uint8_t> sensor_compromised;
};

inline SensorTripletSoA createSyntheticSensors(const CSRGraph& g) {
    SensorTripletSoA s;
    s.num_edges = g.num_edges;
    int32_t total = g.num_edges * 3;
    s.reported_smoke.resize(total);
    s.prev_smoke.resize(total);
    s.history_score.assign(total, 0.94f);
    s.reported_temp.resize(total);
    s.trust_score.assign(total, 0.94f);
    s.edge_trusted_smoke.resize(g.num_edges);
    s.edge_uncertainty.assign(g.num_edges, 0.0f);
    s.sensor_compromised.assign(total, 0);

    for (int32_t eid = 0; eid < g.num_edges; ++eid) {
        float base = (g.true_hazard[eid] >= 0.9f) ? 75.0f : 12.5f;
        for (int32_t k = 0; k < 3; ++k) {
            int32_t idx = eid * 3 + k;
            s.prev_smoke[idx] = base;
            // Simulate Attack A outlier on 5% of edges
            s.reported_smoke[idx] = (eid % 19 == 0 && k == 1 && g.true_hazard[eid] < 0.5f) ? 95.0f : base + k * 0.5f;
            s.reported_temp[idx] = (g.true_hazard[eid] >= 0.9f) ? 115.0f : 23.4f;
        }
    }
    return s;
}

inline void evaluateEdgeSensorTrust(
    int32_t eid,
    SensorTripletSoA& sensors,
    float w1 = 0.45f,
    float w2 = 0.25f,
    float w3 = 0.30f
) {
    int32_t base = eid * 3;
    float r0 = sensors.reported_smoke[base + 0];
    float r1 = sensors.reported_smoke[base + 1];
    float r2 = sensors.reported_smoke[base + 2];

    // Median of 3 siblings
    float med = r0;
    if ((r0 <= r1 && r1 <= r2) || (r2 <= r1 && r1 <= r0)) med = r1;
    else if ((r0 <= r2 && r2 <= r1) || (r1 <= r2 && r2 <= r0)) med = r2;

    float weighted_sum = 0.0f;
    float weight_sum = 0.0f;
    int compromised_count = 0;

    for (int32_t k = 0; k < 3; ++k) {
        int32_t idx = base + k;
        float r = sensors.reported_smoke[idx];
        float prev = sensors.prev_smoke[idx];
        float h = sensors.history_score[idx];
        float temp = sensors.reported_temp[idx];

        float c = std::exp(-std::fabs(r - med) / 18.0f);
        float delta = std::fabs(r - prev);
        float p_jump = (delta > 45.0f) ? std::exp(-(delta - 45.0f) / 25.0f) : 1.0f;
        float p_temp = (r > 55.0f && temp < 28.0f) ? 0.25f : 1.0f;
        float p = std::max(0.05f, std::min(1.0f, p_jump * p_temp));

        float t = w1 * c + w2 * h + w3 * p;
        sensors.trust_score[idx] = t;
        if (t < 0.52f) {
            sensors.sensor_compromised[idx] = 1;
            compromised_count++;
        } else {
            sensors.sensor_compromised[idx] = 0;
        }

        float w = t * t + 0.01f;
        weighted_sum += r * w;
        weight_sum += w;
    }

    sensors.edge_trusted_smoke[eid] = weighted_sum / weight_sum;
    sensors.edge_uncertainty[eid] = (compromised_count > 0) ? 6.0f : 0.0f;
}

} // namespace cyber_evac
