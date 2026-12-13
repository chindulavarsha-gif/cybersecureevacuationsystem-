/**
 * Graph & CSR (Compressed Sparse Row) representation for the CyberSecure Evacuation System.
 * Supports both an interactive multi-wing Smart Campus / Transit Complex graph
 * and a scalable synthetic benchmark graph (up to 1,000+ nodes, 20,000+ edges).
 */

const NODE_TYPES = {
  ROOM: 'room',
  CORRIDOR: 'corridor',
  JUNCTION: 'junction',
  STAIR: 'stair',
  EXIT: 'exit'
};

class EvacuationGraph {
  constructor() {
    this.nodes = [];
    this.edges = [];
    this.adj = []; // adj[u] = array of edge indices
    this.exitIds = [];
    this.regionCount = 4;
    this.csr = null;
  }

  addNode({ id, label, type, x, y, region = 0, capacity = 100, floor = 1 }) {
    const nodeId = id !== undefined ? id : this.nodes.length;
    const node = {
      id: nodeId,
      label: label || `N${nodeId}`,
      type: type || NODE_TYPES.CORRIDOR,
      x,
      y,
      region,
      capacity,
      floor,
      isExit: type === NODE_TYPES.EXIT
    };
    this.nodes[nodeId] = node;
    if (!this.adj[nodeId]) this.adj[nodeId] = [];
    if (node.isExit) this.exitIds.push(nodeId);
    return nodeId;
  }

  addDirectedEdge({ from, to, distance, capacity = 40, corridorName = '', region = 0 }) {
    const edgeId = this.edges.length;
    const dx = this.nodes[to].x - this.nodes[from].x;
    const dy = this.nodes[to].y - this.nodes[from].y;
    const dist = distance !== undefined ? distance : Math.max(4, Math.hypot(dx, dy) * 0.2);

    const edge = {
      id: edgeId,
      from,
      to,
      distance: dist,
      capacity,
      corridorName: corridorName || `E${from}_${to}`,
      region,
      // Dynamic physical ground-truth state
      trueSmoke: 8 + Math.random() * 6,
      trueTemp: 23 + Math.random() * 2,
      trueFlood: 0,
      trueBlocked: false,
      trueHazardLevel: 0, // 0 = safe, 0..1 = smoke/hazard, 1 = impassable fire/flood
      trueOccupancy: 0
    };
    this.edges.push(edge);
    this.adj[from].push(edgeId);
    return edgeId;
  }

  addBidirectionalEdge(opts) {
    const e1 = this.addDirectedEdge(opts);
    const e2 = this.addDirectedEdge({
      ...opts,
      from: opts.to,
      to: opts.from,
      corridorName: opts.corridorName ? `${opts.corridorName}_REV` : ''
    });
    return [e1, e2];
  }

  /**
   * Builds Compressed Sparse Row (CSR) typed arrays for cache-friendly
   * multi-threaded CPU and GPU-style parallel edge processing.
   */
  buildCSR() {
    const V = this.nodes.length;
    const E = this.edges.length;

    const rowPtr = new Int32Array(V + 1);
    const colIdx = new Int32Array(E);
    const edgeIds = new Int32Array(E);
    const edgeFrom = new Int32Array(E);
    const edgeTo = new Int32Array(E);
    const baseDist = new Float32Array(E);
    const capacity = new Float32Array(E);
    const region = new Int32Array(E);

    // Count outgoing edges per vertex
    let offset = 0;
    for (let u = 0; u < V; u++) {
      rowPtr[u] = offset;
      const list = this.adj[u] || [];
      for (let i = 0; i < list.length; i++) {
        const eid = list[i];
        const e = this.edges[eid];
        colIdx[offset] = e.to;
        edgeIds[offset] = eid;
        edgeFrom[eid] = e.from;
        edgeTo[eid] = e.to;
        baseDist[eid] = e.distance;
        capacity[eid] = e.capacity;
        region[eid] = e.region;
        offset++;
      }
    }
    rowPtr[V] = offset;

    this.csr = {
      V,
      E,
      rowPtr,
      colIdx,
      edgeIds,
      edgeFrom,
      edgeTo,
      baseDist,
      capacity,
      region
    };
    return this.csr;
  }

