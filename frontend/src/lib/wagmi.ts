/**
 * wagmi v3 + RainbowKit v2 configuration
 * Targets Arbitrum Sepolia (testnet) and Arbitrum One (mainnet).
 */
import { getDefaultConfig } from "@rainbow-me/rainbowkit";
import { arbitrum, arbitrumSepolia } from "wagmi/chains";

export const wagmiConfig = getDefaultConfig({
  appName:        "CycleClear",
  appDescription: "Multilateral Debt & Invoice Clearing Engine on Arbitrum Stylus",
  appUrl:         "https://cycleclear.vercel.app",
  appIcon:        "/logo.png",
  projectId:      process.env.NEXT_PUBLIC_WALLETCONNECT_ID ?? "demo-project-id",
  chains:         [arbitrumSepolia, arbitrum],
  ssr:            true,
});

// Contract addresses — override with deployed values in .env.local
export const CONTRACT_ADDRESSES = {
  usdg:            (process.env.NEXT_PUBLIC_USDG_ADDRESS            ?? "0x0000000000000000000000000000000000000000") as `0x${string}`,
  vault:           (process.env.NEXT_PUBLIC_VAULT_ADDRESS           ?? "0x0000000000000000000000000000000000000000") as `0x${string}`,
  stylusSolver:    (process.env.NEXT_PUBLIC_STYLUS_SOLVER_ADDRESS    ?? "0x0000000000000000000000000000000000000000") as `0x${string}`,
  solidityBaseline:(process.env.NEXT_PUBLIC_SOLIDITY_BASELINE_ADDRESS ?? "0x0000000000000000000000000000000000000000") as `0x${string}`,
};

// Minimal ABIs for UI interactions
export const VAULT_ABI = [
  {
    "inputs": [{"internalType": "uint256", "name": "amount", "type": "uint256"}],
    "name": "depositUSDG",
    "outputs": [],
    "stateMutability": "nonpayable",
    "type": "function"
  },
  {
    "inputs": [
      {"internalType": "address", "name": "creditor", "type": "address"},
      {"internalType": "uint128", "name": "amount", "type": "uint128"},
      {"internalType": "bytes32", "name": "commitmentHash", "type": "bytes32"}
    ],
    "name": "registerInvoice",
    "outputs": [{"internalType": "bytes32", "name": "invoiceId", "type": "bytes32"}],
    "stateMutability": "nonpayable",
    "type": "function"
  },
  {
    "inputs": [
      {"internalType": "bytes32[]", "name": "invoiceIds", "type": "bytes32[]"},
      {"internalType": "address[]", "name": "participants", "type": "address[]"}
    ],
    "name": "executeClearingBatch",
    "outputs": [],
    "stateMutability": "nonpayable",
    "type": "function"
  },
  {
    "inputs": [{"internalType": "address", "name": "participant", "type": "address"}],
    "name": "getCollateral",
    "outputs": [{"internalType": "uint256", "name": "", "type": "uint256"}],
    "stateMutability": "view",
    "type": "function"
  },
  {
    "anonymous": false,
    "inputs": [
      {"indexed": true,  "internalType": "bytes32", "name": "batchId",        "type": "bytes32"},
      {"indexed": false, "internalType": "uint128", "name": "totalGross",      "type": "uint128"},
      {"indexed": false, "internalType": "uint128", "name": "totalCleared",    "type": "uint128"},
      {"indexed": false, "internalType": "uint128", "name": "netSettledUSDG",  "type": "uint128"},
      {"indexed": false, "internalType": "uint256", "name": "invoiceCount",    "type": "uint256"}
    ],
    "name": "BatchCleared",
    "type": "event"
  }
] as const;

export const USDG_ABI = [
  {
    "inputs": [
      {"internalType": "address", "name": "to",     "type": "address"},
      {"internalType": "uint256", "name": "amount", "type": "uint256"}
    ],
    "name": "faucet",
    "outputs": [],
    "stateMutability": "nonpayable",
    "type": "function"
  },
  {
    "inputs": [
      {"internalType": "address", "name": "spender", "type": "address"},
      {"internalType": "uint256", "name": "amount",  "type": "uint256"}
    ],
    "name": "approve",
    "outputs": [{"internalType": "bool", "name": "", "type": "bool"}],
    "stateMutability": "nonpayable",
    "type": "function"
  },
  {
    "inputs": [{"internalType": "address", "name": "account", "type": "address"}],
    "name": "balanceOf",
    "outputs": [{"internalType": "uint256", "name": "", "type": "uint256"}],
    "stateMutability": "view",
    "type": "function"
  }
] as const;
