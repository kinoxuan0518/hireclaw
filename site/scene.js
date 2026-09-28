import * as THREE from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import { channels, phoneCard, byId, byObject } from "./content.js";

const $ = (id) => document.getElementById(id);
const canvas = $("gl");
const reduceMotion = matchMedia("(prefers-reduced-motion: reduce)").matches;

function webglOk() {
  try {
    const c = document.createElement("canvas");
    return !!(window.WebGLRenderingContext && (c.getContext("webgl2") || c.getContext("webgl")));
  } catch {
    return false;
  }
}

if (!webglOk()) {
  $("boot").hidden = true;
  $("fallback").hidden = false;
  document.body.style.overflow = "auto";
  throw new Error("no webgl");
}

const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: false, powerPreference: "high-performance" });
renderer.setPixelRatio(Math.min(devicePixelRatio, 1.75));
renderer.setSize(innerWidth, innerHeight);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.12;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;

const scene = new THREE.Scene();
scene.background = new THREE.Color("#07080c");
scene.fog = new THREE.Fog("#12141a", 6.5, 14);

const pmrem = new THREE.PMREMGenerator(renderer);
scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;

const camera = new THREE.PerspectiveCamera(50, innerWidth / innerHeight, 0.05, 30);
const HOME = { pos: new THREE.Vector3(0.02, 1.24, 1.68), tgt: new THREE.Vector3(0.06, 0.94, -0.15) };
const ZOOM = { pos: new THREE.Vector3(0.02, 1.06, 0.58), tgt: new THREE.Vector3(0.02, 1.0, -0.16) };
const camPos = HOME.pos.clone();
const camTgt = HOME.tgt.clone();
const wantPos = HOME.pos.clone();
const wantTgt = HOME.tgt.clone();

const DESK_Y = 0.78;
const clock = new THREE.Clock();

const look = { x: 0, y: 0 };
const lookTo = { x: 0, y: 0 };
let lampOn = true;
let zoomed = false;
let openId = null;
let hoverId = null;
let audio = null;

const pickables = [];
const interactive = new Map();

