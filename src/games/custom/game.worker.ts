import { createRuntime, GameFault } from "./runtime";
import { idleInput, type WorkerRequest, type WorkerResponse } from "./protocol";

let runtime: Awaited<ReturnType<typeof createRuntime>> | undefined;
const send = (message: WorkerResponse) => self.postMessage(message);

self.onmessage = async ({ data }: MessageEvent<WorkerRequest>) => {
  let step = 0;
  try {
    if (data.type === "tick") {
      if (!runtime) throw new Error("Not ready");
      send({ type: "frame", frame: runtime.tick(data.input, data.dt) });
      return;
    }
    runtime = await createRuntime(data.program);
    const initial = runtime.tick(idleInput, 0);
    if (!initial.items.length) throw new GameFault("empty");
    if (initial.won !== null) throw new GameFault("earlyEnd");
    if (data.type === "boot") {
      send({ type: "frame", frame: initial });
      return;
    }
    // Exercise keyboard, pointer and timer paths in a disposable instance.
    for (let n = 0; n < 90; n++) {
      step = n + 1;
      const frame = runtime.tick({
        ...idleInput, x: 120 + n * 5, y: 250, right: n < 20,
        held: n < 10, tap: n === 0, space: n === 30, press: n === 30,
      }, 1 / 30);
      if (frame.won !== null) break;
    }
    runtime.dispose();
    send({ type: "ready" });
  } catch (error) {
    const issue = error instanceof GameFault
      ? { reason: error.reason, frame: step, field: error.field }
      : { reason: "worker" as const, frame: step };
    send({ type: "error", issue });
  }
};
