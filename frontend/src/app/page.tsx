"use client";

import dynamic from "next/dynamic";
import { useClearingState } from "@/hooks/useClearingState";
import Header from "@/components/Header";
import TelemetryPanel from "@/components/TelemetryPanel";
import ScenarioControls from "@/components/ScenarioControls";

// D3 must be client-side only (no SSR for canvas/SVG manipulation)
const DebtGraph = dynamic(() => import("@/components/DebtGraph"), { ssr: false });

export default function Dashboard() {
  const state = useClearingState();

  return (
    <div style={{
      display:        "flex",
      flexDirection:  "column",
      height:         "100vh",
      background:     "var(--color-background)",
      overflow:       "hidden",
    }}>
      {/* Top bar */}
      <Header
        mode={state.mode}
        privacyMode={state.privacyMode}
        onModeChange={state.setMode}
        onPrivacyChange={state.setPrivacy}
      />

      {/* Main content: graph (65%) + telemetry panel (35%) */}
      <div style={{
        display:  "flex",
        flex:     1,
        overflow: "hidden",
        gap:      "0",
      }}>

        {/* ── Center canvas ─────────────────────────────────────────────────── */}
        <div style={{
          flex:       "0 0 65%",
          position:   "relative",
          borderRight: "1px solid var(--color-border)",
          overflow:   "hidden",
        }}>
          {/* Graph */}
          {state.nodes.length > 0 ? (
            <DebtGraph
              nodes={state.nodes}
              edges={state.edges}
              clearedEdgeIds={state.clearedEdgeIds}
              privacyMode={state.privacyMode}
              phase={state.phase}
            />
          ) : (
            <EmptyGraphPlaceholder onLoadPreset={state.loadPreset} />
          )}

          {/* Scenario preset pills + add invoice */}
          <ScenarioControls
            currentPresetId={state.currentPreset?.id ?? null}
            nodes={state.nodes}
            onLoadPreset={state.loadPreset}
            onAddEdge={state.addEdge}
            onClearCanvas={state.clearCanvas}
          />

          {/* Phase overlay banner */}
          {(state.phase === "animating" || state.phase === "cleared" || state.phase === "settled") && (
            <div style={{
              position:   "absolute",
              top:        "16px",
              left:       "50%",
              transform:  "translateX(-50%)",
              background: state.phase === "settled"
                ? "rgba(16,185,129,0.15)"
                : "rgba(245,158,11,0.15)",
              border:  `1px solid ${state.phase === "settled" ? "var(--color-emerald)" : "var(--color-amber)"}`,
              borderRadius: "24px",
              padding:  "8px 20px",
              fontSize: "0.82rem",
              fontWeight: 600,
              color:    state.phase === "settled" ? "var(--color-emerald)" : "var(--color-amber)",
              backdropFilter: "blur(8px)",
              zIndex:   20,
            }}>
              {state.phase === "animating" && "⚡ Detecting & collapsing cycles…"}
              {state.phase === "cleared"   && `✓ ${state.result?.capitalFreedPct ?? 0}% capital freed — ready to settle`}
              {state.phase === "settled"   && "✅ Batch settled on Arbitrum — view Arbiscan proof ↓"}
            </div>
          )}
        </div>

        {/* ── Right telemetry panel ──────────────────────────────────────────── */}
        <div style={{
          flex:       "0 0 35%",
          padding:    "16px",
          overflow:   "auto",
          background: "var(--color-background)",
        }}>
          <TelemetryPanel
            phase={state.phase}
            result={state.result}
            privacyMode={state.privacyMode}
            txLogs={state.txLogs}
            onClear={state.runClearCycles}
            onSettle={state.settleOnchain}
            onReset={state.reset}
            onTogglePrivacy={() => state.setPrivacy(!state.privacyMode)}
            canClear={state.edges.length > 0 && state.phase === "idle"}
          />
        </div>
      </div>
    </div>
  );
}

function EmptyGraphPlaceholder({ onLoadPreset }: { onLoadPreset: (id: string) => void }) {
  return (
    <div style={{
      display:        "flex",
      flexDirection:  "column",
      alignItems:     "center",
      justifyContent: "center",
      height:         "100%",
      gap:            "16px",
      color:          "var(--color-text-dim)",
      padding:        "24px",
      textAlign:      "center",
    }}>
      <div style={{ fontSize: "3rem" }}>⬡</div>
      <div style={{ fontSize: "1rem", fontWeight: 600, color: "var(--color-text)" }}>
        Load a scenario to begin
      </div>
      <div style={{ fontSize: "0.82rem", maxWidth: "320px" }}>
        Choose a preset below or build a custom invoice graph by adding edges between nodes.
      </div>
      <div style={{ display: "flex", gap: "10px", flexWrap: "wrap", justifyContent: "center", marginTop: "8px" }}>
        {["triangle", "supply-chain", "cross-border"].map((id) => (
          <button
            key={id}
            onClick={() => onLoadPreset(id)}
            className="btn-primary btn-ghost"
            style={{ fontSize: "0.8rem" }}
          >
            {id === "triangle"      ? "3-Way Loop"     : ""}
            {id === "supply-chain"  ? "Supply Chain"   : ""}
            {id === "cross-border"  ? "Cross-Border"   : ""}
          </button>
        ))}
      </div>
    </div>
  );
}
