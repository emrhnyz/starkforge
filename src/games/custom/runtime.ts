import variant from "@jitl/quickjs-singlefile-browser-release-sync";
import { newQuickJSWASMModuleFromVariant } from "quickjs-emscripten-core";
import { frameSchema, type GameInput, type GameIssue } from "./protocol";
import { playHelpers } from "./play-helpers";

// This module is loaded only by the dedicated game worker and offline tests.
// There are no JS bindings from the guest into the host, only JSON in and out.
const wasm = newQuickJSWASMModuleFromVariant(variant);

export class GameFault extends Error {
  constructor(readonly reason: GameIssue["reason"], readonly field?: string) {
    super(reason);
  }
}

function wrap(program: string) {
  // A keyboard-only horizontal game can still be played by tapping either screen half.
  const touchSteering = /\bi\.left\b/.test(program) && /\bi\.right\b/.test(program)
    && !/\bi\.(tap|held|x|y)\b/.test(program);
  return `(() => {
    "use strict";
    const s = { score: 0 }, W = 720, H = 400;
    let t = 0, first = true, frame;
    function draw(item) {
      // Some games retain entities after they leave the board. Cull before serialization.
      if (Number.isFinite(item.x) && Number.isFinite(item.y) &&
          (item.x < -1600 || item.x > W+1600 || item.y < -1600 || item.y > H+1600)) return;
      if (frame.items.length >= 220) throw Error("drawing limit");
      frame.items.push(item);
    }
    const sprite = (id,x,y,w,h=w,angle=0,tint,alpha=1) => {
      if (typeof angle === "string") { tint = angle; angle = 0; }
      draw({kind:"sprite",id,x,y,w,h,angle,tint,alpha});
    };
    const box = (x,y,w,h,color,alpha=1) => {
      // Accept the common top-left full-screen clear without shifting normal centered shapes.
      if(x===0 && y===0 && w===W && h===H){ x=W/2; y=H/2; }
      draw({kind:"box",x,y,w,h,color,alpha});
    };
    const background = color => box(W/2,H/2,W,H,color);
    function road(lanes,scroll=0,width=lanes*112) {
      const w=clamp(width,100,W);
      draw({kind:"road",x:W/2,y:H/2,w,lanes,scroll});
      return Array.from({length:clamp(lanes,1,10)},(_,n)=>(W-w)/2+(n+.5)*w/lanes);
    }
    const circle = (x,y,r,color,alpha=1) => draw({kind:"circle",x,y,r,color,alpha});
    const ellipse = (x,y,w,h,color,alpha=1) => draw({kind:"ellipse",x,y,w,h,color,alpha});
    const triangle = (x,y,x2,y2,x3,y3,color,alpha=1) => draw({kind:"triangle",x,y,x2,y2,x3,y3,color,alpha});
    const glow = (x,y,r,color="#fff4b0",alpha=.6) => draw({kind:"glow",x,y,r,color,alpha});
    const shadow = (x,y,w,h,alpha=.45) => ellipse(x,y,w,h,"#000000",alpha);
    const beam = (x,y,w,h,color="#fff6ba",alpha=.55,angle=0) => draw({kind:"beam",x,y,w,h,color,alpha,angle});
    const text = (value,x,y,size=18,color="#ffffff") => draw({kind:"text",value:String(value),x,y,size,color});
    const sfx = id => { if (frame.sounds.length < 4) frame.sounds.push(id); };
    const finish = won => { if (frame.won === null) frame.won = Boolean(won); };
    const clamp = (v,min,max) => Math.max(min, Math.min(max,v));
    const approach = (v,target,step) => v + clamp(target-v,-step,step);
    const overlap = (x,y,w,h,X,Y,A,B) => Math.abs(x-X)*2<w+A && Math.abs(y-Y)*2<h+B;
    const touches = (x,y,r,X,Y,R) => Math.hypot(x-X,y-Y)<=r+R;
    function move(body,dt,gravity=0) {
      body.vy=(body.vy??0)+gravity*dt;
      body.x+=(body.vx??0)*dt; body.y+=body.vy*dt;
      return body;
    }
    let sparks = [];
    function burst(x,y,color="#ffe488",count=8) {
      for(let j=0;j<Math.min(20,count) && sparks.length<40;j++) {
        const a=Math.random()*Math.PI*2, v=45+Math.random()*100;
        sparks.push({x,y,vx:Math.cos(a)*v,vy:Math.sin(a)*v,life:0.5,color});
      }
    }
    ${playHelpers}
    function update(i, dt) {
      ${program}
    }
    return raw => {
      const {input, dt} = JSON.parse(raw);
      if (${touchSteering} && (input.tap || input.held)) {
        input.left = input.x < W/2;
        input.right = !input.left;
      }
      frame = {items:[], sounds:[], won:null};
      try {
        update(input, dt);
      } catch (e) {
        // Only return an identifier, never a guest object, stack trace or arbitrary message.
        const name = String(e?.message).match(/['"]([a-zA-Z_$][\\w$]{0,39})['"]/);
        return JSON.stringify({failed:true,field:name?.[1]});
      }
      if (!frame.items.length && frame.won === null) {
        if (s.over === true || s.gameOver === true) frame.won = false;
        else return JSON.stringify({empty:true});
      }
      sparks = sparks.filter(p => {
        move(p, dt, 160);
        p.life-=dt;
        if(p.life<=0) return false;
        if(frame.items.length<220) circle(p.x,p.y,2+p.life*3,p.color,p.life*2);
        return true;
      });
      frame.score = Math.max(0, Math.floor(s.score));
      first = false;
      t += dt;
      return JSON.stringify(frame);
    };
  })()`;
}

export async function createRuntime(program: string) {
  const moduleInstance = await wasm;
  const vm = moduleInstance.newContext();
  let deadline = performance.now() + 120;
  vm.runtime.setInterruptHandler(() => performance.now() > deadline);
  vm.runtime.setMemoryLimit(12 * 1024 * 1024);
  vm.runtime.setMaxStackSize(256 * 1024);
  const compiled = vm.evalCode(wrap(program), "game.js", { type: "global" });
  if (compiled.error) {
    compiled.error.dispose();
    vm.dispose();
    throw new GameFault("syntax");
  }
  const update = compiled.value;
  return {
    tick(input: GameInput, dt: number) {
      deadline = performance.now() + 35;
      const data = vm.newString(JSON.stringify({ input, dt }));
      try {
        const result = vm.callFunction(update, vm.undefined, data);
        if (result.error) {
          result.error.dispose();
          throw new GameFault("execution");
        }
        try {
          if (vm.typeof(result.value) !== "string") throw new Error("Invalid frame");
          const raw = vm.getString(result.value);
          if (raw.length > 48000) throw new GameFault("drawing", "size");
          const output = JSON.parse(raw);
          if (output?.empty) throw new GameFault("empty");
          if (output?.failed) {
            const field = typeof output.field === "string" && /^[a-zA-Z_]\w{0,39}$/.test(output.field)
              ? output.field : undefined;
            throw new GameFault("execution", field);
          }
          const parsed = frameSchema.safeParse(output);
          if (!parsed.success) {
            throw new GameFault("drawing", parsed.error.issues[0].path.join(".") || "frame");
          }
          return parsed.data;
        } finally {
          result.value.dispose();
        }
      } finally {
        data.dispose();
      }
    },
    dispose() {
      update.dispose();
      vm.dispose();
    },
  };
}
