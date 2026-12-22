"use client";

import { useEffect, useRef, useCallback } from "react";
import * as d3 from "d3";
import type { InvoiceEdge, ParticipantNode } from "@/lib/cycleSolver";
import { formatUSDG } from "@/lib/cycleSolver";

interface DebtGraphProps {
  nodes:         ParticipantNode[];
  edges:         InvoiceEdge[];
  clearedEdgeIds: Set<string>;
  privacyMode:   boolean;
  phase:         string;
  onNodeClick?:  (node: ParticipantNode) => void;
}

interface D3Node extends d3.SimulationNodeDatum {
  id:    number;
  label: string;
  hash:  string;
}

interface D3Link extends d3.SimulationLinkDatum<D3Node> {
  edgeId:    string;
  amount:    bigint;
  sourceIdx: number;
  targetIdx: number;
  cleared:   boolean;
  curvature: number; // for multi-edges
}

const NODE_RADIUS   = 32;
const ARROW_SIZE    = 10;
const COLORS = {
  node:      "#1a2234",
  nodeBorder:"#06B6D4",
  edge:      "#2d3f5e",
  cleared:   "#10B981",
  residual:  "#F59E0B",
  nodeText:  "#E2E8F0",
  dimText:   "#64748B",
};

export default function DebtGraph({
  nodes, edges, clearedEdgeIds, privacyMode, phase, onNodeClick,
}: DebtGraphProps) {
  const svgRef      = useRef<SVGSVGElement>(null);
  const simRef      = useRef<d3.Simulation<D3Node, D3Link> | null>(null);

  const getLabel = useCallback(
    (n: ParticipantNode) => privacyMode ? n.hash : n.label,
    [privacyMode]
  );

  useEffect(() => {
    if (!svgRef.current || nodes.length === 0) return;

    const svg    = d3.select(svgRef.current);
    const width  = svgRef.current.clientWidth  || 800;
    const height = svgRef.current.clientHeight || 600;

    svg.selectAll("*").remove();

    // ── Defs: arrow markers ───────────────────────────────────────────────────
    const defs = svg.append("defs");

    const markerFor = (id: string, color: string) => {
      defs.append("marker")
        .attr("id", id)
        .attr("viewBox", "0 -5 10 10")
        .attr("refX",  NODE_RADIUS / 1.6 + ARROW_SIZE)
        .attr("refY",  0)
        .attr("markerWidth",  ARROW_SIZE)
        .attr("markerHeight", ARROW_SIZE)
        .attr("orient",       "auto")
        .append("path")
        .attr("d", "M0,-5L10,0L0,5")
        .attr("fill", color);
    };

    markerFor("arrow-normal",   COLORS.edge);
    markerFor("arrow-cleared",  COLORS.cleared);
    markerFor("arrow-residual", COLORS.residual);

    // ── Zoom + pan ────────────────────────────────────────────────────────────
    const g = svg.append("g");
    svg.call(
      d3.zoom<SVGSVGElement, unknown>()
        .scaleExtent([0.3, 3])
        .on("zoom", (event) => g.attr("transform", event.transform))
    );

    // ── Build D3 nodes + links ────────────────────────────────────────────────
    const d3Nodes: D3Node[] = nodes.map((n) => ({
      id:    n.id,
      label: n.label,
      hash:  n.hash,
      x:     n.x ?? width  / 2 + (Math.random() - 0.5) * 300,
      y:     n.y ?? height / 2 + (Math.random() - 0.5) * 300,
    }));

    // Count edges per (from,to) pair for curvature
    const pairCount: Record<string, number> = {};
    const pairSeen:  Record<string, number> = {};
    for (const e of edges) {
      const key = `${Math.min(e.from,e.to)}-${Math.max(e.from,e.to)}`;
      pairCount[key] = (pairCount[key] ?? 0) + 1;
    }

    const d3Links: D3Link[] = edges.map((e) => {
      const key = `${Math.min(e.from,e.to)}-${Math.max(e.from,e.to)}`;
      const count = pairCount[key];
      const seen  = pairSeen[key] ?? 0;
      pairSeen[key] = seen + 1;
      // Offset bidirectional edges so they don't overlap
      const curvature = count > 1 ? (seen % 2 === 0 ? 0.25 : -0.25) : 0;

      return {
        source:    d3Nodes[e.from],
        target:    d3Nodes[e.to],
        edgeId:    e.id ?? `${e.from}-${e.to}`,
        amount:    e.amount,
        sourceIdx: e.from,
        targetIdx: e.to,
        cleared:   clearedEdgeIds.has(e.id ?? ""),
        curvature,
      };
    });

    // ── Force simulation ──────────────────────────────────────────────────────
    const sim = d3.forceSimulation<D3Node>(d3Nodes)
      .force("link",    d3.forceLink<D3Node, D3Link>(d3Links).id((d) => d.id).distance(140).strength(0.5))
      .force("charge",  d3.forceManyBody().strength(-400))
      .force("center",  d3.forceCenter(width / 2, height / 2))
      .force("collide", d3.forceCollide(NODE_RADIUS + 20));

    simRef.current = sim;

    // ── Draw links (curved paths) ─────────────────────────────────────────────
    const linkGroup = g.append("g").attr("class", "links");
    const linkPaths = linkGroup.selectAll<SVGPathElement, D3Link>("path")
      .data(d3Links)
      .enter()
      .append("path")
      .attr("class", "edge-arrow")
      .attr("fill",         "none")
      .attr("stroke",       (d) => d.cleared ? COLORS.cleared : COLORS.edge)
      .attr("stroke-width", (d) => d.cleared ? 2.5 : 1.8)
      .attr("opacity",      (d) => d.cleared ? 0.3 : 1)
      .attr("marker-end",   (d) => d.cleared ? "url(#arrow-cleared)" : "url(#arrow-normal)");

    if (phase === "animating") {
      linkPaths.filter((d) => d.cleared)
        .classed("animate-pulse-glow", true)
        .attr("stroke", COLORS.cleared);
    }

    // Edge amount labels
    const labelGroup = g.append("g").attr("class", "edge-labels");
    const edgeLabels = labelGroup.selectAll<SVGTextElement, D3Link>("text")
      .data(d3Links)
      .enter()
      .append("text")
      .attr("text-anchor", "middle")
      .attr("dominant-baseline", "middle")
      .attr("font-size", "11px")
      .attr("font-family", "JetBrains Mono, monospace")
      .attr("fill",    (d) => d.cleared ? COLORS.cleared : COLORS.dimText)
      .attr("opacity", (d) => d.cleared ? 0.4 : 0.9)
      .text((d) => privacyMode ? "●●●●" : formatUSDG(d.amount));

    // ── Draw nodes ────────────────────────────────────────────────────────────
    const nodeGroup = g.append("g").attr("class", "nodes");
    const nodeGs = nodeGroup.selectAll<SVGGElement, D3Node>("g")
      .data(d3Nodes)
      .enter()
      .append("g")
      .attr("cursor", "pointer")
      .call(
        d3.drag<SVGGElement, D3Node>()
          .on("start", (event, d) => {
            if (!event.active) sim.alphaTarget(0.3).restart();
            d.fx = d.x; d.fy = d.y;
          })
          .on("drag", (event, d) => { d.fx = event.x; d.fy = event.y; })
          .on("end",  (event, d) => {
            if (!event.active) sim.alphaTarget(0);
            d.fx = null; d.fy = null;
          })
      )
      .on("click", (_, d) => {
        const orig = nodes.find((n) => n.id === d.id);
        if (orig && onNodeClick) onNodeClick(orig);
      });

    // Outer glow ring
    nodeGs.append("circle")
      .attr("r",    NODE_RADIUS + 4)
      .attr("fill", "none")
      .attr("stroke", COLORS.nodeBorder)
      .attr("stroke-width", 1)
      .attr("opacity", 0.3);

    // Main circle
    nodeGs.append("circle")
      .attr("class", "node-circle")
      .attr("r",    NODE_RADIUS)
      .attr("fill", COLORS.node)
      .attr("stroke", COLORS.nodeBorder)
      .attr("stroke-width", 2);

    // Node index badge
    nodeGs.append("text")
      .attr("text-anchor", "middle")
      .attr("dominant-baseline", "middle")
      .attr("dy", "-8px")
      .attr("font-size", "11px")
      .attr("font-weight", "600")
      .attr("fill", COLORS.nodeBorder)
      .attr("font-family", "JetBrains Mono, monospace")
      .text((d) => `#${d.id}`);

    // Node label
    nodeGs.append("text")
      .attr("text-anchor", "middle")
      .attr("dominant-baseline", "middle")
      .attr("dy", "7px")
      .attr("font-size", "9.5px")
      .attr("fill", COLORS.nodeText)
      .text((d) => {
        const label = privacyMode ? d.hash : d.label;
        return label.length > 10 ? label.slice(0, 10) + "…" : label;
      });

    // ── Tick ─────────────────────────────────────────────────────────────────
    const arcPath = (
      sx: number, sy: number, tx: number, ty: number, curv: number
    ): string => {
      if (Math.abs(curv) < 0.01) {
        // Offset source/target by node radius
        const dx  = tx - sx, dy = ty - sy;
        const len = Math.sqrt(dx * dx + dy * dy) || 1;
        const ux  = dx / len, uy = dy / len;
        const x1  = sx + ux * NODE_RADIUS;
        const y1  = sy + uy * NODE_RADIUS;
        const x2  = tx - ux * (NODE_RADIUS + ARROW_SIZE);
        const y2  = ty - uy * (NODE_RADIUS + ARROW_SIZE);
        return `M${x1},${y1} L${x2},${y2}`;
      }
      // Quadratic bezier for curved edges
      const mx = (sx + tx) / 2, my = (sy + ty) / 2;
      const dx = tx - sx, dy = ty - sy;
      const nx = -dy, ny = dx;
      const nl = Math.sqrt(nx * nx + ny * ny) || 1;
      const cpx = mx + (nx / nl) * curv * 120;
      const cpy = my + (ny / nl) * curv * 120;
      return `M${sx},${sy} Q${cpx},${cpy} ${tx},${ty}`;
    };

    sim.on("tick", () => {
      linkPaths.attr("d", (d) => {
        const s = d.source as D3Node;
        const t = d.target as D3Node;
        return arcPath(s.x!, s.y!, t.x!, t.y!, d.curvature);
      });

      edgeLabels
        .attr("x", (d) => {
          const s = d.source as D3Node;
          const t = d.target as D3Node;
          return (s.x! + t.x!) / 2;
        })
        .attr("y", (d) => {
          const s = d.source as D3Node;
          const t = d.target as D3Node;
          return (s.y! + t.y!) / 2 - 10;
        });

      nodeGs.attr("transform", (d) => `translate(${d.x},${d.y})`);
    });

    return () => { sim.stop(); };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [nodes, edges, clearedEdgeIds, privacyMode, phase]);

  return (
    <svg
      ref={svgRef}
      style={{
        width:         "100%",
        height:        "100%",
        background:    "transparent",
        display:       "block",
        minHeight:     "480px",
      }}
    />
  );
}
