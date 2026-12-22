# Solidity & Paxos USDG Contracts Specification

All Solidity contracts live in `contracts/solidity/` using a **pure-`npm` Hardhat + Viem** setup (no Foundry/Rust required locally) AND remain clean enough to paste directly into **Remix IDE** for 1-click MetaMask deployment.

---

## 1. Contracts to Build

### A. `MockUSDG.sol` (Testnet Only)
* Standard ERC-20 (`6 decimals`, matching Paxos USDG) with a public `faucet(address to, uint256 amount)` function so judges and the frontend can mint test USDG on **Arbitrum Sepolia**.
* On **Arbitrum One** mainnet, `CycleClearVault` points directly to the official **Paxos USDG** contract address.

### B. `ICycleSolver.sol`
```solidity
// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

interface ICycleSolver {
    function clearCycles(
        uint16 numNodes,
        uint16[] calldata fromNodes,
        uint16[] calldata toNodes,
        uint128[] calldata amounts
    ) external view returns (
        uint128 totalGross,
        uint128 totalCleared,
        uint16[] memory resFrom,
        uint16[] memory resTo,
        uint128[] memory resAmounts
    );
}
```

### C. `SolidityCycleBaseline.sol` (For Live Gas Benchmark Proof)
* Implements the exact same `ICycleSolver` interface in pure Solidity `^0.8.24` so our tests and UI can compare `SolidityCycleBaseline.clearCycles(...)` gas vs. Stylus `CycleSolver.clearCycles(...)` gas on identical invoice graphs.

### D. `CycleClearVault.sol` (Core Protocol)
* **State:**
  * `IERC20 public immutable usdg;`
  * `ICycleSolver public solver;` (points to Stylus `CycleSolver.rs`, or `SolidityCycleBaseline` if testing fallback)
  * `mapping(bytes32 => Invoice) public invoices;` where `Invoice` stores:
    * `address debtor`, `address creditor`, `uint128 amount`, `bytes32 commitmentHash` (for Privacy Mode), `bool settled`.
  * `mapping(address => uint256) public usdgCollateral;` (optional USDG waiting-pool balance per participant).
* **Core Functions:**
  1. `depositUSDG(uint256 amount)` / `withdrawUSDG(uint256 amount)` — deposits Paxos USDG into the non-custodial clearing pool (tracks simulated/accrued waiting-pool yield if enabled).
  2. `registerInvoice(address creditor, uint128 amount, bytes32 commitmentHash)` — records a directed obligation (`msg.sender -> creditor`) and emits `InvoiceRegistered`.
  3. `executeClearingBatch(bytes32[] calldata invoiceIds)` —
     * Validates all `invoiceIds` are active & unsettled.
     * Builds compact `(numNodes, fromNodes, toNodes, amounts)` arrays.
     * Calls `solver.clearCycles(...)` (Stylus Rust contract).
     * Marks all included invoices as `settled = true`.
     * Executes **only the minimal net residual USDG transfers** from `usdgCollateral[resFrom[i]]` to `usdgCollateral[resTo[i]]` (or direct `transferFrom` if approved).
     * Emits `BatchCleared(batchId, totalGross, totalCleared, netSettledUSDG)`.

---

## 2. Security Invariants & Local `npm test` Suite
The agent must write Hardhat tests in `contracts/solidity/test/CycleClear.test.ts` verifying:
1. **Balance Conservation:** Sum of all `usdgCollateral` balances before `executeClearingBatch` equals sum after (zero value leaked or minted).
2. **Exact Cycle Cancellation:** A 3-way `$100,000` loop clears `$300,000` gross debt with `$0` USDG transferred.
3. **Partial Loop + Residual:** A 15-invoice graph with `$4,800,000` gross clears `$4,420,000` and transfers exactly `$380,000` net USDG.
4. **Replay Protection:** Submitting an already-settled `invoiceId` reverts cleanly.
5. **Gas Benchmark Output:** Logs gas used by `SolidityCycleBaseline` for 5, 10, 20, and 30 edges so we have verified numbers for the UI meter.