function canvasTex(w, h, draw, repeat) {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  const g = c.getContext("2d");
  draw(g, w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  if (repeat) {
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(repeat[0], repeat[1]);
  }
  return t;
}

function noiseFill(g, w, h, base, amp) {
  g.fillStyle = base;
  g.fillRect(0, 0, w, h);
  const img = g.getImageData(0, 0, w, h);
  const d = img.data;
  for (let i = 0; i < d.length; i += 4) {
    const n = (Math.random() - 0.5) * amp;
    d[i] = Math.max(0, Math.min(255, d[i] + n));
    d[i + 1] = Math.max(0, Math.min(255, d[i + 1] + n));
    d[i + 2] = Math.max(0, Math.min(255, d[i + 2] + n));
  }
  g.putImageData(img, 0, 0);
}

const woodTex = canvasTex(512, 512, (g, w, h) => {
  noiseFill(g, w, h, "#6b4b34", 28);
  for (let i = 0; i < 70; i++) {
    g.strokeStyle = `rgba(30,16,8,${0.04 + Math.random() * 0.12})`;
    g.lineWidth = 1;
    g.beginPath();
    const y = Math.random() * h;
    g.moveTo(0, y);
    g.bezierCurveTo(140, y + (Math.random() - 0.5) * 16, 360, y + (Math.random() - 0.5) * 16, w, y + (Math.random() - 0.5) * 8);
    g.stroke();
  }
  for (let y = 0; y < h; y += 86) {
    g.fillStyle = "rgba(0,0,0,0.28)";
    g.fillRect(0, y, w, 3);
  }
}, [1.4, 1.4]);

const plasterTex = canvasTex(256, 256, (g, w, h) => {
  noiseFill(g, w, h, "#8d8478", 22);
}, [2.2, 1.6]);

const floorTex = canvasTex(512, 512, (g, w, h) => {
  noiseFill(g, w, h, "#3a322c", 20);
  for (let x = 0; x < w; x += 72) {
    g.fillStyle = "rgba(0,0,0,0.35)";
    g.fillRect(x, 0, 2, h);
  }
}, [3, 3]);

function mat(opts) {
  return new THREE.MeshStandardMaterial(opts);
}

const M = {
  wall: mat({ color: "#d9d0c4", roughness: 0.94, map: plasterTex }),
  floor: mat({ color: "#c8beb2", roughness: 0.86, map: floorTex }),
  wood: mat({ color: "#e6d2bc", roughness: 0.62, map: woodTex }),
  darkWood: mat({ color: "#c4a48a", roughness: 0.7, map: woodTex }),
  plastic: mat({ color: "#1c1e22", roughness: 0.48, metalness: 0.12 }),
  bezel: mat({ color: "#121316", roughness: 0.4, metalness: 0.2 }),
  metal: mat({ color: "#c5bfb4", roughness: 0.28, metalness: 0.88 }),
  brass: mat({ color: "#c4a15a", roughness: 0.34, metalness: 0.86 }),
  shade: mat({ color: "#1a4a30", roughness: 0.22, metalness: 0.05, emissive: "#0c2e1c", emissiveIntensity: 0.55, side: THREE.DoubleSide }),
  paper: mat({ color: "#f4ecdc", roughness: 0.92 }),
  card: mat({ color: "#f7f1e4", roughness: 0.88 }),
  leather: mat({ color: "#3c2c24", roughness: 0.8 }),
  ink: mat({ color: "#6e1c1c", roughness: 0.45 }),
  rubber: mat({ color: "#1a1a1a", roughness: 0.7 }),
  tea: mat({ color: "#8a4b1c", roughness: 0.28, metalness: 0.08 }),
  glass: mat({ color: "#d5e0e4", roughness: 0.06, metalness: 0.18, transparent: true, opacity: 0.28 }),
  folderA: mat({ color: "#1d3554", roughness: 0.72 }),
  folderB: mat({ color: "#6e342c", roughness: 0.72 }),
  folderC: mat({ color: "#2a2d31", roughness: 0.7 }),
  phone: mat({ color: "#2a2420", roughness: 0.55, metalness: 0.15 }),
  key: mat({ color: "#2c3138", roughness: 0.55 }),
};

function box(w, h, d, material, radius = 0.008) {
  const geo = radius > 0 ? new RoundedBoxGeometry(w, h, d, 2, Math.min(radius, w / 2, h / 2, d / 2)) : new THREE.BoxGeometry(w, h, d);
  return new THREE.Mesh(geo, material);
}

function add(parent, mesh, x, y, z) {
  mesh.position.set(x, y, z);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  parent.add(mesh);
  return mesh;
}

function group(parent, x, y, z) {
  const g = new THREE.Group();
  g.position.set(x, y, z);
  parent.add(g);
  return g;
}

function register(root, id) {
  root.userData.pick = id;
  root.traverse((o) => {
    if (o.isMesh) {
      o.userData.pick = id;
      o.castShadow = true;
      o.receiveShadow = true;
      pickables.push(o);
    }
  });
  interactive.set(id, root);
}

// ── room ────────────────────────────────────────────────────────────────
const room = new THREE.Group();
scene.add(room);

add(room, new THREE.Mesh(new THREE.PlaneGeometry(8, 8), M.floor), 0, 0, 0).rotation.x = -Math.PI / 2;
const back = add(room, new THREE.Mesh(new THREE.PlaneGeometry(6.2, 2.7), M.wall), 0, 1.35, -1.72);
back.receiveShadow = true;
add(room, new THREE.Mesh(new THREE.PlaneGeometry(5, 2.7), M.wall), -2.15, 1.35, 0.2).rotation.y = Math.PI / 2;
add(room, new THREE.Mesh(new THREE.PlaneGeometry(5, 2.7), M.wall), 2.15, 1.35, 0.2).rotation.y = -Math.PI / 2;
add(room, box(6.2, 0.08, 0.04, M.darkWood, 0), 0, 0.04, -1.7);
add(room, box(0.04, 0.08, 4.2, M.darkWood, 0), -2.13, 0.04, 0.2);

// window on the back wall, left of the monitor
const win = group(room, -0.78, 1.48, -1.7);
add(win, box(1.28, 1.18, 0.06, M.darkWood, 0.01), 0, 0, 0);
const cityMat = new THREE.ShaderMaterial({
  uniforms: { uTime: { value: 0 } },
  vertexShader: `varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }`,
  fragmentShader: `
    varying vec2 vUv;
    uniform float uTime;
    float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
    void main(){
      vec3 sky = mix(vec3(0.015, 0.02, 0.04), vec3(0.07, 0.09, 0.14), smoothstep(0.0, 1.0, vUv.y));
      float col = floor(vUv.x * 7.0);
      float hgt = 0.18 + hash(vec2(col, 3.0)) * 0.78;
      float inB = step(vUv.y, hgt) * step(0.04, fract(vUv.x * 7.0));
      vec2 cell = vec2(floor(vUv.x * 46.0), floor(vUv.y * 32.0));
      float hv = hash(cell);
      float lit = step(0.62, hv) * inB;
      float flick = 0.75 + 0.25 * step(0.92, hash(cell + floor(uTime * 1.5)));
      vec3 warm = vec3(1.0, 0.72, 0.42);
      vec3 cool = vec3(0.62, 0.78, 1.0);
      vec3 win = mix(warm, cool, step(0.55, hash(cell + 4.0))) * lit * flick * (0.9 + 1.3 * hv);
      vec3 colr = mix(sky, vec3(0.03, 0.035, 0.045), inB * 0.85);
      colr += win;
      gl_FragColor = vec4(colr, 1.0);
    }
  `,
});
const city = new THREE.Mesh(new THREE.PlaneGeometry(1.12, 1.02), cityMat);
city.position.set(0, 0, -0.55);
city.castShadow = false;
win.add(city);

const rainMat = new THREE.ShaderMaterial({
  transparent: true,
  depthWrite: false,
  uniforms: { uTime: { value: 0 } },
  vertexShader: `varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }`,
  fragmentShader: `
    varying vec2 vUv;
    uniform float uTime;
    float hash(float n){ return fract(sin(n) * 43758.5453); }
    void main(){
      float col = floor(vUv.x * 70.0);
      float h = hash(col);
      float y = fract(vUv.y * (0.8 + h) - uTime * (0.35 + h * 0.8) + h);
      float streak = smoothstep(0.0, 0.015, y) * smoothstep(0.22, 0.04, y);
      streak *= 0.35 + 0.65 * h;
      float a = streak * 0.45 * smoothstep(0.0, 0.08, vUv.x) * smoothstep(1.0, 0.92, vUv.x);
      gl_FragColor = vec4(0.78, 0.86, 0.95, a);
    }
  `,
});
const rain = new THREE.Mesh(new THREE.PlaneGeometry(1.1, 1.0), rainMat);
rain.position.set(0, 0, 0.04);
win.add(rain);
add(win, box(1.18, 0.045, 0.1, M.darkWood, 0.004), 0, -0.6, 0.05);

// wall clock
const clockG = group(room, 0.95, 1.72, -1.69);
add(clockG, new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.02, 32), M.darkWood), 0, 0, 0).rotation.x = Math.PI / 2;
const face = add(clockG, new THREE.Mesh(new THREE.CircleGeometry(0.09, 32), mat({ color: "#efe6d4", roughness: 0.7 })), 0, 0, 0.012);
const hourHand = add(clockG, box(0.008, 0.05, 0.004, M.plastic, 0), 0, 0, 0.02);
const minHand = add(clockG, box(0.006, 0.07, 0.004, M.plastic, 0), 0, 0, 0.026);
hourHand.geometry.translate(0, 0.02, 0);
minHand.geometry.translate(0, 0.03, 0);

