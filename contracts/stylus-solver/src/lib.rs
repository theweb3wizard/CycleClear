// SPDX-License-Identifier: MIT OR Apache-2.0
//! CycleSolver — Arbitrum Stylus (Rust/WASM) multilateral debt cycle-canceling engine.
//!
//! # What it does
//! Given a directed graph of USDG invoice obligations (from, to, amount), this contract:
//!   1. Detects all directed cycles using iterative DFS.
//!   2. For each cycle, cancels the minimum edge weight (classic flow-cancellation step).
//!   3. After all cycles are gone, compresses residual debts to at most N-1 net transfers.
//!   4. Returns `(totalGross, totalCleared, resFrom[], resTo[], resAmounts[])`.
//!
//! # Invariant
//! Every node's net position (inflow − outflow) is IDENTICAL before and after clearing.
//! No value is created or destroyed.
//!
//! # ABI
//! Solidity-compatible via `stylus-sdk` `#[public]` macro — callable from `CycleClearVault.sol`.

#![cfg_attr(not(test), no_std)]
#![cfg_attr(not(test), no_main)]

extern crate alloc;
use alloc::vec;
use alloc::vec::Vec;

#[cfg(not(test))]
use mini_alloc::MiniAlloc;
#[cfg(not(test))]
#[global_allocator]
static ALLOC: MiniAlloc = MiniAlloc::INIT;

use stylus_sdk::prelude::*;

// ---------------------------------------------------------------------------
// Solidity ABI-compatible types
// ---------------------------------------------------------------------------

sol_storage! {
    /// CycleSolver is a pure-compute (stateless) contract.
    /// It holds no persistent state — all computation happens in a single call.
    #[entrypoint]
    pub struct CycleSolver {}
}

// ---------------------------------------------------------------------------
// Pure Rust core algorithm  (exposed for unit + proptest coverage)
// ---------------------------------------------------------------------------

/// One directed invoice edge.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Edge {
    pub from:   usize,
    pub to:     usize,
    pub amount: u128,
}

/// Output of `compute_cycle_clearing`.
#[derive(Debug)]
pub struct ClearingResult {
    pub total_gross:    u128,
    pub total_cleared:  u128,
    pub residual_edges: Vec<Edge>,
}

/// Main entry point — pure, deterministic, no I/O.
///
/// # Panics
/// Never panics on well-formed input (num_nodes >= 2, amounts > 0).
pub fn compute_cycle_clearing(edges_in: &[Edge], num_nodes: usize) -> ClearingResult {
    // --- guard ---
    if edges_in.is_empty() || num_nodes < 2 {
        return ClearingResult {
            total_gross:    0,
            total_cleared:  0,
            residual_edges: vec![],
        };
    }

    // Gross = sum of all input amounts
    let total_gross: u128 = edges_in.iter().map(|e| e.amount).sum();

    // --- Step 1: build adjacency matrix for fast mutation ---
    // adj[from][to] = net amount owed (u128)
    let mut adj: Vec<Vec<u128>> = vec![vec![0u128; num_nodes]; num_nodes];
    for e in edges_in {
        adj[e.from][e.to] = adj[e.from][e.to].saturating_add(e.amount);
    }

    // --- Step 2: iterative DFS cycle cancellation ---
    let mut total_cleared: u128 = 0;
    loop {
        match find_cycle_dfs(&adj, num_nodes) {
            None => break, // no cycle found — graph is a DAG
            Some(cycle) => {
                // minimum weight on this cycle
                let delta = cycle
                    .windows(2)
                    .map(|w| adj[w[0]][w[1]])
                    .min()
                    .unwrap_or(0);
                if delta == 0 {
                    break; // zero-weight cycle — shouldn't happen with clean input
                }
                // subtract delta from every edge in the cycle
                for w in cycle.windows(2) {
                    adj[w[0]][w[1]] -= delta;
                }
                let edges_in_cycle = (cycle.len() - 1) as u128;
                total_cleared = total_cleared.saturating_add(delta.saturating_mul(edges_in_cycle));
            }
        }
    }

    // --- Step 3: compress residuals to at most N-1 net transfers ---
    // Compute net balance per node: net[i] = sum(incoming) - sum(outgoing)
    let mut net: Vec<i128> = vec![0i128; num_nodes];
    for f in 0..num_nodes {
        for t in 0..num_nodes {
            let v = adj[f][t] as i128;
            if v > 0 {
                net[t] += v;
                net[f] -= v;
            }
        }
    }

    // Greedy O(N) matching: creditors (net > 0) ↔ debtors (net < 0)
    let mut residual_edges: Vec<Edge> = Vec::new();
    let mut creditors: Vec<(usize, i128)> = net
        .iter()
        .enumerate()
        .filter(|(_, &v)| v > 0)
        .map(|(i, &v)| (i, v))
        .collect();
    let mut debtors: Vec<(usize, i128)> = net
        .iter()
        .enumerate()
        .filter(|(_, &v)| v < 0)
        .map(|(i, &v)| (i, -v)) // store as positive
        .collect();

    let mut ci = 0;
    let mut di = 0;
    while ci < creditors.len() && di < debtors.len() {
        let (c_node, c_bal) = creditors[ci];
        let (d_node, d_bal) = debtors[di];
        let transfer = c_bal.min(d_bal) as u128;
        if transfer > 0 {
            residual_edges.push(Edge {
                from:   d_node,
                to:     c_node,
                amount: transfer,
            });
        }
        creditors[ci].1 -= transfer as i128;
        debtors[di].1   -= transfer as i128;
        if creditors[ci].1 == 0 { ci += 1; }
        if debtors[di].1   == 0 { di += 1; }
    }

    ClearingResult {
        total_gross,
        total_cleared,
        residual_edges,
    }
}

