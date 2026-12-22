# Arbitrum Stylus Architecture — `CycleSolver.rs`

## 1. Why Stylus Is Mandatory (The Technical Moat)
Multilateral debt clearing requires running graph cycle detection and minimum-cost flow / residual netting over `N` participants and `E` directed invoice edges.
* In **Solidity (EVM)**, dynamic graph traversal, adjacency lists, and iterative cycle cancellation incur heavy SLOAD/MSTORE overhead and hit block/call gas ceilings quickly as `E` scales.
* In **Arbitrum Stylus (Rust → WASM)**, graph arrays live in linear WASM memory, executing **10x–30x cheaper** in gas and enabling complex cycle-elimination in a single atomic transaction.

---

## 2. Core Mathematical Specification

### Inputs
* `edges`: Array of directed obligations `(from_idx: u16, to_idx: u16, amount: u128)` representing unpaid USDG invoices (`amount > 0`).
* `num_nodes`: Number of unique participant addresses `N` (e.g., `2 <= N <= 64` per clearing batch).

### Invariants (Must Never Be Violated)
1. **Net Balance Conservation:** For every node `i in 0..N`:
   $$\text{inflow}_{\text{before}}(i) - \text{outflow}_{\text{before}}(i) \equiv \text{inflow}_{\text{after}}(i) - \text{outflow}_{\text{after}}(i)$$
   No value is ever created or destroyed. Every participant's net receivable/payable position is 100% preserved.
2. **Non-Negativity & Upper Bound:** Every output residual edge `amount_after <= amount_before` and `amount_after >= 0`.
3. **Cycle-Free Output:** After clearing, the residual graph is a **Directed Acyclic Graph (DAG)** (or minimal-flow residual where every cycle has been eliminated).

### Algorithm (`solve_cycles`)
1. **Step 1 — Net Position Aggregation:** Compute each node's net balance:
   $$\text{net}[i] = \sum \text{incoming}(i) - \sum \text{outgoing}(i)$$
2. **Step 2 — Direct Cycle Elimination (Exact Edge-Preserving):**
   * Use DFS / Bellman-Ford cycle detection on active positive-weight edges `u -> v`.
   * Whenever a directed cycle $C = (v_1 \to v_2 \to \dots \to v_k \to v_1)$ is found, compute:
     $$\Delta = \min_{e \in C} \text{weight}(e)$$
   * Subtract $\Delta$ from every edge in $C$, recording `(cycle_id, edges, cleared_amount)` for UI/event telemetry.
   * Repeat until no directed cycles remain.
3. **Step 3 — Optimal Net Settlement Compression (Optional Mode: Max-Compression vs. Edge-Preserving):**
   * For maximum USDG transfer reduction, match net debtors (`net[i] < 0`) directly against net creditors (`net[j] > 0`) greedily in $O(N)$ after cycle elimination, reducing total transactions from $O(E)$ to at most $N - 1$.
4. **Return Values:**
   * `cleared_volume: u128` (total gross debt eliminated without moving tokens)
   * `residual_transfers: Vec<(u16, u16, u128)>` (exact net USDG transfers required)

---

## 3. Stylus Contract Interface (`ICycleSolver`)
Expose a Solidity-compatible ABI using `stylus_sdk::prelude::*` (`sol_interface!` / `#[public]`):

```rust
// Expected Solidity-compatible signature:
// function clearCycles(
//     uint16 numNodes,
//     uint16[] calldata fromNodes,
//     uint16[] calldata toNodes,
//     uint128[] calldata amounts
// ) external view returns (
//     uint128 totalGross,
//     uint128 totalCleared,
//     uint16[] memory resFrom,
//     uint16[] memory resTo,
//     uint128[] memory resAmounts
// );
```
* Keeping `clearCycles` deterministic and `view` (or pure-compute) allows `CycleClearVault.sol` to call it atomically during `executeClearingBatch()`, AND allows the frontend/benchmarking scripts to call `estimateGas` directly on both `CycleSolver.rs` and `SolidityCycleBaseline.sol`!

---

## 4. Crate & Testing Structure (`contracts/stylus-solver/`)
* `Cargo.toml`: `stylus-sdk`, `alloy-primitives`, `alloy-sol-types`, dev-dependency `proptest` (for fuzzing conservation of balances across 10,000 random graphs).
* `src/lib.rs`:
  * `#[entrypoint]` Stylus contract struct `CycleSolver`
  * Pure Rust `compute_cycle_clearing()` function (testable with standard `cargo test` in GitHub Actions / Codespaces!)
  * Unit tests covering:
    * 3-node exact triangle (`$100k` each → `$0` net)
    * 15-node supply chain with overlapping cycles
    * Pure DAG (zero cycles → `totalCleared == 0`)
    * Random-graph `proptest` verifying `net_before == net_after` for all nodes.