// ── desk ────────────────────────────────────────────────────────────────
const desk = group(room, 0.02, 0, 0.16);
add(desk, box(1.72, 0.045, 0.86, M.wood, 0.01), 0, DESK_Y - 0.022, 0);
add(desk, box(1.48, 0.004, 0.5, M.leather, 0), 0.02, DESK_Y + 0.002, 0.06);
// pedestals
add(desk, box(0.32, 0.7, 0.78, M.darkWood, 0.008), -0.64, 0.35, 0);
add(desk, box(0.32, 0.7, 0.78, M.darkWood, 0.008), 0.64, 0.35, 0);
for (const x of [-0.64, 0.64]) {
  for (const y of [0.22, 0.4, 0.56]) add(desk, box(0.26, 0.012, 0.012, M.brass, 0), x, y, 0.4);
}

// ── monitor ─────────────────────────────────────────────────────────────
const monitor = group(room, 0.02, DESK_Y, -0.08);
monitor.rotation.x = -0.06;
const crt = add(monitor, box(0.5, 0.4, 0.42, M.plastic, 0.02), 0, 0.28, 0);
add(monitor, box(0.4, 0.3, 0.02, M.bezel, 0.008), 0, 0.29, 0.21);
const screenCanvas = document.createElement("canvas");
screenCanvas.width = 640;
screenCanvas.height = 480;
const sctx = screenCanvas.getContext("2d");
const screenTex = new THREE.CanvasTexture(screenCanvas);
screenTex.colorSpace = THREE.SRGBColorSpace;
screenTex.anisotropy = 8;
const screenMat = new THREE.MeshBasicMaterial({ map: screenTex });
const screen = add(monitor, new THREE.Mesh(new THREE.PlaneGeometry(0.36, 0.26), screenMat), 0, 0.3, 0.224);
screen.castShadow = false;
add(monitor, new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.04, 0.08, 16), M.plastic), 0, 0.06, 0.02);
add(monitor, box(0.22, 0.02, 0.16, M.plastic, 0.006), 0, 0.012, 0.03);
const ledMat = mat({ color: "#14301c", emissive: "#39ff86", emissiveIntensity: 1.4, roughness: 0.4 });
add(monitor, new THREE.Mesh(new THREE.SphereGeometry(0.008, 12, 12), ledMat), 0.2, 0.12, 0.21);
register(monitor, "monitor");
screen.castShadow = false;

