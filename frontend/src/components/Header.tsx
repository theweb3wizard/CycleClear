"use client";

import { ConnectButton } from "@rainbow-me/rainbowkit";
import { useAccount, useChainId } from "wagmi";
import { Zap } from "lucide-react";
import type { AppMode } from "@/hooks/useClearingState";

interface HeaderProps {
  mode:        AppMode;
  privacyMode: boolean;
  onModeChange:    (m: AppMode) => void;
  onPrivacyChange: (v: boolean) => void;
}

export default function Header({ mode, privacyMode, onModeChange, onPrivacyChange }: HeaderProps) {
  const { isConnected } = useAccount();
  const chainId         = useChainId();
  const isCorrectChain  = chainId === 421614 || chainId === 42161;

  return (
    <header style={{
      display:         "flex",
      alignItems:      "center",
      justifyContent:  "space-between",
      padding:         "14px 24px",
      background:      "var(--color-surface)",
      borderBottom:    "1px solid var(--color-border)",
      flexWrap:        "wrap",
      gap:             "12px",
    }}>
      {/* Logo */}
      <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
        <div style={{
          width: "36px", height: "36px",
          background: "linear-gradient(135deg, var(--color-emerald), var(--color-cyan))",
          borderRadius: "10px",
          display: "flex", alignItems: "center", justifyContent: "center",
        }}>
          <Zap size={18} color="white" />
        </div>
        <div>
          <div style={{ fontWeight: 700, fontSize: "1.1rem", letterSpacing: "-0.02em", color: "var(--color-text)" }}>
            CycleClear
          </div>
          <div style={{ fontSize: "0.68rem", color: "var(--color-text-dim)", letterSpacing: "0.04em" }}>
            Arbitrum Stylus + Paxos USDG
          </div>
        </div>
      </div>

      {/* Mode switcher */}
      <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
        <span style={{ fontSize: "0.75rem", color: "var(--color-text-dim)" }}>Mode:</span>
        <div style={{
          display:      "flex",
          background:   "var(--color-background)",
          border:       "1px solid var(--color-border)",
          borderRadius: "8px",
          overflow:     "hidden",
        }}>
          {(["simulator", "onchain"] as AppMode[]).map((m) => (
            <button
              key={m}
              onClick={() => onModeChange(m)}
              style={{
                padding:    "6px 14px",
                fontSize:   "0.78rem",
                fontWeight: mode === m ? 600 : 400,
                border:     "none",
                cursor:     "pointer",
                background: mode === m ? "var(--color-emerald)" : "transparent",
                color:      mode === m ? "white" : "var(--color-text-dim)",
                transition: "all 150ms",
              }}
            >
              {m === "simulator" ? "⚡ Simulator" : "🔗 Live Onchain"}
            </button>
          ))}
        </div>

        {/* Privacy toggle */}
        <div style={{ display: "flex", alignItems: "center", gap: "6px" }}>
          <span style={{ fontSize: "0.75rem", color: "var(--color-text-dim)" }}>Privacy:</span>
          <div
            className={`toggle-track ${privacyMode ? "on" : ""}`}
            onClick={() => onPrivacyChange(!privacyMode)}
            role="switch"
            aria-checked={privacyMode}
            tabIndex={0}
          >
            <div className="toggle-thumb" />
          </div>
          <span style={{ fontSize: "0.73rem", color: privacyMode ? "var(--color-emerald)" : "var(--color-text-dim)" }}>
            {privacyMode ? "Commit-Blinded" : "Public"}
          </span>
        </div>
      </div>

      {/* Wallet */}
      <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
        {isConnected && !isCorrectChain && (
          <div style={{
            padding:      "5px 10px",
            background:   "rgba(239,68,68,0.15)",
            border:       "1px solid #EF4444",
            borderRadius: "6px",
            fontSize:     "0.72rem",
            color:        "#EF4444",
          }}>
            Switch to Arbitrum
          </div>
        )}
        <ConnectButton
          accountStatus="avatar"
          chainStatus="icon"
          showBalance={false}
        />
      </div>
    </header>
  );
}