  clonePhysicalTopology() {
    const g = new EvacuationGraph();
    g.regionCount = this.regionCount;
    for (const n of this.nodes) {
      g.addNode({ ...n });
    }
    for (const e of this.edges) {
      g.edges.push({ ...e });
      g.adj[e.from].push(e.id);
    }
    g.buildCSR();
    return g;
  }
}

/**
 * Creates a realistic multi-wing Smart Campus / Transit Station layout (~120 nodes, ~320+ directed edges)
 * arranged on a 1000x640 canvas with 4 regions and 4 emergency exits.
 */
function createCampusEvacuationGraph(seed = 42) {
  const g = new EvacuationGraph();
  g.regionCount = 4;

  // Deterministic pseudo-random helper
  let s = seed;
  const rand = () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };

  // Grid-based architectural floorplan with rooms, corridors, junctions, stairs, exits
  // Columns: 0..11 (x from 80 to 920), Rows: 0..7 (y from 75 to 565)
  const cols = 12;
  const rows = 8;
  const grid = Array.from({ length: rows }, () => Array(cols).fill(-1));

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const x = 90 + c * 74;
      const y = 80 + r * 68;
      const region = (r < 4 ? 0 : 2) + (c < 6 ? 0 : 1);

      let type = NODE_TYPES.CORRIDOR;
      let label = `C-${r}${c}`;
      let cap = 48;

      if ((r === 0 || r === rows - 1) && (c === 1 || c === 4 || c === 7 || c === 10)) {
        type = NODE_TYPES.ROOM;
        label = `Room-${r}${c}`;
        cap = 60;
      } else if ((r === 2 || r === 5) && (c === 2 || c === 5 || c === 6 || c === 9)) {
        type = NODE_TYPES.JUNCTION;
        label = `Junc-${r}${c}`;
        cap = 80;
      } else if ((r === 3 || r === 4) && (c === 3 || c === 8)) {
        type = NODE_TYPES.STAIR;
        label = `Stair-${r}${c}`;
        cap = 42;
      }

      grid[r][c] = g.addNode({ label, type, x, y, region, capacity: cap });
    }
  }

  // Add 4 Major Emergency Exits on perimeter
  const exitWest = g.addNode({
    label: 'EXIT 1 (West)',
    type: NODE_TYPES.EXIT,
    x: 24,
    y: 318,
    region: 0,
    capacity: 180
  });
  const exitNorth = g.addNode({
    label: 'EXIT 2 (North)',
    type: NODE_TYPES.EXIT,
    x: 497,
    y: 22,
    region: 1,
    capacity: 160
  });
  const exitEast = g.addNode({
    label: 'EXIT 3 (East)',
    type: NODE_TYPES.EXIT,
    x: 976,
    y: 318,
    region: 3,
    capacity: 180
  });
  const exitSouth = g.addNode({
    label: 'EXIT 4 (South)',
    type: NODE_TYPES.EXIT,
    x: 497,
    y: 618,
    region: 2,
    capacity: 160
  });

  // Connect architectural corridors cleanly (not every grid edge, creating realistic corridors & bypasses)
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const u = grid[r][c];
      // Horizontal main concourses on rows 1, 2, 3, 4, 5, 6 and selected outer connections
      if (c + 1 < cols) {
        const isMain = r === 2 || r === 5 || r === 3 || r === 4 || (c % 2 === 0);
        if (isMain || r === 1 || r === 6) {
          const cap = (r === 2 || r === 5) ? 55 : 38;
          g.addBidirectionalEdge({
            from: u,
            to: grid[r][c + 1],
            capacity: cap,
            corridorName: `H_${r}_${c}`,
            region: g.nodes[u].region
          });
        }
      }
      // Vertical connectors on key avenues + stairwells
      if (r + 1 < rows) {
        const isAvenue = c === 0 || c === 2 || c === 3 || c === 5 || c === 6 || c === 8 || c === 9 || c === 11 || (r % 2 === 0);
        if (isAvenue) {
          const cap = (c === 2 || c === 5 || c === 6 || c === 9) ? 52 : 34;
          g.addBidirectionalEdge({
            from: u,
            to: grid[r + 1][c],
            capacity: cap,
            corridorName: `V_${r}_${c}`,
            region: g.nodes[u].region
          });
        }
      }
    }
  }

  // Diagonal cross-atrium concourses (Central Atrium Hub shortcuts)
  const diagPairs = [
    [grid[2][5], grid[3][6]],
    [grid[2][6], grid[3][5]],
    [grid[4][5], grid[5][6]],
    [grid[4][6], grid[5][5]]
  ];
  for (const [a, b] of diagPairs) {
    g.addBidirectionalEdge({
      from: a,
      to: b,
      capacity: 60,
      corridorName: `ATRIUM_${a}_${b}`,
      region: 1
    });
  }

  // Connect Exits to perimeter corridor gateways
  const exitLinks = [
    [grid[3][0], exitWest, 'GATE_W1', 0, 75],
    [grid[4][0], exitWest, 'GATE_W2', 2, 75],
    [grid[0][5], exitNorth, 'GATE_N1', 0, 70],
    [grid[0][6], exitNorth, 'GATE_N2', 1, 70],
    [grid[3][11], exitEast, 'GATE_E1', 1, 75],
    [grid[4][11], exitEast, 'GATE_E2', 3, 75],
    [grid[7][5], exitSouth, 'GATE_S1', 2, 70],
    [grid[7][6], exitSouth, 'GATE_S2', 3, 70]
  ];
  for (const [from, to, name, region, cap] of exitLinks) {
    g.addBidirectionalEdge({
      from,
      to,
      capacity: cap,
      corridorName: name,
      region
    });
  }

  // Initialize deterministic baseline sensor micro-variations
  for (const e of g.edges) {
    e.trueSmoke = 8 + rand() * 5;
    e.trueTemp = 22 + rand() * 2.5;
  }

  g.buildCSR();
  return g;
}

