import { device } from "@shared/device";
import { loadValues } from "@shared/settings";
import { column, render, type Node } from "@busy-app/busy-lib";
import manifest from "./appmeta/manifest.json";

const APP = manifest.id;
const HI_SCORE_KEY = "sub_seeker_high_score";

const SCREEN_W = 72;
const SCREEN_H = 16;
const COL_W = 3;
const NUM_COLS = SCREEN_W / COL_W;
const SUB_X = 8;

type Difficulty = "easy" | "normal" | "hard";
type Theme = "classic" | "lava" | "neon";
type GameState = "title" | "playing" | "gameover";

interface Settings {
  difficulty: Difficulty;
  invertWheel: boolean;
  theme: Theme;
}

interface Palette {
  white: string;
  subtle: string;
  subHull: string;
  subFin: string;
  wall: string;
  orb: string;
  danger: string;
}

const DEFAULTS: Settings = {
  difficulty: "normal",
  invertWheel: false,
  theme: "classic",
};

const DIFFICULTY_CONFIG: Record<Difficulty, { tickMs: number; startGap: number; minGap: number }> = {
  easy: { tickMs: 150, startGap: 11, minGap: 6 },
  normal: { tickMs: 120, startGap: 10, minGap: 5 },
  hard: { tickMs: 90, startGap: 9, minGap: 4 },
};

const PALETTES: Record<Theme, Palette> = {
  classic: {
    white: "#FFFFFFFF",
    subtle: "#FFFFFF80",
    subHull: "#FFD400FF",
    subFin: "#FFA200FF",
    wall: "#2E8B57FF",
    orb: "#00F0FFFF",
    danger: "#FF3B30FF",
  },
  lava: {
    white: "#FFFFFFFF",
    subtle: "#FFFFFF80",
    subHull: "#00E5FFFF",
    subFin: "#FFFFFFFF",
    wall: "#C0392BFF",
    orb: "#FFD700FF",
    danger: "#FF6B00FF",
  },
  neon: {
    white: "#FFFFFFFF",
    subtle: "#FFFFFF80",
    subHull: "#39FF14FF",
    subFin: "#FFFF00FF",
    wall: "#7B2CBFFF",
    orb: "#FF007FFF",
    danger: "#FF2A6DFF",
  },
};

interface CavernCol {
  top: number;
  bottom: number;
}

interface Orb {
  x: number;
  y: number;
}

interface GameData {
  state: GameState;
  subY: number;
  score: number;
  highScore: number;
  tickCount: number;
  cols: CavernCol[];
  orbs: Orb[];
  prevOrbCount: number;
}

async function loadSettings(report: (err: unknown) => void): Promise<Settings> {
  try {
    const values = (await loadValues()) ?? {};

    const difficulty: Difficulty =
      values.difficulty === "easy" || values.difficulty === "normal" || values.difficulty === "hard"
        ? values.difficulty
        : DEFAULTS.difficulty;

    const theme: Theme =
      values.theme === "classic" || values.theme === "lava" || values.theme === "neon"
        ? values.theme
        : DEFAULTS.theme;

    return {
      difficulty,
      invertWheel: typeof values.invert_wheel === "boolean" ? values.invert_wheel : DEFAULTS.invertWheel,
      theme,
    };
  } catch (err) {
    report(err);
    return DEFAULTS;
  }
}

function loadHighScore(): number {
  try {
    const raw = localStorage.getItem(HI_SCORE_KEY);
    const parsed = raw ? Number.parseInt(raw, 10) : 0;
    return Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
  } catch {
    return 0;
  }
}

function saveHighScore(score: number): void {
  try {
    localStorage.setItem(HI_SCORE_KEY, String(score));
  } catch {
    // Ignore storage errors
  }
}

function createInitialCavern(): CavernCol[] {
  const cols: CavernCol[] = [];
  for (let i = 0; i < NUM_COLS; i++) {
    cols.push({ top: 2, bottom: 2 });
  }
  return cols;
}

function nextCavernCol(prev: CavernCol, score: number, difficulty: Difficulty): CavernCol {
  const cfg = DIFFICULTY_CONFIG[difficulty];
  const targetGap = Math.max(cfg.minGap, cfg.startGap - Math.floor(score / 40));
  const delta = Math.floor(Math.random() * 3) - 1;
  const maxTop = SCREEN_H - targetGap - 1;
  const top = Math.max(1, Math.min(maxTop, prev.top + delta));
  const bottom = Math.max(1, SCREEN_H - top - targetGap);
  return { top, bottom };
}

