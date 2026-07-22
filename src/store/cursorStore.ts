import { create } from "zustand";

/** High-frequency pointer/ghost state, isolated so the HUD never re-renders on hover. */
interface CursorState {
  hoverX: number;
  hoverZ: number;
  visible: boolean;
  valid: boolean;
  reason: string;
  /** Tile indices of the pending road drag path. */
  dragPath: number[];
  dragging: boolean;
  set: (partial: Partial<CursorState>) => void;
}

export const useCursorStore = create<CursorState>((set) => ({
  hoverX: -1,
  hoverZ: -1,
  visible: false,
  valid: false,
  reason: "",
  dragPath: [],
  dragging: false,
  set: (partial) => set(partial),
}));
