import type { Layout } from "@shared/geometry.ts";

export interface Calibration {
  plan_id: string;
  radar_x_cm: number;
  radar_y_cm: number;
  heading_deg: number;
  tx_cm: number;
  ty_cm: number;
  theta_rad: number;
  mirrored: boolean;
  rms_error_cm: number;
  points: CalibrationPoint[];
  created_at: string;
}

export interface CalibrationPoint {
  plan: { x: number; y: number };
  radar: { x: number; y: number };
  residual_cm?: number;
}

export interface Plan {
  id: string;
  name: string;
  layout: Layout;
  updated_at: string;
  calibration?: Calibration | null;
  /** tylko na liście Planów */
  calibration_summary?: { rms_error_cm: number; points: number; created_at: string } | null;
}

export interface PendingAlert {
  id: number;
  kind: string;
  created_at: string;
  plan_id: string | null;
  plan_x_cm: number | null;
  plan_y_cm: number | null;
  recording_id: number | null;
  recording_started_at?: string | null;
}

export interface RadarStatus {
  last_seen_at: string | null;
  firmware: string | null;
  rssi_dbm: number | null;
  uptime_s: number | null;
  online: boolean;
}

export interface Session {
  ok: true;
  active_plan_id: string | null;
  away_mode: boolean;
  away_since: string | null;
  radar: RadarStatus;
  pending_alert: PendingAlert | null;
}

export interface Recording {
  id: number;
  plan_id: string | null;
  started_at: string;
  ended_at: string;
  max_targets: number;
}

/** [czas_ms, [[plan_x, plan_y, raw_x, raw_y], ...]] */
export type PlaybackSample = [number, [number | null, number | null, number, number][]];

export interface Alert {
  id: number;
  kind: "presence" | "radar_offline";
  created_at: string;
  answered_at: string | null;
  answer: "me" | "not_me" | null;
  plan_id: string | null;
  plan_x_cm: number | null;
  plan_y_cm: number | null;
  recording_id: number | null;
}

/** Ramka Podglądu na żywo z ESP: t = czas ESP (ms), c = [[x_mm, y_mm, v_cm_s], ...] */
export interface LiveFrame {
  t: number;
  c: [number, number, number][];
  receivedAt: number;
}
