import * as THREE from 'three';
import { PointerLockControls } from 'three/addons/controls/PointerLockControls.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { SMAAPass } from 'three/addons/postprocessing/SMAAPass.js';

const app = document.getElementById('app');
const hud = document.getElementById('hud');
const menu = document.getElementById('menu');
const gameOverEl = document.getElementById('gameOver');
const gameOverTitle = document.getElementById('gameOverTitle');
const gameOverText = document.getElementById('gameOverText');
const startBtn = document.getElementById('startBtn');
const restartBtn = document.getElementById('restartBtn');
const healthFill = document.getElementById('healthFill');
const healthText = document.getElementById('healthText');
const scoreText = document.getElementById('scoreText');
const killsText = document.getElementById('killsText');
const waveText = document.getElementById('waveText');
const zombieText = document.getElementById('zombieText');
const ammoText = document.getElementById('ammoText');
const reloadText = document.getElementById('reloadText');
const hitmarker = document.getElementById('hitmarker');
const damageVignette = document.getElementById('damageVignette');
const scopeOverlay = document.getElementById('scopeOverlay');

const WORLD = { size: 420, half: 210 };
const PLAYER = {
  height: 1.72,
  speed: 7.2,
  sprint: 11.5,
  jump: 7.2,
  gravity: 22,
  maxHealth: 100,
};
const WEAPON = {
  magSize: 5,
  reserveMax: 25,
  fireDelay: 1.15,
  reloadTime: 2.4,
  damage: 115,
  headshot: 2.1,
  range: 350,
};

const state = {
  started: false,
  over: false,
  score: 0,
  kills: 0,
  wave: 1,
  waveKills: 0,
  waveTarget: 8,
  health: PLAYER.maxHealth,
  ammo: WEAPON.magSize,
  reserve: WEAPON.reserveMax,
  reloading: false,
  reloadTimer: 0,
  fireCooldown: 0,
  scoped: false,
  ads: 0,
  recoil: 0,
  recoilVel: 0,
  camKick: new THREE.Vector2(),
  muzzleTimer: 0,
  hurtTimer: 0,
  shake: 0,
};

const keys = new Set();
const zombies = [];
const obstacles = [];
const towers = [];
const impactFX = [];
const tracers = [];
const tmpV = new THREE.Vector3();
const tmpV2 = new THREE.Vector3();
const tmpV3 = new THREE.Vector3();
const up = new THREE.Vector3(0, 1, 0);
const raycaster = new THREE.Raycaster();
const clock = new THREE.Clock();

let renderer, scene, camera, composer, controls;
let playerVelocityY = 0;
let onGround = false;
let weaponGroup, muzzleLight, muzzleFlash;
let gunRecoil = { x: 0, y: 0, z: 0 };
let sway = { x: 0, y: 0 };
let spawnTimer = 2;
let pendingSpawn = 0;

init();
animate();

function init() {
  renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5));
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.08;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  app.appendChild(renderer.domElement);

  scene = new THREE.Scene();
  scene.background = new THREE.Color(0x9bb2b8);
  scene.fog = new THREE.FogExp2(0x8fa3a5, 0.0125);

  camera = new THREE.PerspectiveCamera(72, window.innerWidth / window.innerHeight, 0.08, 500);
  camera.position.set(0, PLAYER.height, 18);

  controls = new PointerLockControls(camera, document.body);
  scene.add(controls.object);

  composer = new EffectComposer(renderer);
  composer.addPass(new RenderPass(scene, camera));
  const bloom = new UnrealBloomPass(new THREE.Vector2(window.innerWidth, window.innerHeight), 0.22, 0.55, 0.85);
  composer.addPass(bloom);
  const smaa = new SMAAPass(window.innerWidth * renderer.getPixelRatio(), window.innerHeight * renderer.getPixelRatio());
  composer.addPass(smaa);

  createLights();
  createEnvironment();
  createWeapon();
  bindEvents();
  updateHUD();

  Object.assign(window, { renderer, scene, camera, state });
}

function createLights() {
  const hemi = new THREE.HemisphereLight(0xdbefff, 0x2b3a24, 0.95);
  scene.add(hemi);

  const sun = new THREE.DirectionalLight(0xfff0d6, 3.8);
  sun.position.set(70, 90, 35);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  const c = sun.shadow.camera;
  c.near = 1; c.far = 220;
  c.left = -90; c.right = 90; c.top = 90; c.bottom = -90;
  sun.shadow.bias = -0.00035;
  sun.shadow.normalBias = 0.02;
  scene.add(sun);
  scene.add(sun.target);

  const fill = new THREE.DirectionalLight(0x9ec0ff, 0.45);
  fill.position.set(-60, 40, -50);
  scene.add(fill);
}

