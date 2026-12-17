/**
 * Windows WDAC/App Control can block Next's native SWC .node binary.
 * Force the WASM bindings path, then run next with the given args.
 */
import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import path from "node:path";

const require = createRequire(import.meta.url);
const wasmDir = path.dirname(
  require.resolve("@next/swc-wasm-nodejs/package.json"),
);
process.env.NEXT_TEST_WASM_DIR = wasmDir;

const args = process.argv.slice(2);
const nextBin = path.join(
  path.dirname(require.resolve("next/package.json")),
  "dist",
  "bin",
  "next",
);
const child = spawn(process.execPath, [nextBin, ...args], {
  stdio: "inherit",
  env: process.env,
});

child.on("exit", (code) => process.exit(code ?? 1));
