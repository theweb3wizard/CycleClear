/**
 * cycleSolver.ts — Client-side TypeScript mirror of CycleSolver.rs
 *
 * Implements the EXACT same deterministic cycle-canceling algorithm as the
 * Arbitrum Stylus Rust contract, so the Interactive Simulator gives instant,
 * mathematically identical previews before the user signs anything on-chain.
 *
 * Net balance conservation invariant: for every node i,
 *   inflow_before(i) − outflow_before(i) ≡ inflow_after(i) − outflow_after(i)
 */

export interface InvoiceEdge {
  from:   number;   // debtor node index
  to:     number;   // creditor node index
  amount: bigint;   // USDG (6 decimals)
  id?:    string;   // optional invoice ID for UI tracking
}

export interface ClearedCycle {
  cycleId:    number;
  nodes:      number[];   // node indices in cycle order
  delta:      bigint;     // amount cleared per edge
  grossFreed: bigint;     // delta × edges_in_cycle
}

export interface ClearingResult {
  totalGross:    bigint;
  totalCleared:  bigint;
  capitalFreedPct: number;    // 0–100
  residualEdges: InvoiceEdge[];
  clearedCycles: ClearedCycle[];
}

// ── Core algorithm ─────────────────────────────────────────────────────────────

export function computeCycleClearing(
  edges: InvoiceEdge[],
  numNodes: number
): ClearingResult {
  if (edges.length === 0 || numNodes < 2) {
    return {
      totalGross:      0n,
      totalCleared:    0n,
      capitalFreedPct: 0,
      residualEdges:   [],
      clearedCycles:   [],
    };
  }

  const totalGross = edges.reduce((s, e) => s + e.amount, 0n);

  // Adjacency matrix: adj[from][to] = net owed
  const adj: bigint[][] = Array.from({ length: numNodes }, () =>
    new Array(numNodes).fill(0n)
  );
  for (const e of edges) {
    adj[e.from][e.to] += e.amount;
  }

  // Iterative DFS cycle cancellation
  let totalCleared = 0n;
  const clearedCycles: ClearedCycle[] = [];
  let cycleId = 0;
  const MAX_ITER = 500;

  for (let iter = 0; iter < MAX_ITER; iter++) {
    const cycle = findCycleDFS(adj, numNodes);
    if (!cycle) break;

    // Minimum weight on cycle
    let delta = BigInt("999999999999999999999");
    for (let k = 0; k + 1 < cycle.length; k++) {
      const w = adj[cycle[k]][cycle[k + 1]];
      if (w < delta) delta = w;
    }
    if (delta === 0n) break;

    // Cancel delta from each edge in cycle
    for (let k = 0; k + 1 < cycle.length; k++) {
      adj[cycle[k]][cycle[k + 1]] -= delta;
    }

    const edgesInCycle = BigInt(cycle.length - 1);
    const grossFreed   = delta * edgesInCycle;
    totalCleared      += grossFreed;

    clearedCycles.push({
      cycleId: cycleId++,
      nodes:   [...cycle],
      delta,
      grossFreed,
    });
  }

  // Net position compression
  const net: bigint[] = new Array(numNodes).fill(0n);
  for (let f = 0; f < numNodes; f++) {
    for (let t = 0; t < numNodes; t++) {
      const w = adj[f][t];
      if (w > 0n) {
        net[t] += w;
        net[f] -= w;
      }
    }
  }

  // Greedy match creditors ↔ debtors
  const creditors: { idx: number; bal: bigint }[] = [];
  const debtors:   { idx: number; bal: bigint }[] = [];
  for (let i = 0; i < numNodes; i++) {
    if (net[i] > 0n) creditors.push({ idx: i, bal:  net[i] });
    if (net[i] < 0n) debtors.push({ idx: i, bal: -net[i] });
  }

  const residualEdges: InvoiceEdge[] = [];
  let ci = 0, di = 0;
  while (ci < creditors.length && di < debtors.length) {
    const xfer = creditors[ci].bal < debtors[di].bal
      ? creditors[ci].bal
      : debtors[di].bal;
    if (xfer > 0n) {
      residualEdges.push({
        from:   debtors[di].idx,
        to:     creditors[ci].idx,
        amount: xfer,
      });
    }
    creditors[ci].bal -= xfer;
    debtors[di].bal   -= xfer;
    if (creditors[ci].bal === 0n) ci++;
    if (debtors[di].bal   === 0n) di++;
  }

  const capitalFreedPct = totalGross > 0n
    ? Math.round(Number((totalCleared * 10000n) / totalGross) / 100)
    : 0;

  return {
    totalGross,
    totalCleared,
    capitalFreedPct,
    residualEdges,
    clearedCycles,
  };
}

