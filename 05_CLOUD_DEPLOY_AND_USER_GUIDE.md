# Zero-Local-Install Deployment & User Guide

> **For the User:** You do NOT need to install Rust, Cargo, Foundry, or Docker on your Windows PC. Everything complex runs in free cloud tools or your browser.

---

## Part 1: Deploying Solidity Contracts via Remix IDE (5 Minutes, In-Browser)
1. Get free **Arbitrum Sepolia ETH** from a public faucet (e.g., Alchemy / QuickNode / Chainlink Arbitrum Sepolia faucet).
2. Open **[https://remix.ethereum.org](https://remix.ethereum.org)** in your browser.
3. Copy-paste the contracts from `contracts/solidity/contracts/`:
   * `MockUSDG.sol`
   * `ICycleSolver.sol`
   * `SolidityCycleBaseline.sol`
   * `CycleClearVault.sol`
4. In Remix's **Solidity Compiler** tab, select `0.8.24` and click **Compile**.
5. In Remix's **Deploy & Run Transactions** tab:
   * Set Environment to **Injected Provider - MetaMask** (switched to **Arbitrum Sepolia**, Chain ID `421614`).
   * Deploy `MockUSDG` → copy its address.
   * Deploy `SolidityCycleBaseline` → copy its address (for gas comparison).
   * Deploy `CycleSolver` (from Part 2 below) → copy its Stylus address.
   * Deploy `CycleClearVault(usdgAddress, stylusSolverAddress)` → copy its address.

---

## Part 2: Compiling & Deploying Arbitrum Stylus (`CycleSolver.rs`) via GitHub Codespaces (Free Cloud, Zero Local Install)
1. Push this `CycleClear` folder to a GitHub repository.
2. On your GitHub repo page, click **Code → Codespaces → Create codespace on main** (free tier gives 60 hours/month—plenty!).
3. In the browser terminal inside Codespaces, run:
   ```bash
   # Install Rust + Stylus CLI inside the cloud container (NOT your PC)
   curl --proto '=https' --tlsv1.2 -sSf https://sh.rustup.rs | sh -s -- -y
   source $HOME/.cargo/env
   rustup target add wasm32-unknown-unknown
   cargo install --force cargo-stylus

   # Test the solver math
   cd contracts/stylus-solver
   cargo test

   # Check Stylus compatibility & deploy to Arbitrum Sepolia
   cargo stylus check --endpoint https://sepolia-rollup.arbitrum.io/rpc
   cargo stylus deploy --endpoint https://sepolia-rollup.arbitrum.io/rpc --private-key YOUR_TESTNET_PRIVATE_KEY
   ```
4. Copy the deployed **Stylus `CycleSolver` contract address** printed in the terminal.

---

## Part 3: Wiring & Running the Visual Frontend Locally (Only `npm` Needed!)
On your Windows PC inside `CycleClear/frontend/`:
1. Create `.env.local` with your deployed addresses:
   ```env
   NEXT_PUBLIC_CHAIN_ID=421614
   NEXT_PUBLIC_WALLETCONNECT_ID=your_walletconnect_project_id
   NEXT_PUBLIC_USDG_ADDRESS=0x...MockUSDG_deployed_address
   NEXT_PUBLIC_VAULT_ADDRESS=0x...CycleClearVault_deployed_address
   NEXT_PUBLIC_STYLUS_SOLVER_ADDRESS=0x...CycleSolver_deployed_address
   NEXT_PUBLIC_SOLIDITY_BASELINE_ADDRESS=0x...SolidityCycleBaseline_deployed_address
   ```
2. Run:
   ```bash
   npm install
   npm run dev
   ```
3. Open `http://localhost:3000` (and deploy to **Vercel** for free so judges have a live public URL!).
   ```bash
   # Production build verification (zero errors required):
   npm run build
   ```

---

## Part 4: Pre-Submission Checklist (Before Feb 28, 2027)
- [ ] All contracts verified on **Sepolia Arbiscan** (`sepolia.arbiscan.io`).
- [ ] Run at least **20+ real clearing transactions** on Arbitrum Sepolia using the UI so Arbiscan shows rich activity.
- [ ] Deploy frontend to **Vercel** and test every button, preset, Privacy Mode, and wallet transaction.
- [ ] Record the **3-minute demo video** following `01_HACKATHON_STRATEGY_AND_RULES.md`.
- [ ] Submit on **HackQuest** at least 6 hours before `Feb 28, 2027 23:59 BRT`.