function createGame(): GameData {
  return {
    state: "title",
    subY: 8,
    score: 0,
    highScore: loadHighScore(),
    tickCount: 0,
    cols: createInitialCavern(),
    orbs: [],
    prevOrbCount: 0,
  };
}

function resetForPlay(game: GameData): void {
  game.state = "playing";
  game.subY = 8;
  game.score = 0;
  game.tickCount = 0;
  game.cols = createInitialCavern();
  game.orbs = [];
  game.prevOrbCount = 0;
}

function stepGame(game: GameData, difficulty: Difficulty): boolean {
  if (game.state !== "playing") return false;

  game.tickCount += 1;

  game.cols.shift();
  const lastCol = game.cols[game.cols.length - 1];
  const newCol = nextCavernCol(lastCol, game.score, difficulty);
  game.cols.push(newCol);

  if (game.tickCount % 14 === 0 && game.orbs.length < 3) {
    const gapTop = newCol.top + 1;
    const gapBottom = SCREEN_H - newCol.bottom - 2;
    if (gapBottom >= gapTop) {
      const orbY = gapTop + Math.floor(Math.random() * (gapBottom - gapTop + 1));
      game.orbs.push({ x: SCREEN_W - 2, y: orbY });
    }
  }

  const remainingOrbs: Orb[] = [];
  for (const orb of game.orbs) {
    orb.x -= COL_W;
    const hitX = orb.x >= SUB_X - 1 && orb.x <= SUB_X + 4;
    const hitY = orb.y >= game.subY - 1 && orb.y <= game.subY + 1;

    if (hitX && hitY) {
      game.score += 10;
    } else if (orb.x >= 0) {
      remainingOrbs.push(orb);
    }
  }
  game.orbs = remainingOrbs;

  game.score += 1;

  const colStart = Math.floor(SUB_X / COL_W);
  const colEnd = Math.floor((SUB_X + 3) / COL_W);

  for (let c = colStart; c <= colEnd; c++) {
    const col = game.cols[c];
    if (!col) continue;
    const hitCeiling = game.subY - 1 < col.top;
    const hitFloor = game.subY >= SCREEN_H - col.bottom;

    if (hitCeiling || hitFloor) {
      game.state = "gameover";
      if (game.score > game.highScore) {
        game.highScore = game.score;
        saveHighScore(game.highScore);
      }
      return true;
    }
  }

  return false;
}

function titleNode(highScore: number, colors: Palette): Node {
  return column({ justify: "center", align: "center" }, [
    { type: "text", id: "title", text: "SUB-SEEKER", font: "bold", color: colors.subHull },
    {
      type: "text",
      id: "hint",
      text: highScore > 0 ? `BEST ${highScore}` : "PRESS START",
      font: "small",
      color: colors.subtle,
    },
  ]);
}

function gameOverNode(score: number, highScore: number, colors: Palette): Node {
  return column({ justify: "center", align: "center" }, [
    { type: "text", id: "over", text: "CRASHED!", font: "bold", color: colors.danger },
    {
      type: "text",
      id: "scores",
      text: `${score} HI ${highScore}`,
      font: "small",
      color: colors.white,
    },
  ]);
}

function rectElement(
  id: string,
  x: number,
  y: number,
  width: number,
  height: number,
  color: string,
  zIndex: number
): any {
  return {
    id,
    type: "rectangle",
    x,
    y,
    width,
    height,
    fill: "solid",
    fill_colors: [color],
    border_width: 0,
    z_index: zIndex,
  };
}

