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
// Formatted for review, with cleanup for stars that leave the board.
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
