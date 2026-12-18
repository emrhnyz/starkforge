import type { GeneratedGame } from "@/lib/game";

// Flash-Lite night driving result, adjusted for time-based traffic and visible starting cars.
// Only loaded by /preview; this isn't a template for new prompts.
export const nightDriver: GeneratedGame = {
  templateId: "custom",
  theme: "night",
  difficulty: "normal",
  title: "Gece Sürücüsü",
  goal: "Dört şeritli yolda diğer araçlara çarpmadan ilerle. Hayatta kaldığın her saniye 10 puan kazan.",
  controls: "Yön tuşlarıyla veya ekranın soluna ve sağına dokunarak şerit değiştir.",
  program: `
    if(first) {
      s.lane = 1; s.cooldown = 0; s.speed = 300; s.next = 0.4;
      s.cars = [{lane:0,y:185,type:"car_blue"},{lane:2,y:35,type:"car_green"}];
    }
    const centers = road(4,t*s.speed);
    s.cooldown -= dt;
    const direction = i.left || (i.tap && i.x < W/2) ? -1 : i.right || i.tap ? 1 : 0;
    if(direction && s.cooldown <= 0) {
      s.lane = clamp(s.lane + direction,0,3);
      s.cooldown = 0.18;
    }
    const px = centers[s.lane], py = H-100;
    for (const dx of [-16,16]) {
      beam(px+dx,py-36,86,210,"#fff4bb",0.65);
      glow(px+dx,py-36,17,"#fff4bb",0.85);
    }
    shadow(px,py+6,58,88);
    sprite("car_red",px,py,50,80,0,"#ad46ff");
    s.score += dt*10;
    s.next -= dt;
    if(s.next <= 0) {
      const type = ["car_red","car_green","car_blue"][Math.floor(Math.random()*3)];
      s.cars.push({lane:Math.floor(Math.random()*4),y:-50,type});
      s.next = Math.max(0.5,0.92-t*0.01);
    }
    for(const c of s.cars) {
      c.y += s.speed*dt;
      const cx = centers[c.lane];
      shadow(cx,c.y+6,58,88);
      sprite(c.type,cx,c.y,50,80);
      if(overlap(px,py,46,74,cx,c.y,46,74)) {
        sfx("hurt"); finish(false);
      }
    }
    s.cars = s.cars.filter(c => c.y < H+50);
  `,
};

// Captured Flash-Lite result for "Meteor yağmuru". Preview only, never used by generation.
export const starHunter: GeneratedGame = {
  templateId: "custom",
  theme: "space",
  difficulty: "normal",
  title: "Yıldız Avcısı",
  goal: "Meteorlardan kaçarak 10 yıldız topla. Her yıldızda hız artar!",
  controls: "Uzay gemisini parmağınla veya fareyle sürükle.",
  program: `
    if (first) {
      s.x = W / 2; s.y = H - 100; s.lives = 3;
      s.meteors = []; s.stars = []; s.lastSpawn = 0; s.lastStar = 0;
    }
    s.lastSpawn += dt;
    s.lastStar += dt;
    if (s.lives <= 0) finish(false);
    if (s.score >= 10) finish(true);
    if (i.held) {
      s.x += (i.x - s.x) * 0.1;
      s.y += (i.y - s.y) * 0.1;
    }
    if (s.lastSpawn > 1 - s.score * 0.05) {
      s.meteors.push({x: Math.random() * W, y: -50, s: 200 + s.score * 20});
      s.lastSpawn = 0;
    }
    if (s.lastStar > 3) {
      s.stars.push({x: Math.random() * (W - 40) + 20, y: -50});
      s.lastStar = 0;
    }
    s.meteors = s.meteors.filter(m => {
      m.y += m.s * dt;
      sprite("meteor", m.x, m.y, 50, 50);
      if (Math.hypot(m.x - s.x, m.y - s.y) < 40) {
        s.lives--; sfx("hurt"); return false;
      }
      return m.y <= H + 50;
    });
    s.stars = s.stars.filter(st => {
      st.y += 150 * dt;
      sprite("star", st.x, st.y, 40, 40);
      if (Math.hypot(st.x - s.x, st.y - s.y) < 40) {
        s.score++; sfx("coin"); return false;
      }
      return st.y <= H + 50;
    });
    sprite("ship", s.x, s.y, 60, 60);
    text("Yıldız: " + s.score + "/10", 10, 20, 20, "#ffff00");
    text("Can: " + s.lives, 10, 45, 20, "#ff6666");
  `,
};

// Local reference games that exercise the shared helpers. Not used by generation.
export const mossJumper: GeneratedGame = {
  templateId: "custom",
  theme: "forest",
  difficulty: "normal",
  title: "Mantar Zıpla",
  goal: "Platformlardan atlayıp 8 altın topla. Kırmızı mantarlardan uzak dur.",
  controls: "Sol/sağ veya dokunarak yürü. Zıplamak için boşluk, yukarı ok veya dokun.",
  program: `
    if(first){
      s.p={x:90,y:300,vy:0}; s.lives=3; s.inv=0; s.coins=[];
      s.haz=[{x:360,y:268},{x:560,y:188}];
      for(const c of [{x:210,y:250},{x:360,y:170},{x:520,y:90},{x:640,y:250},{x:120,y:170},{x:450,y:90},{x:280,y:90},{x:600,y:300}]) {
        s.coins.push({...c, taken:false});
      }
    }
    const ledges=[{x:360,y:360,w:720},{x:170,y:280,w:180},{x:360,y:200,w:170},{x:560,y:120,w:190},{x:120,y:120,w:140}];
    s.inv-=dt;
    platformer(s.p,ledges,i,dt);
    for(const c of s.coins){
      if(c.taken) continue;
      pickup("coin_gold",c.x,c.y,28);
      if(overlap(s.p.x,s.p.y,34,48,c.x,c.y,28,28)){
        c.taken=true; s.score++; sfx("coin"); burst(c.x,c.y,"#ffd76d",10);
      }
    }
    for(const h of s.haz){
      sprite("mushroom_red",h.x,h.y,40,40);
      if(s.inv<=0 && overlap(s.p.x,s.p.y,34,48,h.x,h.y,34,34)){
        s.lives--; s.inv=1.4; sfx("hurt"); burst(s.p.x,s.p.y,"#ff6b6b",12);
        if(s.lives<=0) finish(false);
      }
    }
    if(s.p.y>H+40){
      s.lives--; s.p={x:90,y:300,vy:0}; s.inv=1.2; sfx("hurt");
      if(s.lives<=0) finish(false);
    }
    text("Can "+s.lives, 16, 54, 18, "#ff8f8f");
    if(s.score>=8) finish(true);
  `,
};