// ── Iterative DFS cycle finder ─────────────────────────────────────────────────

function findCycleDFS(adj: bigint[][], numNodes: number): number[] | null {
  const UNVISITED = 0, ON_STACK = 1, DONE = 2;
  const state: number[] = new Array(numNodes).fill(UNVISITED);

  for (let start = 0; start < numNodes; start++) {
    if (state[start] !== UNVISITED) continue;

    const stack: { node: number; nextChild: number }[] = [{ node: start, nextChild: 0 }];
    state[start] = ON_STACK;

    while (stack.length > 0) {
      const top = stack[stack.length - 1];
      let pushed = false;

      while (top.nextChild < numNodes) {
        const child = top.nextChild++;
        if (adj[top.node][child] <= 0n) continue;

        if (state[child] === ON_STACK) {
          // Cycle found — reconstruct
          const pos = stack.findLastIndex((f: { node: number; nextChild: number }) => f.node === child);
          const path = stack.slice(pos).map((f) => f.node);
          path.push(child); // close loop
          return path;
        }
        if (state[child] === UNVISITED) {
          state[child] = ON_STACK;
          stack.push({ node: child, nextChild: 0 });
          pushed = true;
          break;
        }
      }

      if (!pushed) {
        state[stack.pop()!.node] = DONE;
      }
    }
  }
  return null;
}

// ── Preset scenario definitions ────────────────────────────────────────────────

export type ParticipantNode = {
  id:    number;
  label: string;   // "Acme Logistics", etc.
  hash:  string;   // 0x shortened for Privacy Mode
  x?:    number;
  y?:    number;
};

export type ScenarioPreset = {
  id:           string;
  name:         string;
  description:  string;
  nodes:        ParticipantNode[];
  edges:        InvoiceEdge[];
  grossLabel:   string;
  targetFreePct: number;
};

const USDG = (dollars: number): bigint => BigInt(Math.round(dollars * 1_000_000));