function makeNoiseTexture(size = 256, c1 = '#4d5a3d', c2 = '#2f3926', speck = '#6b7658') {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = c1;
  ctx.fillRect(0, 0, size, size);
  const img = ctx.getImageData(0, 0, size, size);
  for (let i = 0; i < img.data.length; i += 4) {
    const n = (Math.random() - 0.5) * 32;
    img.data[i] = Math.min(255, Math.max(0, img.data[i] + n));
    img.data[i + 1] = Math.min(255, Math.max(0, img.data[i + 1] + n));
    img.data[i + 2] = Math.min(255, Math.max(0, img.data[i + 2] + n));
  }
  ctx.putImageData(img, 0, 0);
  for (let i = 0; i < 2500; i++) {
    ctx.fillStyle = Math.random() > 0.5 ? c2 : speck;
    ctx.globalAlpha = Math.random() * 0.12;
    ctx.fillRect(Math.random() * size, Math.random() * size, 1 + Math.random() * 2, 1 + Math.random() * 2);
  }
  ctx.globalAlpha = 1;
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(24, 24);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeBarkTexture() {
  const c = document.createElement('canvas'); c.width = 128; c.height = 256;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#4a3528'; ctx.fillRect(0, 0, 128, 256);
  for (let i = 0; i < 120; i++) {
    ctx.strokeStyle = `rgba(${30 + Math.random()*30},${20 + Math.random()*20},15,${0.15 + Math.random()*0.25})`;
    ctx.lineWidth = 1 + Math.random() * 4;
    ctx.beginPath();
    const x = Math.random() * 128;
    ctx.moveTo(x, 0);
    ctx.bezierCurveTo(x + (Math.random()-0.5)*20, 80, x + (Math.random()-0.5)*20, 170, x + (Math.random()-0.5)*15, 256);
    ctx.stroke();
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(1, 2);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function createEnvironment() {
  const groundTex = makeNoiseTexture(512, '#425036', '#28311f', '#667450');
  const ground = new THREE.Mesh(
    new THREE.PlaneGeometry(WORLD.size, WORLD.size, 140, 140),
    new THREE.MeshStandardMaterial({ map: groundTex, roughness: 1, metalness: 0.02 })
  );
  const pos = ground.geometry.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), y = pos.getY(i);
    const n = Math.sin(x * 0.03) * 0.35 + Math.cos(y * 0.025) * 0.3 + Math.sin((x + y) * 0.02) * 0.25;
    pos.setZ(i, n);
  }
  pos.needsUpdate = true;
  ground.geometry.computeVertexNormals();
  ground.rotation.x = -Math.PI / 2;
  ground.receiveShadow = true;
  scene.add(ground);

  const dirtTex = makeNoiseTexture(256, '#5b4a37', '#3f3225', '#776149');
  dirtTex.repeat.set(10, 10);
  const path = new THREE.Mesh(
    new THREE.PlaneGeometry(14, 240, 1, 40),
    new THREE.MeshStandardMaterial({ map: dirtTex, roughness: 1, metalness: 0 })
  );
  path.rotation.x = -Math.PI / 2;
  path.position.set(0, 0.03, -20);
  path.receiveShadow = true;
  scene.add(path);

  // distant canopy walls for depth
  for (let i = 0; i < 28; i++) {
    const a = (i / 28) * Math.PI * 2;
    const r = WORLD.half - 8 + Math.random() * 6;
    const x = Math.cos(a) * r, z = Math.sin(a) * r;
    createTree(x, z, 1.8 + Math.random() * 1.8, true);
  }

  // jungle trees
  for (let i = 0; i < 180; i++) {
    const x = (Math.random() - 0.5) * (WORLD.size - 30);
    const z = (Math.random() - 0.5) * (WORLD.size - 30);
    if (Math.abs(x) < 12 && Math.abs(z - 18) < 30) continue;
    if (Math.abs(x) < 16 && Math.abs(z) < 16) continue;
    createTree(x, z, 0.7 + Math.random() * 1.35, false);
  }

  // rocks / cover
  for (let i = 0; i < 55; i++) {
    const rock = new THREE.Mesh(
      new THREE.DodecahedronGeometry(0.6 + Math.random() * 1.4, 0),
      new THREE.MeshStandardMaterial({ color: 0x6b7068, roughness: 0.98, metalness: 0.02, flatShading: true })
    );
    const x = (Math.random() - 0.5) * (WORLD.size - 20);
    const z = (Math.random() - 0.5) * (WORLD.size - 20);
    if (Math.abs(x) < 10 && Math.abs(z) < 10) continue;
    rock.position.set(x, rock.geometry.parameters.radius * 0.45, z);
    rock.rotation.set(Math.random(), Math.random(), Math.random());
    rock.scale.y = 0.6 + Math.random() * 0.7;
    rock.castShadow = rock.receiveShadow = true;
    scene.add(rock);
    obstacles.push({ pos: rock.position.clone(), radius: rock.geometry.parameters.radius * 0.9 });
  }

  // sniper towers
  createTower(-28, -18, Math.PI * 0.15);
  createTower(32, -48, -Math.PI * 0.35);
  createTower(-10, -85, Math.PI * 0.05);

  // mist planes
  for (let i = 0; i < 16; i++) {
    const mist = new THREE.Mesh(
      new THREE.PlaneGeometry(30 + Math.random() * 30, 10 + Math.random() * 10),
      new THREE.MeshBasicMaterial({ color: 0xc7d3d0, transparent: true, opacity: 0.035 + Math.random() * 0.03, depthWrite: false })
    );
    mist.position.set((Math.random()-0.5)*180, 1.5 + Math.random()*4, (Math.random()-0.5)*180);
    mist.rotation.y = Math.random() * Math.PI;
    scene.add(mist);
  }
}

function createTree(x, z, s, boundary) {
  const trunkH = (5 + Math.random() * 4) * s;
  const trunkR = (0.28 + Math.random() * 0.18) * s;
  const bark = makeBarkTexture();
  const trunk = new THREE.Mesh(
    new THREE.CylinderGeometry(trunkR * 0.7, trunkR, trunkH, 8),
    new THREE.MeshStandardMaterial({ map: bark, roughness: 0.95, metalness: 0 })
  );
  trunk.position.set(x, trunkH / 2, z);
  trunk.castShadow = true;
  trunk.receiveShadow = true;
  scene.add(trunk);

  const greens = [0x2f5a2f, 0x355f33, 0x274d28, 0x3f6a3a];
  const leafMat = new THREE.MeshStandardMaterial({ color: greens[Math.floor(Math.random()*greens.length)], roughness: 0.95, flatShading: true });
  const blobs = 3 + Math.floor(Math.random() * 3);
  for (let i = 0; i < blobs; i++) {
    const r = (1.2 + Math.random() * 1.4) * s;
    const leaf = new THREE.Mesh(new THREE.IcosahedronGeometry(r, 0), leafMat);
    leaf.position.set(
      x + (Math.random() - 0.5) * 1.4 * s,
      trunkH - 0.5 * s + Math.random() * 2.2 * s,
      z + (Math.random() - 0.5) * 1.4 * s
    );
    leaf.castShadow = true;
    leaf.receiveShadow = true;
    scene.add(leaf);
  }
  if (!boundary) obstacles.push({ pos: new THREE.Vector3(x, 0, z), radius: trunkR + 0.35 });
}

function createTower(x, z, rotY) {
  const g = new THREE.Group();
  const wood = new THREE.MeshStandardMaterial({ color: 0x5a4634, roughness: 0.92, metalness: 0.02 });
  const dark = new THREE.MeshStandardMaterial({ color: 0x3d3025, roughness: 0.95 });

  for (const sx of [-1.2, 1.2]) for (const sz of [-1.2, 1.2]) {
    const leg = new THREE.Mesh(new THREE.BoxGeometry(0.28, 8.5, 0.28), wood);
    leg.position.set(sx, 4.25, sz);
    leg.castShadow = leg.receiveShadow = true;
    g.add(leg);
  }
  const platform = new THREE.Mesh(new THREE.BoxGeometry(3.6, 0.25, 3.6), wood);
  platform.position.y = 8.2; platform.castShadow = platform.receiveShadow = true; g.add(platform);

  for (const side of [-1, 1]) {
    const rail = new THREE.Mesh(new THREE.BoxGeometry(3.6, 0.12, 0.12), dark);
    rail.position.set(0, 9.25, side * 1.72); rail.castShadow = true; g.add(rail);
    const rail2 = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.12, 3.6), dark);
    rail2.position.set(side * 1.72, 9.25, 0); rail2.castShadow = true; g.add(rail2);
  }
  for (const sx of [-1.2, 1.2]) for (const sz of [-1.2, 1.2]) {
    const post = new THREE.Mesh(new THREE.BoxGeometry(0.12, 1.2, 0.12), dark);
    post.position.set(sx, 8.8, sz); post.castShadow = true; g.add(post);
  }
  const roof = new THREE.Mesh(new THREE.ConeGeometry(2.8, 1.4, 4), new THREE.MeshStandardMaterial({ color: 0x2f3a26, roughness: 0.95, flatShading: true }));
  roof.position.y = 10.3; roof.rotation.y = Math.PI / 4; roof.castShadow = true; g.add(roof);

  const ladder = new THREE.Group();
  for (let i = 0; i < 12; i++) {
    const rung = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.06, 0.08), dark);
    rung.position.set(0, 0.7 + i * 0.62, 1.45); rung.castShadow = true; ladder.add(rung);
  }
  g.add(ladder);

  g.position.set(x, 0, z);
  g.rotation.y = rotY;
  scene.add(g);
  towers.push(g);
  obstacles.push({ pos: new THREE.Vector3(x, 0, z), radius: 1.8 });
}

