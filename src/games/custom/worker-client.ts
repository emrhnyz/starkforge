import type { GameIssue, WorkerRequest, WorkerResponse } from "./protocol";

export function startWorker(onResponse: (event: WorkerResponse) => void) {
  const worker = new Worker(new URL("./game.worker.ts", import.meta.url), { type: "module" });
  let timer: number;
  let closed = false;

  function stop() {
    closed = true;
    window.clearTimeout(timer);
    worker.terminate();
  }
  function fail() {
    if (closed) return;
    stop();
    onResponse({ type: "error", issue: { reason: "worker", frame: 0 } });
  }
  worker.onerror = fail;
  worker.onmessageerror = fail;
  worker.onmessage = ({ data }: MessageEvent<WorkerResponse>) => {
    if (closed) return;
    window.clearTimeout(timer);
    if (data.type === "error") stop();
    onResponse(data);
  };
  return {
    stop,
    send(message: WorkerRequest) {
      if (closed) return;
      timer = window.setTimeout(fail, message.type === "tick" ? 1500 : message.type === "check" ? 20000 : 12000);
      worker.postMessage(message);
    },
  };
}

export function checkProgram(program: string) {
  return new Promise<GameIssue | null>((resolve) => {
    const worker = startWorker((result) => {
      worker.stop();
      resolve(result.type === "error" ? result.issue : null);
    });
    worker.send({ type: "check", program });
  });
}
