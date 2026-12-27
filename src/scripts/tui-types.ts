export interface AugistsTuiApi {
  setEcho: (msg: string, cls?: string) => void;
  setMode: (mode: string) => void;
  setScheme: (name: string, silent?: boolean) => void;
  cycleScheme: () => void;
  toggleLiga: () => void;
  toggleProse: () => void;
  switchFrontend: (target: "tui" | "classic", reason?: string, pin?: boolean) => void;
  rollFrontend: () => void;
  openPalette: () => Promise<void>;
  updateStatusPos: (txt: string) => void;
  updateStatusBuf: (txt: string) => void;
}

export interface AugistsAquariumApi {
  open: () => void;
  close: () => void;
  isActive: () => boolean;
  idleMs: number;
}

declare global {
  interface Window {
    __augistsTui?: AugistsTuiApi;
    __augistsAquarium?: AugistsAquariumApi;
  }
}