function createWeapon() {
  weaponGroup = new THREE.Group();
  camera.add(weaponGroup);
  scene.add(camera);

  const metal = new THREE.MeshStandardMaterial({ color: 0x252a2f, roughness: 0.35, metalness: 0.85 });
  const darkMetal = new THREE.MeshStandardMaterial({ color: 0x15181b, roughness: 0.45, metalness: 0.75 });
  const wood = new THREE.MeshStandardMaterial({ color: 0x3e2d22, roughness: 0.72, metalness: 0.05 });
  const matte = new THREE.MeshStandardMaterial({ color: 0x1b1f22, roughness: 0.9, metalness: 0.1 });

  const body = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.16, 0.95), darkMetal);
  body.position.set(0, -0.03, -0.55);
  weaponGroup.add(body);

  const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.028, 1.1, 12), metal);
  barrel.rotation.x = Math.PI / 2;
  barrel.position.set(0, -0.01, -1.25);
  weaponGroup.add(barrel);

  const muzzleBrake = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.12, 10), darkMetal);
  muzzleBrake.rotation.x = Math.PI / 2;
  muzzleBrake.position.set(0, -0.01, -1.84);
  weaponGroup.add(muzzleBrake);

  const stock = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.18, 0.45), wood);
  stock.position.set(0, -0.06, 0.02);
  stock.rotation.x = -0.08;
  weaponGroup.add(stock);

  const grip = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.18, 0.09), wood);
  grip.position.set(0, -0.16, -0.25);
  grip.rotation.x = 0.35;
  weaponGroup.add(grip);

  const scopeBody = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.42, 16), metal);
  scopeBody.rotation.z = Math.PI / 2;
  scopeBody.position.set(0, 0.1, -0.45);
  weaponGroup.add(scopeBody);
  const scopeEye = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.06, 16), darkMetal);
  scopeEye.rotation.z = Math.PI / 2; scopeEye.position.set(0, 0.1, -0.22); weaponGroup.add(scopeEye);
  const scopeFront = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 0.07, 16), darkMetal);
  scopeFront.rotation.z = Math.PI / 2; scopeFront.position.set(0, 0.1, -0.68); weaponGroup.add(scopeFront);

  const mag = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.2, 0.16), matte);
  mag.position.set(0, -0.2, -0.48);
  weaponGroup.add(mag);

  const rail = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.03, 0.5), matte);
  rail.position.set(0, 0.04, -0.55);
  weaponGroup.add(rail);

  muzzleLight = new THREE.PointLight(0xffcc88, 0, 8, 2);
  muzzleLight.position.set(0, -0.01, -1.92);
  weaponGroup.add(muzzleLight);

  muzzleFlash = new THREE.Mesh(
    new THREE.PlaneGeometry(0.22, 0.22),
    new THREE.MeshBasicMaterial({ color: 0xfff0c8, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false })
  );
  muzzleFlash.position.set(0, -0.01, -1.9);
  weaponGroup.add(muzzleFlash);

  weaponGroup.position.set(0.34, -0.34, -0.55);
}
function bindEvents() {
  startBtn.addEventListener('click', startGame);
  restartBtn.addEventListener('click', () => { resetGame(); startGame(); });
  document.addEventListener('click', () => { if (state.started && !state.over && !controls.isLocked) controls.lock(); });

  controls.addEventListener('lock', () => { menu.classList.add('hidden'); gameOverEl.classList.add('hidden'); });
  controls.addEventListener('unlock', () => { if (state.started && !state.over) menu.classList.remove('hidden'); });

  window.addEventListener('resize', onResize);
  document.addEventListener('keydown', onKeyDown);
  document.addEventListener('keyup', (e) => keys.delete(e.code));
  document.addEventListener('mousedown', (e) => {
    if (!state.started || state.over || !controls.isLocked) return;
    if (e.button === 0) shoot();
    if (e.button === 2) setScoped(true);
  });
  document.addEventListener('mouseup', (e) => { if (e.button === 2) setScoped(false); });
  document.addEventListener('contextmenu', (e) => e.preventDefault());
  document.addEventListener('blur', () => { keys.clear(); setScoped(false); });
}