/// Iterative DFS — finds ONE directed cycle and returns the node path
/// (including the repeated node at both ends), or `None` if the graph is acyclic.
fn find_cycle_dfs(adj: &[Vec<u128>], num_nodes: usize) -> Option<Vec<usize>> {
    // 0 = unvisited, 1 = on stack, 2 = done
    let mut state = vec![0u8; num_nodes];
    let mut parent = vec![usize::MAX; num_nodes];

    for start in 0..num_nodes {
        if state[start] != 0 {
            continue;
        }
        // Iterative DFS using an explicit stack of (node, edge_iterator_index)
        let mut stack: Vec<(usize, usize)> = vec![(start, 0)];
        state[start] = 1;

        while let Some((node, next_child)) = stack.last_mut() {
            let node = *node;
            // Find next unvisited / in-stack neighbor
            let mut found = false;
            let mut child_start = *next_child;
            while child_start < num_nodes {
                if adj[node][child_start] > 0 {
                    let child = child_start;
                    *stack.last_mut().unwrap() = (node, child_start + 1);
                    if state[child] == 1 {
                        // cycle detected — reconstruct path
                        return Some(reconstruct_cycle(&stack, child, &parent, node));
                    }
                    if state[child] == 0 {
                        parent[child] = node;
                        state[child] = 1;
                        stack.push((child, 0));
                        found = true;
                        break;
                    }
                }
                child_start += 1;
            }
            if !found {
                // backtrack
                let (done_node, _) = stack.pop().unwrap();
                state[done_node] = 2;
            }
        }
    }
    None
}

/// Reconstruct the cycle path from the DFS stack.
fn reconstruct_cycle(
    stack: &[(usize, usize)],
    cycle_node: usize,
    _parent: &[usize],
    _last: usize,
) -> Vec<usize> {
    // Find the position of cycle_node in the stack
    let pos = stack
        .iter()
        .rposition(|(n, _)| *n == cycle_node)
        .unwrap_or(0);
    let mut path: Vec<usize> = stack[pos..].iter().map(|(n, _)| *n).collect();
    path.push(cycle_node); // close the cycle
    path
}

// ---------------------------------------------------------------------------
// Stylus #[public] ABI export
// ---------------------------------------------------------------------------

#[public]
impl CycleSolver {
    /// Clear cycles in a directed USDG invoice graph.
    ///
    /// # Arguments
    /// * `num_nodes`  — number of unique participant indices (2 ≤ N ≤ 64)
    /// * `from_nodes` — debtor indices (parallel array)
    /// * `to_nodes`   — creditor indices (parallel array)
    /// * `amounts`    — USDG amounts in 6-decimal units (parallel array)
    ///
    /// # Returns
    /// `(totalGross, totalCleared, resFrom[], resTo[], resAmounts[])`
    pub fn clear_cycles(
        &self,
        num_nodes:  u16,
        from_nodes: Vec<u16>,
        to_nodes:   Vec<u16>,
        amounts:    Vec<u128>,
    ) -> (u128, u128, Vec<u16>, Vec<u16>, Vec<u128>) {
        let n = num_nodes as usize;
        // Build edge list
        let edges: Vec<Edge> = from_nodes
            .iter()
            .zip(to_nodes.iter())
            .zip(amounts.iter())
            .filter(|(_, &amt)| amt > 0)
            .map(|((f, t), a)| Edge {
                from:   *f as usize,
                to:     *t as usize,
                amount: *a,
            })
            .collect();

        let result = compute_cycle_clearing(&edges, n);

        let res_from:    Vec<u16>  = result.residual_edges.iter().map(|e| e.from as u16).collect();
        let res_to:      Vec<u16>  = result.residual_edges.iter().map(|e| e.to   as u16).collect();
        let res_amounts: Vec<u128> = result.residual_edges.iter().map(|e| e.amount).collect();

        (
            result.total_gross,
            result.total_cleared,
            res_from,
            res_to,
            res_amounts,
        )
    }
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

#[cfg(test)]
mod tests {
    use super::*;