const ENVIRONMENT_PRESETS = {
  campus: {
    id: 'campus',
    name: 'Smart Campus Complex',
    description: '4-wing academic complex with lecture rooms, stairwells, central atrium, and 4 perimeter exits.'
  },
  railway: {
    id: 'railway',
    name: 'Underground Railway Terminal',
    description: 'Multi-platform transit hub with 3 rail platforms, escalator shafts, central concourse, and 4 street exits.'
  },
  hospital: {
    id: 'hospital',
    name: 'Multi-Wing Hospital Center',
    description: 'Emergency & surgical wings with patient wards, wide evacuation ramps, triage core, and 4 ambulance exits.'
  }
};

/**
 * Underground Railway Station layout (platforms, escalators, concourse spine, 4 street exits).
 */
function createRailwayStationGraph(seed = 42) {
  const g = new EvacuationGraph();
  g.regionCount = 4;

  let s = seed + 11;
  const rand = () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };

  const cols = 14;
  const rows = 7;
  const grid = Array.from({ length: rows }, () => Array(cols).fill(-1));

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const x = 80 + c * 64;
      const y = 90 + r * 76;
      const region = (r < 3 ? 0 : 2) + (c < 7 ? 0 : 1);
      let type = NODE_TYPES.CORRIDOR;
      let label = `Concourse-${r}${c}`;
      let cap = 55;

      if (r === 1 || r === 3 || r === 5) {
        type = NODE_TYPES.ROOM;
        label = `Platform-${r === 1 ? 'A' : (r === 3 ? 'B' : 'C')}${c}`;
        cap = 75;
      } else if ((r === 2 || r === 4) && (c === 2 || c === 6 || c === 7 || c === 11)) {
        type = NODE_TYPES.STAIR;
        label = `Escalator-${r}${c}`;
        cap = 45;
      } else if (c === 6 || c === 7) {
        type = NODE_TYPES.JUNCTION;
        label = `TicketHall-${r}${c}`;
        cap = 85;
      }

      grid[r][c] = g.addNode({ label, type, x, y, region, capacity: cap });
    }
  }

  const exitWest = g.addNode({ label: 'EXIT 1 (West St)', type: NODE_TYPES.EXIT, x: 24, y: 318, region: 0, capacity: 190 });
  const exitNorth = g.addNode({ label: 'EXIT 2 (North Plaza)', type: NODE_TYPES.EXIT, x: 497, y: 24, region: 1, capacity: 170 });
  const exitEast = g.addNode({ label: 'EXIT 3 (East Ave)', type: NODE_TYPES.EXIT, x: 976, y: 318, region: 3, capacity: 190 });
  const exitSouth = g.addNode({ label: 'EXIT 4 (South Gate)', type: NODE_TYPES.EXIT, x: 497, y: 616, region: 2, capacity: 170 });

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const u = grid[r][c];
      if (c + 1 < cols) {
        g.addBidirectionalEdge({
          from: u,
          to: grid[r][c + 1],
          capacity: (r === 1 || r === 3 || r === 5) ? 68 : 48,
          corridorName: `PLAT_${r}_${c}`,
          region: g.nodes[u].region
        });
      }
      if (r + 1 < rows && (c === 0 || c === 2 || c === 4 || c === 6 || c === 7 || c === 9 || c === 11 || c === 13)) {
        g.addBidirectionalEdge({
          from: u,
          to: grid[r + 1][c],
          capacity: (c === 6 || c === 7) ? 64 : 42,
          corridorName: `ESC_${r}_${c}`,
          region: g.nodes[u].region
        });
      }
    }
  }

  const exitLinks = [
    [grid[2][0], exitWest, 'GATE_W1', 0, 80],
    [grid[4][0], exitWest, 'GATE_W2', 2, 80],
    [grid[0][6], exitNorth, 'GATE_N1', 0, 75],
    [grid[0][7], exitNorth, 'GATE_N2', 1, 75],
    [grid[2][13], exitEast, 'GATE_E1', 1, 80],
    [grid[4][13], exitEast, 'GATE_E2', 3, 80],
    [grid[6][6], exitSouth, 'GATE_S1', 2, 75],
    [grid[6][7], exitSouth, 'GATE_S2', 3, 75]
  ];
  for (const [from, to, name, region, cap] of exitLinks) {
    g.addBidirectionalEdge({ from, to, capacity: cap, corridorName: name, region });
  }

  for (const e of g.edges) {
    e.trueSmoke = 8 + rand() * 5;
    e.trueTemp = 21 + rand() * 2.5;
  }
  g.buildCSR();
  return g;
}