// keyboard + mouse
const keys = group(room, 0.0, DESK_Y, 0.28);
add(keys, box(0.4, 0.018, 0.14, M.plastic, 0.004), 0, 0.01, 0);
const keyTex = canvasTex(256, 96, (g, w, h) => {
  g.fillStyle = "#23272c";
  g.fillRect(0, 0, w, h);
  g.fillStyle = "#3a4048";
  for (let y = 8; y < h - 8; y += 22) {
    for (let x = 8; x < w - 8; x += 22) g.fillRect(x, y, 16, 14);
  }
});
add(keys, new THREE.Mesh(new THREE.PlaneGeometry(0.36, 0.11), mat({ map: keyTex, roughness: 0.6 })), 0, 0.021, 0).rotation.x = -Math.PI / 2;
add(keys, box(0.05, 0.016, 0.08, M.plastic, 0.004), 0.28, 0.01, 0.02);

// lamp
const lamp = group(room, -0.58, DESK_Y, 0.02);
add(lamp, new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.08, 0.015, 24), M.brass), 0, 0.01, 0);
add(lamp, new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.22, 10), M.brass), -0.02, 0.12, 0);
const arm = add(lamp, new THREE.Mesh(new THREE.CylinderGeometry(0.007, 0.007, 0.28, 10), M.brass), 0.08, 0.28, 0);
arm.rotation.z = Math.PI / 2.4;
const shade = add(lamp, new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.11, 0.09, 24, 1, true), M.shade), 0.2, 0.34, 0.02);
const bulbMat = mat({ color: "#fff1d2", emissive: "#ffd7a1", emissiveIntensity: 2.2, roughness: 0.4 });
const bulb = add(lamp, new THREE.Mesh(new THREE.SphereGeometry(0.025, 16, 16), bulbMat), 0.2, 0.31, 0.02);
register(lamp, "lamp");
shade.castShadow = false;
bulb.castShadow = false;

const spot = new THREE.SpotLight("#ffd2a8", 520, 4.2, Math.PI / 2.6, 0.62, 1.4);
spot.position.set(-0.36, 1.12, 0.22);
spot.target.position.set(0.16, DESK_Y, 0.2);
spot.castShadow = true;
spot.shadow.mapSize.set(1024, 1024);
spot.shadow.bias = -0.00035;
spot.shadow.camera.near = 0.15;
spot.shadow.camera.far = 3.2;
scene.add(spot);
scene.add(spot.target);

const hemi = new THREE.HemisphereLight("#8ea6c4", "#1a140f", 0.16);
scene.add(hemi);
const windowLight = new THREE.DirectionalLight("#9eb6d4", 0.42);
windowLight.position.set(-1.6, 2.4, -0.4);
scene.add(windowLight);

const spill = new THREE.PointLight("#8dffb8", 2.2, 1.7, 2);
spill.position.set(0.05, 1.05, 0.25);
scene.add(spill);

await Promise.race([
  Promise.all([
    document.fonts.load('28px "Noto Sans SC"'),
    document.fonts.load('36px "Noto Serif SC"'),
    document.fonts.load('18px "IBM Plex Mono"'),
  ]),
  new Promise((r) => setTimeout(r, 1800)),
]);