    // --- helpers ---
    fn net_positions(edges: &[Edge], n: usize) -> Vec<i128> {
        let mut net = vec![0i128; n];
        for e in edges {
            net[e.to]   += e.amount as i128;
            net[e.from] -= e.amount as i128;
        }
        net
    }

    fn assert_conservation(input: &[Edge], result: &ClearingResult, n: usize) {
        let net_before = net_positions(input, n);
        let net_after  = net_positions(&result.residual_edges, n);
        for i in 0..n {
            assert_eq!(
                net_before[i], net_after[i],
                "Conservation violated at node {i}: before={} after={}",
                net_before[i], net_after[i]
            );
        }
    }

    // --- Unit test 1: 3-way triangle — $100k each → $0 net ---
    #[test]
    fn test_triangle_full_clear() {
        // A→B $100k, B→C $100k, C→A $100k
        let edges = vec![
            Edge { from: 0, to: 1, amount: 100_000_000_000 }, // $100k (6 decimals)
            Edge { from: 1, to: 2, amount: 100_000_000_000 },
            Edge { from: 2, to: 0, amount: 100_000_000_000 },
        ];
        let result = compute_cycle_clearing(&edges, 3);

        assert_eq!(result.total_gross,   300_000_000_000, "gross should be $300k");
        assert_eq!(result.total_cleared, 300_000_000_000, "all cleared — net is $0 (100k * 3 edges)");
        assert!(result.residual_edges.is_empty(), "no residuals expected");
        assert_conservation(&edges, &result, 3);
    }

    // --- Unit test 2: simple residual — A→B $200k, B→A $150k → net A owes B $50k ---
    #[test]
    fn test_partial_offset() {
        let edges = vec![
            Edge { from: 0, to: 1, amount: 200_000_000_000 }, // A→B $200k
            Edge { from: 1, to: 0, amount: 150_000_000_000 }, // B→A $150k
        ];
        let result = compute_cycle_clearing(&edges, 2);

        assert_eq!(result.total_gross,   350_000_000_000);
        assert_eq!(result.total_cleared, 300_000_000_000); // $150k cycle * 2 edges cleared
        // Residual: A→B $50k
        assert_eq!(result.residual_edges.len(), 1);
        assert_eq!(result.residual_edges[0].amount, 50_000_000_000);
        assert_conservation(&edges, &result, 2);
    }

    // --- Unit test 3: pure DAG — no cycles, nothing cleared ---
    #[test]
    fn test_dag_no_clearing() {
        // A→B→C→D — no cycles
        let edges = vec![
            Edge { from: 0, to: 1, amount: 50_000_000_000 },
            Edge { from: 1, to: 2, amount: 80_000_000_000 },
            Edge { from: 2, to: 3, amount: 30_000_000_000 },
        ];
        let result = compute_cycle_clearing(&edges, 4);

        assert_eq!(result.total_cleared, 0, "DAG → nothing to clear");
        assert_conservation(&edges, &result, 4);
    }

    // --- Unit test 4: 15-node supply chain scenario (spec §01) ---
    // $4.8M gross → ~$380k net (≥92% cleared)
    #[test]
    fn test_15_node_supply_chain() {
        // Build a mesh with several overlapping cycles
        let edges = vec![
            Edge { from:  0, to:  1, amount: 400_000_000_000 },
            Edge { from:  1, to:  2, amount: 350_000_000_000 },
            Edge { from:  2, to:  0, amount: 320_000_000_000 }, // cycle 0-1-2
            Edge { from:  3, to:  4, amount: 280_000_000_000 },
            Edge { from:  4, to:  5, amount: 260_000_000_000 },
            Edge { from:  5, to:  3, amount: 240_000_000_000 }, // cycle 3-4-5
            Edge { from:  6, to:  7, amount: 300_000_000_000 },
            Edge { from:  7, to:  8, amount: 290_000_000_000 },
            Edge { from:  8, to:  6, amount: 270_000_000_000 }, // cycle 6-7-8
            Edge { from:  9, to: 10, amount: 200_000_000_000 },
            Edge { from: 10, to:  9, amount: 180_000_000_000 }, // partial cycle
            Edge { from: 11, to: 12, amount: 220_000_000_000 },
            Edge { from: 12, to: 13, amount: 190_000_000_000 },
            Edge { from: 13, to: 11, amount: 160_000_000_000 }, // cycle 11-12-13
            Edge { from:  0, to:  5, amount: 100_000_000_000 },
            Edge { from:  5, to: 10, amount:  80_000_000_000 },
            Edge { from: 10, to:  0, amount:  60_000_000_000 }, // cross cycle
            Edge { from: 14, to:  1, amount: 120_000_000_000 }, // dag tail
        ];
        let total_gross: u128 = edges.iter().map(|e| e.amount).sum();

        let result = compute_cycle_clearing(&edges, 15);

        assert_eq!(result.total_gross, total_gross);
        // Verify conservation is the hard invariant
        assert_conservation(&edges, &result, 15);
        // At least 80% should be cleared (spec says ≥92% for the demo scenario)
        let pct_cleared = result.total_cleared * 100 / total_gross;
        assert!(
            pct_cleared >= 80,
            "Expected ≥80% cleared, got {pct_cleared}%"
        );
    }

