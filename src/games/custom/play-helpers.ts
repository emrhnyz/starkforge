// Embedded inside QuickJS only. The game owns its layout, objectives, scoring and win conditions.
export const playHelpers = `
  function pickup(id,x,y,size=32) {
    const cy=y+Math.sin(t*4+x*.04)*3;
    glow(x,cy,size*.85,"#ffe39b",.42);
    sprite(id,x,cy,size,size,Math.sin(t*3+x)*6);
  }

  function card(x,y,w,h,face=null,matched=false,focused=false) {
    draw({kind:"card",x,y,w,h,open:!!face,matched:!!matched,focused:!!focused});
    const d=Math.min(w,h)*.68;
    if(face) sprite(face,x,y,d,d);
  }

  // Center coordinates for the player and top-center coordinates for one-way surfaces.
  function platformer(p,ledges,i,dt) {
    const oldFeet=p.y+20;
    const direction=Number(i.right)-Number(i.left);
    if(i.tap || i.held) p.targetX=i.x;
    if(direction) p.targetX=null;
    const dx=direction ? direction*245*dt :
      p.targetX==null ? 0 : clamp(p.targetX-p.x,-245*dt,245*dt);
    p.x=clamp(p.x+dx,16,W-16);
    if(i.press || i.upPress || i.tap) p.jumpBuffer=.13;
    else p.jumpBuffer=Math.max(0,(p.jumpBuffer||0)-dt);
    p.vy=(p.vy||0)+1350*dt;
    p.y+=p.vy*dt;
    p.grounded=false;
    for(const a of ledges) {
      draw({kind:"ledge",x:a.x,y:a.y,w:a.w});
      if(p.vy>=0 && oldFeet<=a.y+.01 && p.y+20>=a.y &&
          Math.abs(p.x-a.x)<=a.w/2+11) {
        p.y=a.y-20; p.vy=0; p.grounded=true;
      }
    }
    p.grace=p.grounded ? .1 : Math.max(0,(p.grace||0)-dt);
    if(p.jumpBuffer>0 && p.grace>0) {
      p.vy=-550; p.jumpBuffer=0; p.grace=0; p.grounded=false;
      sfx("jump");
    }
    if(p.grounded) shadow(p.x,p.y+19,34,7,.26);
    const pose=!p.grounded ? "hero_jump" : Math.abs(dx)<.01 ? "hero_idle" :
      Math.floor(t*9)%2 ? "hero_walk_a" : "hero_walk_b";
    sprite(pose,p.x,p.y-7,54,54);
    return p;
  }
`;