function onResize() {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
  composer.setSize(window.innerWidth, window.innerHeight);
}

function onKeyDown(e) {
  keys.add(e.code);
  if (e.code === 'KeyR') reload();
}

function startGame() {
  if (!state.started) { state.started = true; resetGame(); }
  if (state.over) return;
  controls.lock();
}

function resetGame() {
  for (const z of zombies) scene.remove(z.group);
  zombies.length = 0;
  for (const fx of impactFX) scene.remove(fx.mesh);
  impactFX.length = 0;
  for (const t of tracers) scene.remove(t.line);
  tracers.length = 0;
  Object.assign(state, {
    started: true, over: false, score: 0, kills: 0, wave: 1, waveKills: 0, waveTarget: 8,
    health: PLAYER.maxHealth, ammo: WEAPON.magSize, reserve: WEAPON.reserveMax, reloading: false,
    reloadTimer: 0, fireCooldown: 0, scoped: false, ads: 0, recoil: 0, recoilVel: 0, muzzleTimer: 0, hurtTimer: 0, shake: 0,
  });
  controls.object.position.set(0, PLAYER.height, 18);
  camera.rotation.set(0, 0, 0);
  playerVelocityY = 0;
  spawnTimer = 1.5;
  pendingSpawn = state.waveTarget;
  hud.classList.remove('hidden');
  gameOverEl.classList.add('hidden');
  menu.classList.add('hidden');
  setScoped(false);
  updateHUD();
}

function setScoped(on) {
  state.scoped = on;
  scopeOverlay.classList.toggle('hidden', !on);
  hud.classList.toggle('scoped', on);
}