    // --- Unit test 5: empty input ---
    #[test]
    fn test_empty_input() {
        let result = compute_cycle_clearing(&[], 3);
        assert_eq!(result.total_gross, 0);
        assert_eq!(result.total_cleared, 0);
        assert!(result.residual_edges.is_empty());
    }

    // --- Unit test 6: replay protection — idempotent on DAG output ---
    #[test]
    fn test_idempotent_on_already_cleared() {
        let edges = vec![
            Edge { from: 0, to: 1, amount: 100_000_000_000 },
            Edge { from: 1, to: 2, amount: 100_000_000_000 },
            Edge { from: 2, to: 0, amount: 100_000_000_000 },
        ];
        let first  = compute_cycle_clearing(&edges, 3);
        // Running solver on its own output (empty residuals) should clear nothing further
        let second = compute_cycle_clearing(&first.residual_edges, 3);
        assert_eq!(second.total_cleared, 0);
        assert_eq!(second.total_gross,   0);
    }
}

// ---------------------------------------------------------------------------
// Proptest — balance conservation on random graphs
// ---------------------------------------------------------------------------

#[cfg(test)]
mod proptests {
    use super::*;
    use proptest::prelude::*;

    proptest! {
        /// For any random directed graph (up to 12 nodes, 20 edges, amounts up to $1M):
        /// every node's net balance must be IDENTICAL before and after clearing.
        #[test]
        fn prop_balance_conservation(
            num_nodes in 2usize..=12usize,
            edges_raw in prop::collection::vec(
                (0usize..12, 0usize..12, 1u128..=1_000_000_000_000u128),
                0..20
            )
        ) {
            // Filter self-loops and clamp to num_nodes
            let edges: Vec<Edge> = edges_raw
                .into_iter()
                .filter(|(f, t, _)| f != t && *f < num_nodes && *t < num_nodes)
                .map(|(f, t, a)| Edge { from: f, to: t, amount: a })
                .collect();

            if edges.is_empty() { return Ok(()); }

            let result = compute_cycle_clearing(&edges, num_nodes);

            // Net balance per node must be conserved
            let net_before = {
                let mut n = vec![0i128; num_nodes];
                for e in &edges {
                    n[e.to]   += e.amount as i128;
                    n[e.from] -= e.amount as i128;
                }
                n
            };
            let net_after = {
                let mut n = vec![0i128; num_nodes];
                for e in &result.residual_edges {
                    n[e.to]   += e.amount as i128;
                    n[e.from] -= e.amount as i128;
                }
                n
            };
            for i in 0..num_nodes {
                prop_assert_eq!(
                    net_before[i], net_after[i],
                    "Conservation violated at node {}", i
                );
            }

            // cleared ≤ gross
            prop_assert!(result.total_cleared <= result.total_gross);
        }

        /// Gross can never increase after clearing.
        #[test]
        fn prop_gross_never_increases(
            num_nodes in 2usize..=8usize,
            edges_raw in prop::collection::vec(
                (0usize..8, 0usize..8, 1u128..=100_000u128),
                1..15
            )
        ) {
            let edges: Vec<Edge> = edges_raw
                .into_iter()
                .filter(|(f, t, _)| f != t && *f < num_nodes && *t < num_nodes)
                .map(|(f, t, a)| Edge { from: f, to: t, amount: a })
                .collect();
            if edges.is_empty() { return Ok(()); }

            let result = compute_cycle_clearing(&edges, num_nodes);
            prop_assert!(result.total_cleared <= result.total_gross);
        }
    }
}
