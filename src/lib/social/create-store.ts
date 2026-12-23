import { create } from "zustand";

export type CreateMode =
  | "post"
  | "reel"
  | "story"
  | "poll"
  | "event"
  | "listing"
  | "group"
  | "live";

type State = {
  open: boolean;
  mode: CreateMode;
  repostOf: string | null;
  openCreate: (mode?: CreateMode, repostOf?: string | null) => void;
  close: () => void;
  setMode: (mode: CreateMode) => void;
};

export const useCreate = create<State>((set) => ({
  open: false,
  mode: "post",
  repostOf: null,
  openCreate: (mode = "post", repostOf = null) => set({ open: true, mode, repostOf }),
  close: () => set({ open: false, repostOf: null }),
  setMode: (mode) => set({ mode, repostOf: null }),
}));
