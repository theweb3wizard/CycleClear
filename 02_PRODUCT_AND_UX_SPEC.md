# Product & Visual UX Specification — CycleClear

> **Design Principle:** A judge or first-time visitor must understand **CycleClear** in 10 seconds by looking at the screen and clicking buttons—**zero terminal output, zero raw hex dumps, zero quant jargon**.

---

## 1. Visual Aesthetic & Layout
* **Theme:** Clean, high-contrast dark institutional fintech UI (deep slate `#0B0F17` background, crisp `#131A26` glass cards, emerald `#10B981` for cleared cycles, amber `#F59E0B` for net residuals, cyan `#06B6D4` for Stylus metrics).
* **3-Zone Single-Screen Dashboard Layout (Desktop-First, Responsive):**
  1. **Top Bar (Header):**
     * **CycleClear** logo + subtle badge: `Arbitrum Stylus + Paxos USDG`
     * **Mode Switcher:** `Interactive Simulator (Instant)` vs. `Live Arbitrum Sepolia (Onchain)`
     * **Privacy Mode Toggle:** `Public Labels` ↔ `Commit-Blinded (ZK/Hash)`
     * **Connect Wallet** button (`wagmi` + RainbowKit / injected MetaMask) + Mint Test USDG button (when on Sepolia).
  2. **Center Canvas (65% width) — Interactive D3 Force-Directed Debt Graph:**
     * Built with **D3.js** (`d3-force`, `d3-zoom`, SVG markers for directional arrows).
     * **Nodes:** Businesses / DAOs / Wallets (draggable! Hovering shows: Total Owed, Total Receivable, **Net Position**).
     * **Edges (Arrows):** Unpaid invoices (`From → To`, labeled with USDG amount, e.g., `$250k`).
     * **Interactive Controls Overlay (Bottom-Left of Canvas):**
       * **Scenario Presets Dropdown / Pills:**
         1. *3-Way Agency Loop* (`$300K` gross → `$0` net — instant 100% clear!)
         2. *15-Company Supply Chain* (`$4.80M` gross → `$380K` net — 92% cleared)
         3. *Cross-Border Vendor Web* (`$1.95M` gross → `$290K` net — 85% cleared)
         4. *Clear Canvas / Build Custom*
       * **"+ Add Invoice" Quick Bar:** Select `Debtor`, `Creditor`, `Amount (USDG)` (or click two nodes directly on the graph!) → adds edge live with smooth animation.
     * **Animated Clearing Sequence (The "Wow" Moment):**
       * Clicking **"Clear Cycles in Stylus"** triggers a 2.5-second choreographed animation:
         1. Detected cycles highlight in **glowing emerald green**.
         2. Cycle edges pulse and shrink to `$0` (fade out with a counter ticking down).
         3. Only the **minimal net residual edges** remain in **amber**, ready for USDG settlement.
  3. **Right Telemetry & Action Panel (35% width):**
     * **Primary CTA Stack:**
       * `1. Clear Cycles in Stylus` (computes & verifies cycle cancellation)
       * `2. Settle Net in USDG` (executes atomic USDG settlement onchain or simulates it)
       * `Reset Scenario` button
     * **Card 1 — Capital Freed Gauge (Animated Progress Ring / Bar):**
       * Shows **Gross Locked Invoices** vs. **Net USDG Required** vs. **Capital Freed (%)**.
       * Example: `$4,800,000 Locked → $380,000 Net Settled (92.1% Debt Eliminated)`.
     * **Card 2 — Stylus vs. Solidity Benchmark Meter:**
       * Visual side-by-side bar chart comparing gas cost & execution feasibility of the current graph size:
         * `Arbitrum Stylus (Rust/WASM)`: e.g. `~85,000 gas ($0.004)` ✅
         * `Solidity EVM Baseline`: e.g. `~2,400,000 gas / Out of Gas at 25+ edges` ❌
     * **Card 3 — USDG Waiting-Pool Yield Toggle:**
       * Toggle: *"Auto-Earn Yield on Escrowed USDG"* — displays simulated/real APY earned on posted USDG collateral while awaiting clearing windows.
     * **Card 4 — Live Ledger & Arbiscan Proof Drawer:**
       * Clean table of cleared cycles + net transfers, each with a clickable **View on Arbiscan ↗** link when executed onchain.

---

## 2. Privacy Mode Behavior
When the user toggles **Privacy Mode (`Commit-Blinded`)**:
* Node names morph smoothly from `"Acme Logistics"` → `"0x7f3a...91c2"`
* Invoice amounts on edges mask behind `keccak256(salt + invoice)` commitment badges (`Commit #0x9a4b...`), demonstrating visually that **commercial terms stay private while net USDG deltas remain verifiable**.

---

## 3. Technical Frontend Requirements for the Agent
* **Framework:** Next.js 14/15 (App Router, TypeScript).
* **Styling:** Tailwind CSS + `lucide-react` icons.
* **Graphing:** `d3` (`@types/d3`) for the interactive force-directed SVG graph, drag physics, curved multi-edges (so bidirectional `A→B` and `B→A` arrows never overlap!), and smooth D3 transitions.
* **Web3:** `wagmi` v2 + `viem` v2 targeting **Arbitrum Sepolia (`421614`)** and **Arbitrum One (`42161`)**.
* **Client-Side Mirror Solver:** Implement the exact same deterministic TypeScript cycle-canceling solver in `frontend/src/lib/cycleSolver.ts` so **Interactive Simulator Mode** gives instant, mathematically identical previews before the user clicks **Settle Onchain**.
