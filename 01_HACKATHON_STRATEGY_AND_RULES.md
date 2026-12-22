# Arbitrum Open House São Paulo 2027 — Rules Card, Rubric & Demo Script

## 1. Official Rules Card (Verified Ground Truth)
* **Event:** Arbitrum Open House São Paulo: Online Buildathon (in collaboration with **Robinhood Chain**, powered by **HackQuest**).
* **Build Window:** **February 8 – February 28, 2027** (cutoff `23:59 BRT` / `Feb 28, 2027 03:01 UTC` – `Mar 1, 2027 02:59 UTC`). Submit at least 6 hours early.
* **Winners Announced:** **March 8, 2027**.
* **Prize Pool ($100,000 USDG total for Online Buildathon):**
  * **General Category:** 1st `$30,000` / 2nd `$15,000` / 3rd `$10,000` USDG
  * **Promising Products:** 1st `$7,000` / 2nd `$5,000` / 3rd `$3,000` USDG
  * **Milestone Grants:** Up to `$30,000` USDG (case-by-case)
  * **Founder House Seat:** Top winners earn a confirmed spot at the 3-day in-person Founder House in São Paulo (`$235,000` USDG pool).
* **Payout & Conditions:**
  * All prizes paid in **Paxos USDG** on Arbitrum One.
  * **Overall winners:** 50% upfront on signing grant agreement (includes Arbitrum-chain exclusivity); 50% on mainnet launch + agreed KPIs + Foundation future investment rights. *(Promising Products is exempt from those conditions.)*
* **Eligible Deployment Targets:** **Arbitrum Sepolia**, **Arbitrum One**, **Orbit chains**, **Robinhood Chain** (Chain ID `4663` mainnet / `46630` testnet).
* **Eligible Languages:** **Solidity** and **Arbitrum Stylus (Rust)**.
* **Bonus Factors:**
  * **Paxos USDG Integration:** Explicit *"extra consideration"* on HackQuest.
  * **Novelty:** Bonus consideration in official T&Cs.
  * **Reserved Slots:** At least 1 of 3 podium spots in Overall and Promising Products reserved for Arbitrum, and 1 of 3 for Robinhood Chain.
* **Pre-Existing Work:** Allowed if non-trivial development happens during Feb 8–28, 2027 with clear commit history.

---

## 2. Reconciled Judging Rubric (How Judges Score Us)
1. **Technical Implementation & Smart Contract Quality (25%):** Clean Solidity + Stylus Rust architecture, security invariants, zero-bug live deployment.
2. **Product-Market Fit & Real Problem Solving (25%):** Solves a clear, quantified pain point (trapped B2B/DAO working capital in circular payables) with measurable impact.
3. **Ecosystem & Host-Chain Alignment (20%):** Impossible/too expensive in pure Solidity (needs **Arbitrum Stylus**), settles natively in **Paxos USDG**.
4. **Innovation, Creativity & Novelty (15%):** Multilateral graph cycle-canceling onchain — zero duplicates in Open House history or HackQuest.
5. **Presentation Quality & Demo Clarity (15%):** Visual, clickable interactive graph that any non-technical judge understands in 10 seconds.

---

## 3. Exact 3-Minute Demo Video Script (For Judge Submission)
* **0:00–0:20 — The Hook:**
  * *"B2B suppliers, agencies, and DAOs lock billions in unpaid Net-30 invoices. Company A owes B, B owes C, and C owes A—nobody can pay until someone else pays first, even when the net debt is zero. Meet **CycleClear**."*
* **0:20–1:10 — The Interactive Visual "Wow" Moment:**
  * Open the **CycleClear** dashboard on Arbitrum Sepolia.
  * Load the **"15-Company Supply Chain Web"** preset showing **\$4.8M** in tangled colored debt arrows.
  * Click one node to add a live custom invoice, then click **"Clear Cycles in Stylus"**.
  * Watch the circular loops **pulse green, collapse, and vanish** on screen—shrinking **\$4.8M** down to just **\$380K** net residual (**92% capital freed**).
* **1:10–1:50 — Real Onchain USDG Settlement & Privacy Mode:**
  * Toggle **Privacy Mode** to show commit-blinded `keccak256` invoice hashes (zero commercial PII leaked onchain).
  * Click **"Settle Net in USDG"** → sign 1 transaction → show live **Arbiscan** confirmation settling only the \$380K net difference in **Paxos USDG** (plus optional Waiting-Pool Yield toggle).
* **1:50–2:30 — Why Arbitrum Stylus (Visual Gas Meter):**
  * Point to the **Stylus vs. Solidity Gauge** on screen: run the same 15-node graph against `SolidityCycleBaseline.sol` (hits gas wall / >10x cost) vs. `CycleSolver.rs` in **Arbitrum Stylus** (executes in milliseconds for fractions of a cent).
* **2:30–3:00 — Verification & Close:**
  * Show passing invariant test results (balance conservation = 100%), deployed contract addresses on Arbiscan, and GitHub repo link.