function reload() {
  if (state.over || state.reloading || state.ammo === WEAPON.magSize || state.reserve <= 0) return;
  state.reloading = true;
  state.reloadTimer = WEAPON.reloadTime;
  reloadText.textContent = 'Reloading...';
}

function finishReload() {
  const need = WEAPON.magSize - state.ammo;
  const take = Math.min(need, state.reserve);
  state.ammo += take;
  state.reserve -= take;
  state.reloading = false;
  reloadText.textContent = 'R reload � RMB scope � LMB fire';
  updateHUD();
}

function shoot() {
  if (state.over || state.reloading || state.fireCooldown > 0) return;
  if (state.ammo <= 0) { reload(); return; }

  state.ammo--;
  state.fireCooldown = WEAPON.fireDelay;
  state.muzzleTimer = 0.05;
  state.recoil += 0.018;
  state.recoilVel += 0.011;
  state.shake = Math.max(state.shake, state.scoped ? 0.08 : 0.16);
  gunRecoil.x = Math.min(gunRecoil.x + 0.08, 0.32);
  gunRecoil.z = Math.min(gunRecoil.z + 0.12, 0.35);

  muzzleLight.intensity = 7;
  muzzleFlash.material.opacity = 1;
  muzzleFlash.rotation.z = Math.random() * Math.PI;

  const origin = camera.getWorldPosition(tmpV2);
  const dir = camera.getWorldDirection(tmpV3).normalize();
  const spread = state.scoped ? 0.0005 : 0.0035;
  dir.x += (Math.random() - 0.5) * spread;
  dir.y += (Math.random() - 0.5) * spread;
  dir.z += (Math.random() - 0.5) * spread;
  dir.normalize();

  raycaster.set(origin, dir);
  raycaster.far = WEAPON.range;
  const targets = [];
  for (const z of zombies) { if (!z.dead) targets.push(z.hitMesh, z.headMesh); }
  const hits = raycaster.intersectObjects(targets, false);

  let endPoint = origin.clone().add(dir.clone().multiplyScalar(WEAPON.range));
  if (hits.length > 0) {
    const hit = hits[0];
    endPoint = hit.point.clone();
    const zombie = hit.object.userData.zombie;
    const head = hit.object.userData.head;
    if (zombie && !zombie.dead) {
      const dmg = WEAPON.damage * (head ? WEAPON.headshot : 1);
      zombie.hp -= dmg;
      zombie.hitFlash = 0.12;
      spawnImpact(hit.point, 0xff3330, head ? 14 : 9, head ? 1.2 : 0.8);
      showHitmarker();
      if (zombie.hp <= 0) killZombie(zombie, head);
    }
  } else {
    const groundHit = raycaster.intersectObjects(scene.children.filter(o => o.isMesh && o.geometry?.type === 'PlaneGeometry'), false);
    if (groundHit.length) { endPoint = groundHit[0].point.clone(); spawnImpact(endPoint, 0xcbbba0, 6, 0.5); }
  }

  spawnTracer(origin.clone().add(new THREE.Vector3(0.25,-0.18,-0.4).applyQuaternion(camera.quaternion)), endPoint);
  updateHUD();
}

function showHitmarker() {
  hitmarker.classList.remove('show');
  void hitmarker.offsetWidth;
  hitmarker.classList.add('show');
}

function spawnTracer(from, to) {
  const geo = new THREE.BufferGeometry().setFromPoints([from, to]);
  const mat = new THREE.LineBasicMaterial({ color: 0xfff2c0, transparent: true, opacity: 0.7 });
  const line = new THREE.Line(geo, mat);
  scene.add(line);
  tracers.push({ line, life: 0.08 });
}

function spawnImpact(point, color, count, scale) {
  for (let i = 0; i < count; i++) {
    const m = new THREE.Mesh(
      new THREE.SphereGeometry(0.025 * scale + Math.random() * 0.03, 6, 6),
      new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.95 })
    );
    m.position.copy(point);
    const vel = new THREE.Vector3((Math.random()-0.5), Math.random()*0.8, (Math.random()-0.5)).normalize().multiplyScalar(1.5 + Math.random()*4*scale);
    scene.add(m);
    impactFX.push({ mesh: m, vel, life: 0.35 + Math.random()*0.5 });
  }
  const puff = new THREE.Mesh(
    new THREE.SphereGeometry(0.08 * scale, 8, 8),
    new THREE.MeshBasicMaterial({ color: 0xd8c7b2, transparent: true, opacity: 0.35 })
  );
  puff.position.copy(point);
  scene.add(puff);
  impactFX.push({ mesh: puff, vel: new THREE.Vector3(0, 0.5, 0), life: 0.25, puff: true });
}

function killZombie(z, headshot) {
  z.dead = true;
  z.deathTimer = 1.2;
  state.kills++;
  state.waveKills++;
  state.score += headshot ? 150 : 100;
  z.group.rotation.x = -Math.PI / 2.3;
  z.group.position.y = 0.25;
  if (state.waveKills >= state.waveTarget) {
    state.wave = Math.min(state.wave + 1, 5);
    state.waveKills = 0;
    state.waveTarget = 8 + state.wave * 4;
    pendingSpawn += state.waveTarget;
    if (state.kills >= 60) winGame();
  }
  updateHUD();
}

