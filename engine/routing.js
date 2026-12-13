/**
 * Dynamic Parallel Edge-Cost Computation, Dijkstra/A* Routing,
 * and Resilient Multi-Exit Allocation Engine.
 *
 * Supports two comparative modes:
 *  - 'cybersecure': Uses HMAC-authenticated updates, trust-weighted hazard assessment,
 *                   uncertainty penalties, and cross-validated exit congestion.
 *  - 'conventional': Blindly trusts raw sensor readings, blockage flags,
 *                    reported occupancy, and unverified route-update messages.
 */

class MinHeap {
  constructor() {
    this.heap = [];
  }
  push(node, dist) {
    this.heap.push({ node, dist });
    let i = this.heap.length - 1;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (this.heap[p].dist <= this.heap[i].dist) break;
      const tmp = this.heap[p];
      this.heap[p] = this.heap[i];
      this.heap[i] = tmp;
      i = p;
    }
  }
  pop() {
    const top = this.heap[0];
    const last = this.heap.pop();
    if (this.heap.length > 0) {
      this.heap[0] = last;
      let i = 0;
      const n = this.heap.length;
      while (true) {
        let smallest = i;
        const l = 2 * i + 1;
        const r = 2 * i + 2;
        if (l < n && this.heap[l].dist < this.heap[smallest].dist) smallest = l;
        if (r < n && this.heap[r].dist < this.heap[smallest].dist) smallest = r;
        if (smallest === i) break;
        const tmp = this.heap[i];
        this.heap[i] = this.heap[smallest];
        this.heap[smallest] = tmp;
        i = smallest;
      }
    }
    return top;
  }
  get size() {
    return this.heap.length;
  }
}

/**
 * Computes edge traversal costs across the entire CSR graph.
 * C(r) = D(r) + alpha * G(r) + beta * H(r) + gamma * U(r)
 */
function computeEdgeCosts(graph, sensorMgr, mode = 'cybersecure', unverifiedBlocks = new Set(), params = {}) {
  const alpha = params.alpha ?? 1.25;
  const beta = params.beta ?? 1.50;
  const gamma = params.gamma ?? 1.00;

  const E = graph.edges.length;
  const costs = new Float64Array(E);

  for (let eid = 0; eid < E; eid++) {
    const e = graph.edges[eid];
    const assess = sensorMgr.edgeAssessments.get(eid);

    if (mode === 'conventional') {
      // Conventional engine blindly trusts raw blockage flags, unverified messages, raw max smoke, and raw occupancy
      const baseName = e.corridorName.replace(/_REV$/, '');
      const rawBlocked = assess.reportedBlocked ||
        unverifiedBlocks.has(e.corridorName) ||
        unverifiedBlocks.has(baseName) ||
        assess.rawMaxSmoke >= 70;
      if (rawBlocked) {
        costs[eid] = 1e9;
        continue;
      }
      const rawSmokePenalty = assess.rawMaxSmoke >= 35 ? (assess.rawMaxSmoke - 25) * 4.5 : 0;
      const ratio = assess.reportedOccupancy / Math.max(1, e.capacity);
      const rawCongestion = e.distance * 1.4 * Math.pow(ratio, 2);
      costs[eid] = e.distance + rawCongestion + rawSmokePenalty;
    } else {
      // CyberSecure engine: confirmed hazards are hard constraints, uncertain states incur U(r),
      // and congestion uses cross-validated trustedOccupancy.
      if (assess.confirmedBlocked) {
        costs[eid] = 1e9;
        continue;
      }
      const ratio = assess.trustedOccupancy / Math.max(1, e.capacity);
      const congestionCost = e.distance * 1.2 * Math.pow(ratio, 2);
      const hazardCost = assess.hazardRisk;
      const uncertaintyPenalty = assess.uncertainty;

      costs[eid] = e.distance + alpha * congestionCost + beta * hazardCost + gamma * uncertaintyPenalty;
    }
  }

  return costs;
}

/**
 * Computes shortest paths from every node to the best exit (reverse multi-source Dijkstra
 * or per-exit reverse Dijkstra for candidate-route exit allocation).
 */
