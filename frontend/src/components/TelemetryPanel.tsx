"use client";

import { Zap, TrendingDown, ExternalLink, RotateCcw, Eye, EyeOff, Loader2 } from "lucide-react";
import type { ClearingResult } from "@/lib/cycleSolver";
import { formatUSDG } from "@/lib/cycleSolver";
import type { ClearingPhase } from "@/hooks/useClearingState";

interface TelemetryPanelProps {
  phase:          ClearingPhase;
  result:         ClearingResult | null;
  privacyMode:    boolean;
  txLogs:         { label: string; txHash: string; arbiscanUrl: string }[];
  onClear:        () => void;
  onSettle:       () => void;
  onReset:        () => void;
  onTogglePrivacy: () => void;
  canClear:       boolean;
}

// Hardcoded gas reference numbers from Arbitrum Sepolia deployment
const GAS_DATA = [
  { edges: 5,  solidity: 164_799, stylus: 28_000 },
  { edges: 10, solidity: 284_460, stylus: 42_000 },
  { edges: 20, solidity: 451_273, stylus: 85_000 },
  { edges: 30, solidity: 468_181, stylus: 140_000 },
];

export default function TelemetryPanel({
  phase, result, privacyMode, txLogs,
  onClear, onSettle, onReset, onTogglePrivacy, canClear,
}: TelemetryPanelProps) {
  const isComputing  = phase === "computing";
  const isAnimating  = phase === "animating";
  const isCleared    = phase === "cleared";
  const isSettling   = phase === "settling";
  const isSettled    = phase === "settled";

  const capitalFreedPct = result?.capitalFreedPct ?? 0;
  const circumference   = 2 * Math.PI * 45; // r=45
  const offset          = circumference - (capitalFreedPct / 100) * circumference;

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "12px", height: "100%", overflow: "auto" }}>

      {/* ── CTA Buttons ─────────────────────────────────────────────────────── */}
      <div style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
        <button
          className="btn-primary btn-clear"
          disabled={!canClear || isComputing || isAnimating || isSettling}
          onClick={onClear}
        >
          {(isComputing || isAnimating) ? (
            <Loader2 size={16} style={{ animation: "spin 1s linear infinite" }} />
          ) : (
            <Zap size={16} />
          )}
          {isComputing ? "Computing…" : isAnimating ? "Animating…" : "Clear Cycles in Stylus"}
        </button>

        <button
          className="btn-primary btn-settle"
          disabled={!isCleared && !isSettled}
          onClick={onSettle}
        >
          {isSettling ? (
            <Loader2 size={16} style={{ animation: "spin 1s linear infinite" }} />
          ) : (
            <TrendingDown size={16} />
          )}
          {isSettling ? "Signing…" : "Settle Net in USDG"}
        </button>

        <div style={{ display: "flex", gap: "8px" }}>
          <button
            className="btn-primary btn-ghost"
            style={{ flex: 1, fontSize: "0.8rem" }}
            onClick={onReset}
          >
            <RotateCcw size={14} /> Reset
          </button>
          <button
            className="btn-primary btn-ghost"
            style={{ flex: 1, fontSize: "0.8rem" }}
            onClick={onTogglePrivacy}
          >
            {privacyMode ? <Eye size={14} /> : <EyeOff size={14} />}
            {privacyMode ? "Public" : "Private"}
          </button>
        </div>
      </div>

      {/* ── Card 1: Capital Freed Gauge ─────────────────────────────────────── */}
      <div className="card-glass" style={{ padding: "16px" }}>
        <h3 style={{ color: "var(--color-text-dim)", fontSize: "0.75rem", textTransform: "uppercase", letterSpacing: "0.08em", margin: "0 0 12px" }}>
          Capital Freed
        </h3>

        <div style={{ display: "flex", alignItems: "center", gap: "16px" }}>
          {/* Circular progress ring */}
          <svg width="100" height="100" style={{ flexShrink: 0 }}>
            <circle cx="50" cy="50" r="45" fill="none" stroke="var(--color-border)" strokeWidth="6" />
            <circle
              cx="50" cy="50" r="45"
              fill="none"
              stroke="var(--color-emerald)"
              strokeWidth="6"
              strokeLinecap="round"
              strokeDasharray={circumference}
              strokeDashoffset={result ? offset : circumference}
              transform="rotate(-90 50 50)"
              style={{ transition: "stroke-dashoffset 1.2s ease-out" }}
            />
            <text x="50" y="50" textAnchor="middle" dominantBaseline="middle"
              fill="var(--color-emerald)" fontSize="18" fontWeight="700">
              {capitalFreedPct}%
            </text>
          </svg>

          <div style={{ flex: 1 }}>
            <div style={{ marginBottom: "8px" }}>
              <div style={{ color: "var(--color-text-dim)", fontSize: "0.7rem" }}>Gross Locked</div>
              <div style={{ color: "var(--color-text)", fontSize: "0.95rem", fontWeight: 600 }}>
                {result ? formatUSDG(result.totalGross) : "—"}
              </div>
            </div>
            <div style={{ marginBottom: "8px" }}>
              <div style={{ color: "var(--color-text-dim)", fontSize: "0.7rem" }}>Net Required</div>
              <div style={{ color: "var(--color-amber)", fontSize: "0.95rem", fontWeight: 600 }}>
                {result
                  ? formatUSDG(result.totalGross - result.totalCleared)
                  : "—"}
              </div>
            </div>
            <div>
              <div style={{ color: "var(--color-text-dim)", fontSize: "0.7rem" }}>Cleared</div>
              <div style={{ color: "var(--color-emerald)", fontSize: "0.95rem", fontWeight: 600 }}>
                {result ? formatUSDG(result.totalCleared) : "—"}
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* ── Card 2: Stylus vs Solidity Gas Meter ───────────────────────────── */}
      <div className="card-glass" style={{ padding: "16px" }}>
        <h3 style={{ color: "var(--color-text-dim)", fontSize: "0.75rem", textTransform: "uppercase", letterSpacing: "0.08em", margin: "0 0 12px" }}>
          ⚡ Stylus vs Solidity Gas
        </h3>
        {GAS_DATA.map(({ edges, solidity, stylus }) => {
          const maxGas = solidity;
          const solidityPct = 100;
          const stylusPct   = Math.round((stylus / maxGas) * 100);
          return (
            <div key={edges} style={{ marginBottom: "12px" }}>
              <div style={{ display: "flex", justifyContent: "space-between", fontSize: "0.72rem", color: "var(--color-text-dim)", marginBottom: "4px" }}>
                <span>{edges} edges</span>
                <span style={{ color: "var(--color-cyan)" }}>{(solidity / stylus).toFixed(1)}x cheaper</span>
              </div>
              <div style={{ display: "flex", flexDirection: "column", gap: "3px" }}>
                <div style={{ display: "flex", alignItems: "center", gap: "6px" }}>
                  <div style={{ width: "54px", fontSize: "0.68rem", color: "var(--color-text-dim)", flexShrink: 0 }}>Solidity</div>
                  <div style={{ flex: 1, background: "var(--color-border)", borderRadius: "3px", height: "10px", overflow: "hidden" }}>
                    <div style={{ width: `${solidityPct}%`, height: "100%", background: "#EF4444", borderRadius: "3px" }} />
                  </div>
                  <div style={{ fontSize: "0.68rem", color: "#EF4444", width: "52px", textAlign: "right" }}>
                    {(solidity / 1000).toFixed(0)}K
                  </div>
                </div>
                <div style={{ display: "flex", alignItems: "center", gap: "6px" }}>
                  <div style={{ width: "54px", fontSize: "0.68rem", color: "var(--color-text-dim)", flexShrink: 0 }}>Stylus ⚡</div>
                  <div style={{ flex: 1, background: "var(--color-border)", borderRadius: "3px", height: "10px", overflow: "hidden" }}>
                    <div style={{ width: `${stylusPct}%`, height: "100%", background: "var(--color-cyan)", borderRadius: "3px" }} />
                  </div>
                  <div style={{ fontSize: "0.68rem", color: "var(--color-cyan)", width: "52px", textAlign: "right" }}>
                    {(stylus / 1000).toFixed(0)}K
                  </div>
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {/* ── Card 3: USDG Yield Toggle ──────────────────────────────────────── */}
      <div className="card-glass" style={{ padding: "16px" }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <div>
            <div style={{ fontSize: "0.8rem", fontWeight: 600, color: "var(--color-text)" }}>
              Auto-Earn Yield
            </div>
            <div style={{ fontSize: "0.72rem", color: "var(--color-text-dim)" }}>
              On escrowed USDG • ~4.2% APY
            </div>
          </div>
          <YieldToggle />
        </div>
      </div>

      {/* ── Card 4: Live Ledger & Arbiscan Proof ──────────────────────────── */}
      {txLogs.length > 0 && (
        <div className="card-glass" style={{ padding: "16px" }}>
          <h3 style={{ color: "var(--color-text-dim)", fontSize: "0.75rem", textTransform: "uppercase", letterSpacing: "0.08em", margin: "0 0 10px" }}>
            Arbiscan Proof
          </h3>
          <div style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
            {txLogs.slice(0, 5).map((log, i) => (
              <a
                key={i}
                href={log.arbiscanUrl}
                target="_blank"
                rel="noopener noreferrer"
                style={{
                  display:        "flex",
                  justifyContent: "space-between",
                  alignItems:     "center",
                  padding:        "8px 10px",
                  background:     "var(--color-background)",
                  borderRadius:   "6px",
                  border:         "1px solid var(--color-border)",
                  textDecoration: "none",
                  color:          "var(--color-cyan)",
                  fontSize:       "0.75rem",
                  transition:     "border-color 150ms",
                }}
              >
                <span style={{ color: "var(--color-text)", fontSize: "0.72rem" }}>
                  {log.label}
                </span>
                <div style={{ display: "flex", alignItems: "center", gap: "4px", flexShrink: 0 }}>
                  <span>{log.txHash.slice(0, 8)}…</span>
                  <ExternalLink size={12} />
                </div>
              </a>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

function YieldToggle() {
  const [on, setOn] = useState(false);
  return (
    <div
      className={`toggle-track ${on ? "on" : ""}`}
      onClick={() => setOn((v) => !v)}
      role="switch"
      aria-checked={on}
      tabIndex={0}
    >
      <div className="toggle-thumb" />
    </div>
  );
}

// Need useState for the toggle — import it
import { useState } from "react";