function winGame() {
  state.over = true;
  controls.unlock();
  gameOverTitle.textContent = 'SECTOR CLEARED';
  gameOverText.textContent = `You survived the jungle. Score ${state.score} � Kills ${state.kills}.`;
  gameOverEl.classList.remove('hidden');
  menu.classList.add('hidden');
}

function loseGame() {
  if (state.over) return;
  state.over = true;
  controls.unlock();
  setScoped(false);
  gameOverTitle.textContent = 'DOWNED';
  gameOverText.textContent = `The horde overwhelmed you. Score ${state.score} � Kills ${state.kills} � Wave ${state.wave}.`;
  gameOverEl.classList.remove('hidden');
  menu.classList.add('hidden');
}

function spawnZombie() {
  const angle = Math.random() * Math.PI * 2;
  const dist = 28 + Math.random() * 55;
  const px = controls.object.position.x;
  const pz = controls.object.position.z;
  let x = px + Math.cos(angle) * dist;
  let zPos = pz + Math.sin(angle) * dist;
  x = THREE.MathUtils.clamp(x, -WORLD.half + 5, WORLD.half - 5);
  zPos = THREE.MathUtils.clamp(zPos, -WORLD.half + 5, WORLD.half - 5);

  const g = new THREE.Group();
  const skin = new THREE.MeshStandardMaterial({ color: 0x7f8b70, roughness: 0.95 });
  const shirt = new THREE.MeshStandardMaterial({ color: 0x394238, roughness: 1 });
  const pants = new THREE.MeshStandardMaterial({ color: 0x232722, roughness: 1 });
  const blood = new THREE.MeshStandardMaterial({ color: 0x5b1d1a, roughness: 0.9 });

  const torso = new THREE.Mesh(new THREE.BoxGeometry(0.8, 1.0, 0.35), shirt);
  torso.position.y = 1.35; torso.castShadow = true; g.add(torso);
  const belly = new THREE.Mesh(new THREE.BoxGeometry(0.72, 0.4, 0.38), blood);
  belly.position.set(0, 1.15, 0.02); g.add(belly);
  const head = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.45, 0.42), skin);
  head.position.y = 2.05; head.castShadow = true; g.add(head);
  const eyeMat = new THREE.MeshBasicMaterial({ color: 0xff5a42 });
  const e1 = new THREE.Mesh(new THREE.BoxGeometry(0.06,0.04,0.02), eyeMat); e1.position.set(-0.09,2.08,0.22); g.add(e1);
  const e2 = new THREE.Mesh(new THREE.BoxGeometry(0.06,0.04,0.02), eyeMat); e2.position.set(0.09,2.08,0.22); g.add(e2);

  const armGeo = new THREE.BoxGeometry(0.18, 0.85, 0.18);
  const armL = new THREE.Mesh(armGeo, skin); armL.position.set(-0.52, 1.35, 0.25); armL.rotation.x = -Math.PI/2.5; armL.castShadow = true; g.add(armL);
  const armR = new THREE.Mesh(armGeo, skin); armR.position.set(0.52, 1.35, 0.25); armR.rotation.x = -Math.PI/2.5; armR.castShadow = true; g.add(armR);

  const legGeo = new THREE.BoxGeometry(0.22, 0.9, 0.22);
  const legL = new THREE.Mesh(legGeo, pants); legL.position.set(-0.22, 0.45, 0); legL.castShadow = true; g.add(legL);
  const legR = new THREE.Mesh(legGeo, pants); legR.position.set(0.22, 0.45, 0); legR.castShadow = true; g.add(legR);

  g.position.set(x, 0, zPos);
  scene.add(g);

  const hitMesh = new THREE.Mesh(new THREE.BoxGeometry(0.9, 1.7, 0.6), new THREE.MeshBasicMaterial({ visible: false }));
  hitMesh.position.y = 1.1;
  g.add(hitMesh);
  const headMesh = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.5, 0.5), new THREE.MeshBasicMaterial({ visible: false }));
  headMesh.position.y = 2.05;
  g.add(headMesh);

  const zObj = {
    group: g, torso, head, armL, armR, legL, legR, hitMesh, headMesh,
    hp: 100 + state.wave * 12,
    speed: 1.6 + Math.random() * 0.7 + state.wave * 0.12,
    dead: false, deathTimer: 0, attackCooldown: 0, hitFlash: 0, anim: Math.random() * Math.PI * 2,
  };
  hitMesh.userData.zombie = zObj;
  headMesh.userData.zombie = zObj;
  headMesh.userData.head = true;
  zombies.push(zObj);
}