/**
 * Multi-Wing Hospital Center layout (patient wards, triage atrium, wide ramps, 4 exits).
 */
function createHospitalGraph(seed = 42) {
  const g = new EvacuationGraph();
  g.regionCount = 4;

  let s = seed + 29;
  const rand = () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };

  const cols = 12;
  const rows = 8;
  const grid = Array.from({ length: rows }, () => Array(cols).fill(-1));

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const x = 90 + c * 74;
      const y = 80 + r * 68;
      const region = (r < 4 ? 0 : 2) + (c < 6 ? 0 : 1);
      let type = NODE_TYPES.CORRIDOR;
      let label = `Hall-${r}${c}`;
      let cap = 46;

      if ((c <= 2 || c >= 9) && (r % 2 === 0)) {
        type = NODE_TYPES.ROOM;
        label = `Ward-${r}${c}`;
        cap = 52;
      } else if ((r === 3 || r === 4) && (c === 5 || c === 6)) {
        type = NODE_TYPES.JUNCTION;
        label = `Triage-${r}${c}`;
        cap = 90;
      } else if ((r === 1 || r === 6) && (c === 3 || c === 8)) {
        type = NODE_TYPES.STAIR;
        label = `Ramp-${r}${c}`;
        cap = 55;
      }

      grid[r][c] = g.addNode({ label, type, x, y, region, capacity: cap });
    }
  }

  const exitWest = g.addNode({ label: 'EXIT 1 (ER Bay)', type: NODE_TYPES.EXIT, x: 24, y: 318, region: 0, capacity: 185 });
  const exitNorth = g.addNode({ label: 'EXIT 2 (North Helipad)', type: NODE_TYPES.EXIT, x: 497, y: 22, region: 1, capacity: 165 });
  const exitEast = g.addNode({ label: 'EXIT 3 (East Rehab)', type: NODE_TYPES.EXIT, x: 976, y: 318, region: 3, capacity: 185 });
  const exitSouth = g.addNode({ label: 'EXIT 4 (South Lobby)', type: NODE_TYPES.EXIT, x: 497, y: 618, region: 2, capacity: 175 });

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const u = grid[r][c];
      if (c + 1 < cols && (r === 1 || r === 3 || r === 4 || r === 6 || c % 2 === 0)) {
        g.addBidirectionalEdge({
          from: u,
          to: grid[r][c + 1],
          capacity: (r === 3 || r === 4) ? 62 : 42,
          corridorName: `WING_${r}_${c}`,
          region: g.nodes[u].region
        });
      }
      if (r + 1 < rows && (c === 0 || c === 1 || c === 3 || c === 5 || c === 6 || c === 8 || c === 10 || c === 11 || r === 3)) {
        g.addBidirectionalEdge({
          from: u,
          to: grid[r + 1][c],
          capacity: (c === 5 || c === 6) ? 60 : 40,
          corridorName: `SPINE_${r}_${c}`,
          region: g.nodes[u].region
        });
      }
    }
  }

  const exitLinks = [
    [grid[3][0], exitWest, 'GATE_W1', 0, 80],
    [grid[4][0], exitWest, 'GATE_W2', 2, 80],
    [grid[0][5], exitNorth, 'GATE_N1', 0, 75],
    [grid[0][6], exitNorth, 'GATE_N2', 1, 75],
    [grid[3][11], exitEast, 'GATE_E1', 1, 80],
    [grid[4][11], exitEast, 'GATE_E2', 3, 80],
    [grid[7][5], exitSouth, 'GATE_S1', 2, 75],
    [grid[7][6], exitSouth, 'GATE_S2', 3, 75]
  ];
  for (const [from, to, name, region, cap] of exitLinks) {
    g.addBidirectionalEdge({ from, to, capacity: cap, corridorName: name, region });
  }

  for (const e of g.edges) {
    e.trueSmoke = 7 + rand() * 4;
    e.trueTemp = 21.5 + rand() * 2.0;
  }
  g.buildCSR();
  return g;
}

