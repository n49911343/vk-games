// NEON TUNNEL 360 — 5 Levels, 5 Ships, 3 Power-ups, Music & Playgama Bridge v2
let soundOn = true;
let audioCtx = null;

const bgm = new Audio('bgm.mp3');
bgm.loop = true;
bgm.preload = 'auto';
bgm.volume = 0.55;
bgm.addEventListener('ended', () => {
  if (soundOn && isPlaying) { bgm.currentTime = 0; bgm.play().catch(() => {}); }
});

function ensureBgm() {
  if (soundOn && bgm.paused) bgm.play().catch(() => {});
}

function playSfx(freq, type = 'sine', dur = 0.07, vol = 0.07) {
  if (!soundOn) return;
  try {
    if (!audioCtx) audioCtx = new (window.AudioContext || window.webkitAudioContext)();
    if (audioCtx.state === 'suspended') audioCtx.resume();
    const o = audioCtx.createOscillator();
    const g = audioCtx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq, audioCtx.currentTime);
    g.gain.setValueAtTime(vol, audioCtx.currentTime);
    g.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + dur);
    o.connect(g);
    g.connect(audioCtx.destination);
    o.start();
    o.stop(audioCtx.currentTime + dur);
  } catch (e) {}
}

// --- VK Bridge (Init, Storage, Ads) ---
let vkReady = false;
let gameLang = (navigator.language || 'ru').toLowerCase().startsWith('ru') ? 'ru' : 'en';

function applyBasicLang(lang) {
  gameLang = String(lang || 'ru').toLowerCase().startsWith('ru') ? 'ru' : 'en';
  if (gameLang === 'ru') {
    const b1 = document.getElementById('btn-lb-start');
    const b2 = document.getElementById('btn-lb-over');
    if (b1) b1.textContent = '🏆 РЕЙТИНГ';
    if (b2) b2.textContent = '🏆 РЕЙТИНГ';
    const title = document.getElementById('lb-title');
    if (title) title.textContent = 'ТОП ПИЛОТОВ';
  }
}
applyBasicLang(gameLang);

try {
  const localBest = parseInt(localStorage.getItem('neon_tunnel_best') || '0', 10);
  if (localBest > 0) { bestScore = localBest; updateBestUI(); }
} catch (e) {}

if (window.vkBridge) {
  window.vkBridge.send('VKWebAppInit').then(() => {
    vkReady = true;
    window.vkBridge.send('VKWebAppStorageGet', { keys: ['neon_tunnel_best'] }).then((data) => {
      const item = data && data.keys && data.keys.find((k) => k.key === 'neon_tunnel_best');
      const v = item ? parseInt(item.value, 10) : 0;
      if (v > bestScore) { bestScore = v; updateBestUI(); }
    }).catch(() => {});
  }).catch(() => {});
}

function saveBest(val) {
  try { localStorage.setItem('neon_tunnel_best', String(val)); } catch (e) {}
  try {
    if (vkReady && window.vkBridge) {
      window.vkBridge.send('VKWebAppStorageSet', { key: 'neon_tunnel_best', value: String(val) }).catch(() => {});
    }
  } catch (e) {}
}

function showInterstitialSafe() {
  try {
    if (vkReady && window.vkBridge) {
      window.vkBridge.send('VKWebAppShowNativeAds', { ad_format: 'interstitial' }).catch(() => {});
    }
  } catch (e) {}
}

// --- Three.js 360° Туннель ---
const canvas = document.getElementById('game-canvas');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(window.innerWidth, window.innerHeight);

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x03050c);
scene.fog = new THREE.FogExp2(0x03050c, 0.034);

const camera = new THREE.PerspectiveCamera(78, window.innerWidth / window.innerHeight, 0.1, 120);
camera.position.set(0, -1.6, 4.5);
camera.lookAt(0, -1.2, -15);

const tunnelGroup = new THREE.Group();
scene.add(tunnelGroup);

function loadTex(dataUri) {
  const im = new Image();
  const tx = new THREE.Texture(im);
  im.onload = () => { tx.needsUpdate = true; };
  im.src = dataUri;
  return tx;
}

const ringTex = loadTex(window.RING_DATA_URI);
const cubeTex = loadTex(window.MINE_DATA_URI);
const laserTex = loadTex(window.LASER_DATA_URI);
const starTex = loadTex(window.STAR_DATA_URI);
const shieldTex = loadTex(window.SHIELD_DATA_URI);
const magnetTex = loadTex(window.MAGNET_DATA_URI);
const slowTex = loadTex(window.SLOW_NEW_DATA_URI);
const turretTex = loadTex(window.TURRET_DATA_URI);