// folders
const folders = group(room, 0.46, DESK_Y, -0.06);
const spines = [
  [M.folderA, "BOSS", -0.05],
  [M.folderB, "脉脉", 0],
  [M.folderC, "IN", 0.05],
];
for (const [material, label, x] of spines) {
  const f = group(folders, x, 0.14, 0);
  f.rotation.y = x * 1.4;
  f.rotation.z = x * -0.15;
  add(f, box(0.028, 0.27, 0.2, material, 0.004), 0, 0, 0);
  const tab = canvasTex(256, 64, (g, w, h) => {
    g.fillStyle = "#f3eadc";
    g.fillRect(0, 0, w, h);
    g.fillStyle = "#241c14";
    g.font = '500 28px "Noto Sans SC", sans-serif';
    g.textAlign = "center";
    g.textBaseline = "middle";
    g.fillText(label, w / 2, h / 2 + 2);
  });
  const tabMesh = add(f, new THREE.Mesh(new THREE.PlaneGeometry(0.08, 0.028), mat({ map: tab, roughness: 0.8 })), 0, 0.1, 0.102);
  tabMesh.castShadow = false;
}
register(folders, "folders");

// card tin
const tin = group(room, 0.4, DESK_Y, 0.34);
add(tin, box(0.18, 0.055, 0.11, M.metal, 0.004), 0, 0.03, 0);
for (let i = 0; i < 5; i++) {
  const card = add(tin, box(0.15, 0.004, 0.09, i % 2 ? M.card : M.paper, 0.001), 0, 0.06 + i * 0.004, 0.004);
  card.rotation.z = (i - 2) * 0.01;
  card.rotation.y = (i - 2) * 0.03;
}
const lidPivot = group(tin, 0, 0.058, -0.055);
const lid = add(lidPivot, box(0.18, 0.012, 0.11, M.metal, 0.003), 0, 0, 0.055);
lidPivot.rotation.x = -0.85;
const tinLabel = canvasTex(256, 80, (g, w, h) => {
  g.fillStyle = "#efe6d4";
  g.fillRect(0, 0, w, h);
  g.strokeStyle = "#8a3b32";
  g.lineWidth = 4;
  g.strokeRect(8, 8, w - 16, h - 16);
  g.fillStyle = "#241c14";
  g.font = '600 36px "Noto Serif SC", serif';
  g.textAlign = "center";
  g.textBaseline = "middle";
  g.fillText("人才", w / 2, h / 2 + 2);
});
add(tin, new THREE.Mesh(new THREE.PlaneGeometry(0.09, 0.032), mat({ map: tinLabel, roughness: 0.7 })), 0, 0.034, 0.057);
register(tin, "tin");

// stamp
const stamp = group(room, 0.28, DESK_Y, 0.4);
add(stamp, box(0.09, 0.018, 0.06, M.ink, 0.003), 0, 0.01, 0);
const handle = group(stamp, 0.01, 0.02, 0);
handle.rotation.z = 0.5;
add(handle, new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.014, 0.045, 12), M.darkWood), 0, 0.03, 0);
add(handle, new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.01, 16), M.rubber), 0, 0.008, 0);
stamp.scale.setScalar(1.25);
register(stamp, "stamp");

// tea
const tea = group(room, -0.22, DESK_Y, 0.38);
add(tea, new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.04, 0.008, 20), M.paper), 0, 0.006, 0);
add(tea, new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.03, 0.055, 20), M.tea), 0, 0.04, 0);
add(tea, new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.034, 0.07, 20, 1, true), M.glass), 0, 0.05, 0);

// phone
const phone = group(room, 0.62, DESK_Y, 0.16);
add(phone, box(0.16, 0.04, 0.2, M.phone, 0.008), 0, 0.025, 0);
const handset = add(phone, box(0.05, 0.028, 0.16, M.plastic, 0.01), 0, 0.06, 0);
handset.rotation.z = 0.04;
const phoneLed = mat({ color: "#14301c", emissive: "#3dff88", emissiveIntensity: 1.1, roughness: 0.4 });
add(phone, new THREE.Mesh(new THREE.SphereGeometry(0.006, 10, 10), phoneLed), 0.05, 0.048, 0.08);
const cordPts = [];
for (let i = 0; i <= 8; i++) {
  const t = i / 8;
  cordPts.push(new THREE.Vector3(-0.04, 0.03 + Math.sin(t * Math.PI) * 0.015, -0.08 - t * 0.08));
}
phone.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(cordPts), 24, 0.0035, 6, false), M.plastic));
register(phone, "phone");