function computeExitDistanceFields(graph, edgeCosts, sensorMgr, mode = 'cybersecure') {
  const V = graph.nodes.length;
  // Build reverse adjacency list once on graph if not cached
  if (!graph._revAdj) {
    graph._revAdj = Array.from({ length: V }, () => []);
    for (let eid = 0; eid < graph.edges.length; eid++) {
      const e = graph.edges[eid];
      graph._revAdj[e.to].push(eid);
    }
  }

  const exitFields = new Map();
  for (const exitId of graph.exitIds) {
    const dist = new Float64Array(V).fill(1e9);
    const nextHop = new Int32Array(V).fill(-1);
    const nextEdge = new Int32Array(V).fill(-1);
    const visited = new Uint8Array(V);

    const heap = new MinHeap();
    dist[exitId] = 0;
    heap.push(exitId, 0);

    while (heap.size > 0) {
      const { node: v, dist: d } = heap.pop();
      if (visited[v]) continue;
      visited[v] = 1;

      const revList = graph._revAdj[v];
      for (let i = 0; i < revList.length; i++) {
        const eid = revList[i];
        const e = graph.edges[eid];
        const u = e.from;
        const w = edgeCosts[eid];
        if (w >= 1e8) continue; // Hard constraint: impassable
        const nd = d + w;
        if (nd < dist[u]) {
          dist[u] = nd;
          nextHop[u] = v;
          nextEdge[u] = eid;
          heap.push(u, nd);
        }
      }
    }

    const ea = sensorMgr.exitAssessments.get(exitId);
    const exitOcc = mode === 'conventional' ? ea.reportedOccupancy : ea.trustedOccupancy;
    const exitCap = Math.max(1, ea.capacity);
    const exitPenalty = mode === 'conventional'
      ? 220 * Math.pow(exitOcc / exitCap, 1.8)
      : 160 * Math.pow(exitOcc / exitCap, 1.8);

    exitFields.set(exitId, {
      exitId,
      dist,
      nextHop,
      nextEdge,
      exitPenalty
    });
  }

  return exitFields;
}

/**
 * Selects the optimal safe route & exit for an evacuee at node `u`
 * by scoring candidate routes across all exits in parallel-ready fashion.
 */
function selectBestRouteForNode(graph, u, exitFields, edgeCosts) {
  if (graph.nodes[u]?.isExit) {
    return { targetExit: u, totalScore: 0, nextNode: u, nextEdge: -1, path: [u] };
  }

  let best = null;
  for (const field of exitFields.values()) {
    const pathCost = field.dist[u];
    if (pathCost >= 1e8) continue;
    const totalScore = pathCost + field.exitPenalty;
    if (!best || totalScore < best.totalScore) {
      best = {
        targetExit: field.exitId,
        totalScore,
        pathCost,
        nextNode: field.nextHop[u],
        nextEdge: field.nextEdge[u],
        field
      };
    }
  }

  if (!best) {
    return { targetExit: -1, totalScore: 1e9, nextNode: -1, nextEdge: -1, path: [u] };
  }

  // Reconstruct full path for visualization / validation
  const path = [u];
  let curr = u;
  let guard = 0;
  while (curr !== best.targetExit && guard < 120) {
    const nxt = best.field.nextHop[curr];
    if (nxt < 0 || nxt === curr) break;
    path.push(nxt);
    curr = nxt;
    guard++;
  }

  return {
    targetExit: best.targetExit,
    totalScore: best.totalScore,
    nextNode: best.nextNode,
    nextEdge: best.nextEdge,
    path
  };
}

/**
 * Reconstructs a single-source A* path from `start` to `goal` using Euclidean heuristic.
 * Provided for direct single-agent A* benchmarking and verification.
 */
function aStarSearch(graph, start, goal, edgeCosts) {
  const V = graph.nodes.length;
  const gScore = new Float64Array(V).fill(1e9);
  const parent = new Int32Array(V).fill(-1);
  const closed = new Uint8Array(V);
  const goalNode = graph.nodes[goal];

  const heap = new MinHeap();
  gScore[start] = 0;
  const h0 = Math.hypot(graph.nodes[start].x - goalNode.x, graph.nodes[start].y - goalNode.y) * 0.2;
  heap.push(start, h0);

  let expanded = 0;
  while (heap.size > 0) {
    const { node: u } = heap.pop();
    if (u === goal) break;
    if (closed[u]) continue;
    closed[u] = 1;
    expanded++;

    const edges = graph.adj[u] || [];
    for (let i = 0; i < edges.length; i++) {
      const eid = edges[i];
      const e = graph.edges[eid];
      const w = edgeCosts[eid];
      if (w >= 1e8) continue;
      const ng = gScore[u] + w;
      if (ng < gScore[e.to]) {
        gScore[e.to] = ng;
        parent[e.to] = u;
        const h = Math.hypot(graph.nodes[e.to].x - goalNode.x, graph.nodes[e.to].y - goalNode.y) * 0.2;
        heap.push(e.to, ng + h);
      }
    }
  }

  if (gScore[goal] >= 1e8) return { found: false, cost: 1e9, path: [], expanded };
  const path = [];
  let cur = goal;
  while (cur !== -1) {
    path.push(cur);
    cur = parent[cur];
  }
  path.reverse();
  return { found: true, cost: gScore[goal], path, expanded };
}

module.exports = {
  MinHeap,
  computeEdgeCosts,
  computeExitDistanceFields,
  selectBestRouteForNode,
  aStarSearch
};