// 5 плотных цветных кораблей (прозрачный фон PNG, непрозрачный яркий корпус)
const SHIPS = [
  { name: 'CYBER GLIDER MK-I', uri: window.SHIP_DATA_URI, tex: loadTex(window.SHIP_DATA_URI), tint: 0xd8f8ff },
  { name: 'EMERALD INTERCEPTOR', uri: window.SHIP2_DATA_URI, tex: loadTex(window.SHIP2_DATA_URI), tint: 0xffffff },
  { name: 'PLASMA VIPER MK-III', uri: window.SHIP3_DATA_URI, tex: loadTex(window.SHIP3_DATA_URI), tint: 0xffffff },
  { name: 'CRIMSON HYPER-SHUTTLE', uri: window.SHIP4_DATA_URI, tex: loadTex(window.SHIP4_DATA_URI), tint: 0xffffff },
  { name: 'ROYAL ARCHITECT FLAGSHIP', uri: window.SHIP5_DATA_URI, tex: loadTex(window.SHIP5_DATA_URI), tint: 0xffffff }
];

// Длительность уровней в секундах: 1 = 90с, 2 = 120с, 3 = 150с, 4 = 180с, 5 = бесконечно
const LEVEL_DURATIONS = [90, 120, 150, 180];

const SEGMENTS = 8;
const RADIUS = 3.8;
const RING_COUNT = 20;
const RING_STEP = 4.5;
const tunnelRings = [];

const ringGeo = new THREE.PlaneGeometry(11.6, 11.6);
const ringMat = new THREE.MeshBasicMaterial({
  map: ringTex,
  color: 0x7c8fa8,
  transparent: true,
  opacity: 0.62,
  depthWrite: false,
  side: THREE.DoubleSide
});

for (let r = 0; r < RING_COUNT; r++) {
  const ringMesh = new THREE.Mesh(ringGeo, ringMat);
  ringMesh.position.z = -r * RING_STEP;
  tunnelGroup.add(ringMesh);
  tunnelRings.push(ringMesh);
}

const bgStars = [];
const bgStarGeo = new THREE.SphereGeometry(0.07, 4, 4);
for (let i = 0; i < 90; i++) {
  const s = new THREE.Mesh(
    bgStarGeo,
    new THREE.MeshBasicMaterial({ color: i % 2 === 0 ? 0x00f0ff : 0xffffff })
  );
  const a = Math.random() * Math.PI * 2;
  const d = 6.5 + Math.random() * 14;
  s.position.set(Math.cos(a) * d, Math.sin(a) * d, -Math.random() * 90);
  scene.add(s);
  bgStars.push(s);
}

// Корабль игрока (плотный непрозрачный спрайт без тумана, всегда поверх колец)
const player = new THREE.Group();
const shipMat = new THREE.MeshBasicMaterial({
  map: SHIPS[0].tex,
  color: SHIPS[0].tint,
  transparent: true,
  opacity: 1.0,
  alphaTest: 0.12,
  fog: false,
  blending: THREE.NormalBlending,
  side: THREE.DoubleSide,
  depthWrite: true
});
const shipPlane = new THREE.Mesh(new THREE.PlaneGeometry(1.9, 1.45), shipMat);
shipPlane.renderOrder = 25;
player.add(shipPlane);
player.position.set(0, -RADIUS + 0.85, 1.2);
scene.add(player);

function setPlayerShip(levelNum) {
  const idx = Math.min(SHIPS.length - 1, Math.max(0, levelNum - 1));
  const cfg = SHIPS[idx];
  shipMat.map = cfg.tex;
  shipMat.color.setHex(cfg.tint);
  shipMat.blending = THREE.NormalBlending;
  shipMat.needsUpdate = true;
}

// Состояние игры
let isPlaying = false;
let isPaused = false;
let score = 0;
let levelStars = 0;
let bestScore = 0;
let speed = 16;
let levelElapsed = 0;
let lastSpeedStep = 0;
let level = 1;
let tunnelAngle = 0;
let rotateDir = 0;

let hasShield = false;
let magnetTimer = 0;
let slowTimer = 0;
let combo = 1;
let comboTimer = 0;
let bannerTimer = null;
let armorCount = 0;
let totalStars = 0;
let totalElapsed = 0;

let obstacles = [];
let turrets = [];
let pickups = [];
let choiceGates = [];
let curvePhase = 0;
const SECTOR_COLORS = [0x68c4ff, 0x34d399, 0xc084fc, 0xfbbf24, 0x38bdf8];

