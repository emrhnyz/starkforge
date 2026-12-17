/**
 * StarkForge Game SDK — AI-authored games target this API.
 * Host/runtime wires Starknet calls; game code must not import Cairo or wallets.
 */

export type PlayerInfo = {
  address: string | null;
  username: string | null;
};

export type GameConfig = Record<string, unknown>;

export type GameSDK = {
  config: GameConfig;
  onStart: (cb: () => void) => void;
  onUpdate: (cb: (deltaMs: number) => void) => void;
  onGameOver: (cb: (score: number) => void) => void;
  setScore: (n: number) => void;
  getScore: () => number;
  submitScore: () => Promise<void>;
  getPlayer: () => PlayerInfo;
  loadAsset: (id: string) => string | null;
  playSfx: (id: string) => void;
};

export type CreateGameSDKOptions = {
  config?: GameConfig;
  /** Resolve manifest asset id → URL. PoC: returns path or null. */
  resolveAsset?: (id: string) => string | null;
  /** Host wires this to submitScore tx. */
  onSubmitScore?: (score: number) => Promise<void>;
  getPlayer?: () => PlayerInfo;
  playSfx?: (id: string) => void;
};

export function createGameSDK(options: CreateGameSDKOptions = {}): GameSDK {
  let score = 0;
  const startCbs: Array<() => void> = [];
  const updateCbs: Array<(deltaMs: number) => void> = [];
  const gameOverCbs: Array<(score: number) => void> = [];

  const sdk: GameSDK = {
    config: options.config ?? {},
    onStart(cb) {
      startCbs.push(cb);
    },
    onUpdate(cb) {
      updateCbs.push(cb);
    },
    onGameOver(cb) {
      gameOverCbs.push(cb);
    },
    setScore(n) {
      score = Math.max(0, Math.floor(n));
    },
    getScore() {
      return score;
    },
    async submitScore() {
      if (options.onSubmitScore) {
        await options.onSubmitScore(score);
      }
    },
    getPlayer() {
      return options.getPlayer?.() ?? { address: null, username: null };
    },
    loadAsset(id) {
      return options.resolveAsset?.(id) ?? null;
    },
    playSfx(id) {
      options.playSfx?.(id);
    },
  };

  // Internal hooks for host/runtime (not part of AI-facing surface yet)
  (sdk as GameSDK & { __emitStart: () => void }).__emitStart = () => {
    startCbs.forEach((cb) => cb());
  };
  (sdk as GameSDK & { __emitUpdate: (d: number) => void }).__emitUpdate = (
    deltaMs: number,
  ) => {
    updateCbs.forEach((cb) => cb(deltaMs));
  };
  (sdk as GameSDK & { __emitGameOver: () => void }).__emitGameOver = () => {
    gameOverCbs.forEach((cb) => cb(score));
  };

  return sdk;
}