function updateZombies(dt) {
  spawnTimer -= dt;
  if (pendingSpawn > 0 && spawnTimer <= 0 && zombies.filter(z => !z.dead).length < 24) {
    spawnZombie();
    pendingSpawn--;
    spawnTimer = Math.max(0.35, 1.6 - state.wave * 0.18);
  }

  const ppos = controls.object.position;
  for (let i = zombies.length - 1; i >= 0; i--) {
    const z = zombies[i];
    if (z.dead) {
      z.deathTimer -= dt;
      z.group.position.y = Math.max(0.05, z.group.position.y - dt * 0.5);
      if (z.deathTimer <= 0) { scene.remove(z.group); zombies.splice(i, 1); }
      continue;
    }

    z.anim += dt * (4 + z.speed);
    z.hitFlash = Math.max(0, z.hitFlash - dt);
    const baseColor = z.hitFlash > 0 ? 0xffaaaa : 0x7f8b70;
    z.head.material.color.setHex(baseColor);

    const toPlayer = tmpV.set(ppos.x - z.group.position.x, 0, ppos.z - z.group.position.z);
    const dist = toPlayer.length();
    if (dist > 0.001) toPlayer.normalize();
    z.group.rotation.y = Math.atan2(toPlayer.x, toPlayer.z);

    if (dist > 1.8) {
      z.group.position.x += toPlayer.x * z.speed * dt;
      z.group.position.z += toPlayer.z * z.speed * dt;
      const walk = Math.sin(z.anim) * 0.45;
      z.legL.rotation.x = walk;
      z.legR.rotation.x = -walk;
      z.armL.position.y = 1.35 + Math.sin(z.anim * 0.8) * 0.04;
      z.armR.position.y = 1.35 + Math.cos(z.anim * 0.8) * 0.04;
    } else {
      z.legL.rotation.x = 0; z.legR.rotation.x = 0;
      z.attackCooldown -= dt;
      if (z.attackCooldown <= 0) {
        z.attackCooldown = 1.1;
        damagePlayer(12 + state.wave * 1.5);
      }
      z.armL.rotation.x = -Math.PI / 2.2 + Math.sin(z.anim * 6) * 0.15;
      z.armR.rotation.x = -Math.PI / 2.2 - Math.sin(z.anim * 6) * 0.15;
    }

    for (const o of obstacles) {
      const dx = z.group.position.x - o.pos.x;
      const dz = z.group.position.z - o.pos.z;
      const d = Math.hypot(dx, dz);
      const minD = o.radius + 0.45;
      if (d < minD && d > 0.0001) {
        const push = (minD - d);
        z.group.position.x += (dx / d) * push;
        z.group.position.z += (dz / d) * push;
      }
    }
    z.group.position.x = THREE.MathUtils.clamp(z.group.position.x, -WORLD.half + 2, WORLD.half - 2);
    z.group.position.z = THREE.MathUtils.clamp(z.group.position.z, -WORLD.half + 2, WORLD.half - 2);
  }
}

function damagePlayer(amount) {
  if (state.over) return;
  state.health = Math.max(0, state.health - amount);
  state.hurtTimer = 0.35;
  state.shake = Math.max(state.shake, 0.35);
  damageVignette.classList.add('show');
  updateHUD();
  if (state.health <= 0) loseGame();
}

function updatePlayer(dt) {
  if (!controls.isLocked || state.over) return;

  const forward = new THREE.Vector3();
  const right = new THREE.Vector3();
  camera.getWorldDirection(forward);
  forward.y = 0; forward.normalize();
  right.crossVectors(forward, up).normalize();

  const sprint = keys.has('ShiftLeft') || keys.has('ShiftRight');
  const speed = sprint ? PLAYER.sprint : PLAYER.speed;
  const move = new THREE.Vector3();
  if (keys.has('KeyW')) move.add(forward);
  if (keys.has('KeyS')) move.sub(forward);
  if (keys.has('KeyD')) move.add(right);
  if (keys.has('KeyA')) move.sub(right);
  if (move.lengthSq() > 0) move.normalize().multiplyScalar(speed * dt);

  controls.object.position.add(move);

  for (const o of obstacles) {
    const dx = controls.object.position.x - o.pos.x;
    const dz = controls.object.position.z - o.pos.z;
    const d = Math.hypot(dx, dz);
    const minD = o.radius + 0.55;
    if (d < minD && d > 0.0001) {
      controls.object.position.x += (dx / d) * (minD - d);
      controls.object.position.z += (dz / d) * (minD - d);
    }
  }
  controls.object.position.x = THREE.MathUtils.clamp(controls.object.position.x, -WORLD.half + 2, WORLD.half - 2);
  controls.object.position.z = THREE.MathUtils.clamp(controls.object.position.z, -WORLD.half + 2, WORLD.half - 2);

  playerVelocityY -= PLAYER.gravity * dt;
  if (onGround && keys.has('Space')) { playerVelocityY = PLAYER.jump; onGround = false; }
  controls.object.position.y += playerVelocityY * dt;
  if (controls.object.position.y <= PLAYER.height) {
    controls.object.position.y = PLAYER.height;
    playerVelocityY = 0;
    onGround = true;
  }

  // weapon sway & recoil recovery
  const moving = move.lengthSq() > 0;
  const t = performance.now() * 0.001;
  sway.x = THREE.MathUtils.lerp(sway.x, (Math.sin(t * (moving ? 8 : 2)) * (moving ? 0.008 : 0.002)), 0.08);
  sway.y = THREE.MathUtils.lerp(sway.y, (Math.cos(t * (moving ? 16 : 3)) * (moving ? 0.006 : 0.0015)), 0.08);
  gunRecoil.x = THREE.MathUtils.lerp(gunRecoil.x, 0, dt * 7);
  gunRecoil.z = THREE.MathUtils.lerp(gunRecoil.z, 0, dt * 6);
  state.recoil = Math.max(0, state.recoil + state.recoilVel);
  state.recoilVel -= dt * 0.04;
  state.recoilVel *= 0.92;
  state.recoil = THREE.MathUtils.lerp(state.recoil, 0, dt * 8);
  camera.rotation.x -= state.recoil * dt * 8;

  const targetFov = state.scoped ? 28 : 72;
  state.ads = THREE.MathUtils.lerp(state.ads, state.scoped ? 1 : 0, dt * 10);
  camera.fov = THREE.MathUtils.lerp(camera.fov, targetFov, dt * 12);
  camera.updateProjectionMatrix();

  if (weaponGroup) {
    weaponGroup.position.set(
      THREE.MathUtils.lerp(0.34, 0.0, state.ads) + sway.x,
      THREE.MathUtils.lerp(-0.34, -0.28, state.ads) + sway.y - gunRecoil.x * 0.2,
      THREE.MathUtils.lerp(-0.55, -0.72, state.ads) - gunRecoil.z
    );
    weaponGroup.rotation.x = -gunRecoil.x;
    weaponGroup.rotation.y = sway.x * 2;
  }
}

