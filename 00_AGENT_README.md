# CycleClear — Master Build Agent Prompt & Execution Guide

> **READ ALL `.md` FILES IN THIS FOLDER BEFORE WRITING CODE.**
> This folder (`CycleClear`) is the complete specification for our **Arbitrum Open House São Paulo Online Buildathon (Feb 8–28, 2027)** entry.

---

## 1. Mission Summary
Build **CycleClear**: a **highly visual, interactive, non-custodial Multilateral Debt & Invoice Clearing Engine** powered by **Arbitrum Stylus (Rust/WASM)**, **Solidity**, and **Paxos USDG**, with a **Next.js + React + D3 + wagmi/viem** interactive graph dashboard.

### Non-Negotiable Product Rules
1. **Zero Terminal Jargon in the UI:** Judges must be able to hop onto the web dashboard, click nodes to create invoices, pick preset scenarios, toggle Privacy Mode, and click **"Clear Cycles in Stylus"** → **"Settle Net in USDG"** with animated visual feedback and real Arbiscan transaction links.
2. **100% Self-Testable:** Do NOT assume external users or external B2B partners. Everything must be demonstrable and verifiable onchain using built-in interactive scenarios and automated tests.
3. **Host-Chain Moat:** The graph cycle-canceling solver (`CycleSolver.rs`) MUST be written in **Arbitrum Stylus (Rust)** because multilateral cycle detection over N invoices blows past Solidity EVM gas limits. The Solidity vault (`CycleClearVault.sol`) MUST call the Stylus contract and settle net residuals in **Paxos USDG**.

---

## 2. Local Environment Constraints (CRITICAL)
Read this carefully before running any terminal commands:
* **Installed locally on this Windows machine:** `node`, `npm`, `git`.
* **NOT installed locally:** `cargo`, `rustc`, `forge` (Foundry), `docker`, `pnpm`.
* **DO NOT** attempt to install Rust, Cargo, Foundry, or Docker onto this machine. The user explicitly wants **zero complex local toolchain installations**.

### How You Must Handle Each Stack
1. **Frontend (`frontend/` — Next.js, React, D3, Tailwind, wagmi, viem):**
   * Build, install, run, and test **100% locally** using `npm` (`npx create-next-app@latest`, `npm install`, `npm run dev`, `npm run build`).
   * Include a **Simulation Mode + Live Onchain Mode** toggle in the UI so the interactive D3 graph, animations, and math work smoothly even before/without wallet connection, AND execute real Arbitrum Sepolia / Arbitrum One transactions when connected via wagmi.
2. **Solidity Contracts (`contracts/solidity/` — `CycleClearVault.sol`, `MockUSDG.sol`, `ICycleSolver.sol`, `SolidityCycleBaseline.sol`):**
   * Write clean, production-grade Solidity `^0.8.24` contracts.
   * Set up a **pure-`npm` Hardhat** (or Hardhat + `viem`) test suite so Solidity compiles and runs unit/invariant tests locally using **only `npm`** (no `forge` needed!).
   * Also keep contracts Remix-compatible (single-file flattened or clean imports) and document the 1-click **Remix IDE** deployment steps in `05_CLOUD_DEPLOY_AND_USER_GUIDE.md`.
3. **Arbitrum Stylus Rust (`contracts/stylus-solver/` — `CycleSolver.rs`):**
   * Write the complete, clean, idiomatic `stylus-sdk` Rust crate (`Cargo.toml`, `src/lib.rs`, unit tests, `proptest` invariants).
   * Write a **GitHub Actions workflow** (`.github/workflows/stylus-ci.yml`) that compiles, tests, and checks `cargo stylus check` in GitHub's free cloud runners on every push.
   * Write clear instructions in `05_CLOUD_DEPLOY_AND_USER_GUIDE.md` so the user can open **GitHub Codespaces** (free browser cloud) and run 2–3 copy-paste commands to deploy `CycleSolver.rs` to **Arbitrum Sepolia** with zero local setup.

---

## 3. Target Repository Structure
Create this exact layout inside `CycleClear/`:

```text
CycleClear/
├── 00_AGENT_README.md                  # (this file)
├── 01_HACKATHON_STRATEGY_AND_RULES.md  # Rules Card, rubric, 3-min demo script
├── 02_PRODUCT_AND_UX_SPEC.md           # Full UI/UX, D3 graph, presets, gauges
├── 03_STYLUS_RUST_ARCHITECTURE.md      # CycleSolver.rs algorithm, ABI, benchmarks
├── 04_SOLIDITY_AND_USDG_CONTRACTS.md   # CycleClearVault.sol, MockUSDG.sol, tests
├── 05_CLOUD_DEPLOY_AND_USER_GUIDE.md   # Remix + GitHub Codespaces guide for user
├── .github/
│   └── workflows/
│       └── stylus-ci.yml               # Cloud CI for Rust/Stylus + Hardhat tests
├── contracts/
│   ├── stylus-solver/                  # Rust Stylus crate (Cargo.toml, src/lib.rs)
│   └── solidity/                       # Hardhat project (contracts/, test/, scripts/)
├── frontend/                           # Next.js + React + D3 + wagmi + Tailwind
└── README.md                           # Judge-facing repo README with Arbiscan links
```

---

## 4. Recommended Build Order
1. **Step 1:** Read all 6 `.md` files in this folder (`00` through `05`).
2. **Step 2:** Create `contracts/stylus-solver/` (`Cargo.toml`, `src/lib.rs` with full cycle-canceling solver + unit tests) and `.github/workflows/stylus-ci.yml`.
3. **Step 3:** Create `contracts/solidity/` with Hardhat (`npm` only), `ICycleSolver.sol`, `CycleClearVault.sol`, `MockUSDG.sol`, `SolidityCycleBaseline.sol` (for gas comparison), and comprehensive local `npm test` suites proving balance conservation.
4. **Step 4:** Create `frontend/` with Next.js App Router, Tailwind CSS, D3.js force-directed interactive debt graph, wagmi + viem + RainbowKit/ConnectKit, 1-click presets, Privacy Mode, animated cycle-collapse, Capital Freed & Stylus-vs-Solidity gauges, and Arbiscan tx drawer.
5. **Step 5:** Run `npm test` in `contracts/solidity/` and `npm run build` in `frontend/` to verify zero errors.
6. **Step 6:** Update `README.md` and `05_CLOUD_DEPLOY_AND_USER_GUIDE.md` with exact deployed-address placeholders and copy-paste commands for the user.
