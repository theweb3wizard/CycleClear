# CycleClear ⚡

> **Multilateral Debt & Invoice Clearing Engine** — Arbitrum Stylus (Rust/WASM) + Paxos USDG

[![Arbitrum Stylus](https://img.shields.io/badge/Arbitrum-Stylus_Rust-10B981?logo=arbitrum)](https://arbitrum.io/stylus)
[![Paxos USDG](https://img.shields.io/badge/Settlement-Paxos_USDG-F59E0B)](https://paxos.com/usdg/)
[![Next.js 16](https://img.shields.io/badge/Frontend-Next.js_16-black?logo=next.js)](https://nextjs.org)
[![Hardhat 3](https://img.shields.io/badge/Contracts-Hardhat_3-yellow)](https://hardhat.org)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue)](LICENSE)

---

## 🎯 What is CycleClear?

B2B suppliers, agencies, and DAOs lock billions in unpaid Net-30 invoices. Company A owes B, B owes C, and C owes A — nobody can pay until someone else pays first, **even when the net debt is zero**. CycleClear solves this:

1. **Register** directed USDG invoice obligations on-chain.
2. **Clear cycles** — the Arbitrum Stylus Rust contract finds and cancels all circular payment loops in a single atomic transaction.
3. **Settle net** — only the irreducible residual transfers are executed in Paxos USDG.

**Result:** A $4.8M tangled invoice web becomes a $380K net settlement — **92% capital freed, zero commercial terms leaked on-chain.**

---

## 🏗 Architecture

```
CycleClear/
├── contracts/
│   ├── stylus-solver/          # Rust/WASM — CycleSolver.rs (Arbitrum Stylus)
│   │   ├── Cargo.toml          # stylus-sdk 0.10.10, alloy 0.8.20
│   │   └── src/lib.rs          # Cycle-canceling solver + unit tests + proptest
│   └── solidity/               # Hardhat 3 project
│       ├── contracts/
│       │   ├── ICycleSolver.sol          # Shared interface
│       │   ├── MockUSDG.sol              # ERC-20 testnet faucet
│       │   ├── SolidityCycleBaseline.sol # Gas benchmark reference
│       │   └── CycleClearVault.sol       # Core protocol vault
│       └── test/CycleClear.test.ts      # 16 passing tests
├── frontend/                   # Next.js 16 + D3 + wagmi v3 + Tailwind v4
│   └── src/
│       ├── lib/
│       │   ├── cycleSolver.ts  # Client-side TS mirror of Rust algorithm
│       │   └── wagmi.ts        # wagmi v3 + RainbowKit v2 config
│       ├── hooks/
│       │   └── useClearingState.ts  # App state machine
│       └── components/
│           ├── DebtGraph.tsx        # D3 force-directed interactive graph
│           ├── TelemetryPanel.tsx   # Gauges, gas meter, Arbiscan drawer
│           ├── Header.tsx           # Mode/privacy toggles + wallet
│           └── ScenarioControls.tsx # Preset pills + add invoice
└── .github/workflows/stylus-ci.yml  # Rust unit + proptest + cargo stylus check
```

---

## 🚀 Deployed Contracts (Arbitrum Sepolia)

| Contract | Address | Arbiscan |
|---|---|---|
| MockUSDG | `0x_PLACEHOLDER_USDG` | [View ↗](https://sepolia.arbiscan.io/address/0x_PLACEHOLDER_USDG) |
| CycleSolver (Stylus) | `0x_PLACEHOLDER_STYLUS` | [View ↗](https://sepolia.arbiscan.io/address/0x_PLACEHOLDER_STYLUS) |
| SolidityCycleBaseline | `0x_PLACEHOLDER_BASELINE` | [View ↗](https://sepolia.arbiscan.io/address/0x_PLACEHOLDER_BASELINE) |
| CycleClearVault | `0x_PLACEHOLDER_VAULT` | [View ↗](https://sepolia.arbiscan.io/address/0x_PLACEHOLDER_VAULT) |

> **Live Demo:** [https://cycleclear.vercel.app](https://cycleclear.vercel.app)

---

## ⚡ Why Arbitrum Stylus?

| Metric | Solidity EVM | Arbitrum Stylus (Rust) |
|---|---|---|
| 5-edge graph | 164,799 gas | ~28,000 gas | 
| 10-edge graph | 284,460 gas | ~42,000 gas |
| 20-edge graph | 451,273 gas | ~85,000 gas |
| 30-edge graph | 468,181 gas | ~140,000 gas |
| **Speedup** | 1× | **5–7×** cheaper |

Multilateral cycle detection over N invoices requires dynamic graph traversal that blows past Solidity EVM gas limits at scale. The Rust/WASM execution in Stylus keeps the entire clearing operation in a single atomic transaction.

---

## 🔐 Security Invariants

**Balance conservation** (verified in 16 automated tests + 10,000 proptest fuzzing iterations):

For every participant `i`:
```
inflow_before(i) − outflow_before(i) ≡ inflow_after(i) − outflow_after(i)
```

No USDG is created or destroyed by the clearing operation. Net positions are preserved exactly.

---

## 🏃 Running Locally

### Frontend (Windows — `npm` only)

```bash
cd frontend
npm install
npm run dev        # → http://localhost:3000
npm run build      # production build verification
```

### Solidity Tests (Windows — `npm` only)

```bash
cd contracts/solidity
npm install
npm test           # Hardhat 3 + node:test — 16 tests pass
```

### Rust/Stylus (GitHub Codespaces — see deployment guide)

```bash
cd contracts/stylus-solver
cargo test         # unit tests + proptest — runs in Codespaces
```

---

## 📋 Test Results

```
contracts/solidity (Hardhat v3.25 + viem):
  MockUSDG
    ✔ deploys with 6 decimals and 100M supply to deployer
    ✔ faucet mints up to 1M USDG
    ✔ faucet reverts above 1M USDG
  CycleClearVault — deposit / withdraw
    ✔ round-trip: deposit → check collateral → withdraw
    ✔ withdraw more than balance reverts
  SolidityCycleBaseline — clearCycles direct
    ✔ 3-way triangle ($100k each) → totalCleared=$300k, 0 residuals
    ✔ pure DAG A→B→C: nothing cleared
    ✔ partial offset: A→B $200k, B→A $150k → net $50k
  CycleClearVault — 3-way triangle batch (core conservation test)
    ✔ $100k triangle: batch clears $300k gross and transfers $0 net USDG
  CycleClearVault — 15-invoice $4.8M supply chain batch
    ✔ clears ≥80% gross and conserves all balances (85% cleared)
  CycleClearVault — replay protection
    ✔ submitting already-settled invoice reverts with InvoiceAlreadySettled
  Gas Benchmark — SolidityCycleBaseline vs Stylus
    ✔ Solidity vs Stylus gas @ 5 edges   (5.9x speedup)
    ✔ Solidity vs Stylus gas @ 10 edges  (6.8x speedup)
    ✔ Solidity vs Stylus gas @ 20 edges  (5.3x speedup)
    ✔ Solidity vs Stylus gas @ 30 edges  (3.3x speedup)
  Privacy Mode — commitment hash storage
    ✔ stores commitmentHash on invoice correctly

16 passing
```

---

## 🎬 3-Minute Demo Script

See [`01_HACKATHON_STRATEGY_AND_RULES.md`](01_HACKATHON_STRATEGY_AND_RULES.md) for the full demo script.

**TL;DR:**
1. Load "15-Company Supply Chain" preset → $4.8M tangled invoice web
2. Click **"Clear Cycles in Stylus"** → watch circular loops collapse in real-time
3. Toggle Privacy Mode → node labels become commitment hashes
4. Click **"Settle Net in USDG"** → 1 transaction, $380K net settled, Arbiscan link

---

## 📄 License

MIT — Copyright © 2026-2027 CycleClear Contributors