// cabinet, just to give the right side a wall of weight
const cabinet = group(room, 1.02, 0, -0.45);
add(cabinet, box(0.46, 1.15, 0.4, M.darkWood, 0.01), 0, 0.58, 0);
for (let i = 0; i < 4; i++) {
  add(cabinet, box(0.4, 0.22, 0.02, mat({ color: "#3a2c22", roughness: 0.68 }), 0.004), 0, 0.22 + i * 0.26, 0.2);
  add(cabinet, box(0.08, 0.012, 0.02, M.brass, 0.002), 0, 0.22 + i * 0.26, 0.216);
}

// pen
const pen = add(room, new THREE.Mesh(new THREE.CylinderGeometry(0.004, 0.004, 0.14, 8), M.brass), -0.05, DESK_Y + 0.008, 0.46);
pen.rotation.z = Math.PI / 2;
pen.rotation.y = 0.4;

// ── screen ──────────────────────────────────────────────────────────────
let screenLine = 0;
let screenTick = 0;
let elapsed = 0;

function drawScreen(t) {
  const w = screenCanvas.width;
  const h = screenCanvas.height;
  const g = sctx;
  g.fillStyle = "#02110a";
  g.fillRect(0, 0, w, h);
  const glow = g.createRadialGradient(w / 2, h / 2, 30, w / 2, h / 2, 320);
  glow.addColorStop(0, "rgba(80,255,170,0.08)");
  glow.addColorStop(1, "rgba(0,0,0,0)");
  g.fillStyle = glow;
  g.fillRect(0, 0, w, h);

  const active = openId ? byId[openId] : null;
  const cycle = channels[Math.floor(screenLine) % channels.length];
  const shown = active || cycle;
  g.fillStyle = "#c8ffd8";
  g.font = '500 28px "IBM Plex Mono", "Noto Sans SC", monospace';
  g.fillText("深聘    NIGHT DESK", 36, 64);
  g.fillStyle = "#8dffb0";
  g.font = '500 24px "IBM Plex Mono", "Noto Sans SC", monospace';
  g.fillText(`CH ${shown.ch}`, 36, 118);
  g.font = '600 52px "Noto Serif SC", serif';
  g.fillStyle = "#f6fff9";
  wrapText(g, shown.screen, 36, 200, 560, 64);
  g.font = '500 24px "Noto Sans SC", sans-serif';
  g.fillStyle = "rgba(210,255,224,0.92)";
  const sub = active ? active.title : "点开桌上的东西";
  g.fillText(sub, 36, 340);
  if (Math.floor(t * 2) % 2 === 0) {
    g.fillStyle = "#d8ffe8";
    g.fillRect(36, 318, 14, 3);
  }
  g.fillStyle = "rgba(0,0,0,0.14)";
  for (let y = 0; y < h; y += 4) g.fillRect(0, y, w, 1);
  const sweep = ((t * 0.15) % 1) * h;
  g.fillStyle = "rgba(180,255,210,0.05)";
  g.fillRect(0, sweep, w, 18);
  screenTex.needsUpdate = true;
  if (!active) {
    screenTick += 1;
    if (screenTick % 240 === 0) screenLine += 1;
  }
}

function wrapText(g, text, x, y, max, lh) {
  let line = "";
  for (const ch of text) {
    const test = line + ch;
    if (g.measureText(test).width > max) {
      g.fillText(line, x, y);
      line = ch;
      y += lh;
    } else line = test;
  }
  g.fillText(line, x, y);
}

// ── interaction ─────────────────────────────────────────────────────────
const raycaster = new THREE.Raycaster();
const pointer = new THREE.Vector2();
const tip = $("tip");

function setHash(id) {
  const next = id ? `#${id}` : location.pathname + location.search;
  if (id) {
    if (location.hash !== `#${id}`) history.pushState({ id }, "", `#${id}`);
  } else if (location.hash) {
    history.pushState({}, "", location.pathname + location.search);
  }
}

