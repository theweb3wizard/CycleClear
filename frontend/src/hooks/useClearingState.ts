"use client";

import { useState, useCallback } from "react";
import {
  computeCycleClearing,
  PRESETS,
  type InvoiceEdge,
  type ParticipantNode,
  type ClearingResult,
  type ScenarioPreset,
} from "@/lib/cycleSolver";

export type AppMode = "simulator" | "onchain";
export type ClearingPhase = "idle" | "computing" | "animating" | "cleared" | "settling" | "settled";

export interface ClearingState {
  // Scenario
  mode:          AppMode;
  privacyMode:   boolean;
  currentPreset: ScenarioPreset | null;
  nodes:         ParticipantNode[];
  edges:         InvoiceEdge[];

  // Clearing results
  phase:         ClearingPhase;
  result:        ClearingResult | null;
  clearedEdgeIds: Set<string>;

  // Telemetry
  txHash:        string | null;
  txLogs:        { label: string; txHash: string; arbiscanUrl: string }[];

  // Actions
  loadPreset:    (presetId: string) => void;
  addEdge:       (edge: InvoiceEdge) => void;
  clearCanvas:   () => void;
  runClearCycles: () => void;
  settleOnchain: () => void;
  reset:         () => void;
  setMode:       (m: AppMode) => void;
  setPrivacy:    (v: boolean) => void;
  setTxHash:     (h: string) => void;
  pushTxLog:     (entry: { label: string; txHash: string }) => void;
}

const ARBISCAN_BASE = "https://sepolia.arbiscan.io/tx/";

export function useClearingState(): ClearingState {
  const [mode, setMode]               = useState<AppMode>("simulator");
  const [privacyMode, setPrivacy]     = useState(false);
  const [currentPreset, setPreset]    = useState<ScenarioPreset | null>(PRESETS[1]); // supply-chain default
  const [nodes, setNodes]             = useState<ParticipantNode[]>(PRESETS[1].nodes);
  const [edges, setEdges]             = useState<InvoiceEdge[]>(PRESETS[1].edges);
  const [phase, setPhase]             = useState<ClearingPhase>("idle");
  const [result, setResult]           = useState<ClearingResult | null>(null);
  const [clearedEdgeIds, setClearedIds] = useState<Set<string>>(new Set());
  const [txHash, setTxHash]           = useState<string | null>(null);
  const [txLogs, setTxLogs]           = useState<{ label: string; txHash: string; arbiscanUrl: string }[]>([]);

  const loadPreset = useCallback((presetId: string) => {
    const preset = PRESETS.find((p) => p.id === presetId);
    if (!preset) return;
    setPreset(preset);
    setNodes(preset.nodes);
    setEdges(preset.edges);
    setPhase("idle");
    setResult(null);
    setClearedIds(new Set());
    setTxHash(null);
  }, []);

  const addEdge = useCallback((edge: InvoiceEdge) => {
    setEdges((prev) => [...prev, { ...edge, id: `custom-${Date.now()}` }]);
    setPhase("idle");
    setResult(null);
  }, []);

  const clearCanvas = useCallback(() => {
    setPreset(null);
    setNodes([]);
    setEdges([]);
    setPhase("idle");
    setResult(null);
    setClearedIds(new Set());
  }, []);

  const runClearCycles = useCallback(() => {
    if (edges.length === 0 || nodes.length === 0) return;
    setPhase("computing");

    // Small delay so the spinner renders before heavy computation
    setTimeout(() => {
      const r = computeCycleClearing(edges, nodes.length);
      setResult(r);
      setPhase("animating");

      // Animate cycle collapse over 2.5s, then switch to cleared
      const clearedSet = new Set(
        r.clearedCycles.flatMap((c) => {
          const ids: string[] = [];
          for (let k = 0; k + 1 < c.nodes.length; k++) {
            const f = c.nodes[k], t = c.nodes[k + 1];
            const edge = edges.find((e) => e.from === f && e.to === t);
            if (edge?.id) ids.push(edge.id);
          }
          return ids;
        })
      );
      setClearedIds(clearedSet);

      setTimeout(() => setPhase("cleared"), 2500);
    }, 50);
  }, [edges, nodes]);

  const settleOnchain = useCallback(() => {
    if (!result) return;
    setPhase("settling");
    // Real onchain flow is wired in the UI component via wagmi;
    // simulator mode just pretends after a delay
    if (mode === "simulator") {
      setTimeout(() => {
        const mockTx = "0x" + Math.random().toString(16).slice(2).padEnd(64, "0");
        setTxHash(mockTx);
        setTxLogs((prev) => [
          {
            label:       `Batch clear — ${result.residualEdges.length} net transfers`,
            txHash:      mockTx,
            arbiscanUrl: ARBISCAN_BASE + mockTx,
          },
          ...prev,
        ]);
        setPhase("settled");
      }, 1200);
    }
    // onchain mode: the UI calls vault.write.executeClearingBatch and calls setTxHash / setPhase
  }, [result, mode]);

  const pushTxLog = useCallback((entry: { label: string; txHash: string }) => {
    setTxLogs((prev) => [
      { ...entry, arbiscanUrl: ARBISCAN_BASE + entry.txHash },
      ...prev,
    ]);
  }, []);

  const reset = useCallback(() => {
    setPhase("idle");
    setResult(null);
    setClearedIds(new Set());
    setTxHash(null);
  }, []);

  return {
    mode, privacyMode, currentPreset, nodes, edges,
    phase, result, clearedEdgeIds,
    txHash, txLogs,
    loadPreset, addEdge, clearCanvas, runClearCycles, settleOnchain, reset,
    setMode, setPrivacy, setTxHash, pushTxLog,
  };
}
