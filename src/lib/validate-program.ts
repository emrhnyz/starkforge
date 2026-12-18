import { parse } from "acorn";

// Syntax only. The only execution environment is the isolated QuickJS worker.
export function validProgram(program: string) {
  if (/\b(?:import|export|eval|Function|fetch|globalThis|document|window|WebSocket|require)\b/.test(program)) return false;
  try {
    const script = parse(`function update(i,dt){"use strict";\n${program}\n}`, { ecmaVersion: 2022 });
    return script.body.length === 1 && script.body[0].type === "FunctionDeclaration";
  } catch {
    return false;
  }
}