function openCard(id, fromHash = false) {
  const card = byId[id];
  if (!card) return;
  openId = id;
  $("p-ch").textContent = `CH ${card.ch}`;
  $("p-title").textContent = card.title;
  $("p-body").innerHTML = card.paragraphs.map((p) => `<p>${p}</p>`).join("");
  const panel = $("panel");
  panel.hidden = false;
  panel.classList.toggle("stamped", !!card.stamp);
  requestAnimationFrame(() => panel.classList.add("show"));
  for (const a of document.querySelectorAll(".menu a")) {
    if (a.dataset.id === id) a.setAttribute("aria-current", "page");
    else a.removeAttribute("aria-current");
  }
  $("live").textContent = `${card.title}。${card.paragraphs[0]}`;
  spill.color.set(card.spill);
  zoomed = id === "night";
  wantPos.copy(zoomed ? ZOOM.pos : HOME.pos);
  wantTgt.copy(zoomed ? ZOOM.tgt : HOME.tgt);
  if (!fromHash) setHash(id);
  if (audio?.ctx) blip(card.stamp ? 180 : 520);
}

function closeCard(fromHash = false) {
  openId = null;
  zoomed = false;
  const panel = $("panel");
  panel.classList.remove("show", "stamped");
  panel.hidden = true;
  for (const a of document.querySelectorAll(".menu a")) a.removeAttribute("aria-current");
  wantPos.copy(HOME.pos);
  wantTgt.copy(HOME.tgt);
  spill.color.set("#8dffb8");
  if (!fromHash) setHash(null);
}

function setLamp(on) {
  lampOn = on;
  spot.intensity = on ? 520 : 0;
  bulbMat.emissiveIntensity = on ? 2.2 : 0.05;
  M.shade.emissiveIntensity = on ? 0.55 : 0.05;
  $("lamp").setAttribute("aria-pressed", on ? "true" : "false");
  $("lamp").textContent = on ? "台灯 开" : "台灯 关";
  if (audio?.ctx) blip(on ? 660 : 140);
}

