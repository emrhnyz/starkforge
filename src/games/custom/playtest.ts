import { createRuntime, GameFault } from "./runtime";
import { idleInput, type GameFrame, type GameInput, type GameIssue } from "./protocol";

type Snapshot = {
  score: number;
  won: boolean | null;
  road?: number;
  marks: string;
};

function snapshot(frame: GameFrame): Snapshot {
  const marks = frame.items
    .filter((item) => item.kind === "sprite" || item.kind === "card" || item.kind === "marker")
    .map((item) => {
      if (item.kind === "card") return `c:${Math.round(item.x)},${Math.round(item.y)},${item.open},${item.matched}`;
      return `s:${"id" in item ? item.id : "?"}:${Math.round(item.x)},${Math.round(item.y)}`;
    })
    .join("|");
  const road = frame.items.find((item) => item.kind === "road");
  return {
    score: frame.score,
    won: frame.won,
    road: road && "scroll" in road ? Math.round(road.scroll) : undefined,
    marks,
  };
}

function changed(a: Snapshot, b: Snapshot) {
  return a.marks !== b.marks || a.score !== b.score || a.road !== b.road || a.won !== b.won;
}

async function run(
  program: string,
  steps: Array<{ input?: Partial<GameInput>; dt?: number }>,
) {
  // Deterministic guest RNG so the same broken game fails every preflight.
  const game = await createRuntime(
    `Math.random=(()=>{let n=0;return()=>(n=(n*1664525+1013904223)>>>0)/4294967296;})();\n${program}`,
  );
  let step = 0;
  try {
    const frames: Snapshot[] = [];
    for (; step < steps.length; step++) {
      const current = steps[step];
      const frame = game.tick({ ...idleInput, ...current.input }, current.dt ?? 1 / 30);
      frames.push(snapshot(frame));
      if (frame.won !== null) return { frames, endedAt: step };
    }
    return { frames, endedAt: null as number | null };
  } catch (error) {
    if (error instanceof GameFault) {
      throw Object.assign(new GameFault(error.reason, error.field), { step });
    }
    throw error;
  } finally {
    game.dispose();
  }
}

function issue(reason: GameIssue["reason"], frame: number, field?: string): GameIssue {
  return field ? { reason, frame, field } : { reason, frame };
}

// Smoke-test controls without claiming full playability. Catch silent stuck games.
export async function playtest(program: string): Promise<GameIssue | null> {
  try {
    const wantsSteer = /\bi\.(left|right)\b/.test(program);
    const wantsTap = /\bi\.(tap|held)\b/.test(program);
    const wantsJump =
      /\bplatformer\s*\(/.test(program) ||
      /\bi\.(up|upPress|space)\b/.test(program) ||
      (/\bi\.press\b/.test(program) && /hero_|jump|gravity|\.vy\b/.test(program));
    const usesRoad = /\broad\s*\(/.test(program);
    const usesCards = /\bcard\s*\(/.test(program);

    const boot = await run(program, [{ dt: 0 }]);
    if (!boot.frames[0]) return issue("empty", 0);
    if (boot.frames[0].won !== null) return issue("earlyEnd", 0);

    const idle = await run(
      program,
      Array.from({ length: 24 }, () => ({ dt: 1 / 30 })),
    );
    if (idle.endedAt !== null && idle.endedAt < 2) return issue("earlyEnd", idle.endedAt);
    if (usesRoad && idle.frames.every((frame) => frame.road === boot.frames[0].road)) {
      return issue("stuck", idle.frames.length, "road");
    }

    if (wantsSteer) {
      const right = await run(
        program,
        Array.from({ length: 36 }, () => ({
          input: { right: true, rightPress: true },
        })),
      );
      const left = await run(program, [
        ...Array.from({ length: 12 }, () => ({ input: { right: true } })),
        ...Array.from({ length: 36 }, () => ({ input: { left: true, leftPress: true } })),
      ]);
      const moved =
        changed(boot.frames[0], right.frames.at(-1)!) ||
        changed(right.frames.at(-1)!, left.frames.at(-1)!);
      if (!moved) return issue("stuck", right.frames.length, "controls");
    }

    if (wantsJump) {
      const jump = await run(program, [
        { dt: 0 },
        { input: { press: true, upPress: true, up: true } },
        ...Array.from({ length: 18 }, () => ({ input: { up: true } })),
      ]);
      if (!changed(boot.frames[0], jump.frames.at(-1)!)) {
        return issue("stuck", jump.frames.length, "jump");
      }
    }

    if (wantsTap) {
      const targets = boot.frames[0].marks
        .split("|")
        .map((mark) => /:(-?\d+),(-?\d+)/.exec(mark))
        .filter(Boolean)
        .slice(0, 6);
      const taps = [
        // Drag across the board for pointer-follow games.
        ...Array.from({ length: 18 }, (_, n) => ({
          input: { x: 60 + n * 30, y: 90 + n * 8, held: true, tap: n === 0 },
        })),
        ...(targets.length
          ? targets.flatMap((match) => [
              {
                input: {
                  x: Number(match![1]),
                  y: Number(match![2]),
                  tap: true,
                  held: true,
                },
              },
              { input: { x: Number(match![1]), y: Number(match![2]), held: true } },
              { dt: 1 / 30 },
            ])
          : Array.from({ length: 12 }, (_, n) => ({
              input: {
                x: 80 + (n % 4) * 160,
                y: 80 + Math.floor(n / 4) * 100,
                tap: true,
                held: true,
              },
            }))),
      ];
      const tapped = await run(program, [{ dt: 0 }, ...taps]);
      const reacted =
        changed(boot.frames[0], tapped.frames.at(-1)!) ||
        tapped.frames.some((frame) => frame.score > boot.frames[0].score) ||
        usesCards;
      if (!reacted && !wantsSteer) return issue("stuck", tapped.frames.length, "tap");
    }

    // Final mixed pass catches late crashes and drawing faults.
    await run(
      program,
      Array.from({ length: 60 }, (_, n) => ({
        input: {
          x: 100 + n * 8,
          y: 220,
          right: n < 20,
          left: n >= 20 && n < 35,
          tap: n % 11 === 0,
          held: n % 11 < 3,
          press: n === 40,
          upPress: n === 41,
          space: n === 42,
        },
      })),
    );
    return null;
  } catch (error) {
    if (error instanceof GameFault) {
      const step = "step" in error ? Number((error as GameFault & { step: number }).step) : 0;
      return issue(error.reason, step, error.field);
    }
    return issue("worker", 0);
  }
}
