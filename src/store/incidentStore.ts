import { create } from "zustand";
import type { CityIncident, ExternalReportStatus, IntegrationHealth } from "@/types/incidents";

export interface SlackInfo {
  rootTs?: string;
  permalink?: string;
}

export interface SheetStatus {
  logged: boolean;
  duplicatePrevented?: boolean;
  error?: string;
}

interface IncidentStoreState {
  /** Immutable snapshot of the active incident (engine owns the mutable copy). */
  active: CityIncident | null;
  /** Last few completed incidents, newest first. */
  history: CityIncident[];
  /** External reporting status per timeline-event id. */
  reportStatus: Record<string, ExternalReportStatus>;
  /** Count of events whose last report attempt failed (drives the Retry UI). */
  failedCount: number;
  health: IntegrationHealth | null;
  healthCheckedAt: number | null;
  /** Confirmed Slack root/permalink per incident (from real server responses). */
  slackInfo: Record<string, SlackInfo>;
  /** Confirmed Google Sheets logging outcome per incident. */
  sheetStatus: Record<string, SheetStatus>;

  setActive: (incident: CityIncident | null) => void;
  archive: (incident: CityIncident) => void;
  setReportStatus: (eventId: string, status: ExternalReportStatus) => void;
  setFailedCount: (n: number) => void;
  setHealth: (health: IntegrationHealth | null) => void;
  setSlackInfo: (incidentId: string, info: SlackInfo) => void;
  setSheetStatus: (incidentId: string, status: SheetStatus) => void;
  clearAll: () => void;
}

export const useIncidentStore = create<IncidentStoreState>((set) => ({
  active: null,
  history: [],
  reportStatus: {},
  failedCount: 0,
  health: null,
  healthCheckedAt: null,
  slackInfo: {},
  sheetStatus: {},

  setActive: (incident) => set({ active: incident }),

  archive: (incident) =>
    set((s) => ({ active: null, history: [incident, ...s.history].slice(0, 5) })),

  setReportStatus: (eventId, status) =>
    set((s) => ({ reportStatus: { ...s.reportStatus, [eventId]: status } })),

  setFailedCount: (n) => set({ failedCount: n }),

  setHealth: (health) => set({ health, healthCheckedAt: Date.now() }),

  setSlackInfo: (incidentId, info) =>
    set((s) => ({ slackInfo: { ...s.slackInfo, [incidentId]: { ...s.slackInfo[incidentId], ...info } } })),

  setSheetStatus: (incidentId, status) =>
    set((s) => ({ sheetStatus: { ...s.sheetStatus, [incidentId]: status } })),

  clearAll: () => set({ active: null, history: [], reportStatus: {}, failedCount: 0 }),
}));