function ensureAudio() {
  if (audio) return audio;
  const ctx = new AudioContext();
  const len = ctx.sampleRate * 2;
  const buf = ctx.createBuffer(1, len, ctx.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
  const src = ctx.createBufferSource();
  src.buffer = buf;
  src.loop = true;
  const bp = ctx.createBiquadFilter();
  bp.type = "bandpass";
  bp.frequency.value = 900;
  bp.Q.value = 0.35;
  const rainGain = ctx.createGain();
  rainGain.gain.value = 0;
  src.connect(bp);
  bp.connect(rainGain);
  rainGain.connect(ctx.destination);
  src.start();
  const osc = ctx.createOscillator();
  osc.type = "sine";
  osc.frequency.value = 55;
  const drone = ctx.createGain();
  drone.gain.value = 0;
  osc.connect(drone);
  drone.connect(ctx.destination);
  osc.start();
  audio = { ctx, rainGain, drone };
  return audio;
}

function setSound(on) {
  const a = ensureAudio();
  const t = a.ctx.currentTime;
  a.rainGain.gain.cancelScheduledValues(t);
  a.drone.gain.cancelScheduledValues(t);
  a.rainGain.gain.linearRampToValueAtTime(on ? 0.035 : 0, t + 0.25);
  a.drone.gain.linearRampToValueAtTime(on ? 0.012 : 0, t + 0.4);
  $("sound").setAttribute("aria-pressed", on ? "true" : "false");
  $("sound").textContent = on ? "声音 开" : "声音 关";
}

function blip(freq) {
  if (!audio?.ctx) return;
  const { ctx } = audio;
  const o = ctx.createOscillator();
  const g = ctx.createGain();
  o.frequency.value = freq;
  o.type = "triangle";
  g.gain.value = 0.0001;
  o.connect(g);
  g.connect(ctx.destination);
  const t = ctx.currentTime;
  g.gain.exponentialRampToValueAtTime(0.03, t + 0.02);
  g.gain.exponentialRampToValueAtTime(0.0001, t + 0.12);
  o.start(t);
  o.stop(t + 0.14);
}

function pickAt(ev) {
  const rect = canvas.getBoundingClientRect();
  pointer.x = ((ev.clientX - rect.left) / rect.width) * 2 - 1;
  pointer.y = -((ev.clientY - rect.top) / rect.height) * 2 + 1;
  raycaster.setFromCamera(pointer, camera);
  const hits = raycaster.intersectObjects(pickables, false);
  return hits[0]?.object.userData.pick || null;
}

let down = null;
canvas.addEventListener("pointerdown", (ev) => {
  down = { x: ev.clientX, y: ev.clientY };
});
canvas.addEventListener("pointerup", (ev) => {
  if (!down) return;
  const moved = Math.hypot(ev.clientX - down.x, ev.clientY - down.y);
  down = null;
  if (moved > 6) return;
  const id = pickAt(ev);
  if (id === "lamp") setLamp(!lampOn);
  else if (id && byObject[id]) openCard(byObject[id].id);
});
canvas.addEventListener("pointermove", (ev) => {
  lookTo.x = (ev.clientX / innerWidth) * 2 - 1;
  lookTo.y = (ev.clientY / innerHeight) * 2 - 1;
  const id = pickAt(ev);
  hoverId = id;
  canvas.classList.toggle("hot", !!id);
  if (id && (byObject[id] || id === "lamp")) {
    const label = id === "lamp" ? "台灯" : byObject[id].title;
    tip.hidden = false;
    tip.textContent = label;
    tip.style.left = `${ev.clientX}px`;
    tip.style.top = `${ev.clientY}px`;
  } else tip.hidden = true;
});
canvas.addEventListener("pointerleave", () => {
  tip.hidden = true;
  canvas.classList.remove("hot");
});

document.querySelectorAll(".menu a").forEach((a) => {
  a.addEventListener("click", (ev) => {
    ev.preventDefault();
    openCard(a.dataset.id);
  });
});
$("home").addEventListener("click", () => closeCard());
$("p-close").addEventListener("click", () => closeCard());
$("online").addEventListener("click", () => openCard("online"));
$("lamp").addEventListener("click", () => setLamp(!lampOn));
$("sound").addEventListener("click", () => setSound($("sound").getAttribute("aria-pressed") !== "true"));

addEventListener("keydown", (ev) => {
  if (ev.target.matches("input, textarea")) return;
  const k = ev.key.toLowerCase();
  if (k === "escape") closeCard();
  else if (k === "l") setLamp(!lampOn);
  else if (k === "z") openCard("night");
  else if (k === "m") setSound($("sound").getAttribute("aria-pressed") !== "true");
  else {
    const ch = channels.find((c) => c.key === k);
    if (ch) openCard(ch.id);
    if (k === "5") openCard("online");
  }
});
addEventListener("hashchange", () => {
  const id = location.hash.slice(1);
  if (!id) closeCard(true);
  else if (byId[id] && id !== openId) openCard(id, true);
});
addEventListener("resize", () => {
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight);
});

function tickClock() {
  const now = new Date();
  const h = (now.getHours() % 12) + now.getMinutes() / 60;
  const m = now.getMinutes() + now.getSeconds() / 60;
  hourHand.rotation.z = -(h * Math.PI * 2) / 12;
  minHand.rotation.z = -(m * Math.PI * 2) / 60;
}

function frame() {
  const dt = Math.min(clock.getDelta(), 0.05);
  elapsed += dt;
  const t = elapsed;
  const k = reduceMotion ? 1 : 1 - Math.pow(0.001, dt);
  if (!reduceMotion) {
    look.x += (lookTo.x - look.x) * 0.05;
    look.y += (lookTo.y - look.y) * 0.05;
  }
  camPos.lerp(wantPos, k);
  camTgt.lerp(wantTgt, k);
  const sway = zoomed ? 0.35 : 1;
  camera.position.set(camPos.x + look.x * 0.055 * sway, camPos.y + -look.y * 0.03 * sway, camPos.z);
  camera.lookAt(camTgt.x + look.x * 0.02 * sway, camTgt.y + -look.y * 0.015 * sway, camTgt.z);
  cityMat.uniforms.uTime.value = t;
  rainMat.uniforms.uTime.value = reduceMotion ? 0 : t;
  ledMat.emissiveIntensity = 1.1 + Math.sin(t * 3) * 0.35;
  drawScreen(t);
  tickClock();
  renderer.render(scene, camera);
}

renderer.setAnimationLoop(frame);
$("boot-sub").textContent = "灯亮了";
requestAnimationFrame(() => $("boot").classList.add("hide"));

const start = location.hash.slice(1);
if (byId[start]) openCard(start, true);

await new Promise((r) => setTimeout(r, 400));