export const jewelMatch: GeneratedGame = {
  templateId: "custom",
  theme: "space",
  difficulty: "easy",
  title: "Mücevher Eşle",
  goal: "Aynı mücevherleri bul. Tüm çiftleri eşleştirince kazanırsın.",
  controls: "Kartlara dokun veya oklarla seçip boşlukla çevir.",
  program: `
    if(first){
      const faces=["gem_blue","gem_red","gem_green","star","gem_blue","gem_red","gem_green","star","apple","apple","coin_gold","coin_gold"];
      for(let n=faces.length-1;n>0;n--){
        const j=Math.floor(Math.random()*(n+1));
        const tmp=faces[n]; faces[n]=faces[j]; faces[j]=tmp;
      }
      s.cards=faces.map((face,n)=>({face,open:false,matched:false,x:110+(n%4)*165,y:95+Math.floor(n/4)*105}));
      s.pick=[]; s.lock=0; s.cursor=0; s.moves=0;
    }
    s.lock=Math.max(0,s.lock-dt);
    if(i.leftPress) s.cursor=(s.cursor+11)%12;
    if(i.rightPress) s.cursor=(s.cursor+1)%12;
    if(i.upPress) s.cursor=(s.cursor+8)%12;
    if(i.downPress) s.cursor=(s.cursor+4)%12;
    let tap=-1;
    if(i.tap){
      tap=s.cards.findIndex(c=>Math.abs(i.x-c.x)<70 && Math.abs(i.y-c.y)<48);
    }
    if((i.press || tap>=0) && s.lock<=0){
      const idx=tap>=0 ? tap : s.cursor;
      const c=s.cards[idx];
      if(c && !c.open && !c.matched && s.pick.length<2){
        c.open=true; s.pick.push(idx); sfx("select");
        if(s.pick.length===2){
          s.moves++; s.lock=0.7;
          const a=s.cards[s.pick[0]], b=s.cards[s.pick[1]];
          if(a.face===b.face){
            a.matched=b.matched=true; s.score++; sfx("coin"); burst(b.x,b.y,"#9cf0ff",8);
            s.pick=[]; s.lock=0.15;
          }
        }
      }
    }
    if(s.lock<=0 && s.pick.length===2){
      for(const idx of s.pick){ const c=s.cards[idx]; if(!c.matched) c.open=false; }
      s.pick=[];
    }
    for(let n=0;n<s.cards.length;n++){
      const c=s.cards[n];
      card(c.x,c.y,120,92,c.open||c.matched?c.face:null,c.matched,n===s.cursor);
    }
    text("Hamle "+s.moves, 16, 28, 18, "#dce9ff");
    if(s.cards.every(c=>c.matched)) finish(true);
  `,
};

export const fruitRush: GeneratedGame = {
  templateId: "custom",
  theme: "meadow",
  difficulty: "normal",
  title: "Meyve Avı",
  goal: "30 saniyede 20 puan topla. Meyveler +1, donut -2 puan.",
  controls: "Beliren yiyeceklere dokun veya tıkla.",
  program: `
    if(first){
      s.time=30; s.next=0.8;
      s.items=[
        {id:"apple",x:180,y:160,life:3,good:true},
        {id:"banana",x:360,y:210,life:3,good:true},
        {id:"donut",x:540,y:150,life:3,good:false},
      ];
    }
    s.time-=dt; s.next-=dt;
    if(s.time<=0) finish(s.score>=20);
    if(s.next<=0){
      const good=Math.random()>0.28;
      const id=good ? ["apple","banana","pineapple","pizza"][Math.floor(Math.random()*4)] : "donut";
      s.items.push({id,x:60+Math.random()*600,y:70+Math.random()*260,life:2.4,good});
      s.next=0.45+Math.random()*0.35;
    }
    if(i.tap){
      for(let n=s.items.length-1;n>=0;n--){
        const it=s.items[n];
        if(Math.hypot(i.x-it.x,i.y-it.y)<42){
          s.score=Math.max(0,s.score+(it.good?1:-2));
          sfx(it.good?"coin":"hurt"); burst(it.x,it.y,it.good?"#ffd76d":"#ff8f8f",10);
          s.items.splice(n,1);
        }
      }
    }
    s.items=s.items.filter(it=>{
      it.life-=dt;
      if(it.life<=0) return false;
      pickup(it.id,it.x,it.y,44);
      return true;
    });
    text("Süre "+Math.ceil(s.time), 16, 28, 20, "#ffffff");
    if(s.score>=20) finish(true);
  `,
};