function updateFX(dt) {
  state.fireCooldown = Math.max(0, state.fireCooldown - dt);
  if (state.reloading) {
    state.reloadTimer -= dt;
    reloadText.textContent = `Reloading ${Math.ceil(state.reloadTimer * 10) / 10}s`;
    if (state.reloadTimer <= 0) finishReload();
  }

  if (state.muzzleTimer > 0) {
    state.muzzleTimer -= dt;
    muzzleLight.intensity = Math.max(0, muzzleLight.intensity - dt * 120);
    muzzleFlash.material.opacity = Math.max(0, muzzleFlash.material.opacity - dt * 18);
  } else {
    muzzleLight.intensity = 0;
    muzzleFlash.material.opacity = 0;
  }

  for (let i = tracers.length - 1; i >= 0; i--) {
    const t = tracers[i];
    t.life -= dt;
    t.line.material.opacity = Math.max(0, t.life / 0.08 * 0.7);
    if (t.life <= 0) { scene.remove(t.line); t.line.geometry.dispose(); t.line.material.dispose(); tracers.splice(i, 1); }
  }

  for (let i = impactFX.length - 1; i >= 0; i--) {
    const fx = impactFX[i];
    fx.life -= dt;
    fx.mesh.position.addScaledVector(fx.vel, dt);
    if (!fx.puff) fx.vel.y -= 9 * dt;
    fx.mesh.material.opacity = Math.max(0, fx.life * (fx.puff ? 1.4 : 2));
    if (fx.puff) fx.mesh.scale.multiplyScalar(1 + dt * 2.5);
    if (fx.life <= 0) { scene.remove(fx.mesh); fx.mesh.geometry.dispose(); fx.mesh.material.dispose(); impactFX.splice(i, 1); }
  }

  if (state.hurtTimer > 0) {
    state.hurtTimer -= dt;
    if (state.hurtTimer <= 0) damageVignette.classList.remove('show');
  }

  if (state.shake > 0) {
    state.shake = Math.max(0, state.shake - dt * 1.8);
    const s = state.shake * state.shake;
    camera.rotation.z = (Math.random() - 0.5) * s * 0.12;
    camera.rotation.x += (Math.random() - 0.5) * s * 0.01;
  } else {
    camera.rotation.z = THREE.MathUtils.lerp(camera.rotation.z, 0, dt * 10);
  }
  camera.rotation.x = THREE.MathUtils.clamp(camera.rotation.x, -1.45, 1.45);
}

function updateHUD() {
  const hp = Math.max(0, Math.round(state.health));
  healthFill.style.width = `${hp}%`;
  healthFill.style.background = hp > 45 ? 'linear-gradient(90deg,#93d36a,#d9ff78)' : 'linear-gradient(90deg,#ff784f,#ffb34d)';
  healthText.textContent = String(hp);
  scoreText.textContent = String(state.score);
  killsText.textContent = `Kills ${state.kills}`;
  waveText.textContent = `Wave ${state.wave} / 5`;
  zombieText.textContent = String(zombies.filter(z => !z.dead).length);
  ammoText.textContent = `${state.ammo} / ${state.reserve}`;
}

function animate() {
  requestAnimationFrame(animate);
  const dt = Math.min(clock.getDelta(), 0.05);
  if (state.started && !state.over) {
    updatePlayer(dt);
    updateZombies(dt);
  }
  updateFX(dt);
  composer.render();
}