function createEnvironmentGraph(envId = 'campus', seed = 42) {
  if (envId === 'railway') return createRailwayStationGraph(seed);
  if (envId === 'hospital') return createHospitalGraph(seed);
  return createCampusEvacuationGraph(seed);
}

/**
 * Creates a large synthetic graph (e.g., 1,000 nodes, 20,000 directed edges)
 * specifically for high-throughput parallel CPU & GPU edge-cost/routing benchmarks.
 */
function createBenchmarkGraph(numNodes = 1000, targetEdges = 20000, seed = 1337) {
  const g = new EvacuationGraph();
  g.regionCount = 8;

  let s = seed;
  const rand = () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };

  const side = Math.ceil(Math.sqrt(numNodes));
  for (let i = 0; i < numNodes; i++) {
    const r = Math.floor(i / side);
    const c = i % side;
    const region = i % g.regionCount;
    const isExit = i === 0 || i === numNodes - 1 || i === side - 1 || i === numNodes - side || i === Math.floor(numNodes / 2);
    g.addNode({
      id: i,
      label: isExit ? `EXIT-${i}` : `N-${i}`,
      type: isExit ? NODE_TYPES.EXIT : NODE_TYPES.CORRIDOR,
      x: c * 30 + rand() * 8,
      y: r * 30 + rand() * 8,
      region,
      capacity: isExit ? 500 : 80
    });
  }

  // Ensure connectivity spine + local lattice edges
  for (let i = 0; i < numNodes; i++) {
    const r = Math.floor(i / side);
    const c = i % side;
    if (c + 1 < side && i + 1 < numNodes) {
      g.addBidirectionalEdge({ from: i, to: i + 1, capacity: 50, region: i % g.regionCount });
    }
    if (r + 1 < side && i + side < numNodes) {
      g.addBidirectionalEdge({ from: i, to: i + side, capacity: 50, region: i % g.regionCount });
    }
  }

  // Add shortcut / multi-corridor edges up to targetEdges
  let attempts = 0;
  while (g.edges.length < targetEdges && attempts < targetEdges * 3) {
    attempts++;
    const u = Math.floor(rand() * numNodes);
    const hop = 1 + Math.floor(rand() * 24);
    const v = (u + hop) % numNodes;
    if (u === v) continue;
    g.addDirectedEdge({
      from: u,
      to: v,
      distance: 8 + rand() * 35,
      capacity: 30 + Math.floor(rand() * 60),
      corridorName: `BM_${g.edges.length}`,
      region: u % g.regionCount
    });
  }

  g.buildCSR();
  return g;
}

module.exports = {
  NODE_TYPES,
  ENVIRONMENT_PRESETS,
  EvacuationGraph,
  createCampusEvacuationGraph,
  createRailwayStationGraph,
  createHospitalGraph,
  createEnvironmentGraph,
  createBenchmarkGraph
};