function getCurveOffset(z) {
  const d = Math.max(0, player.position.z - z);
  const bend = Math.pow(d / 86, 1.55);
  const amp = 5.2 + Math.min(3.5, (level - 1) * 0.85);
  return {
    x: Math.sin(curvePhase + d * 0.032) * amp * bend,
    y: Math.cos(curvePhase * 0.74 + d * 0.024) * (amp * 0.56) * bend
  };
}

function spawnChoiceGate(z) {
  const gateGroup = new THREE.Group();
  const halfGeo = new THREE.CircleGeometry(RADIUS * 0.94, 24, 0, Math.PI);
  const goldMat = new THREE.MeshBasicMaterial({
    color: 0xfbbf24,
    transparent: true,
    opacity: 0.32,
    side: THREE.DoubleSide,
    depthWrite: false
  });
  const cyanMat = new THREE.MeshBasicMaterial({
    color: 0x00f0ff,
    transparent: true,
    opacity: 0.32,
    side: THREE.DoubleSide,
    depthWrite: false
  });
  const leftHalf = new THREE.Mesh(halfGeo, goldMat);
  leftHalf.rotation.z = Math.PI / 2;
  const rightHalf = new THREE.Mesh(halfGeo, cyanMat);
  rightHalf.rotation.z = -Math.PI / 2;
  const divider = new THREE.Mesh(
    new THREE.PlaneGeometry(0.16, RADIUS * 1.92),
    new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.85, side: THREE.DoubleSide })
  );
  gateGroup.add(leftHalf, rightHalf, divider);
  gateGroup.position.set(0, 0, z);
  gateGroup.renderOrder = 14;
  gateGroup.userData = { triggered: false };
  tunnelGroup.add(gateGroup);
  choiceGates.push(gateGroup);
}
let spawnTimer = 0;
let spawnCount = 0;

function updateBestUI() {
  const fb = document.getElementById('final-best');
  if (fb) fb.textContent = bestScore;
}
updateBestUI();

