// Rysunek Planu (react-konva): Obrys, Meble, Radar z polem widzenia, kropki, ślady, mapa cieplna.
// Jednostki wewnątrz: cm Planu (grupa jest skalowana do rozmiaru ekranu).
import type Konva from "konva";
import { useEffect, useMemo, useRef, useState } from "react";
import { Circle, Group, Layer, Line, Rect, Stage, Text, Transformer, Wedge } from "react-konva";
import type { Layout, Pose, Rect as PlanRect } from "@shared/geometry.ts";
import { rectBounds } from "@shared/geometry.ts";
import { useElementSize } from "../lib/hooks";

export const SNAP_CM = 5;
const snap = (v: number) => Math.round(v / SNAP_CM) * SNAP_CM;
export const DOT_COLORS = ["#ef4444", "#3b82f6", "#22c55e"];

export interface Bounds {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

export interface CanvasMarker {
  x: number;
  y: number;
  label?: string;
  color?: string;
}

interface Props {
  layout: Layout;
  pose?: Pose | null;
  radarMarker?: { x: number; y: number; headingDeg: number } | null;
  dots?: { x: number; y: number }[];
  trails?: { x: number; y: number }[][];
  heat?: { cell: number; cells: { cx: number; cy: number; n: number }[] } | null;
  markers?: CanvasMarker[];
  extraBounds?: Bounds;
  editable?: boolean;
  selectedId?: string | null;
  onSelect?: (id: string | null) => void;
  onLayoutChange?: (layout: Layout) => void;
  onTap?: (p: { x: number; y: number }) => void;
  /** zmiana wartości = ponowne dopasowanie widoku (w trybie edycji widok jest zamrożony) */
  viewKey?: number;
  height?: string;
}

function usePrefersDark() {
  const [dark, setDark] = useState(() => window.matchMedia("(prefers-color-scheme: dark)").matches);
  useEffect(() => {
    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    const on = () => setDark(mq.matches);
    mq.addEventListener("change", on);
    return () => mq.removeEventListener("change", on);
  }, []);
  return dark;
}

function computeBounds(p: Props): Bounds {
  const b: Bounds = { minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity };
  const add = (x: number, y: number) => {
    b.minX = Math.min(b.minX, x); b.maxX = Math.max(b.maxX, x);
    b.minY = Math.min(b.minY, y); b.maxY = Math.max(b.maxY, y);
  };
  for (const r of [...p.layout.outline, ...p.layout.furniture]) {
    const rb = rectBounds(r);
    add(rb.minX, rb.minY);
    add(rb.maxX, rb.maxY);
  }
  if (p.pose) add(p.pose.tx, p.pose.ty);
  if (p.radarMarker) add(p.radarMarker.x, p.radarMarker.y);
  for (const m of p.markers ?? []) add(m.x, m.y);
  if (p.extraBounds) {
    add(p.extraBounds.minX, p.extraBounds.minY);
    add(p.extraBounds.maxX, p.extraBounds.maxY);
  }
  if (!Number.isFinite(b.minX)) return { minX: 0, minY: 0, maxX: 400, maxY: 400 };
  const pad = 40;
  return { minX: b.minX - pad, minY: b.minY - pad, maxX: b.maxX + pad, maxY: b.maxY + pad };
}

export function PlanCanvas(props: Props) {
  const { layout, editable, selectedId, onSelect, onLayoutChange, onTap } = props;
  const [ref, size] = useElementSize<HTMLDivElement>();
  const dark = usePrefersDark();
  const trRef = useRef<Konva.Transformer>(null);
  const layerRef = useRef<Konva.Layer>(null);

  const liveBounds = computeBounds(props);
  // w edycji widok nie skacze przy każdym przesunięciu elementu
  const frozen = useMemo(() => liveBounds, [props.viewKey, editable ? 0 : JSON.stringify(liveBounds)]); // eslint-disable-line react-hooks/exhaustive-deps
  const bounds = editable ? frozen : liveBounds;

  const bw = bounds.maxX - bounds.minX;
  const bh = bounds.maxY - bounds.minY;
  const scale = size.width && size.height ? Math.min(size.width / bw, size.height / bh) : 1;
  const ox = (size.width - bw * scale) / 2 - bounds.minX * scale;
  const oy = (size.height - bh * scale) / 2 - bounds.minY * scale;
  const px = (n: number) => n / scale; // piksele ekranu -> cm Planu

  const colors = dark
    ? { room: "#1f2937", wall: "#94a3b8", furn: "#374151", furnText: "#e5e7eb", radar: "#f59e0b", fov: "rgba(245,158,11,0.10)" }
    : { room: "#f8fafc", wall: "#334155", furn: "#e2e8f0", furnText: "#334155", radar: "#d97706", fov: "rgba(217,119,6,0.10)" };

  useEffect(() => {
    const tr = trRef.current;
    if (!tr || !layerRef.current) return;
    const node = selectedId ? layerRef.current.findOne(`#${CSS.escape(selectedId)}`) : null;
    tr.nodes(node ? [node] : []);
    tr.getLayer()?.batchDraw();
  }, [selectedId, layout, scale]);

  const updateRect = (id: string, patch: Partial<PlanRect>) => {
    if (!onLayoutChange) return;
    onLayoutChange({
      outline: layout.outline.map((r) => (r.id === id ? { ...r, ...patch } : r)),
      furniture: layout.furniture.map((r) => (r.id === id ? { ...r, ...patch } : r)),
    });
  };

  const handleDragEnd = (id: string) => (e: Konva.KonvaEventObject<DragEvent>) => {
    const n = e.target;
    const x = snap(n.x()), y = snap(n.y());
    n.position({ x, y });
    updateRect(id, { x, y });
  };

  const handleTransformEnd = (id: string, r: PlanRect) => (e: Konva.KonvaEventObject<Event>) => {
    const n = e.target;
    const w = Math.max(10, snap(r.w * n.scaleX()));
    const h = Math.max(10, snap(r.h * n.scaleY()));
    n.scale({ x: 1, y: 1 });
    updateRect(id, { x: snap(n.x()), y: snap(n.y()), w, h });
  };

  const handleStageTap = (e: Konva.KonvaEventObject<MouseEvent | TouchEvent>) => {
    const stage = e.target.getStage();
    if (!stage) return;
    const p = stage.getPointerPosition();
    if (editable && e.target === stage) onSelect?.(null);
    if (p && onTap) onTap({ x: (p.x - ox) / scale, y: (p.y - oy) / scale });
  };

  const heatMax = Math.max(1, ...(props.heat?.cells.map((c) => c.n) ?? [1]));
  const radar = props.pose
    ? { x: props.pose.tx, y: props.pose.ty, headingDeg: (props.pose.theta * 180) / Math.PI }
    : props.radarMarker;

  const shape = (r: PlanRect, kind: "room" | "furn", label?: string) => {
    const id = r.id ?? "";
    return (
      <Group
        key={id}
        id={id}
        x={r.x}
        y={r.y}
        rotation={r.rot}
        draggable={!!editable}
        onDragEnd={handleDragEnd(id)}
        onTransformEnd={handleTransformEnd(id, r)}
        onClick={() => editable && onSelect?.(id)}
        onTap={() => editable && onSelect?.(id)}
      >
        <Rect
          width={r.w}
          height={r.h}
          fill={kind === "room" ? colors.room : colors.furn}
          stroke={kind === "room" ? colors.wall : colors.wall}
          strokeWidth={px(kind === "room" ? 3 : 1)}
          opacity={kind === "furn" ? 0.9 : 1}
        />
        {label && (
          <Text
            text={label}
            width={r.w}
            height={r.h}
            align="center"
            verticalAlign="middle"
            fontSize={px(12)}
            fill={colors.furnText}
            listening={false}
          />
        )}
      </Group>
    );
  };

  return (
    <div ref={ref} style={{ width: "100%", height: props.height ?? "100%", minHeight: 240, touchAction: "none" }}>
      {size.width > 0 && (
        <Stage width={size.width} height={size.height} onClick={handleStageTap} onTap={handleStageTap}>
          <Layer ref={layerRef}>
            <Group x={ox} y={oy} scaleX={scale} scaleY={scale}>
              {layout.outline.map((r) => shape(r, "room"))}
              {props.heat?.cells.map((c) => (
                <Rect
                  key={`${c.cx}:${c.cy}`}
                  x={c.cx * props.heat!.cell}
                  y={c.cy * props.heat!.cell}
                  width={props.heat!.cell}
                  height={props.heat!.cell}
                  fill="#ef4444"
                  opacity={0.1 + 0.7 * (c.n / heatMax)}
                  listening={false}
                />
              ))}
              {layout.furniture.map((r) => shape(r, "furn", r.label))}
              {radar && (
                <Group x={radar.x} y={radar.y} listening={false}>
                  <Wedge radius={600} angle={120} rotation={radar.headingDeg - 90 - 60} fill={colors.fov} />
                  <Circle radius={px(8)} fill={colors.radar} />
                  <Line points={[0, 0, Math.sin((radar.headingDeg * Math.PI) / 180) * px(22), -Math.cos((radar.headingDeg * Math.PI) / 180) * px(22)]} stroke={colors.radar} strokeWidth={px(3)} />
                </Group>
              )}
              {props.trails?.map((t, i) => (
                <Line
                  key={`trail${i}`}
                  points={t.flatMap((p) => [p.x, p.y])}
                  stroke={DOT_COLORS[i % 3]}
                  strokeWidth={px(3)}
                  opacity={0.4}
                  lineCap="round"
                  lineJoin="round"
                  listening={false}
                />
              ))}
              {props.markers?.map((m, i) => (
                <Group key={`m${i}`} x={m.x} y={m.y} listening={false}>
                  <Circle radius={px(7)} stroke={m.color ?? "#8b5cf6"} strokeWidth={px(3)} />
                  {m.label && <Text text={m.label} x={px(9)} y={-px(16)} fontSize={px(13)} fill={m.color ?? "#8b5cf6"} />}
                </Group>
              ))}
              {props.dots?.map((d, i) => (
                <Circle key={`d${i}`} x={d.x} y={d.y} radius={px(10)} fill={DOT_COLORS[i % 3]} stroke="#fff" strokeWidth={px(2)} listening={false} />
              ))}
            </Group>
            {editable && (
              <Transformer
                ref={trRef}
                rotateEnabled={false}
                keepRatio={false}
                ignoreStroke
                boundBoxFunc={(oldBox, box) => (box.width < 10 || box.height < 10 ? oldBox : box)}
              />
            )}
          </Layer>
        </Stage>
      )}
    </div>
  );
}
