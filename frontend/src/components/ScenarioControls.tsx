"use client";

import { useState } from "react";
import { Plus, ChevronDown, Trash2 } from "lucide-react";
import { PRESETS, type ParticipantNode, type InvoiceEdge } from "@/lib/cycleSolver";
import { formatUSDG } from "@/lib/cycleSolver";

interface ScenarioControlsProps {
  currentPresetId: string | null;
  nodes:           ParticipantNode[];
  onLoadPreset:    (id: string) => void;
  onAddEdge:       (edge: InvoiceEdge) => void;
  onClearCanvas:   () => void;
}

export default function ScenarioControls({
  currentPresetId, nodes, onLoadPreset, onAddEdge, onClearCanvas,
}: ScenarioControlsProps) {
  const [showAddInvoice, setShowAddInvoice] = useState(false);
  const [fromIdx, setFromIdx]               = useState(0);
  const [toIdx, setToIdx]                   = useState(1);
  const [amountStr, setAmountStr]           = useState("100000");

  const handleAdd = () => {
    const amount = Math.round(parseFloat(amountStr) * 1_000_000);
    if (isNaN(amount) || amount <= 0 || fromIdx === toIdx) return;
    onAddEdge({ from: fromIdx, to: toIdx, amount: BigInt(amount) });
    setShowAddInvoice(false);
    setAmountStr("100000");
  };

  return (
    <div style={{
      position:     "absolute",
      bottom:       "16px",
      left:         "16px",
      right:        "16px",
      display:      "flex",
      flexWrap:     "wrap",
      alignItems:   "flex-end",
      gap:          "10px",
      zIndex:       10,
    }}>
      {/* Preset pills */}
      <div style={{ display: "flex", flexWrap: "wrap", gap: "6px" }}>
        {PRESETS.map((preset) => (
          <button
            key={preset.id}
            onClick={() => onLoadPreset(preset.id)}
            style={{
              padding:      "6px 12px",
              borderRadius: "20px",
              fontSize:     "0.75rem",
              fontWeight:   currentPresetId === preset.id ? 600 : 400,
              border:       `1px solid ${currentPresetId === preset.id ? "var(--color-emerald)" : "var(--color-border)"}`,
              background:   currentPresetId === preset.id
                ? "rgba(16,185,129,0.15)"
                : "rgba(19,26,38,0.85)",
              color:   currentPresetId === preset.id ? "var(--color-emerald)" : "var(--color-text-dim)",
              cursor:  "pointer",
              backdropFilter: "blur(8px)",
              transition: "all 150ms",
            }}
          >
            {preset.name}
            <span style={{ color: "var(--color-text-dim)", marginLeft: "4px", fontWeight: 400, fontSize: "0.7rem" }}>
              {preset.grossLabel}
            </span>
          </button>
        ))}

        <button
          onClick={onClearCanvas}
          style={{
            padding:      "6px 12px",
            borderRadius: "20px",
            fontSize:     "0.75rem",
            border:       "1px solid var(--color-border)",
            background:   "rgba(19,26,38,0.85)",
            color:        "var(--color-text-dim)",
            cursor:       "pointer",
            backdropFilter: "blur(8px)",
            display:      "flex",
            alignItems:   "center",
            gap:          "4px",
          }}
        >
          <Trash2 size={12} /> Clear
        </button>
      </div>

      {/* Add Invoice quick bar */}
      <div style={{ position: "relative" }}>
        <button
          onClick={() => setShowAddInvoice((v) => !v)}
          className="btn-primary btn-ghost"
          style={{ fontSize: "0.78rem", padding: "7px 14px" }}
        >
          <Plus size={14} /> Add Invoice <ChevronDown size={12} />
        </button>

        {showAddInvoice && (
          <div style={{
            position:     "absolute",
            bottom:       "calc(100% + 8px)",
            left:         0,
            background:   "var(--color-surface)",
            border:       "1px solid var(--color-border)",
            borderRadius: "10px",
            padding:      "14px",
            minWidth:     "280px",
            boxShadow:    "0 8px 32px rgba(0,0,0,0.5)",
            zIndex:       100,
          }}>
            <div style={{ fontSize: "0.78rem", color: "var(--color-text)", fontWeight: 600, marginBottom: "10px" }}>
              New Invoice
            </div>

            <div style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
              <select
                value={fromIdx}
                onChange={(e) => setFromIdx(Number(e.target.value))}
                style={selectStyle}
              >
                {nodes.map((n) => (
                  <option key={n.id} value={n.id}>{n.label} (#{n.id})</option>
                ))}
              </select>

              <div style={{ textAlign: "center", color: "var(--color-text-dim)", fontSize: "0.75rem" }}>→ owes →</div>

              <select
                value={toIdx}
                onChange={(e) => setToIdx(Number(e.target.value))}
                style={selectStyle}
              >
                {nodes.map((n) => (
                  <option key={n.id} value={n.id}>{n.label} (#{n.id})</option>
                ))}
              </select>

              <div style={{ display: "flex", alignItems: "center", gap: "6px" }}>
                <span style={{ color: "var(--color-text-dim)", fontSize: "0.75rem", width: "16px" }}>$</span>
                <input
                  type="number"
                  value={amountStr}
                  onChange={(e) => setAmountStr(e.target.value)}
                  min="1"
                  step="1000"
                  placeholder="Amount in USDG"
                  style={inputStyle}
                />
              </div>

              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                <span style={{ fontSize: "0.72rem", color: "var(--color-text-dim)" }}>
                  = {formatUSDG(BigInt(Math.round(parseFloat(amountStr || "0") * 1_000_000)))} USDG
                </span>
                <button
                  onClick={handleAdd}
                  className="btn-primary btn-clear"
                  style={{ padding: "6px 14px", fontSize: "0.78rem" }}
                  disabled={fromIdx === toIdx}
                >
                  Add
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

const selectStyle: React.CSSProperties = {
  width:        "100%",
  padding:      "7px 10px",
  background:   "var(--color-background)",
  border:       "1px solid var(--color-border)",
  borderRadius: "6px",
  color:        "var(--color-text)",
  fontSize:     "0.78rem",
  outline:      "none",
};

const inputStyle: React.CSSProperties = {
  flex:         1,
  padding:      "7px 10px",
  background:   "var(--color-background)",
  border:       "1px solid var(--color-border)",
  borderRadius: "6px",
  color:        "var(--color-text)",
  fontSize:     "0.78rem",
  outline:      "none",
};
