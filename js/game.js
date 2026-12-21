/* ============================================================
   NEON VOID — arcade space shooter
   Vanilla JavaScript + Canvas 2D + WebAudio. No dependencies.
   ============================================================ */
(() => {
  'use strict';

  // ---------- helpers ----------
  const W = 900;
  const H = 600;
  const TAU = Math.PI * 2;
  const rand = (a, b) => a + Math.random() * (b - a);
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const hit = (ax, ay, ar, bx, by, br) => {
    const dx = ax - bx, dy = ay - by, rr = ar + br;
    return dx * dx + dy * dy <= rr * rr;
  };

  const C = {
    player: '#37f5ff',
    drone: '#ff3d8b',
    weaver: '#ffb02e',
    tank: '#ff4d4d',
    boss: '#b44dff',
    pbullet: '#aef9ff',
    ebullet: '#ff9d5c',
    text: '#dfe9ff',
    bg: '#05060f'
  };

  const MONO = 'ui-monospace, Menlo, Consolas, monospace';

  const STATS = {
    drone:  { r: 14, hp: 1, score: 100,  sides: 4 },
    weaver: { r: 13, hp: 2, score: 150,  sides: 3 },
    tank:   { r: 22, hp: 5, score: 300,  sides: 6 },
    boss:   { r: 46, hp: 80, score: 2500, sides: 8 }
  };

  const POWER_INFO = {
    spread: { letter: 'S', color: '#37f5ff', label: 'SPREAD' },
    rapid:  { letter: 'R', color: '#ffb02e', label: 'RAPID FIRE' },
    shield: { letter: 'O', color: '#7dff6a', label: 'SHIELD' },
    life:   { letter: '+', color: '#ff5fa2', label: '+1 LIFE' }
  };

  const canvas = document.getElementById('game');
  const ctx = canvas.getContext('2d');

  // ---------- canvas scaling (fixed logical size, DPR aware) ----------
  function fitCanvas() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = W * dpr;
    canvas.height = H * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }
  window.addEventListener('resize', fitCanvas);
  fitCanvas();

  // ---------- state ----------
  let state = 'menu'; // menu | playing | paused | gameover
  let last = 0;
  let tGlobal = 0;

  const ship = {
    x: W / 2, y: H - 80, r: 12, speed: 360,
    fireCd: 0, invuln: 0, lives: 3,
    shield: false, spread: 0, rapid: 0
  };

  let score = 0, high = 0, mult = 1, heat = 0, heatT = 0;
  let wave = 0, waveState = 'clear', waveT = 0, waveClock = 0;
  let shake = 0, flashT = 0;
  let bannerText = '', bannerT = 0;
  let newHigh = false;

  const bullets = [], ebullets = [], enemies = [], powerups = [];
  const particles = [], floats = [], spawnQueue = [];
  const stars = [];

  try { high = Number(localStorage.getItem('neon-void-highscore')) || 0; } catch (_) { high = 0; }

  function saveHigh() {
    if (score > high) {
      high = score;
      newHigh = true;
      try { localStorage.setItem('neon-void-highscore', String(high)); } catch (_) {}
    }
  }

  for (let i = 0; i < 130; i++) {
    const layer = i % 3;
    stars.push({
      x: rand(0, W), y: rand(0, H),
      speed: [26, 58, 110][layer],
      size: [1, 1.5, 2.2][layer],
      a: [0.3, 0.5, 0.85][layer]
    });
  }

  // ---------- input ----------
  const keys = new Set();
  const pointer = { x: W / 2, y: H - 90, active: false, down: false };
  const BLOCK = new Set(['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight']);

  window.addEventListener('keydown', (e) => {
    if (BLOCK.has(e.code)) e.preventDefault();
    if (e.repeat) return;
    keys.add(e.code);
    Sound.unlock();
    onPress(e.code);
  });
  window.addEventListener('keyup', (e) => keys.delete(e.code));
  window.addEventListener('blur', () => { keys.clear(); pointer.down = false; });

  function canvasPos(e) {
    const rect = canvas.getBoundingClientRect();
    return {
      x: (e.clientX - rect.left) / rect.width * W,
      y: (e.clientY - rect.top) / rect.height * H
    };
  }

  canvas.addEventListener('pointermove', (e) => {
    const p = canvasPos(e);
    pointer.active = true;
    pointer.x = p.x;
    pointer.y = e.pointerType === 'touch' ? p.y - 70 : p.y;
  });

  canvas.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    Sound.unlock();
    const p = canvasPos(e);
    pointer.active = true;
    pointer.down = true;
    pointer.x = p.x;
    pointer.y = e.pointerType === 'touch' ? p.y - 70 : p.y;
    if (state === 'menu' || state === 'gameover') startGame();
  });

  window.addEventListener('pointerup', () => { pointer.down = false; });
  canvas.addEventListener('contextmenu', (e) => e.preventDefault());
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && state === 'playing') state = 'paused';
  });

  function onPress(code) {
    if (code === 'KeyM') { Sound.toggleMute(); return; }
    if (state === 'menu' || state === 'gameover') {
      if (code === 'Enter' || code === 'Space') startGame();
      return;
    }
    if (code === 'KeyP' || code === 'Escape') {
      if (state === 'playing') state = 'paused';
      else if (state === 'paused') state = 'playing';
    }
  }

  // ---------- entities ----------
  function makeEnemy(type, x, y) {
    const s = STATS[type];
    const e = {
      type, r: s.r, sides: s.sides, score: s.score, color: C[type],
      hp: s.hp, maxHp: s.hp,
      x: x === undefined ? rand(60, W - 60) : x,
      y: y === undefined ? -34 : y,
      seed: rand(0, TAU), t: 0, flash: 0,
      vx: Math.random() < 0.5 ? -120 : 120,
      shootT: rand(1.6, 3.4),
      dead: false
    };
    e.baseX = e.x;
    if (type === 'boss') {
      e.hp = e.maxHp = 80 + (Math.floor(wave / 5) - 1) * 40;
      e.x = W / 2;
      e.y = -90;
      e.targetY = 112;
      e.shootT = 2.2;
    }
    return e;
  }

  function makePowerup(x, y, fromBoss) {
    let type;
    if (fromBoss) type = ship.lives < 4 ? 'life' : 'shield';
    else {
      const roll = Math.random();
      type = roll < 0.36 ? 'spread' : roll < 0.68 ? 'rapid' : roll < 0.94 ? 'shield' : 'life';
    }
    powerups.push({ x, y, vy: 85, type, t: rand(0, TAU), dead: false });
  }

  // ---------- effects ----------
  function explode(x, y, color, big) {
    const n = big ? 46 : 18;
    for (let i = 0; i < n; i++) {
      const a = rand(0, TAU);
      const sp = rand(40, big ? 380 : 240);
      const lf = rand(0.3, big ? 0.9 : 0.6);
      particles.push({
        x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp,
        life: lf, max: lf, size: rand(1.5, big ? 4 : 3), color
      });
    }
    particles.push({ x, y, vx: 0, vy: 0, life: big ? 0.5 : 0.3, max: big ? 0.5 : 0.3, ring: true, size: big ? 120 : 44, color });
  }

  function sparks(x, y, color, n) {
    for (let i = 0; i < (n || 5); i++) {
      const a = rand(0, TAU);
      const sp = rand(30, 140);
      const lf = rand(0.15, 0.3);
      particles.push({ x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, life: lf, max: lf, size: rand(1, 2), color });
    }
  }

  function floatText(x, y, text, color) {
    floats.push({ x, y, text, color, life: 0.9, max: 0.9 });
  }

  function showBanner(text, dur) {
    bannerText = text;
    bannerT = dur;
  }

  // ---------- waves ----------
  function buildWave(n) {
    wave = n;
    waveClock = 0;
    spawnQueue.length = 0;
    if (n % 5 === 0) {
      enemies.push(makeEnemy('boss'));
      showBanner('VOID SENTINEL APPROACHES', 2.4);
      Sound.bossWarn();
      waveState = 'combat';
      return;
    }
    const count = Math.min(26, 6 + n * 2);
    const gap = Math.max(0.42, 0.95 - n * 0.04);
    let t = 0.7;
    for (let i = 0; i < count; i++) {
      const roll = Math.random();
      let type = 'drone';
      if (n >= 3 && roll < 0.16) type = 'tank';
      else if (n >= 2 && roll < 0.42) type = 'weaver';
      spawnQueue.push({ type, t });
      t += gap * rand(0.7, 1.35);
    }
    showBanner('WAVE ' + n, 1.6);
    waveState = 'combat';
  }

  function fireAimed(e, off, speed) {
    const a = Math.atan2(ship.y - e.y, ship.x - e.x) + off;
    ebullets.push({
      x: e.x, y: e.y + e.r * 0.4,
      vx: Math.cos(a) * speed, vy: Math.sin(a) * speed,
      r: 5, dead: false
    });
  }

  function bossAttack(e) {
    const enraged = e.hp < e.maxHp * 0.4;
    const fan = enraged ? 7 : 5;
    const base = Math.atan2(ship.y - e.y, ship.x - e.x);
    for (let i = 0; i < fan; i++) {
      const a = base + (i - (fan - 1) / 2) * 0.17;
      ebullets.push({ x: e.x, y: e.y + 24, vx: Math.cos(a) * 250, vy: Math.sin(a) * 250, r: 6, dead: false });
    }
    e.shootT = enraged ? 1.0 : 1.7;
  }

  function updateEnemy(e, dt) {
    e.t += dt;
    e.flash = Math.max(0, e.flash - dt);
    const bs = Math.min(300, 205 + wave * 6);

    if (e.type === 'drone') {
      e.y += 95 * dt;
      e.x = clamp(e.baseX + Math.sin(e.t * 1.9 + e.seed) * 46, 30, W - 30);
    } else if (e.type === 'weaver') {
      e.y += 130 * dt;
      e.x += e.vx * dt;
      if (e.x < 34 || e.x > W - 34) { e.vx *= -1; e.x = clamp(e.x, 34, W - 34); }
    } else if (e.type === 'tank') {
      e.y += 46 * dt;
      e.x = clamp(e.baseX + Math.sin(e.t * 0.9 + e.seed) * 30, 40, W - 40);
    } else if (e.type === 'boss') {
      if (e.y < e.targetY) e.y += 55 * dt;
      else e.x = W / 2 + Math.sin(e.t * 0.7) * 240;
    }

    if (e.type === 'boss') {
      if (e.y >= e.targetY - 2) {
        e.shootT -= dt;
        if (e.shootT <= 0) bossAttack(e);
      }
      return;
    }

    if (e.y > 20 && e.y < H - 130) {
      e.shootT -= dt;
      if (e.shootT <= 0) {
        if (e.type === 'tank') {
          fireAimed(e, -0.3, bs);
          fireAimed(e, 0, bs);
          fireAimed(e, 0.3, bs);
          e.shootT = rand(2.4, 3.4);
        } else {
          fireAimed(e, 0, bs);
          e.shootT = Math.max(1.3, rand(2.2, 3.6) - wave * 0.06);
        }
      }
    }
  }

  function killEnemy(e) {
    e.dead = true;
    const big = e.type === 'boss' || e.type === 'tank';
    explode(e.x, e.y, e.color, big);
    Sound.explode(big);
    shake = Math.max(shake, e.type === 'boss' ? 18 : big ? 8 : 4);
    heat += 1;
    heatT = 3;
    mult = 1 + Math.min(4, Math.floor(heat / 6));
    const gained = e.score * mult;
    score += gained;
    floatText(e.x, e.y - 10, '+' + gained, e.color);
    if (e.type === 'boss') {
      ebullets.length = 0;
      score += 1000 * Math.max(1, Math.floor(wave / 5));
    }
    if (e.type === 'boss' || Math.random() < 0.12) makePowerup(e.x, e.y, e.type === 'boss');
  }

  function damagePlayer() {
    if (ship.invuln > 0 || state !== 'playing') return;
    if (ship.shield) {
      ship.shield = false;
      ship.invuln = 1;
      shake = Math.max(shake, 7);
      sparks(ship.x, ship.y, '#7dff6a', 16);
      Sound.shieldHit();
      floatText(ship.x, ship.y - 26, 'SHIELD DOWN', '#7dff6a');
      return;
    }
    ship.lives -= 1;
    ship.invuln = 2.2;
    shake = Math.max(shake, 14);
    flashT = 0.14;
    heat = 0;
    mult = 1;
    explode(ship.x, ship.y, C.player, false);
    Sound.playerHit();
    if (ship.lives <= 0) {
      saveHigh();
      state = 'gameover';
      explode(ship.x, ship.y, '#ffffff', true);
      Sound.gameover();
    }
  }

  function applyPowerup(type) {
    const info = POWER_INFO[type];
    Sound.powerup();
    floatText(ship.x, ship.y - 30, info.label, info.color);
    if (type === 'spread') ship.spread = 10;
    else if (type === 'rapid') ship.rapid = 10;
    else if (type === 'shield') ship.shield = true;
    else if (type === 'life') ship.lives = Math.min(5, ship.lives + 1);
  }

  // ---------- updates ----------
  function updateFx(dt) {
    shake = Math.max(0, shake - dt * 26);
    flashT = Math.max(0, flashT - dt);
    bannerT = Math.max(0, bannerT - dt);
    for (const p of particles) {
      p.life -= dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vx *= (1 - dt * 1.6);
      p.vy *= (1 - dt * 1.6);
    }
    for (let i = particles.length - 1; i >= 0; i--) if (particles[i].life <= 0) particles.splice(i, 1);
    for (const f of floats) { f.life -= dt; f.y -= 28 * dt; }
    for (let i = floats.length - 1; i >= 0; i--) if (floats[i].life <= 0) floats.splice(i, 1);
  }

  function updateShip(dt) {
    let mx = 0, my = 0;
    if (keys.has('ArrowLeft') || keys.has('KeyA')) mx -= 1;
    if (keys.has('ArrowRight') || keys.has('KeyD')) mx += 1;
    if (keys.has('ArrowUp') || keys.has('KeyW')) my -= 1;
    if (keys.has('ArrowDown') || keys.has('KeyS')) my += 1;

    if (mx || my) {
      const l = Math.hypot(mx, my);
      ship.x += (mx / l) * ship.speed * dt;
      ship.y += (my / l) * ship.speed * dt;
    } else if (pointer.active) {
      const k = Math.min(1, dt * 14);
      ship.x += (pointer.x - ship.x) * k;
      ship.y += (pointer.y - ship.y) * k;
    }
    ship.x = clamp(ship.x, 22, W - 22);
    ship.y = clamp(ship.y, 70, H - 26);

    ship.invuln = Math.max(0, ship.invuln - dt);
    ship.spread = Math.max(0, ship.spread - dt);
    ship.rapid = Math.max(0, ship.rapid - dt);

    // engine trail
    if (Math.random() < 0.75) {
      particles.push({
        x: ship.x + rand(-3, 3), y: ship.y + 12,
        vx: rand(-14, 14), vy: rand(60, 120),
        life: rand(0.12, 0.28), max: 0.28,
        size: rand(1, 2.2), color: C.player
      });
    }

    ship.fireCd -= dt;
    const firing = keys.has('Space') || pointer.down;
    if (firing && ship.fireCd <= 0) {
      ship.fireCd = ship.rapid > 0 ? 0.09 : 0.16;
      const angles = ship.spread > 0 ? [-0.22, 0, 0.22] : [0];
      for (const a of angles) {
        bullets.push({ x: ship.x, y: ship.y - 14, vx: Math.sin(a) * 520, vy: -Math.cos(a) * 520, r: 4, dead: false });
      }
      Sound.shoot();
    }
  }

  function update(dt) {
    updateFx(dt);

    // combo decay
    if (heatT > 0) {
      heatT -= dt;
      if (heatT <= 0) { heat = 0; mult = 1; }
    }

    // wave flow
    if (waveState === 'combat') {
      waveClock += dt;
      while (spawnQueue.length && spawnQueue[0].t <= waveClock) {
        enemies.push(makeEnemy(spawnQueue.shift().type));
      }
      if (!spawnQueue.length && enemies.length === 0) {
        waveState = 'clear';
        waveT = 2.2;
        showBanner('WAVE ' + wave + ' CLEARED', 1.9);
        score += 120 * wave;
        Sound.waveClear();
      }
    } else if (waveState === 'clear') {
      waveT -= dt;
      if (waveT <= 0) buildWave(wave + 1);
    }

    updateShip(dt);

    for (const e of enemies) updateEnemy(e, dt);

    // player bullets
    for (const b of bullets) {
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      if (b.y < -24 || b.x < -24 || b.x > W + 24) b.dead = true;
    }

    // enemy bullets
    for (const b of ebullets) {
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      if (b.y > H + 24 || b.y < -60 || b.x < -30 || b.x > W + 30) {
        b.dead = true;
      } else if (hit(b.x, b.y, b.r, ship.x, ship.y, ship.r)) {
        b.dead = true;
        damagePlayer();
      }
    }

    // powerups
    for (const p of powerups) {
      p.t += dt;
      p.y += p.vy * dt;
      p.x += Math.sin(p.t * 2.4) * 26 * dt;
      if (p.y > H + 20) {
        p.dead = true;
      } else if (hit(p.x, p.y, 16, ship.x, ship.y, ship.r + 4)) {
        p.dead = true;
        applyPowerup(p.type);
      }
    }

    // player bullets vs enemies
    for (const b of bullets) {
      if (b.dead) continue;
      for (const e of enemies) {
        if (e.dead) continue;
        if (hit(b.x, b.y, b.r, e.x, e.y, e.r)) {
          b.dead = true;
          e.hp -= 1;
          e.flash = 0.08;
          sparks(b.x, b.y - 4, e.color, 6);
          if (e.hp <= 0) killEnemy(e);
          else if (e.type === 'boss') Sound.bossHit();
          break;
        }
      }
    }

    // enemy bodies vs player
    if (ship.invuln <= 0 && state === 'playing') {
      for (const e of enemies) {
        if (e.dead) continue;
        if (hit(e.x, e.y, e.r, ship.x, ship.y, ship.r)) {
          e.hp -= 3;
          if (e.hp <= 0) killEnemy(e);
          else {
            e.dead = true;
            explode(e.x, e.y, e.color, false);
          }
          damagePlayer();
          break;
        }
      }
    }

    // cleanup
    for (let i = enemies.length - 1; i >= 0; i--) if (enemies[i].dead) enemies.splice(i, 1);
    for (let i = bullets.length - 1; i >= 0; i--) if (bullets[i].dead) bullets.splice(i, 1);
    for (let i = ebullets.length - 1; i >= 0; i--) if (ebullets[i].dead) ebullets.splice(i, 1);
    for (let i = powerups.length - 1; i >= 0; i--) if (powerups[i].dead) powerups.splice(i, 1);
  }

  function updateStars(dt) {
    for (const s of stars) {
      s.y += s.speed * dt;
      if (s.y > H + 2) { s.y = -2; s.x = rand(0, W); }
    }
  }

  function startGame() {
    score = 0;
    mult = 1;
    heat = 0;
    heatT = 0;
    newHigh = false;
    bullets.length = 0;
    ebullets.length = 0;
    enemies.length = 0;
    powerups.length = 0;
    particles.length = 0;
    floats.length = 0;
    spawnQueue.length = 0;
    Object.assign(ship, { x: W / 2, y: H - 80, fireCd: 0, invuln: 1.4, lives: 3, shield: false, spread: 0, rapid: 0 });
    shake = 0;
    flashT = 0;
    buildWave(1);
    state = 'playing';
  }

  // ---------- drawing ----------
  function glow(c, b) { ctx.shadowColor = c; ctx.shadowBlur = b || 14; }
  function noGlow() { ctx.shadowBlur = 0; }

  function poly(x, y, r, sides, rot) {
    ctx.beginPath();
    for (let i = 0; i < sides; i++) {
      const a = rot + (i / sides) * TAU;
      const px = x + Math.cos(a) * r;
      const py = y + Math.sin(a) * r;
      if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
    }
    ctx.closePath();
  }

  function drawStars() {
    noGlow();
    ctx.fillStyle = '#cfe6ff';
    for (const s of stars) {
      ctx.globalAlpha = s.a;
      ctx.fillRect(s.x, s.y, s.size, s.size);
    }
    ctx.globalAlpha = 1;
  }

  function drawShip() {
    const blink = ship.invuln > 0 && Math.floor(ship.invuln * 12) % 2 === 0;
    if (ship.shield) {
      ctx.globalAlpha = 0.5 + Math.sin(tGlobal * 6) * 0.2;
      glow('#7dff6a', 10);
      ctx.strokeStyle = '#7dff6a';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(ship.x, ship.y, 24, 0, TAU);
      ctx.stroke();
      noGlow();
      ctx.globalAlpha = 1;
    }
    if (blink) return;
    glow(C.player, 14);
    ctx.fillStyle = '#0b2530';
    ctx.strokeStyle = C.player;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(ship.x, ship.y - 16);
    ctx.lineTo(ship.x - 12, ship.y + 12);
    ctx.lineTo(ship.x - 5, ship.y + 7);
    ctx.lineTo(ship.x, ship.y + 11);
    ctx.lineTo(ship.x + 5, ship.y + 7);
    ctx.lineTo(ship.x + 12, ship.y + 12);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    noGlow();
    ctx.fillStyle = C.player;
    ctx.fillRect(ship.x - 1.5, ship.y - 8, 3, 6);
  }

  function drawEnemy(e) {
    const col = e.flash > 0 ? '#ffffff' : e.color;
    glow(e.color, 12);
    ctx.strokeStyle = col;
    ctx.lineWidth = 2;
    if (e.type === 'drone') poly(e.x, e.y, e.r, 4, e.t * 1.5 + e.seed);
    else if (e.type === 'weaver') poly(e.x, e.y, e.r, 3, Math.PI / 2);
    else if (e.type === 'tank') poly(e.x, e.y, e.r, 6, e.t * 0.6);
    else poly(e.x, e.y, e.r, 8, e.t * 0.4);
    ctx.fillStyle = 'rgba(10, 12, 24, 0.75)';
    ctx.fill();
    ctx.stroke();
    noGlow();
    if (e.type === 'boss') {
      glow(C.boss, 16);
      ctx.fillStyle = e.flash > 0 ? '#ffffff' : C.boss;
      ctx.beginPath();
      ctx.arc(e.x, e.y, 14 + Math.sin(e.t * 4) * 2, 0, TAU);
      ctx.fill();
      noGlow();
      const w = 320;
      const frac = clamp(e.hp / e.maxHp, 0, 1);
      ctx.fillStyle = 'rgba(255,255,255,0.15)';
      ctx.fillRect(W / 2 - w / 2, 20, w, 10);
      ctx.fillStyle = C.boss;
      ctx.fillRect(W / 2 - w / 2, 20, w * frac, 10);
      ctx.strokeStyle = 'rgba(255,255,255,0.4)';
      ctx.strokeRect(W / 2 - w / 2, 20, w, 10);
      ctx.fillStyle = C.text;
      ctx.font = 'bold 12px ' + MONO;
      ctx.textAlign = 'center';
      ctx.fillText('VOID SENTINEL', W / 2, 16);
      ctx.textAlign = 'left';
    }
  }

  function drawBullets() {
    glow(C.pbullet, 10);
    ctx.fillStyle = C.pbullet;
    for (const b of bullets) ctx.fillRect(b.x - 2, b.y - 8, 4, 14);
    noGlow();
    glow(C.ebullet, 10);
    ctx.fillStyle = C.ebullet;
    for (const b of ebullets) {
      ctx.beginPath();
      ctx.arc(b.x, b.y, b.r, 0, TAU);
      ctx.fill();
    }
    noGlow();
  }

  function drawPowerups() {
    for (const p of powerups) {
      const info = POWER_INFO[p.type];
      glow(info.color, 12);
      ctx.strokeStyle = info.color;
      ctx.lineWidth = 2;
      ctx.fillStyle = 'rgba(8, 10, 20, 0.85)';
      ctx.beginPath();
      ctx.arc(p.x, p.y, 13, 0, TAU);
      ctx.fill();
      ctx.stroke();
      noGlow();
      ctx.fillStyle = info.color;
      ctx.font = 'bold 14px ' + MONO;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(info.letter, p.x, p.y + 1);
      ctx.textAlign = 'left';
      ctx.textBaseline = 'alphabetic';
    }
  }

  function drawParticles() {
    for (const p of particles) {
      const a = clamp(p.life / p.max, 0, 1);
      if (p.ring) {
        ctx.globalAlpha = a * 0.8;
        ctx.strokeStyle = p.color;
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size * (1 - a) + 6, 0, TAU);
        ctx.stroke();
      } else {
        ctx.globalAlpha = a;
        ctx.fillStyle = p.color;
        ctx.fillRect(p.x - p.size / 2, p.y - p.size / 2, p.size, p.size);
      }
    }
    ctx.globalAlpha = 1;
  }

  function drawFloats() {
    ctx.font = 'bold 14px ' + MONO;
    ctx.textAlign = 'center';
    for (const f of floats) {
      ctx.globalAlpha = clamp(f.life / f.max, 0, 1);
      ctx.fillStyle = f.color;
      ctx.fillText(f.text, f.x, f.y);
    }
    ctx.globalAlpha = 1;
    ctx.textAlign = 'left';
  }

  function drawMiniShip(x, y) {
    ctx.fillStyle = C.player;
    ctx.globalAlpha = 0.9;
    ctx.beginPath();
    ctx.moveTo(x, y - 7);
    ctx.lineTo(x - 6, y + 6);
    ctx.lineTo(x + 6, y + 6);
    ctx.closePath();
    ctx.fill();
    ctx.globalAlpha = 1;
  }

  function drawHUD() {
    noGlow();
    ctx.font = 'bold 20px ' + MONO;
    ctx.fillStyle = C.text;
    ctx.fillText('SCORE ' + score, 20, 36);
    if (mult > 1) {
      ctx.fillStyle = C.weaver;
      ctx.fillText('x' + mult, 210, 36);
    }
    ctx.textAlign = 'right';
    ctx.fillStyle = C.text;
    ctx.fillText('WAVE ' + wave, W - 20, 36);
    for (let i = 0; i < ship.lives; i++) drawMiniShip(W - 30 - i * 24, 54);
    ctx.textAlign = 'left';

    // active powerup timers
    let py = H - 20;
    const drawTimer = (label, color, frac) => {
      ctx.fillStyle = color;
      ctx.font = 'bold 12px ' + MONO;
      ctx.fillText(label, 20, py);
      ctx.fillStyle = 'rgba(255,255,255,0.14)';
      ctx.fillRect(84, py - 9, 70, 9);
      ctx.fillStyle = color;
      ctx.fillRect(84, py - 9, 70 * frac, 9);
      py -= 16;
    };
    if (ship.rapid > 0) drawTimer('RAPID', POWER_INFO.rapid.color, ship.rapid / 10);
    if (ship.spread > 0) drawTimer('SPREAD', POWER_INFO.spread.color, ship.spread / 10);
    if (ship.shield) {
      ctx.fillStyle = POWER_INFO.shield.color;
      ctx.font = 'bold 12px ' + MONO;
      ctx.fillText('SHIELD ACTIVE', 20, py);
      py -= 16;
    }
    if (Sound.isMuted()) {
      ctx.fillStyle = 'rgba(223,233,255,0.45)';
      ctx.font = '12px ' + MONO;
      ctx.textAlign = 'right';
      ctx.fillText('SOUND OFF (M)', W - 20, H - 12);
      ctx.textAlign = 'left';
    }
  }

  function drawBanner() {
    if (bannerT <= 0) return;
    ctx.globalAlpha = clamp(bannerT / 0.6, 0, 1);
    ctx.textAlign = 'center';
    glow(C.player, 18);
    ctx.fillStyle = C.text;
    ctx.font = 'bold 34px ' + MONO;
    ctx.fillText(bannerText, W / 2, H / 2 - 60);
    noGlow();
    ctx.globalAlpha = 1;
    ctx.textAlign = 'left';
  }

  function drawMenu() {
    ctx.textAlign = 'center';
    glow(C.player, 24);
    ctx.fillStyle = C.text;
    ctx.globalAlpha = 0.75 + Math.sin(tGlobal * 2) * 0.25;
    ctx.font = 'bold 72px ' + MONO;
    ctx.fillText('NEON VOID', W / 2, 175);
    noGlow();
    ctx.globalAlpha = 1;
    ctx.font = '16px ' + MONO;
    ctx.fillStyle = 'rgba(223,233,255,0.7)';
    ctx.fillText('A NEON ARCADE SPACE SHOOTER', W / 2, 210);

    ctx.font = 'bold 18px ' + MONO;
    ctx.globalAlpha = 0.55 + Math.sin(tGlobal * 4) * 0.45;
    ctx.fillStyle = C.player;
    ctx.fillText('CLICK / TAP / ENTER TO START', W / 2, 300);
    ctx.globalAlpha = 1;

    ctx.font = '14px ' + MONO;
    ctx.fillStyle = 'rgba(223,233,255,0.75)';
    const lines = [
      'MOVE    WASD / ARROWS / MOUSE / TOUCH',
      'FIRE    SPACE OR HOLD CLICK (AUTO ON TOUCH)',
      'PAUSE   P OR ESC          MUTE   M',
      'SURVIVE THE WAVES - BOSS EVERY 5TH WAVE'
    ];
    let y = 355;
    for (const l of lines) { ctx.fillText(l, W / 2, y); y += 24; }

    ctx.fillStyle = C.weaver;
    ctx.font = 'bold 15px ' + MONO;
    ctx.fillText('HIGH SCORE  ' + high, W / 2, 480);
    ctx.textAlign = 'left';
  }

  function drawPaused() {
    ctx.fillStyle = 'rgba(3, 4, 10, 0.65)';
    ctx.fillRect(0, 0, W, H);
    ctx.textAlign = 'center';
    glow(C.player, 16);
    ctx.fillStyle = C.text;
    ctx.font = 'bold 44px ' + MONO;
    ctx.fillText('PAUSED', W / 2, H / 2 - 10);
    noGlow();
    ctx.font = '15px ' + MONO;
    ctx.fillStyle = 'rgba(223,233,255,0.7)';
    ctx.fillText('P OR ESC TO RESUME', W / 2, H / 2 + 30);
    ctx.textAlign = 'left';
  }

  function drawGameOver() {
    ctx.fillStyle = 'rgba(3, 4, 10, 0.7)';
    ctx.fillRect(0, 0, W, H);
    ctx.textAlign = 'center';
    glow('#ff4d6d', 20);
    ctx.fillStyle = '#ff4d6d';
    ctx.font = 'bold 56px ' + MONO;
    ctx.fillText('GAME OVER', W / 2, 220);
    noGlow();
    ctx.fillStyle = C.text;
    ctx.font = 'bold 22px ' + MONO;
    ctx.fillText('SCORE  ' + score, W / 2, 285);
    ctx.font = '16px ' + MONO;
    ctx.fillStyle = 'rgba(223,233,255,0.75)';
    ctx.fillText('WAVE REACHED  ' + wave, W / 2, 320);
    if (newHigh && score > 0) {
      ctx.fillStyle = C.weaver;
      glow(C.weaver, 14);
      ctx.font = 'bold 18px ' + MONO;
      ctx.fillText('NEW HIGH SCORE!', W / 2, 360);
      noGlow();
    }
    ctx.fillStyle = 'rgba(223,233,255,0.85)';
    ctx.fillText('HIGH SCORE  ' + high, W / 2, 395);
    ctx.globalAlpha = 0.55 + Math.sin(tGlobal * 4) * 0.45;
    ctx.fillStyle = C.player;
    ctx.font = 'bold 17px ' + MONO;
    ctx.fillText('CLICK / TAP / ENTER TO PLAY AGAIN', W / 2, 450);
    ctx.globalAlpha = 1;
    ctx.textAlign = 'left';
  }

  function render() {
    ctx.fillStyle = C.bg;
    ctx.fillRect(0, 0, W, H);
    drawStars();

    ctx.save();
    if (shake > 0) ctx.translate(rand(-shake, shake), rand(-shake, shake));

    drawPowerups();
    for (const e of enemies) drawEnemy(e);
    drawBullets();
    if (state === 'playing' || state === 'paused') drawShip();
    drawParticles();
    drawFloats();

    ctx.restore();

    if (flashT > 0) {
      ctx.fillStyle = 'rgba(255, 60, 60, ' + clamp(flashT * 2.2, 0, 0.4) + ')';
      ctx.fillRect(0, 0, W, H);
    }

    if (state !== 'menu') drawHUD();
    drawBanner();

    if (state === 'menu') drawMenu();
    else if (state === 'paused') drawPaused();
    else if (state === 'gameover') drawGameOver();
  }

  // ---------- main loop ----------
  function frame(t) {
    const dt = Math.min(0.05, last ? (t - last) / 1000 : 0.016);
    last = t;
    tGlobal += dt;
    updateStars(dt);
    if (state === 'playing') update(dt);
    else if (state === 'menu' || state === 'gameover') updateFx(dt);
    render();
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
})();