function buildGameplayElements(game: GameData, colors: Palette): any[] {
  const elements: any[] = [];

  for (let i = 0; i < game.cols.length; i++) {
    const col = game.cols[i];
    const x = i * COL_W;
    elements.push(rectElement(`t${i}`, x, 0, COL_W, col.top, colors.wall, 1));
    elements.push(
      rectElement(`b${i}`, x, SCREEN_H - col.bottom, COL_W, col.bottom, colors.wall, 1)
    );
  }

  game.orbs.forEach((orb, idx) => {
    elements.push(rectElement(`o${idx}`, orb.x, orb.y, 2, 2, colors.orb, 5));
  });

  elements.push(rectElement("sub_hull", SUB_X, game.subY, 4, 1, colors.subHull, 10));
  elements.push(rectElement("sub_fin", SUB_X + 1, game.subY - 1, 2, 1, colors.subFin, 10));

  elements.push({
    id: "hud_score",
    type: "text",
    x: 71,
    y: 0,
    align: "top_right",
    text: String(game.score).padStart(4, "0"),
    font: "tiny",
    color: colors.white,
    z_index: 20,
  });

  return elements;
}

async function clearScreen(): Promise<void> {
  try {
    await device.DisplayClear({ application_name: APP });
  } catch {
    // 1.5.1 returns 409 if BUSY/CUSTOM timer is active
  }
}

async function clearOrbIds(ids: string[]): Promise<void> {
  if (ids.length === 0) return;
  try {
    await device.DisplayClear({ application_name: APP, element_ids: ids } as any);
  } catch {
    // Ignore clear errors
  }
}

function main(): void {
  const game = createGame();
  let settings: Settings = { ...DEFAULTS };
  let stopped = false;
  let inFlight = false;
  let timer: ReturnType<typeof setInterval> | null = null;

  const report = (err: unknown) =>
    console.error(`${APP}: ${err instanceof Error ? err.message : String(err)}`);

  const stopLoop = () => {
    if (timer !== null) {
      clearInterval(timer);
      timer = null;
    }
  };

  const drawFrame = async (shouldClearFirst = false) => {
    if (stopped) return;
    if (shouldClearFirst) {
      await clearScreen();
    } else if (game.state === "playing" && game.orbs.length < game.prevOrbCount) {
      const removed: string[] = [];
      for (let i = game.orbs.length; i < game.prevOrbCount; i++) {
        removed.push(`o${i}`);
      }
      await clearOrbIds(removed);
    }

    if (game.state === "playing") {
      game.prevOrbCount = game.orbs.length;
    }

    const colors = PALETTES[settings.theme];
    const elements =
      game.state === "title"
        ? render(titleNode(game.highScore, colors))
        : game.state === "gameover"
          ? render(gameOverNode(game.score, game.highScore, colors))
          : buildGameplayElements(game, colors);

    await device.DisplayDraw({ application_name: APP, priority: 50, elements });
  };

  const safeDraw = (shouldClearFirst = false) => {
    if (stopped || (inFlight && !shouldClearFirst)) return;
    inFlight = true;
    void drawFrame(shouldClearFirst)
      .catch(report)
      .finally(() => {
        inFlight = false;
      });
  };

  const startLoop = () => {
    stopLoop();
    const tickMs = DIFFICULTY_CONFIG[settings.difficulty].tickMs;
    timer = setInterval(() => {
      if (game.state !== "playing") {
        stopLoop();
        return;
      }
      const crashed = stepGame(game, settings.difficulty);
      if (crashed) {
        stopLoop();
        safeDraw(true);
      } else {
        safeDraw(false);
      }
    }, tickMs);
  };

  void loadSettings(report).then((loaded) => {
    if (stopped) return;
    settings = loaded;
    safeDraw(true);
  });

  const unbind = listen("input", (event) => {
    if (stopped) return;

    if (event.key === "back" && event.action === "short") {
      stopped = true;
      stopLoop();
      void clearScreen();
      setTimeout(unbind, 0);
      return;
    }

    if ((event.key === "ok" || event.key === "start") && event.action === "short") {
      if (game.state !== "playing") {
        resetForPlay(game);
        safeDraw(true);
        startLoop();
      }
      return;
    }

    if (game.state === "playing" && event.key === "encoder") {
      const moveUp = settings.invertWheel
        ? event.action === "clockwise"
        : event.action === "counterclockwise";
      const moveDown = settings.invertWheel
        ? event.action === "counterclockwise"
        : event.action === "clockwise";

      if (moveUp) {
        game.subY = Math.max(1, game.subY - 1);
        safeDraw(false);
      } else if (moveDown) {
        game.subY = Math.min(SCREEN_H - 1, game.subY + 1);
        safeDraw(false);
      }
    }
  });
}

main();