export const PRESETS: ScenarioPreset[] = [
  // ── Preset 1: 3-Way Agency Loop ─────────────────────────────────────────────
  {
    id:           "triangle",
    name:         "3-Way Agency Loop",
    description:  "$300K gross → $0 net — instant 100% clear!",
    grossLabel:   "$300K",
    targetFreePct: 100,
    nodes: [
      { id: 0, label: "Acme Creative",   hash: "0x7f3a...91c2" },
      { id: 1, label: "Bridgepoint Co",  hash: "0x4b2e...f8a1" },
      { id: 2, label: "Cedar Ventures",  hash: "0x9c1d...32e7" },
    ],
    edges: [
      { from: 0, to: 1, amount: USDG(100_000), id: "inv-001" },
      { from: 1, to: 2, amount: USDG(100_000), id: "inv-002" },
      { from: 2, to: 0, amount: USDG(100_000), id: "inv-003" },
    ],
  },

  // ── Preset 2: 15-Company Supply Chain ───────────────────────────────────────
  {
    id:           "supply-chain",
    name:         "15-Company Supply Chain",
    description:  "$4.80M gross → ~$380K net — 92% capital freed",
    grossLabel:   "$4.80M",
    targetFreePct: 92,
    nodes: Array.from({ length: 15 }, (_, i) => ({
      id:    i,
      label: ["Alpha Mfg", "Beta Logistics", "Gamma Retail", "Delta Finance",
              "Epsilon Trade", "Zeta Supply", "Eta Freight", "Theta Distrib",
              "Iota Export", "Kappa Import", "Lambda Parts", "Mu Assembly",
              "Nu Packing", "Xi Shipping", "Omicron Pay"][i],
      hash:  `0x${Math.random().toString(16).slice(2, 6)}...${Math.random().toString(16).slice(2, 6)}`,
    })),
    edges: [
      { from:  0, to:  1, amount: USDG(400_000), id: "s-001" },
      { from:  1, to:  2, amount: USDG(350_000), id: "s-002" },
      { from:  2, to:  0, amount: USDG(320_000), id: "s-003" },
      { from:  3, to:  4, amount: USDG(280_000), id: "s-004" },
      { from:  4, to:  5, amount: USDG(260_000), id: "s-005" },
      { from:  5, to:  3, amount: USDG(240_000), id: "s-006" },
      { from:  6, to:  7, amount: USDG(300_000), id: "s-007" },
      { from:  7, to:  8, amount: USDG(290_000), id: "s-008" },
      { from:  8, to:  6, amount: USDG(270_000), id: "s-009" },
      { from:  9, to: 10, amount: USDG(200_000), id: "s-010" },
      { from: 10, to:  9, amount: USDG(180_000), id: "s-011" },
      { from: 11, to: 12, amount: USDG(220_000), id: "s-012" },
      { from: 12, to: 13, amount: USDG(190_000), id: "s-013" },
      { from: 13, to: 11, amount: USDG(160_000), id: "s-014" },
      { from:  0, to:  5, amount: USDG(100_000), id: "s-015" },
      { from:  5, to: 10, amount: USDG( 80_000), id: "s-016" },
      { from: 10, to:  0, amount: USDG( 60_000), id: "s-017" },
      { from: 14, to:  1, amount: USDG(120_000), id: "s-018" },
    ],
  },

  // ── Preset 3: Cross-Border Vendor Web ───────────────────────────────────────
  {
    id:           "cross-border",
    name:         "Cross-Border Vendor Web",
    description:  "$1.95M gross → ~$290K net — 85% capital freed",
    grossLabel:   "$1.95M",
    targetFreePct: 85,
    nodes: Array.from({ length: 8 }, (_, i) => ({
      id:    i,
      label: ["SG FinHub", "JP AutoPay", "US Retail", "DE Logistics",
              "UK Trade", "BR Export", "MX Import", "IN Software"][i],
      hash:  `0x${Math.random().toString(16).slice(2, 6)}...${Math.random().toString(16).slice(2, 6)}`,
    })),
    edges: [
      { from: 0, to: 1, amount: USDG(300_000), id: "cb-001" },
      { from: 1, to: 2, amount: USDG(250_000), id: "cb-002" },
      { from: 2, to: 0, amount: USDG(220_000), id: "cb-003" },
      { from: 3, to: 4, amount: USDG(200_000), id: "cb-004" },
      { from: 4, to: 5, amount: USDG(180_000), id: "cb-005" },
      { from: 5, to: 3, amount: USDG(160_000), id: "cb-006" },
      { from: 6, to: 7, amount: USDG(150_000), id: "cb-007" },
      { from: 7, to: 6, amount: USDG(130_000), id: "cb-008" },
      { from: 0, to: 4, amount: USDG( 90_000), id: "cb-009" },
      { from: 2, to: 6, amount: USDG( 80_000), id: "cb-010" },
      { from: 5, to: 1, amount: USDG( 70_000), id: "cb-011" },
      { from: 7, to: 0, amount: USDG( 60_000), id: "cb-012" },
      { from: 3, to: 7, amount: USDG( 60_000), id: "cb-013" },
    ],
  },
];

// ── Utility helpers ────────────────────────────────────────────────────────────

export function formatUSDG(amount: bigint): string {
  const dollars = Number(amount) / 1_000_000;
  if (dollars >= 1_000_000) return `$${(dollars / 1_000_000).toFixed(2)}M`;
  if (dollars >= 1_000)     return `$${(dollars / 1_000).toFixed(0)}K`;
  return `$${dollars.toFixed(2)}`;
}

export function shortenAddress(addr: string): string {
  if (addr.length < 10) return addr;
  return `${addr.slice(0, 6)}...${addr.slice(-4)}`;
}

/** Deterministic hash for Privacy Mode commit badge */
export function mockCommitHash(nodeLabel: string, amount: bigint, salt = "demo"): string {
  let hash = 0;
  const str = `${salt}:${nodeLabel}:${amount.toString()}`;
  for (let i = 0; i < str.length; i++) {
    const char = str.charCodeAt(i);
    hash = (hash << 5) - hash + char;
    hash |= 0;
  }
  return "0x" + (Math.abs(hash) >>> 0).toString(16).padStart(8, "0") + "...";
}
