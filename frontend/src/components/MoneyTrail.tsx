import { useEffect, useMemo, useRef, useState } from "react";
import { animate } from "animejs";
import {
  ArrowRight,
  GitBranch,
  Network,
  RefreshCw,
  Smartphone,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import type { Features, GraphEdge, GraphNode, Subgraph } from "@/lib/types";
import { TIER_HEX, TIER_LABEL, clock, inr } from "@/lib/format";
import { Badge, ErrorBanner, Skeleton, cn } from "@/components/ds/primitives";
import AccountBadges from "@/components/AccountBadges";

type VizMode = "flow" | "network";

interface AggregatedCounterparty {
  node: GraphNode;
  totalAmount: number;
  txnCount: number;
  suspicious: boolean;
  microSplit: boolean;
  latestTime: string;
  sharedDevice: boolean;
}

function summarizeCounterparties(
  focusId: string,
  graph: Subgraph,
  direction: "inbound" | "outbound",
): AggregatedCounterparty[] {
  const nodeMap = new Map(graph.nodes.map((n) => [n.id, n]));
  const focusNode = nodeMap.get(focusId);
  const focusDevice = focusNode?.device_id ?? null;

  const map = new Map<string, AggregatedCounterparty>();

  for (const e of graph.edges) {
    const match = direction === "inbound" ? e.target === focusId : e.source === focusId;
    if (!match) continue;
    const peerId = direction === "inbound" ? e.source : e.target;
    if (peerId === focusId) continue;
    const node = nodeMap.get(peerId) ?? {
      id: peerId,
      name: peerId,
      account_type: null,
      tier: "NORMAL",
      score: 0,
      status: "active",
      is_focus: false,
      device_id: null,
    };

    const existing = map.get(peerId);
    const isSuspicious = e.source_type !== "benign";
    const isMicro = direction === "outbound" && e.amount < 10_000;
    const shared = Boolean(focusDevice && node.device_id && node.device_id === focusDevice);

    if (existing) {
      existing.totalAmount += e.amount;
      existing.txnCount += 1;
      existing.suspicious = existing.suspicious || isSuspicious;
      existing.microSplit = existing.microSplit || isMicro;
      if (e.timestamp > existing.latestTime) existing.latestTime = e.timestamp;
    } else {
      map.set(peerId, {
        node,
        totalAmount: e.amount,
        txnCount: 1,
        suspicious: isSuspicious,
        microSplit: isMicro,
        latestTime: e.timestamp,
        sharedDevice: shared,
      });
    }
  }

  return Array.from(map.values()).sort((a, b) => {
    if (a.suspicious !== b.suspicious) return a.suspicious ? -1 : 1;
    if (a.node.score !== b.node.score) return b.node.score - a.node.score;
    return b.totalAmount - a.totalAmount;
  });
}

/* =========================================================================
 * MODE 1: STRUCTURED FLOW MAP (Left Senders -> Center Focus -> Right Payees)
 * Zero overlap, instant readability of money amounts and direction.
 * ========================================================================= */
function FlowMapCanvas({
  focusNode,
  inbound,
  outbound,
  features,
  onSelectNode,
  onSwitchToNetwork,
}: {
  focusNode: GraphNode;
  inbound: AggregatedCounterparty[];
  outbound: AggregatedCounterparty[];
  features?: Features;
  onSelectNode: (id: string) => void;
  onSwitchToNetwork: () => void;
}) {
  const svgRef = useRef<SVGSVGElement>(null);
  const [hoveredId, setHoveredId] = useState<string | null>(null);

  const MAX_VISIBLE = 6;
  const shownIn = inbound.slice(0, MAX_VISIBLE);
  const shownOut = outbound.slice(0, MAX_VISIBLE);
  const hiddenIn = Math.max(0, inbound.length - MAX_VISIBLE);
  const hiddenOut = Math.max(0, outbound.length - MAX_VISIBLE);

  const rows = Math.max(shownIn.length, shownOut.length, 1);
  const ROW_H = 62;
  const TOP_PAD = 42;
  const BOT_PAD = 28;
  const height = Math.max(260, TOP_PAD + rows * ROW_H + BOT_PAD);
  const width = 860;

  const col1X = 16;
  const cardW = 204;
  const cardH = 48;
  const col2X = 324;
  const focusW = 212;
  const focusH = 112;
  const col3X = 640;

  const focusY = TOP_PAD + ((rows * ROW_H) - focusH) / 2;
  const focusCenterY = focusY + focusH / 2;

  const rowY = (idx: number, total: number) => {
    const blockH = total * ROW_H;
    const startY = TOP_PAD + (rows * ROW_H - blockH) / 2;
    return startY + idx * ROW_H + (ROW_H - cardH) / 2;
  };

  // Purposeful anime.js directional flow pulse along suspicious paths
  useEffect(() => {
    const svg = svgRef.current;
    if (!svg) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const paths = svg.querySelectorAll<SVGPathElement>(".flow-pulse");
    if (!paths.length) return;
    const anim = animate(paths, {
      strokeDashoffset: [24, 0],
      ease: "linear",
      duration: 1400,
      loop: true,
    });
    return () => {
      anim.pause();
    };
  }, [focusNode.id, shownIn.length, shownOut.length]);

  const totalIn = inbound.reduce((s, x) => s + x.totalAmount, 0);
  const totalOut = outbound.reduce((s, x) => s + x.totalAmount, 0);
  const focusBorder = focusNode.status === "frozen" ? "#1F2937" : TIER_HEX[focusNode.tier];

  return (
    <div className="w-full overflow-x-auto bg-canvas/50 px-2 py-3">
      <svg
        ref={svgRef}
        viewBox={`0 0 ${width} ${height}`}
        className="mx-auto block w-full max-w-[900px]"
        role="img"
        aria-label={`Money flow diagram for ${focusNode.id}`}
      >
        {/* Column Headers */}
        <text x={col1X} y={22} fill="#6B7280" fontSize="11.5" fontWeight="600">
          Inbound Senders ({inbound.length})
        </text>
        <text x={col2X + focusW / 2} y={22} textAnchor="middle" fill="#6B7280" fontSize="11.5" fontWeight="600">
          Subject Account
        </text>
        <text x={col3X} y={22} fill="#6B7280" fontSize="11.5" fontWeight="600">
          Outbound Payees ({outbound.length})
        </text>

        {/* Inbound Connectors */}
        {shownIn.map((item, i) => {
          const y = rowY(i, shownIn.length) + cardH / 2;
          const x1 = col1X + cardW;
          const x2 = col2X;
          const mx = (x1 + x2) / 2;
          const d = `M ${x1} ${y} C ${x1 + 88} ${y}, ${x2 - 42} ${focusCenterY}, ${x2 - 4} ${focusCenterY}`;
          const active = hoveredId === item.node.id;
          const stroke = item.suspicious ? "#C81E1E" : "#94A3B8";
          const labelX = x1 + 42;
          const labelY = y;

          return (
            <g key={`in-edge-${item.node.id}`} opacity={hoveredId && !active ? 0.3 : 1}>
              <path
                d={d}
                fill="none"
                stroke={stroke}
                strokeWidth={active ? 2.4 : item.suspicious ? 1.8 : 1.2}
                strokeOpacity={item.suspicious ? 0.78 : 0.55}
              />
              {item.suspicious && (
                <path
                  d={d}
                  className="flow-pulse"
                  fill="none"
                  stroke="#FFFFFF"
                  strokeWidth={1.6}
                  strokeDasharray="4 20"
                  strokeOpacity={0.9}
                />
              )}
              <circle cx={x2 - 3} cy={focusCenterY} r={2.5} fill={stroke} />
              <g transform={`translate(${labelX}, ${labelY})`}>
                <rect
                  x={-34}
                  y={-10}
                  width={68}
                  height={20}
                  rx={4}
                  fill="#FFFFFF"
                  stroke={item.suspicious ? "#FECACA" : "#E2E6EC"}
                  strokeWidth={1}
                />
                <text
                  textAnchor="middle"
                  y={3.5}
                  fontSize="10.5"
                  fontWeight="600"
                  fontFamily="IBM Plex Mono, monospace"
                  fill={item.suspicious ? "#B91C1C" : "#4B5563"}
                >
                  {inr(item.totalAmount)}
                </text>
              </g>
            </g>
          );
        })}

        {/* Outbound Connectors */}
        {shownOut.map((item, i) => {
          const y = rowY(i, shownOut.length) + cardH / 2;
          const x1 = col2X + focusW;
          const x2 = col3X;
          const mx = (x1 + x2) / 2;
          const d = `M ${x1} ${focusCenterY} C ${x1 + 42} ${focusCenterY}, ${x2 - 88} ${y}, ${x2 - 5} ${y}`;
          const active = hoveredId === item.node.id;
          const stroke = item.suspicious ? "#C81E1E" : "#94A3B8";
          const labelX = x2 - 44;
          const labelY = y;

          return (
            <g key={`out-edge-${item.node.id}`} opacity={hoveredId && !active ? 0.3 : 1}>
              <path
                d={d}
                fill="none"
                stroke={stroke}
                strokeWidth={active ? 2.4 : item.suspicious ? 1.8 : 1.2}
                strokeOpacity={item.suspicious ? 0.78 : 0.55}
              />
              {item.suspicious && (
                <path
                  d={d}
                  className="flow-pulse"
                  fill="none"
                  stroke="#FFFFFF"
                  strokeWidth={1.6}
                  strokeDasharray="4 20"
                  strokeOpacity={0.9}
                />
              )}
              <polygon
                points={`${x2 - 1},${y} ${x2 - 7},${y - 3.5} ${x2 - 7},${y + 3.5}`}
                fill={stroke}
              />
              <g transform={`translate(${labelX}, ${labelY})`}>
                <rect
                  x={-34}
                  y={-10}
                  width={68}
                  height={20}
                  rx={4}
                  fill="#FFFFFF"
                  stroke={item.suspicious ? "#FECACA" : "#E2E6EC"}
                  strokeWidth={1}
                />
                <text
                  textAnchor="middle"
                  y={3.5}
                  fontSize="10.5"
                  fontWeight="600"
                  fontFamily="IBM Plex Mono, monospace"
                  fill={item.suspicious ? "#B91C1C" : "#4B5563"}
                >
                  {inr(item.totalAmount)}
                </text>
              </g>
            </g>
          );
        })}

        {/* Inbound Account Cards */}
        {shownIn.length === 0 ? (
          <g transform={`translate(${col1X}, ${focusCenterY - 22})`}>
            <rect width={cardW} height={44} rx={6} fill="#FFFFFF" stroke="#E2E6EC" strokeDasharray="4 4" />
            <text x={cardW / 2} y={26} textAnchor="middle" fontSize="12" fill="#6B7280">
              No inbound transfers
            </text>
          </g>
        ) : (
          shownIn.map((item, i) => {
            const y = rowY(i, shownIn.length);
            const active = hoveredId === item.node.id;
            return (
              <g
                key={`in-node-${item.node.id}`}
                transform={`translate(${col1X}, ${y})`}
                className="cursor-pointer"
                onMouseEnter={() => setHoveredId(item.node.id)}
                onMouseLeave={() => setHoveredId(null)}
                onClick={() => onSelectNode(item.node.id)}
              >
                <rect
                  width={cardW}
                  height={cardH}
                  rx={6}
                  fill="#FFFFFF"
                  stroke={active ? "#1D4ED8" : item.suspicious ? "#FCA5A5" : "#E2E6EC"}
                  strokeWidth={active ? 1.5 : 1}
                />
                <rect
                  x={0}
                  y={0}
                  width={3.5}
                  height={cardH}
                  rx={2}
                  fill={item.node.score >= 40 ? TIER_HEX[item.node.tier] : "#CBD2DC"}
                />
                <text x={12} y={19} fontSize="12.5" fontWeight="600" fill="#111827">
                  {item.node.name.length > 18 ? `${item.node.name.slice(0, 17)}…` : item.node.name}
                </text>
                <text x={12} y={36} fontSize="11" fontFamily="IBM Plex Mono, monospace" fill="#6B7280">
                  {item.node.id}
                </text>
                {item.sharedDevice && (
                  <text x={cardW - 10} y={36} textAnchor="end" fontSize="10.5" fill="#B45309">
                    Same device
                  </text>
                )}
                {item.node.score >= 40 && (
                  <text
                    x={cardW - 10}
                    y={20}
                    textAnchor="end"
                    fontSize="12"
                    fontWeight="600"
                    fontFamily="IBM Plex Mono, monospace"
                    fill={TIER_HEX[item.node.tier]}
                  >
                    {item.node.score}
                  </text>
                )}
              </g>
            );
          })
        )}

        {/* Center Focus Account Card */}
        <g transform={`translate(${col2X}, ${focusY})`}>
          <rect
            width={focusW}
            height={focusH}
            rx={6}
            fill="#FFFFFF"
            stroke={focusBorder}
            strokeWidth={2}
          />
          <rect width={focusW} height={28} rx={6} fill={focusBorder} />
          <rect y={22} width={focusW} height={6} fill={focusBorder} />
          <text x={12} y={18} fontSize="11.5" fontWeight="600" fill="#FFFFFF" fontFamily="IBM Plex Mono, monospace">
            {focusNode.id}
          </text>
          <text x={focusW - 12} y={18} textAnchor="end" fontSize="11.5" fontWeight="600" fill="#FFFFFF" fontFamily="IBM Plex Mono, monospace">
            Score {focusNode.score}
          </text>

          <text x={12} y={50} fontSize="14" fontWeight="600" fill="#111827">
            {focusNode.name.length > 20 ? `${focusNode.name.slice(0, 19)}…` : focusNode.name}
          </text>
          <text x={12} y={71} fontSize="11.5" fill="#4B5563">
            In: <tspan fontFamily="IBM Plex Mono, monospace" fontWeight="600" fill="#111827">{inr(totalIn)}</tspan>
          </text>
          <text x={12} y={89} fontSize="11.5" fill="#4B5563">
            Out: <tspan fontFamily="IBM Plex Mono, monospace" fontWeight="600" fill="#111827">{inr(totalOut)}</tspan>
          </text>
          {features && (
            <text x={focusW - 12} y={89} textAnchor="end" fontSize="11" fontFamily="IBM Plex Mono, monospace" fill="#6B7280">
              {Math.round(features.pass_through_ratio * 100)}% fwd
            </text>
          )}
        </g>

        {/* Outbound Account Cards */}
        {shownOut.length === 0 ? (
          <g transform={`translate(${col3X}, ${focusCenterY - 22})`}>
            <rect width={cardW} height={44} rx={6} fill="#FFFFFF" stroke="#E2E6EC" strokeDasharray="4 4" />
            <text x={cardW / 2} y={26} textAnchor="middle" fontSize="12" fill="#6B7280">
              No outbound transfers
            </text>
          </g>
        ) : (
          shownOut.map((item, i) => {
            const y = rowY(i, shownOut.length);
            const active = hoveredId === item.node.id;
            return (
              <g
                key={`out-node-${item.node.id}`}
                transform={`translate(${col3X}, ${y})`}
                className="cursor-pointer"
                onMouseEnter={() => setHoveredId(item.node.id)}
                onMouseLeave={() => setHoveredId(null)}
                onClick={() => onSelectNode(item.node.id)}
              >
                <rect
                  width={cardW}
                  height={cardH}
                  rx={6}
                  fill="#FFFFFF"
                  stroke={active ? "#1D4ED8" : item.suspicious ? "#FCA5A5" : "#E2E6EC"}
                  strokeWidth={active ? 1.5 : 1}
                />
                <rect
                  x={0}
                  y={0}
                  width={3.5}
                  height={cardH}
                  rx={2}
                  fill={item.node.score >= 40 ? TIER_HEX[item.node.tier] : "#CBD2DC"}
                />
                <text x={12} y={19} fontSize="12.5" fontWeight="600" fill="#111827">
                  {item.node.name.length > 18 ? `${item.node.name.slice(0, 17)}…` : item.node.name}
                </text>
                <text x={12} y={36} fontSize="11" fontFamily="IBM Plex Mono, monospace" fill="#6B7280">
                  {item.node.id}
                </text>
                {item.microSplit && (
                  <text x={cardW - 10} y={36} textAnchor="end" fontSize="10.5" fill="#B45309">
                    Micro-split
                  </text>
                )}
                {item.node.score >= 40 && (
                  <text
                    x={cardW - 10}
                    y={20}
                    textAnchor="end"
                    fontSize="12"
                    fontWeight="600"
                    fontFamily="IBM Plex Mono, monospace"
                    fill={TIER_HEX[item.node.tier]}
                  >
                    {item.node.score}
                  </text>
                )}
              </g>
            );
          })
        )}

        {/* Overflow counts if more than 6 (clickable to open Network view) */}
        {hiddenIn > 0 && (
          <text
            x={col1X + 4}
            y={height - 8}
            fontSize="11.5"
            fontWeight="500"
            fill="#1D4ED8"
            className="cursor-pointer hover:underline"
            onClick={onSwitchToNetwork}
          >
            +{hiddenIn} more sender{hiddenIn === 1 ? "" : "s"} in Network View
          </text>
        )}
        {hiddenOut > 0 && (
          <text
            x={col3X + 4}
            y={height - 8}
            fontSize="11.5"
            fontWeight="500"
            fill="#1D4ED8"
            className="cursor-pointer hover:underline"
            onClick={onSwitchToNetwork}
          >
            +{hiddenOut} more payee{hiddenOut === 1 ? "" : "s"} in Network View
          </text>
        )}
      </svg>
    </div>
  );
}

/* =========================================================================
 * MODE 2: DETERMINISTIC CONCENTRIC NETWORK VIEW (Zero Overlap!)
 * Center = Focus, Ring 1 = 1-hop peers, Ring 2 = 2-hop peers.
 * ========================================================================= */
function NetworkClusterCanvas({
  graph,
  focusId,
  onSelectNode,
}: {
  graph: Subgraph;
  focusId: string;
  onSelectNode: (id: string) => void;
}) {
  const [zoom, setZoom] = useState(1);
  const [hoverNode, setHoverNode] = useState<GraphNode | null>(null);
  const [hoverEdge, setHoverEdge] = useState<GraphEdge | null>(null);

  const W = 860;
  const H = 400;
  const cx = W / 2;
  const cy = H / 2;

  const layout = useMemo(() => {
    const pos = new Map<string, { x: number; y: number }>();
    const directIds = new Set<string>();
    for (const e of graph.edges) {
      if (e.source === focusId) directIds.add(e.target);
      if (e.target === focusId) directIds.add(e.source);
    }
    directIds.delete(focusId);

    const ring1 = graph.nodes.filter((n) => directIds.has(n.id));
    const ring2 = graph.nodes.filter((n) => n.id !== focusId && !directIds.has(n.id));

    pos.set(focusId, { x: cx, y: cy });

    const r1 = ring2.length > 0 ? 112 : 138;
    ring1.forEach((n, i) => {
      const angle = (i / Math.max(1, ring1.length)) * Math.PI * 2 - Math.PI / 2;
      pos.set(n.id, {
        x: cx + Math.cos(angle) * r1 * 1.35,
        y: cy + Math.sin(angle) * r1,
      });
    });

    const r2 = 172;
    ring2.forEach((n, i) => {
      const angle = (i / Math.max(1, ring2.length)) * Math.PI * 2 - Math.PI / 2 + 0.25;
      pos.set(n.id, {
        x: cx + Math.cos(angle) * r2 * 1.85,
        y: cy + Math.sin(angle) * r2,
      });
    });

    return pos;
  }, [graph, focusId]);

  const dedupedEdges = useMemo(() => {
    const m = new Map<string, GraphEdge & { count: number }>();
    for (const e of graph.edges) {
      const key = `${e.source}->${e.target}`;
      const prev = m.get(key);
      if (prev) {
        prev.amount += e.amount;
        prev.count += 1;
        if (e.source_type !== "benign") prev.source_type = e.source_type;
      } else {
        m.set(key, { ...e, count: 1 });
      }
    }
    return Array.from(m.values());
  }, [graph.edges]);

  const nodeColor = (n: GraphNode) => (n.status === "frozen" ? "#1F2937" : TIER_HEX[n.tier]);

  return (
    <div className="relative bg-canvas/50">
      <div className="pointer-events-none absolute top-3 left-3 z-10 flex flex-wrap items-center gap-3 rounded-[6px] border border-line bg-surface px-3 py-1.5 text-[11.5px] text-ink-secondary">
        {[
          ["High Risk", "#C81E1E"],
          ["Hold", "#B45309"],
          ["Monitor", "#1D4ED8"],
          ["Frozen", "#1F2937"],
          ["Normal", "#6B7280"],
        ].map(([label, hex]) => (
          <span key={label} className="inline-flex items-center gap-1.5">
            <span className="size-2 rounded-full" style={{ backgroundColor: hex }} aria-hidden="true" />
            {label}
          </span>
        ))}
      </div>

      <div className="absolute top-3 right-3 z-10 flex items-center gap-1 rounded-[6px] border border-line bg-surface p-1">
        <button
          onClick={() => setZoom((z) => Math.min(1.6, Number((z + 0.2).toFixed(1))))}
          aria-label="Zoom in"
          className="rounded-[6px] p-1 text-ink-secondary hover:bg-subtle hover:text-ink"
        >
          <ZoomIn className="size-3.5" />
        </button>
        <button
          onClick={() => setZoom((z) => Math.max(0.7, Number((z - 0.2).toFixed(1))))}
          aria-label="Zoom out"
          className="rounded-[6px] p-1 text-ink-secondary hover:bg-subtle hover:text-ink"
        >
          <ZoomOut className="size-3.5" />
        </button>
      </div>

      <svg
        viewBox={`0 0 ${W} ${H}`}
        className="mx-auto block h-[380px] w-full max-w-[900px]"
        role="img"
        aria-label={`Account network cluster around ${focusId}`}
      >
        <defs>
          <marker id="arrow-susp" viewBox="0 0 10 10" refX="10" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
            <path d="M 0 1.5 L 10 5 L 0 8.5 z" fill="#C81E1E" />
          </marker>
          <marker id="arrow-benign" viewBox="0 0 10 10" refX="10" refY="5" markerWidth="5" markerHeight="5" orient="auto-start-reverse">
            <path d="M 0 1.5 L 10 5 L 0 8.5 z" fill="#94A3B8" />
          </marker>
        </defs>

        <g transform={`translate(${cx}, ${cy}) scale(${zoom}) translate(${-cx}, ${-cy})`}>
          {/* Edges */}
          {dedupedEdges.map((e) => {
            const p1 = layout.get(e.source);
            const p2 = layout.get(e.target);
            if (!p1 || !p2) return null;
            const dx = p2.x - p1.x;
            const dy = p2.y - p1.y;
            const dist = Math.hypot(dx, dy) || 1;
            const padStart = e.source === focusId ? 24 : 18;
            const padEnd = e.target === focusId ? 26 : 20;
            const sx = p1.x + (dx / dist) * padStart;
            const sy = p1.y + (dy / dist) * padStart;
            const ex = p2.x - (dx / dist) * padEnd;
            const ey = p2.y - (dy / dist) * padEnd;
            const susp = e.source_type !== "benign";
            const dimmed = hoverNode && hoverNode.id !== e.source && hoverNode.id !== e.target;

            return (
              <line
                key={`${e.source}-${e.target}`}
                x1={sx}
                y1={sy}
                x2={ex}
                y2={ey}
                stroke={susp ? "#C81E1E" : "#94A3B8"}
                strokeWidth={susp ? 1.8 : 1}
                strokeOpacity={dimmed ? 0.15 : susp ? 0.72 : 0.45}
                markerEnd={susp ? "url(#arrow-susp)" : "url(#arrow-benign)"}
                className="cursor-pointer"
                onMouseEnter={() => setHoverEdge(e)}
                onMouseLeave={() => setHoverEdge(null)}
              />
            );
          })}

          {/* Nodes */}
          {graph.nodes.map((n) => {
            const p = layout.get(n.id);
            if (!p) return null;
            const isFocus = n.id === focusId;
            const r = isFocus ? 22 : n.score >= 40 ? 16 : 12;
            const c = nodeColor(n);

            return (
              <g
                key={n.id}
                transform={`translate(${p.x}, ${p.y})`}
                className="cursor-pointer"
                onMouseEnter={() => setHoverNode(n)}
                onMouseLeave={() => setHoverNode(null)}
                onClick={() => onSelectNode(n.id)}
              >
                {isFocus && (
                  <circle r={r + 5} fill="none" stroke="#1D4ED8" strokeWidth={1.5} strokeDasharray="3 3" />
                )}
                <circle
                  r={r}
                  fill={isFocus ? c : "#FFFFFF"}
                  stroke={c}
                  strokeWidth={isFocus ? 2 : n.score >= 40 ? 2 : 1.2}
                />
                {n.score >= 40 && (
                  <text
                    textAnchor="middle"
                    y={4}
                    fontSize={isFocus ? "12" : "10.5"}
                    fontWeight="600"
                    fontFamily="IBM Plex Mono, monospace"
                    fill={isFocus ? "#FFFFFF" : c}
                  >
                    {n.score}
                  </text>
                )}
                {(isFocus || n.score >= 40 || graph.nodes.length <= 14) && (
                  <g transform={`translate(0, ${r + 14})`}>
                    <rect
                      x={-34}
                      y={-9}
                      width={68}
                      height={16}
                      rx={4}
                      fill="#FFFFFF"
                      stroke="#E2E6EC"
                      strokeWidth={0.8}
                    />
                    <text
                      textAnchor="middle"
                      y={2.5}
                      fontSize="9.5"
                      fontWeight={isFocus ? "600" : "500"}
                      fontFamily="IBM Plex Mono, monospace"
                      fill="#111827"
                    >
                      {n.id}
                    </text>
                  </g>
                )}
              </g>
            );
          })}
        </g>
      </svg>

      {/* Clean fixed bottom-left status readout on hover (never jumps off-screen) */}
      <div className="flex min-h-9 items-center justify-between border-t border-line bg-surface px-4 py-2 text-[12px] text-ink-secondary">
        {hoverNode ? (
          <div className="flex flex-wrap items-center gap-3">
            <span className="font-semibold text-ink">{hoverNode.name}</span>
            <span className="font-mono text-ink-muted">{hoverNode.id}</span>
            <span>Risk score <strong className="font-mono text-ink">{hoverNode.score}</strong> ({TIER_LABEL[hoverNode.tier]})</span>
            <span className="capitalize">Status: {hoverNode.status}</span>
          </div>
        ) : hoverEdge ? (
          <div className="flex flex-wrap items-center gap-3">
            <span className="font-mono text-ink">
              {hoverEdge.source} → {hoverEdge.target}
            </span>
            <span className="font-mono font-semibold text-ink">{inr(hoverEdge.amount)}</span>
            <span className="font-mono text-ink-muted">{clock(hoverEdge.timestamp)}</span>
            <span>{hoverEdge.source_type === "benign" ? "Regular transfer" : "Flagged ring transfer"}</span>
          </div>
        ) : (
          <span>Click any account node to inspect its money trail. Hover a node or transfer line for details.</span>
        )}
        <span className="hidden font-mono text-[11.5px] text-ink-muted sm:inline">
          {graph.nodes.length} accounts, {graph.edges.length} transfers
        </span>
      </div>
    </div>
  );
}

export default function MoneyTrail({
  graph,
  features,
  focusId,
  hops,
  onHops,
  onSelectNode,
  loading,
  error,
  onRetry,
}: {
  graph?: Subgraph;
  features?: Features;
  focusId: string;
  hops: 1 | 2;
  onHops: (h: 1 | 2) => void;
  onSelectNode: (id: string) => void;
  loading: boolean;
  error: boolean;
  onRetry: () => void;
}) {
  const [mode, setMode] = useState<VizMode>("flow");

  const focusNode = useMemo(
    () => graph?.nodes.find((n) => n.id === focusId) ?? graph?.nodes.find((n) => n.is_focus),
    [graph, focusId],
  );

  const inbound = useMemo(
    () => (graph ? summarizeCounterparties(focusId, graph, "inbound") : []),
    [graph, focusId],
  );
  const outbound = useMemo(
    () => (graph ? summarizeCounterparties(focusId, graph, "outbound") : []),
    [graph, focusId],
  );

  const sharedDeviceCount = features?.shared_device_count ?? 0;
  const cyclePath = features?.cycle_path ?? [];

  return (
    <section
      className="overflow-hidden rounded-[6px] border border-line bg-surface"
      data-testid="network-panel"
      aria-label="Money trail visualization"
    >
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-4 py-3">
        <div>
          <h3 className="text-[14px] font-semibold text-ink">Money Trail</h3>
          <p className="text-[12.5px] text-ink-muted">
            {mode === "flow"
              ? "Direct inbound senders and outbound payees with exact rupee amounts"
              : `${hops}-hop account cluster surrounding ${focusId}`}
          </p>
        </div>

        <div className="flex items-center gap-2">
          <div className="flex rounded-[6px] bg-subtle p-0.5" role="group" aria-label="Diagram mode">
            <button
              data-testid="viz-mode-flow"
              aria-pressed={mode === "flow"}
              onClick={() => setMode("flow")}
              className={cn(
                "flex items-center gap-1.5 rounded-[6px] px-2.5 py-1 text-[12px] font-medium transition-colors",
                mode === "flow" ? "bg-surface text-ink shadow-xs" : "text-ink-secondary hover:text-ink",
              )}
            >
              <GitBranch className="size-3.5" aria-hidden="true" />
              Flow Map
            </button>
            <button
              data-testid="viz-mode-network"
              aria-pressed={mode === "network"}
              onClick={() => setMode("network")}
              className={cn(
                "flex items-center gap-1.5 rounded-[6px] px-2.5 py-1 text-[12px] font-medium transition-colors",
                mode === "network" ? "bg-surface text-ink shadow-xs" : "text-ink-secondary hover:text-ink",
              )}
            >
              <Network className="size-3.5" aria-hidden="true" />
              Network
            </button>
          </div>

          {mode === "network" && (
            <div className="flex rounded-[6px] bg-subtle p-0.5" role="group" aria-label="Hop depth">
              {([1, 2] as const).map((h) => (
                <button
                  key={h}
                  data-testid={`graph-hops-${h}`}
                  aria-pressed={hops === h}
                  onClick={() => onHops(h)}
                  className={cn(
                    "rounded-[6px] px-2 py-1 font-mono text-[11.5px] font-medium transition-colors",
                    hops === h ? "bg-surface text-ink shadow-xs" : "text-ink-secondary hover:text-ink",
                  )}
                >
                  {h}-hop
                </button>
              ))}
            </div>
          )}
        </div>
      </div>

      {error ? (
        <div className="p-4">
          <ErrorBanner
            testId="graph-error"
            title={`Could not load the transaction network for ${focusId}`}
            detail="The graph endpoint did not respond in time. Retry to fetch the latest subgraph."
            onRetry={onRetry}
          />
        </div>
      ) : loading || !graph || !focusNode ? (
        <div className="space-y-3 p-6">
          <Skeleton className="h-[240px] w-full" />
        </div>
      ) : mode === "flow" ? (
        <FlowMapCanvas
          focusNode={focusNode}
          inbound={inbound}
          outbound={outbound}
          features={features}
          onSelectNode={onSelectNode}
          onSwitchToNetwork={() => setMode("network")}
        />
      ) : (
        <NetworkClusterCanvas graph={graph} focusId={focusId} onSelectNode={onSelectNode} />
      )}

      {graph && graph.nodes.length > 0 && (
        <div className="border-t border-line px-4 py-2.5" data-testid="trail-node-profiles">
          <div className="mb-1.5 text-[11.5px] font-medium text-ink-muted">Account profiles in this trail</div>
          <div className="flex flex-wrap gap-1.5">
            {graph.nodes.slice(0, 24).map((n) => (
              <button
                key={n.id}
                onClick={() => onSelectNode(n.id)}
                data-testid={`trail-node-${n.id}`}
                className={cn(
                  "inline-flex items-center gap-1.5 rounded-[6px] border px-2 py-1 text-left transition-colors hover:bg-subtle",
                  n.id === focusId ? "border-accent bg-accent-soft" : "border-line",
                )}
              >
                <span className="font-mono text-[11.5px] text-ink">{n.id}</span>
                <AccountBadges type={n.account_type} receiveOnly={n.is_receive_only} blacklisted={n.is_blacklisted} blacklistSource={n.blacklist_source} compact idPrefix={`node-${n.id}`} />
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Contextual Ring Callouts: Circular Loop & Shared Device */}
      {(cyclePath.length > 1 || sharedDeviceCount > 0) && (
        <div className="flex flex-wrap items-center gap-3 border-t border-line bg-surface px-4 py-2.5 text-[12.5px]">
          {cyclePath.length > 1 && (
            <div className="flex flex-wrap items-center gap-1.5">
              <Badge tone="high">
                <RefreshCw className="size-3" aria-hidden="true" />
                Circular Loop
              </Badge>
              <div className="flex flex-wrap items-center gap-1 font-mono text-[12px] text-ink">
                {cyclePath.map((acc, idx) => (
                  <span key={`${acc}-${idx}`} className="inline-flex items-center gap-1">
                    <button
                      onClick={() => onSelectNode(acc)}
                      className="rounded-[6px] px-1.5 py-0.5 hover:bg-subtle hover:text-accent"
                    >
                      {acc}
                    </button>
                    {idx < cyclePath.length - 1 && (
                      <ArrowRight className="size-3 text-ink-muted" aria-hidden="true" />
                    )}
                  </span>
                ))}
              </div>
            </div>
          )}

          {sharedDeviceCount > 0 && (
            <div className="flex items-center gap-1.5">
              <Badge tone="hold">
                <Smartphone className="size-3" aria-hidden="true" />
                Shared Device Cluster
              </Badge>
              <span className="text-ink-secondary">
                {sharedDeviceCount} other account{sharedDeviceCount === 1 ? "" : "s"} operated from the same device ID
              </span>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
