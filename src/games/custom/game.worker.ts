import { createRuntime, GameFault } from "./runtime";
import { playtest } from "./playtest";
import { idleInput, type WorkerRequest, type WorkerResponse } from "./protocol";

let runtime: Awaited<ReturnType<typeof createRuntime>> | undefined;
const send = (message: WorkerResponse) => self.postMessage(message);

self.onmessage = async ({ data }: MessageEvent<WorkerRequest>) => {
  try {
    if (data.type === "tick") {
      if (!runtime) throw new Error("Not ready");
      send({ type: "frame", frame: runtime.tick(data.input, data.dt) });
      return;
    }
    if (data.type === "check") {
      const issue = await playtest(data.program);
      send(issue ? { type: "error", issue } : { type: "ready" });
      return;
    }
    runtime = await createRuntime(data.program);
    const initial = runtime.tick(idleInput, 0);
    if (!initial.items.length) throw new GameFault("empty");
    if (initial.won !== null) throw new GameFault("earlyEnd");
    send({ type: "frame", frame: initial });
  } catch (error) {
    const issue = error instanceof GameFault
      ? { reason: error.reason, frame: 0, field: error.field }
      : { reason: "worker" as const, frame: 0 };
    send({ type: "error", issue });
  }
};