function formatTime(sec) {
  const s = Math.max(0, Math.floor(sec));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${m}:${r < 10 ? '0' : ''}${r}`;
}

function updateLevelHUD() {
  const isEndless = level > LEVEL_DURATIONS.length;
  const goalSec = isEndless ? Infinity : LEVEL_DURATIONS[level - 1];
  document.getElementById('lvl-val').textContent = isEndless ? 'LVL 5 ∞' : `LVL ${level}`;
  document.getElementById('time-val').textContent = isEndless
    ? `${formatTime(levelElapsed)} / ∞`
    : `${formatTime(levelElapsed)} / ${formatTime(goalSec)}`;
  const totalTimeEl = document.getElementById('total-time-val');
  if (totalTimeEl) totalTimeEl.textContent = formatTime(totalElapsed);
  document.getElementById('stars-val').textContent = `${totalStars}`;
  const armorEl = document.getElementById('armor-val');
  if (armorEl) armorEl.textContent = `${armorCount}`;
  const pct = isEndless ? 100 : Math.min(100, (levelElapsed / goalSec) * 100);
  document.getElementById('lvl-bar').style.width = pct + '%';
}

function setPaused(paused) {
  if (!isPlaying) return;
  isPaused = paused;
  const ps = document.getElementById('pause-screen');
  const btn = document.getElementById('btn-pause');
  if (btn) btn.textContent = isPaused ? '▶' : '⏸';
  if (isPaused) {
    bgm.pause();
    if (document.getElementById('pause-time')) document.getElementById('pause-time').textContent = formatTime(totalElapsed);
    if (document.getElementById('pause-stars')) document.getElementById('pause-stars').textContent = `${totalStars}`;
    if (ps) ps.style.display = 'flex';
  } else {
    if (ps) ps.style.display = 'none';
    if (soundOn) ensureBgm();
  }
}

function showBanner(text) {
  const b = document.getElementById('speed-banner');
  b.textContent = text;
  b.style.display = 'block';
  clearTimeout(bannerTimer);
  bannerTimer = setTimeout(() => { b.style.display = 'none'; }, 1800);
}

const turretGeo = new THREE.PlaneGeometry(RADIUS * 1.98, 2.5);

function spawnRingObstacles() {
  const z = -85;
  spawnCount++;

  // Каждые 20 спавнов — Двойные энерго-ворота выбора (Золото +3★ vs Щит)!
  if (spawnCount > 0 && spawnCount % 20 === 0) {
    spawnChoiceGate(z);
    return;
  }

  // Каждый 3-й спавн (или 30% шанс) — загорающиеся плазменные турели-ворота поперёк туннеля!
  if (spawnCount % 3 === 0) {
    const gateAngle = Math.random() * Math.PI;
    const tMat = new THREE.MeshBasicMaterial({
      map: turretTex,
      color: 0xff9944,
      transparent: true,
      opacity: 0.35,
      fog: false,
      side: THREE.DoubleSide,
      depthWrite: false
    });
    const gate = new THREE.Mesh(turretGeo, tMat);
    gate.position.set(0, 0, z);
    gate.rotation.z = gateAngle;
    gate.renderOrder = 18;
    gate.userData = { angle: gateAngle, ignited: false };
    tunnelGroup.add(gate);
    turrets.push(gate);
    return;
  }

  const maxObs = Math.min(4, 1 + level);
  const count = Math.max(1, Math.floor(Math.random() * maxObs) + 1);
  const usedAngles = [];

  for (let i = 0; i < count; i++) {
    const segIdx = Math.floor(Math.random() * SEGMENTS);
    const angle = (segIdx / SEGMENTS) * Math.PI * 2;
    if (usedAngles.includes(segIdx)) continue;
    usedAngles.push(segIdx);

    const isLaser = i % 2 === 0;
    const block = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: isLaser ? laserTex : cubeTex,
        transparent: true,
        opacity: 1.0,
        alphaTest: 0.1,
        fog: false,
        blending: THREE.NormalBlending,
        depthWrite: true
      })
    );
    block.renderOrder = 15;
    block.scale.set(isLaser ? 2.2 : 1.75, isLaser ? 1.55 : 1.75, 1);
    block.position.set(Math.cos(angle) * (RADIUS - 0.7), Math.sin(angle) * (RADIUS - 0.7), z);
    block.userData.angle = angle;
    block.userData.slideSpeed = (!isLaser && level >= 3 && Math.random() < 0.5) ? (Math.random() < 0.5 ? 0.85 : -0.85) : 0;
    tunnelGroup.add(block);
    obstacles.push(block);
  }

  // Случайный свободный сегмент (не в ряд!)
  const freeSegs = [0, 1, 2, 3, 4, 5, 6, 7].filter(s => !usedAngles.includes(s));
  const freeSeg = freeSegs.length > 0 ? freeSegs[Math.floor(Math.random() * freeSegs.length)] : undefined;
  if (freeSeg !== undefined && Math.random() < 0.82) {
    const angle = (freeSeg / SEGMENTS) * Math.PI * 2;
    const roll = Math.random();
    let kind = 'star';
    let tex = starTex;
    let useAdd = false;
    if (!hasShield && roll < 0.10) { kind = 'shield'; tex = shieldTex; useAdd = true; }
    else if (roll >= 0.10 && roll < 0.20) { kind = 'magnet'; tex = magnetTex; useAdd = true; }
    else if (roll >= 0.20 && roll < 0.29) { kind = 'slow'; tex = slowTex; useAdd = false; }

    const item = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: tex,
        transparent: true,
        blending: useAdd ? THREE.AdditiveBlending : THREE.NormalBlending,
        depthWrite: false
      })
    );
    item.scale.set(kind === 'star' ? 1.15 : 1.35, kind === 'star' ? 1.15 : 1.35, 1);
    item.position.set(Math.cos(angle) * (RADIUS - 0.75), Math.sin(angle) * (RADIUS - 0.75), z);
    item.userData.kind = kind;
    item.userData.angle = angle;
    tunnelGroup.add(item);
    pickups.push(item);
  }
}

function clearObjects() {
  obstacles.forEach(o => tunnelGroup.remove(o));
  turrets.forEach(t => tunnelGroup.remove(t));
  pickups.forEach(c => tunnelGroup.remove(c));
  choiceGates.forEach(g => tunnelGroup.remove(g));
  obstacles = [];
  turrets = [];
  pickups = [];
  choiceGates = [];
}

function startLevel(lvlNum, resetScore = false) {
  clearObjects();
  level = lvlNum;
  if (resetScore) {
    score = 0;
    totalStars = 0;
    armorCount = 0;
  }
  levelStars = 0;
  levelElapsed = 0;
  lastSpeedStep = 0;
  speed = Math.min(36, 15 + (level - 1) * 4.5);
  spawnTimer = 2.0; // Плавный разбег
  combo = 1;
  comboTimer = 0;
  magnetTimer = 0;
  slowTimer = 0;
  isPaused = false;
  setPlayerShip(level);
  updateLevelHUD();
  document.getElementById('combo-val').textContent = '1x';
  document.getElementById('badge-shield').style.display = armorCount > 0 ? 'block' : 'none';
  document.getElementById('badge-magnet').style.display = 'none';
  document.getElementById('badge-slow').style.display = 'none';
  document.getElementById('start-screen').style.display = 'none';
  document.getElementById('levelup-screen').style.display = 'none';
  document.getElementById('gameover-screen').style.display = 'none';
  const ps = document.getElementById('pause-screen');
  if (ps) ps.style.display = 'none';
  const pb = document.getElementById('btn-pause');
  if (pb) pb.textContent = '⏸';
  document.getElementById('hud').style.display = 'flex';
  isPlaying = true;
  ensureBgm();
  playSfx(520, 'sine', 0.1, 0.08);
}

function completeLevel() {
  isPlaying = false;
  clearObjects();
  playSfx(660, 'sine', 0.12, 0.09);
  setTimeout(() => playSfx(880, 'sine', 0.16, 0.09), 110);

  const nextLvl = level + 1;
  const shipIdx = Math.min(SHIPS.length - 1, nextLvl - 1);
  const nextShip = SHIPS[shipIdx];

  document.getElementById('hud').style.display = 'none';
  document.getElementById('lvlup-title').textContent = nextLvl > LEVEL_DURATIONS.length ? 'LVL 5: ENDLESS!' : `LEVEL ${nextLvl}`;
  document.getElementById('lvlup-ship').textContent = `🚀 UNLOCKED: ${nextShip.name}`;
  document.getElementById('lvlup-preview').src = nextShip.uri;
  document.getElementById('levelup-screen').style.display = 'flex';

  // Естественная пауза между уровнями -> слот Interstitial-рекламы!
  showInterstitialSafe();
}

function crash() {
  if (armorCount > 0) {
    armorCount--;
    hasShield = armorCount > 0;
    document.getElementById('badge-shield').style.display = armorCount > 0 ? 'block' : 'none';
    updateLevelHUD();
    playSfx(320, 'triangle', 0.15, 0.09);
    showBanner(`🛡 ARMOR -1 (${armorCount} LEFT)`);
    return;
  }
  isPlaying = false;
  isPaused = false;
  playSfx(140, 'sawtooth', 0.25, 0.1);
  const starBonus = totalStars * 100;
  const final = Math.floor(score) + starBonus;
  if (final > bestScore) {
    bestScore = final;
    saveBest(bestScore);
  }
  updateBestUI();
  document.getElementById('final-score').textContent = final.toLocaleString();
  const bonusEl = document.getElementById('final-stars-bonus');
  if (bonusEl) bonusEl.textContent = `★ ${totalStars} × 100 = +${starBonus.toLocaleString()}`;
  const timeEl = document.getElementById('final-time');
  if (timeEl) timeEl.textContent = formatTime(totalElapsed);
  document.getElementById('hud').style.display = 'none';
  document.getElementById('gameover-screen').style.display = 'flex';
  showInterstitialSafe();
}

window.addEventListener('keydown', (e) => {
  if (e.key === 'ArrowLeft' || e.key === 'a' || e.key === 'A') rotateDir = 1;
  if (e.key === 'ArrowRight' || e.key === 'd' || e.key === 'D') rotateDir = -1;
  if ((e.key === 'Escape' || e.key === 'p' || e.key === 'P') && isPlaying) setPaused(!isPaused);
});
window.addEventListener('keyup', (e) => {
  if (['ArrowLeft', 'a', 'A', 'ArrowRight', 'd', 'D'].includes(e.key)) rotateDir = 0;
});

window.addEventListener('touchstart', (e) => {
  if (e.target && e.target.closest && e.target.closest('button')) return;
  const x = e.touches[0].clientX;
  rotateDir = x < window.innerWidth / 2 ? 1 : -1;
});
window.addEventListener('touchend', () => { rotateDir = 0; });

// Мгновенный запуск игры по клику на PLAY (без интро-ролика)
document.getElementById('btn-play').onclick = () => {
  hasShield = false;
  if (soundOn) {
    bgm.currentTime = 0;
    bgm.play().catch(() => {});
  }
  startLevel(1, true);
};

// Гарантированный старт музыки при любом клике/нажатии клавиши во время игры
['pointerdown', 'keydown'].forEach((ev) => {
  window.addEventListener(ev, () => {
    if (isPlaying && soundOn && bgm.paused) bgm.play().catch(() => {});
  }, { passive: true });
});
document.getElementById('btn-retry').onclick = () => { hasShield = false; startLevel(1, true); };
document.getElementById('btn-next-level').onclick = () => { startLevel(level + 1, false); };

const btnLbStart = document.getElementById('btn-lb-start');
const btnLbOver = document.getElementById('btn-lb-over');
const btnLbClose = document.getElementById('btn-lb-close');
if (btnLbStart) btnLbStart.onclick = openLeaderboard;
if (btnLbOver) btnLbOver.onclick = openLeaderboard;
if (btnLbClose) btnLbClose.onclick = () => {
  const s = document.getElementById('lb-screen');
  if (s) s.style.display = 'none';
};
document.querySelectorAll('.lb-tab').forEach((tab) => {
  tab.onclick = () => renderLeaderboardEntries(tab.dataset.period);
});

document.getElementById('btn-mute').onclick = (e) => {
  soundOn = !soundOn;
  e.target.textContent = soundOn ? '🔊' : '🔇';
  if (soundOn && isPlaying && !isPaused) ensureBgm();
  else bgm.pause();
};

const btnPause = document.getElementById('btn-pause');
if (btnPause) btnPause.onclick = () => setPaused(!isPaused);
const btnResume = document.getElementById('btn-resume');
if (btnResume) btnResume.onclick = () => setPaused(false);
const btnPauseRestart = document.getElementById('btn-pause-restart');
if (btnPauseRestart) btnPauseRestart.onclick = () => {
  setPaused(false);
  hasShield = false;
  startLevel(1, true);
};

document.getElementById('btn-revive').onclick = () => {
  const revive = () => {
    clearObjects();
    spawnTimer = 1.5;
    document.getElementById('gameover-screen').style.display = 'none';
    document.getElementById('hud').style.display = 'flex';
    isPlaying = true;
    ensureBgm();
  };
  if (vkReady && window.vkBridge) {
    window.vkBridge.send('VKWebAppShowNativeAds', { ad_format: 'reward' }).then((res) => {
      if (res && res.result) revive();
    }).catch(() => {});
  } else {
    revive();
  }
};

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});

let lastTime = performance.now();
const worldPos = new THREE.Vector3();

function animate(now) {
  requestAnimationFrame(animate);
  const dt = Math.min(0.05, (now - lastTime) / 1000);
  lastTime = now;

  if (!isPaused && !document.hidden) {
    totalElapsed += dt;
    const totalTimeEl = document.getElementById('total-time-val');
    if (totalTimeEl) totalTimeEl.textContent = formatTime(totalElapsed);
  }

  if (isPlaying && !isPaused) {
    levelElapsed += dt;
    updateLevelHUD();

    // Переход на следующий уровень по таймеру (90 / 120 / 150 / 180 сек; 5-й — бесконечный)
    if (level <= LEVEL_DURATIONS.length && levelElapsed >= LEVEL_DURATIONS[level - 1]) {
      completeLevel();
      return;
    }

    // Ускорение каждые 30 секунд внутри уровня
    const speedStep = Math.floor(levelElapsed / 30);
    if (speedStep > lastSpeedStep) {
      lastSpeedStep = speedStep;
      showBanner('⚡ SPEED UP!');
      playSfx(740, 'triangle', 0.12, 0.08);
    }
    let baseSpeed = Math.min(48, 15 + (level - 1) * 4.5 + speedStep * 3.5);
    if (slowTimer > 0) {
      slowTimer -= dt;
      baseSpeed *= 0.6;
      document.getElementById('slow-t').textContent = Math.max(0, Math.ceil(slowTimer));
      if (slowTimer <= 0) document.getElementById('badge-slow').style.display = 'none';
    }
    speed += (baseSpeed - speed) * Math.min(1, dt * 4);

    if (magnetTimer > 0) {
      magnetTimer -= dt;
      document.getElementById('magnet-t').textContent = Math.max(0, Math.ceil(magnetTimer));
      if (magnetTimer <= 0) document.getElementById('badge-magnet').style.display = 'none';
    }

    score += dt * (14 + level * 5);
    document.getElementById('score-val').textContent = Math.floor(score).toLocaleString();

    const autoDrift = level >= 2 ? (level >= 4 && Math.floor(levelElapsed / 15) % 2 === 1 ? -0.35 : 0.35) * Math.min(1.6, 0.6 + level * 0.2) : 0;
    tunnelAngle += (rotateDir * 3.5 + autoDrift) * dt;
    tunnelGroup.rotation.z = tunnelAngle;
    player.rotation.z = -rotateDir * 0.25;

    // Плавные 3D-изгибы туннеля + динамический цвет сектора
    curvePhase += dt * (0.42 + Math.min(0.45, (level - 1) * 0.09));
    const targetHex = level >= 5
      ? new THREE.Color().setHSL((now * 0.00008) % 1, 0.85, 0.62)
      : new THREE.Color(SECTOR_COLORS[(level - 1) % SECTOR_COLORS.length]);
    ringMat.color.lerp(targetHex, Math.min(1, dt * 2.5));

    const aheadBend = getCurveOffset(-28);
    camera.position.x += (aheadBend.x * 0.12 - camera.position.x) * Math.min(1, dt * 3);
    camera.position.y += (-1.6 + aheadBend.y * 0.09 - camera.position.y) * Math.min(1, dt * 3);
    camera.rotation.z += (-aheadBend.x * 0.018 - rotateDir * 0.04 - camera.rotation.z) * Math.min(1, dt * 4);

    const cosT = Math.cos(-tunnelAngle);
    const sinT = Math.sin(-tunnelAngle);
    for (const r of tunnelRings) {
      r.position.z += speed * dt;
      if (r.position.z > 6) r.position.z -= RING_COUNT * RING_STEP;
      const off = getCurveOffset(r.position.z);
      r.position.x = off.x * cosT - off.y * sinT;
      r.position.y = off.x * sinT + off.y * cosT;
    }
    for (const s of bgStars) {
      s.position.z += speed * 0.8 * dt;
      if (s.position.z > 6) s.position.z = -90;
    }

    if (comboTimer > 0) {
      comboTimer -= dt;
      if (comboTimer <= 0) {
        combo = 1;
        document.getElementById('combo-val').textContent = '1x';
      }
    }

    spawnTimer -= dt;
    if (spawnTimer <= 0) {
      spawnRingObstacles();
      spawnTimer = Math.max(0.42, 1.3 - (level - 1) * 0.14);
    }

    for (let i = obstacles.length - 1; i >= 0; i--) {
      const o = obstacles[i];
      o.position.z += speed * dt;
      if (o.userData.slideSpeed) {
        o.userData.angle += o.userData.slideSpeed * dt;
      }
      const off = getCurveOffset(o.position.z);
      const cosT = Math.cos(-tunnelAngle);
      const sinT = Math.sin(-tunnelAngle);
      const localOffX = off.x * cosT - off.y * sinT;
      const localOffY = off.x * sinT + off.y * cosT;
      o.position.x = Math.cos(o.userData.angle) * (RADIUS - 0.7) + localOffX;
      o.position.y = Math.sin(o.userData.angle) * (RADIUS - 0.7) + localOffY;

      o.getWorldPosition(worldPos);
      const distPlayer = Math.hypot(worldPos.x - player.position.x, worldPos.y - player.position.y);
      if (Math.abs(worldPos.z - player.position.z) < 0.9 && distPlayer < 1.0) {
        tunnelGroup.remove(o);
        obstacles.splice(i, 1);
        crash();
        continue;
      }
      // Пролёт впритирку — NEAR MISS!
      if (!o.userData.nearMissed && worldPos.z > player.position.z + 0.35 && worldPos.z < player.position.z + 2.2 && distPlayer >= 1.0 && distPlayer < 1.85) {
        o.userData.nearMissed = true;
        combo = Math.min(8, combo + 1);
        comboTimer = 3.5;
        const bonus = 150 * combo;
        score += bonus;
        document.getElementById('combo-val').textContent = `${combo}x`;
        showBanner(`⚡ NEAR MISS! +${bonus}`);
        playSfx(1040, 'triangle', 0.1, 0.07);
      }
      if (o.position.z > 8) {
        tunnelGroup.remove(o);
        obstacles.splice(i, 1);
      }
    }

    // Двойные энерго-ворота выбора (Золото vs Щит)
    for (let i = choiceGates.length - 1; i >= 0; i--) {
      const g = choiceGates[i];
      g.position.z += speed * dt;
      const off = getCurveOffset(g.position.z);
      const cosT = Math.cos(-tunnelAngle);
      const sinT = Math.sin(-tunnelAngle);
      g.position.x = off.x * cosT - off.y * sinT;
      g.position.y = off.x * sinT + off.y * cosT;

      if (!g.userData.triggered && Math.abs(g.position.z - player.position.z) < 0.95) {
        g.userData.triggered = true;
        const shipLocalX = Math.cos(-Math.PI / 2 - tunnelAngle);
        if (shipLocalX < 0) {
          levelStars += 3;
          totalStars += 3;
          updateLevelHUD();
          showBanner('★ GOLD GATE! +3★');
          playSfx(980, 'sine', 0.16, 0.09);
        } else {
          armorCount++;
          hasShield = true;
          document.getElementById('badge-shield').style.display = 'block';
          updateLevelHUD();
          showBanner(`🛡 CYAN GATE! ARMOR +1 (${armorCount})`);
          playSfx(880, 'triangle', 0.16, 0.09);
        }
        tunnelGroup.remove(g);
        choiceGates.splice(i, 1);
        continue;
      }
      if (g.position.z > 8) {
        tunnelGroup.remove(g);
        choiceGates.splice(i, 1);
      }
    }

    // Загорающиеся плазменные турели-ворота
    for (let i = turrets.length - 1; i >= 0; i--) {
      const t = turrets[i];
      t.position.z += speed * dt;
      const off = getCurveOffset(t.position.z);
      t.position.x = off.x * cosT - off.y * sinT;
      t.position.y = off.x * sinT + off.y * cosT;
      if (t.position.z < -42) {
        // Фаза зарядки — мерцающий предупреждающий сигнал
        t.material.opacity = 0.28 + 0.22 * Math.abs(Math.sin(now * 0.015));
      } else {
        // ЗАГОРАЕТСЯ! Мощная плазменная вспышка и пульсация
        if (!t.userData.ignited) {
          t.userData.ignited = true;
          t.material.color.setHex(0xffffff);
          playSfx(920, 'sawtooth', 0.12, 0.05);
        }
        t.material.opacity = 1.0;
        t.scale.y = 1.0 + 0.09 * Math.sin(now * 0.045);
      }
      if (Math.abs(t.position.z - player.position.z) < 0.85) {
        const worldAngle = tunnelAngle + t.userData.angle;
        const nx = -Math.sin(worldAngle);
        const ny = Math.cos(worldAngle);
        const distToBeam = Math.abs(player.position.x * nx + player.position.y * ny);
        if (distToBeam < 0.92) {
          tunnelGroup.remove(t);
          turrets.splice(i, 1);
          crash();
          continue;
        }
      }
      if (t.position.z > 8) {
        tunnelGroup.remove(t);
        turrets.splice(i, 1);
      }
    }

    for (let i = pickups.length - 1; i >= 0; i--) {
      const c = pickups[i];
      c.position.z += speed * dt;
      if (c.userData.angle !== undefined) {
        const off = getCurveOffset(c.position.z);
        c.position.x = Math.cos(c.userData.angle) * (RADIUS - 0.75) + (off.x * cosT - off.y * sinT);
        c.position.y = Math.sin(c.userData.angle) * (RADIUS - 0.75) + (off.x * sinT + off.y * cosT);
      }
      c.getWorldPosition(worldPos);

      // Магнит притягивает звёзды, когда они подлетают близко!
      const magnetCatch = magnetTimer > 0 && c.userData.kind === 'star' && Math.abs(worldPos.z - player.position.z) < 2.2;
      const directCatch = Math.abs(worldPos.z - player.position.z) < 1.05 &&
                          Math.hypot(worldPos.x - player.position.x, worldPos.y - player.position.y) < 1.15;

      if (magnetCatch || directCatch) {
        const k = c.userData.kind;
        if (k === 'shield') {
          armorCount++;
          hasShield = true;
          document.getElementById('badge-shield').style.display = 'block';
          updateLevelHUD();
          playSfx(880, 'sine', 0.12, 0.08);
          showBanner(`🛡 ARMOR +1 (${armorCount})`);
        } else if (k === 'magnet') {
          magnetTimer = 8;
          document.getElementById('badge-magnet').style.display = 'block';
          playSfx(960, 'sine', 0.12, 0.08);
          showBanner('🧲 MAGNET 8s!');
        } else if (k === 'slow') {
          slowTimer = 6;
          document.getElementById('badge-slow').style.display = 'block';
          playSfx(420, 'triangle', 0.15, 0.08);
          showBanner('⏳ SLOW MOTION!');
        } else {
          levelStars++;
          totalStars++;
          combo = Math.min(8, combo + 1);
          comboTimer = 3.5;
          score += 50 * combo;
          document.getElementById('combo-val').textContent = `${combo}x`;
          updateLevelHUD();
          playSfx(660 + combo * 60, 'sine', 0.08, 0.07);
        }
        tunnelGroup.remove(c);
        pickups.splice(i, 1);
        continue;
      }
      if (c.position.z > 8) {
        tunnelGroup.remove(c);
        pickups.splice(i, 1);
      }
    }
  }

  renderer.render(scene, camera);
}

requestAnimationFrame(animate);
