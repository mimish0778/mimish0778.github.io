import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { RectAreaLightUniformsLib } from 'three/examples/jsm/lights/RectAreaLightUniformsLib.js';
import { drawLeftScreen, drawGameLoading, drawStationSign, drawTiles } from './textures.js';

// Layout (meters). The camera looks at the side wall of the car (towards -z).
const DOOR_W = 1.4;
const DOOR_H = 2.02;
const CEIL = 2.8;
const WALL_X = 9;
const SCREEN_W = 0.78;
const SCREEN_H = 0.42;
const SCREEN_Y = 2.33;
const SCREEN_X = 0.41;
const WINDOWS = [
  [-3.5, -1.25],
  [1.25, 3.5],
  [-6.9, -4.6],
  [4.6, 6.9],
];
const WIN_Y0 = 0.95;
const WIN_Y1 = 1.95;
export const PLATFORM_X0 = 56; // far enough that the station ends and approach lights start off screen
const STATION_HALF = 22;

// Camera targets for the screen close-ups.
const FOCUS = {
  left: { pos: new THREE.Vector3(-SCREEN_X, 2.3, 1.0), look: new THREE.Vector3(-SCREEN_X, 2.33, 0), roll: 0, swing: 0.035 },
  right: { pos: new THREE.Vector3(SCREEN_X, 2.3, 1.0), look: new THREE.Vector3(SCREEN_X, 2.33, 0), roll: 0, swing: -0.035 },
};

const tunnelVert = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;

const tunnelFrag = /* glsl */ `
precision highp float;
varying vec2 vUv;
uniform float uTime;
uniform float uOffset;
uniform float uSpeed;
uniform float uCalm;

float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
vec2 hash2(vec2 p) { return vec2(hash(p), hash(p + 17.31)); }
float noise(vec2 p) {
  vec2 i = floor(p); vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x),
             mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x), u.y);
}
float fbm(vec2 p) {
  float v = 0.0; float a = 0.5;
  for (int i = 0; i < 5; i++) { v += a * noise(p); p *= 2.02; a *= 0.5; }
  return v;
}
// one layer of stars; nearer layers (bigger k) drift faster and stretch more with speed
float stars(vec2 p, float k, float density, float size) {
  vec2 q = vec2(p.x + uOffset * k, p.y) * density;
  vec2 cell = floor(q);
  vec2 f = fract(q) - 0.5;
  vec2 r = (hash2(cell) - 0.5) * 0.7;
  vec2 d = f - r;
  d.x /= 1.0 + uSpeed * k * 0.9;
  float on = step(0.55, hash(cell + 3.7));
  float tw = 0.65 + 0.35 * sin(uTime * (0.6 + hash(cell) * 1.6) + hash(cell) * 40.0);
  return on * tw * smoothstep(size, 0.0, length(d)) * (0.4 + 0.6 * hash(cell + 9.1));
}
void main() {
  vec2 p = vec2(vUv.x * 44.0, vUv.y * 9.0);
  // deep navy base, a little lighter toward the middle band
  vec3 col = mix(vec3(0.004, 0.006, 0.022), vec3(0.010, 0.014, 0.060), smoothstep(0.0, 0.6, vUv.y) * smoothstep(1.0, 0.45, vUv.y));
  // slow nebula clouds (far, barely moving)
  vec2 np = vec2(p.x * 0.07 + uOffset * 0.012, p.y * 0.16);
  float n = fbm(np + fbm(np * 1.7 + uTime * 0.01));
  float neb = smoothstep(0.45, 0.85, n);
  col += vec3(0.035, 0.07, 0.48) * neb * 0.55;
  col += vec3(0.20, 0.10, 0.45) * smoothstep(0.7, 0.95, n) * 0.25;
  // dark dust lanes
  col *= 0.75 + 0.25 * smoothstep(0.25, 0.55, fbm(np * 2.3 + 4.0));
  // stars, far to near
  float s = stars(p, 0.15, 3.2, 0.07) * 0.7 + stars(p, 0.45, 1.8, 0.06) + stars(p, 1.0, 1.0, 0.05) * 1.4;
  col += vec3(0.80, 0.86, 1.0) * s;
  // a distant planet low on the horizon (slow parallax)
  vec2 pc = vec2(mod(p.x + uOffset * 0.05, 44.0) - 30.0, p.y + 9.0);
  float r = length(pc);
  float body = smoothstep(11.0, 10.9, r);
  float lit = clamp(dot(normalize(pc), normalize(vec2(-0.6, 0.8))), 0.0, 1.0);
  col = mix(col, vec3(0.02, 0.03, 0.12) + vec3(0.06, 0.12, 0.55) * pow(lit, 1.5), body);
  col += vec3(0.10, 0.20, 0.90) * smoothstep(1.2, 0.0, abs(r - 11.0)) * 0.35 * (0.3 + lit);
  gl_FragColor = vec4(col, 1.0);
}`;

// ---------------------------------------------------------------- light coming in from outside
// Direction of the light entering through the side wall: into the car (+z), downward, a little forward.
const LIGHT_DIR = new THREE.Vector3(0.16, -0.58, 1).normalize();

function canvasTexture(w, h) {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return { canvas, ctx: canvas.getContext('2d'), tex };
}

function rectShape(x0, y0, x1, y1) {
  const s = new THREE.Shape();
  s.moveTo(x0, y0);
  s.lineTo(x1, y0);
  s.lineTo(x1, y1);
  s.lineTo(x0, y1);
  s.lineTo(x0, y0);
  return s;
}
function rectPath(x0, y0, x1, y1) {
  const p = new THREE.Path();
  p.moveTo(x0, y0);
  p.lineTo(x0, y1);
  p.lineTo(x1, y1);
  p.lineTo(x1, y0);
  p.lineTo(x0, y0);
  return p;
}

export class Train {
  constructor(canvas, { lowPower = false, reducedMotion = false } = {}) {
    this.lowPower = lowPower;
    this.reducedMotion = reducedMotion;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: !lowPower, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, lowPower ? 1.25 : 2));
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.15;
    this.renderer.setClearColor(0x020205);

    this.scene = new THREE.Scene();
    this.scene.fog = new THREE.Fog(0x03040a, 7, 18);
    this.camera = new THREE.PerspectiveCamera(52, 1, 0.05, 60);
    this.basePos = new THREE.Vector3(0, 1.38, 3.1);
    this.lookAt = new THREE.Vector3(0, 1.38, 0);
    this.time = 0;
    this.distance = 0;
    this.lean = 0;
    this.leftDirty = true;
    this.leftState = null;
    this.gameLabels = { play: 'CLICK TO PLAY' };
    this.focus = { name: null, amt: 0, anim: null };
    this._rest = new THREE.Vector3();
    this._restLook = new THREE.Vector3();
    this.baseFov = 52;

    this.build();
    this.resize();
  }

  build() {
    const s = this.scene;
    const wallMat = new THREE.MeshStandardMaterial({ color: 0x14162a, roughness: 0.75, metalness: 0.2 });
    const trimMat = new THREE.MeshStandardMaterial({ color: 0x3a3134, roughness: 0.35, metalness: 0.8 });
    const darkMat = new THREE.MeshStandardMaterial({ color: 0x07070c, roughness: 0.9 });
    const accentGlow = new THREE.MeshBasicMaterial({ color: 0x2033ff });
    const glassMat = new THREE.MeshBasicMaterial({ color: 0x101440, transparent: true, opacity: 0.18, depthWrite: false });

    // --- Side wall with door and window openings
    const shape = rectShape(-WALL_X, 0, WALL_X, CEIL);
    shape.holes.push(rectPath(-DOOR_W / 2, 0.001, DOOR_W / 2, DOOR_H));
    for (const [a, b] of WINDOWS) shape.holes.push(rectPath(a, WIN_Y0, b, WIN_Y1));
    const wallGeo = new THREE.ExtrudeGeometry(shape, { depth: 0.12, bevelEnabled: false });
    wallGeo.translate(0, 0, -0.12);
    const wall = new THREE.Mesh(wallGeo, wallMat);
    s.add(wall);

    // window frames + glass + lower panel line
    for (const [a, b] of WINDOWS) {
      const w = b - a;
      const cx = (a + b) / 2;
      const frameT = 0.035;
      const parts = [
        [w + frameT * 2, frameT, cx, WIN_Y0 - frameT / 2],
        [w + frameT * 2, frameT, cx, WIN_Y1 + frameT / 2],
        [frameT, WIN_Y1 - WIN_Y0, a - frameT / 2, (WIN_Y0 + WIN_Y1) / 2],
        [frameT, WIN_Y1 - WIN_Y0, b + frameT / 2, (WIN_Y0 + WIN_Y1) / 2],
      ];
      for (const [pw, ph, px, py] of parts) {
        const m = new THREE.Mesh(new THREE.BoxGeometry(pw, ph, 0.03), trimMat);
        m.position.set(px, py, 0.01);
        s.add(m);
      }
      const glass = new THREE.Mesh(new THREE.PlaneGeometry(w, WIN_Y1 - WIN_Y0), glassMat);
      glass.position.set(cx, (WIN_Y0 + WIN_Y1) / 2, -0.06);
      s.add(glass);
    }

    // door frame: metal + light strip
    const dfT = 0.05;
    for (const [pw, ph, px, py] of [
      [DOOR_W + dfT * 2, dfT, 0, DOOR_H + dfT / 2],
      [dfT, DOOR_H, -DOOR_W / 2 - dfT / 2, DOOR_H / 2],
      [dfT, DOOR_H, DOOR_W / 2 + dfT / 2, DOOR_H / 2],
    ]) {
      const m = new THREE.Mesh(new THREE.BoxGeometry(pw, ph, 0.05), trimMat);
      m.position.set(px, py, 0.015);
      s.add(m);
    }
    const strip = new THREE.Mesh(new THREE.BoxGeometry(DOOR_W + 0.1, 0.012, 0.01), accentGlow);
    strip.position.set(0, DOOR_H + 0.07, 0.045);
    s.add(strip);
    this.doorStrip = strip;

    // door leaves (each with a window)
    this.leaves = [];
    const leafW = DOOR_W / 2;
    const sealMat = new THREE.MeshStandardMaterial({ color: 0x0b0b10, roughness: 0.9, metalness: 0 });
    for (const side of [-1, 1]) {
      const ls = rectShape(-leafW / 2, 0, leafW / 2, DOOR_H);
      ls.holes.push(rectPath(-leafW / 2 + 0.12, 1.02, leafW / 2 - 0.12, 1.86));
      const g = new THREE.ExtrudeGeometry(ls, { depth: 0.04, bevelEnabled: false });
      const leaf = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color: 0x2a2d48, roughness: 0.5, metalness: 0.55 }));
      const glass = new THREE.Mesh(new THREE.PlaneGeometry(leafW - 0.24, 0.84), glassMat);
      glass.position.set(0, 1.44, 0.02);
      leaf.add(glass);
      // rubber seal along the meeting edge, running the full height of the leaf
      const seal = new THREE.Mesh(new RoundedBoxGeometry(0.022, DOOR_H, 0.05, 2, 0.008), sealMat);
      seal.position.set((-side * leafW) / 2 + side * 0.004, DOOR_H / 2, 0.025);
      leaf.add(seal);
      leaf.position.set((side * leafW) / 2, 0, -0.085);
      leaf.userData.side = side;
      s.add(leaf);
      this.leaves.push(leaf);
    }
    // floor threshold
    const sill = new THREE.Mesh(new THREE.BoxGeometry(DOOR_W + 0.1, 0.02, 0.24), trimMat);
    sill.position.set(0, 0.01, -0.02);
    s.add(sill);

    // --- Screens above the door
    const left = canvasTexture(640, 344);
    const right = canvasTexture(640, 344);
    this.leftTex = left;
    this.rightTex = right;
    // housing: a rounded, bevelled frame with the panel recessed into it,
    // a back case, a status LED, and a bracket up to the ceiling
    const rr = (shape, x, y, w, h, r) => {
      shape.moveTo(x + r, y);
      shape.lineTo(x + w - r, y);
      shape.quadraticCurveTo(x + w, y, x + w, y + r);
      shape.lineTo(x + w, y + h - r);
      shape.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
      shape.lineTo(x + r, y + h);
      shape.quadraticCurveTo(x, y + h, x, y + h - r);
      shape.lineTo(x, y + r);
      shape.quadraticCurveTo(x, y, x + r, y);
      return shape;
    };
    const FW = SCREEN_W + 0.09;
    const FH = SCREEN_H + 0.1;
    const frameShape = rr(new THREE.Shape(), -FW / 2, -FH / 2, FW, FH, 0.03);
    frameShape.holes.push(rr(new THREE.Path(), -SCREEN_W / 2, -SCREEN_H / 2, SCREEN_W, SCREEN_H, 0.006));
    const frameGeo = new THREE.ExtrudeGeometry(frameShape, {
      depth: 0.03, bevelEnabled: true, bevelThickness: 0.008, bevelSize: 0.008, bevelSegments: 3, curveSegments: 6,
    });
    const frameMat = new THREE.MeshStandardMaterial({ color: 0x15161c, roughness: 0.35, metalness: 0.7 });
    const caseMat = new THREE.MeshStandardMaterial({ color: 0x0b0b10, roughness: 0.6, metalness: 0.4 });
    const ledMat = new THREE.MeshBasicMaterial({ color: 0x3c4cff });
    const mkScreen = (x, tex) => {
      const frame = new THREE.Mesh(frameGeo, frameMat);
      frame.position.set(x, SCREEN_Y, 0.04);
      s.add(frame);
      const back = new THREE.Mesh(new THREE.BoxGeometry(FW - 0.02, FH - 0.02, 0.07), caseMat);
      back.position.set(x, SCREEN_Y, 0.01);
      s.add(back);
      // thin chin under the panel with a status LED
      const led = new THREE.Mesh(new THREE.CircleGeometry(0.006, 12), ledMat);
      led.position.set(x + FW / 2 - 0.04, SCREEN_Y - FH / 2 + 0.022, 0.0785);
      s.add(led);
      // bracket to the ceiling
      for (const dx of [-0.22, 0.22]) {
        const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, CEIL - SCREEN_Y - FH / 2 + 0.02, 10), trimMat);
        rod.position.set(x + dx, (CEIL + SCREEN_Y + FH / 2) / 2, 0.02);
        s.add(rod);
      }
      const scr = new THREE.Mesh(new THREE.PlaneGeometry(SCREEN_W, SCREEN_H), new THREE.MeshBasicMaterial({ map: tex.tex, toneMapped: false }));
      scr.position.set(x, SCREEN_Y, 0.058);
      s.add(scr);
    };
    mkScreen(-SCREEN_X, left);
    mkScreen(SCREEN_X, right);

    // --- Floor / ceiling
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(WALL_X * 2, 6), new THREE.MeshStandardMaterial({ color: 0x0a0b14, roughness: 0.6, metalness: 0.1 }));
    floor.rotation.x = -Math.PI / 2;
    floor.position.set(0, 0, 3);
    s.add(floor);
    // floor center line
    const fl = new THREE.Mesh(new THREE.PlaneGeometry(WALL_X * 2, 0.04), new THREE.MeshBasicMaterial({ color: 0x080c3a }));
    fl.rotation.x = -Math.PI / 2;
    fl.position.set(0, 0.002, 1.2);
    s.add(fl);
    const ceil = new THREE.Mesh(new THREE.PlaneGeometry(WALL_X * 2, 6), new THREE.MeshStandardMaterial({ color: 0x080912, roughness: 0.9 }));
    ceil.rotation.x = Math.PI / 2;
    ceil.position.set(0, CEIL, 3);
    s.add(ceil);
    // ceiling light strips
    this.ceilLights = [];
    for (const z of [0.7, 2.4]) {
      const m = new THREE.Mesh(new THREE.BoxGeometry(WALL_X * 2, 0.02, 0.14), new THREE.MeshBasicMaterial({ color: 0x2a2e5a }));
      m.position.set(0, CEIL - 0.02, z);
      s.add(m);
      this.ceilLights.push(m);
    }
    // overhead luggage rack
    // keep the rack away from the door area
    for (const [a, b] of [[-WALL_X, -1.0], [1.0, WALL_X]]) {
      const r = new THREE.Mesh(new THREE.BoxGeometry(b - a, 0.02, 0.3), trimMat);
      r.position.set((a + b) / 2, 2.08, 0.17);
      s.add(r);
    }

    // --- Seats: individual rounded cushions on a shared base, with glass partitions at the door end
    const seatMat = new THREE.MeshStandardMaterial({ color: 0x0c1458, roughness: 0.82 });
    const seatEdge = new THREE.MeshStandardMaterial({ color: 0x08093a, roughness: 0.9 });
    const cushionGeo = new RoundedBoxGeometry(0.44, 0.11, 0.5, 3, 0.04);
    const backGeo = new RoundedBoxGeometry(0.44, 0.44, 0.1, 3, 0.04);
    const partGlass = new THREE.MeshStandardMaterial({ color: 0x4050a0, roughness: 0.1, metalness: 0.2, transparent: true, opacity: 0.18, depthWrite: false });
    for (const [a, b] of [[-7.2, -1.0], [1.0, 7.2]]) {
      const n = Math.floor((b - a) / 0.46);
      const w = n * 0.46;
      const x0 = (a + b) / 2 - w / 2 + 0.23;
      for (let i = 0; i < n; i++) {
        const c = new THREE.Mesh(cushionGeo, seatMat);
        c.position.set(x0 + i * 0.46, 0.45, 0.28);
        s.add(c);
        const bk = new THREE.Mesh(backGeo, seatMat);
        bk.position.set(x0 + i * 0.46, 0.76, 0.06);
        bk.rotation.x = -0.08;
        s.add(bk);
      }
      // base: kick panel with heater grille slots
      const base = new THREE.Mesh(new THREE.BoxGeometry(b - a, 0.38, 0.42), darkMat);
      base.position.set((a + b) / 2, 0.19, 0.24);
      s.add(base);
      for (let x = a + 0.3; x < b - 0.3; x += 0.12) {
        const slot = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.16, 0.005), seatEdge);
        slot.position.set(x, 0.2, 0.452);
        s.add(slot);
      }
      // end partition: metal frame + frosted glass + curved grab pole
      const ex = a < 0 ? b + 0.02 : a - 0.02;
      const frame = new THREE.Mesh(new RoundedBoxGeometry(0.04, 1.05, 0.62, 2, 0.015), trimMat);
      frame.position.set(ex, 0.95, 0.3);
      s.add(frame);
      const gl = new THREE.Mesh(new THREE.PlaneGeometry(0.56, 0.6), partGlass);
      gl.rotation.y = Math.PI / 2;
      gl.position.set(ex, 1.0, 0.3);
      s.add(gl);
      const curve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(ex, 0.0, 0.62),
        new THREE.Vector3(ex, 1.4, 0.62),
        new THREE.Vector3(ex, 1.9, 0.45),
        new THREE.Vector3(ex, 2.1, 0.12),
      ]);
      const pole = new THREE.Mesh(new THREE.TubeGeometry(curve, 24, 0.018, 10), trimMat);
      s.add(pole);
    }

    // --- Ceiling: air duct, light covers, and advert frames above the windows
    const duct = new THREE.Mesh(new RoundedBoxGeometry(WALL_X * 2, 0.08, 0.7, 2, 0.03), new THREE.MeshStandardMaterial({ color: 0x10121e, roughness: 0.7 }));
    duct.position.set(0, CEIL - 0.06, 1.55);
    s.add(duct);
    for (let x = -WALL_X + 0.4; x < WALL_X; x += 0.8) {
      const vent = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.004, 0.12), darkMat);
      vent.position.set(x, CEIL - 0.102, 1.55);
      s.add(vent);
    }
    const adMat = new THREE.MeshStandardMaterial({ color: 0x0a0d2a, roughness: 0.5, emissive: 0x050a40, emissiveIntensity: 0.6 });
    for (const [a, b] of WINDOWS) {
      for (let x = a + 0.05; x + 0.5 <= b; x += 0.56) {
        const fr = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.24, 0.015), trimMat);
        fr.position.set(x + 0.25, 2.24, 0.005);
        s.add(fr);
        const ad = new THREE.Mesh(new THREE.PlaneGeometry(0.48, 0.2), adMat);
        ad.position.set(x + 0.25, 2.24, 0.014);
        s.add(ad);
      }
    }
    // wainscot line under the windows
    for (const side of [-1, 1]) {
      const len = WALL_X - DOOR_W / 2 - 0.06;
      const wain = new THREE.Mesh(new THREE.BoxGeometry(len, 0.02, 0.02), trimMat);
      wain.position.set(side * (DOOR_W / 2 + 0.06 + len / 2), 0.88, 0.01);
      s.add(wain);
    }

    // --- Grab bar + hanging straps
    const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.016, WALL_X * 2, 10), trimMat);
    bar.rotation.z = Math.PI / 2;
    bar.position.set(0, 2.42, 1.35);
    s.add(bar);
    this.straps = [];
    const strapMat = new THREE.MeshStandardMaterial({ color: 0x0d0e1a, roughness: 0.7 });
    const ringMat = new THREE.MeshStandardMaterial({ color: 0x0b1470, roughness: 0.65 });
    // rounded-triangle handle: a tube along a soft triangle
    const tri = new THREE.CatmullRomCurve3(
      [0, 1, 2].flatMap((k) => {
        const a0 = Math.PI / 2 + (k * Math.PI * 2) / 3;
        return [-0.32, 0, 0.32].map((d) => new THREE.Vector3(Math.cos(a0 + d) * (d ? 0.05 : 0.062), Math.sin(a0 + d) * (d ? 0.05 : 0.062) - 0.01, 0));
      }),
      true
    );
    const handleGeo = new THREE.TubeGeometry(tri, 48, 0.01, 8, true);
    for (let x = -6; x <= 6.01; x += 0.5) {
      const g = new THREE.Group();
      const band = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.24, 0.008), strapMat);
      band.position.y = -0.12;
      g.add(band);
      const clip = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.03, 12), trimMat);
      clip.rotation.z = Math.PI / 2;
      g.add(clip);
      const buckle = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.03, 0.014), ringMat);
      buckle.position.y = -0.22;
      g.add(buckle);
      const ring = new THREE.Mesh(handleGeo, ringMat);
      ring.position.y = -0.3;
      g.add(ring);
      g.position.set(x, 2.42, 1.35);
      g.userData.phase = Math.random() * Math.PI * 2;
      s.add(g);
      this.straps.push(g);
    }

    // --- End walls (gangway) for depth
    for (const side of [-1, 1]) {
      const end = new THREE.Mesh(new THREE.PlaneGeometry(6, CEIL), wallMat);
      end.position.set(side * WALL_X, CEIL / 2, 3);
      end.rotation.y = -side * Math.PI / 2;
      s.add(end);
    }

    // --- Outside: tunnel backdrop
    this.tunnelUniforms = {
      uTime: { value: 0 },
      uOffset: { value: 0 },
      uSpeed: { value: 1 },
      uCalm: { value: this.reducedMotion ? 0.3 : 1 },
    };
    const tunnel = new THREE.Mesh(
      new THREE.PlaneGeometry(44, 9),
      new THREE.ShaderMaterial({ vertexShader: tunnelVert, fragmentShader: tunnelFrag, uniforms: this.tunnelUniforms, fog: false })
    );
    tunnel.position.set(0, 1.6, -4.4);
    s.add(tunnel);

    // --- Station: a docking module floating in space that slides in when stopping.
    // Closed bulkheads at both ends with light rings and a roof
    // reaching out into space so the station does not just start abruptly.
    this.platform = new THREE.Group();
    const L = STATION_HALF * 2;
    const hullMat = new THREE.MeshStandardMaterial({ color: 0x2a2f48, roughness: 0.45, metalness: 0.55, emissive: 0x060820 });
    const glow = new THREE.MeshBasicMaterial({ color: 0x0f1ed3 });
    const glowSoft = new THREE.MeshBasicMaterial({ color: 0x5866ff });
    const pf = new THREE.Mesh(new THREE.BoxGeometry(L, 0.3, 3.4), new THREE.MeshStandardMaterial({ color: 0x141524, roughness: 0.8 }));
    pf.position.set(0, -0.17, -1.95);
    this.platform.add(pf);
    const edge = new THREE.Mesh(new THREE.BoxGeometry(L, 0.012, 0.14), glow);
    edge.position.set(0, -0.015, -0.42);
    this.platform.add(edge);
    const tactile = new THREE.Mesh(new THREE.BoxGeometry(L, 0.006, 0.3), new THREE.MeshStandardMaterial({ color: 0x2c3150, roughness: 0.9 }));
    tactile.position.set(0, -0.016, -0.8);
    this.platform.add(tactile);
    const tiles = canvasTexture(256, 256);
    drawTiles(tiles.ctx, 256, 256);
    tiles.tex.wrapS = tiles.tex.wrapT = THREE.RepeatWrapping;
    tiles.tex.repeat.set(22, 2);
    const pwall = new THREE.Mesh(new THREE.PlaneGeometry(L, 4.2), new THREE.MeshStandardMaterial({ map: tiles.tex, roughness: 0.6 }));
    pwall.position.set(0, 1.8, -3.62);
    this.platform.add(pwall);
    // roof and its light trough
    const roof = new THREE.Mesh(new THREE.BoxGeometry(L, 0.25, 3.4), hullMat);
    roof.position.set(0, 4.0, -2.05);
    this.platform.add(roof);
    // pillars with a glowing band
    // spaced so none stands right behind the door when the train stops (x = 0)
    for (let x = -STATION_HALF + 4; x <= STATION_HALF - 4; x += 4) {
      const pil = new THREE.Mesh(new RoundedBoxGeometry(0.34, 4, 0.34, 2, 0.04), new THREE.MeshStandardMaterial({ color: 0x0d0e1a, roughness: 0.6 }));
      pil.position.set(x, 1.8, -2.4);
      this.platform.add(pil);
      const band = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.08, 0.36), accentGlow);
      band.position.set(x, 1.5, -2.4);
      this.platform.add(band);
    }
    // platform lights under the roof
    for (let x = -STATION_HALF + 1; x <= STATION_HALF - 1; x += 2) {
      const l = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.04, 0.1), new THREE.MeshBasicMaterial({ color: 0x9aa2e0 }));
      l.position.set(x, 3.86, -1.8);
      this.platform.add(l);
    }
    // bulkheads: a thick frame around the whole cross-section, with layered light rings
    for (const side of [-1, 1]) {
      const g = new THREE.Group();
      g.position.x = side * STATION_HALF;
      const slab = new THREE.Mesh(new RoundedBoxGeometry(0.7, 5.0, 3.4, 3, 0.12), hullMat);
      slab.position.set(side * 0.35, 1.8, -2.05);
      g.add(slab);
      // light rings on the outer face
      for (const [inset, mat] of [[0.25, glow], [0.5, glowSoft]]) {
        const w = 3.4 - inset * 2;
        const h = 5.0 - inset * 2;
        for (const [pw, ph, py, pz] of [
          [0.02, 0.04, 1.8 + h / 2, -2.05],
          [0.02, 0.04, 1.8 - h / 2, -2.05],
        ]) {
          const bar = new THREE.Mesh(new THREE.BoxGeometry(pw, ph, w), mat);
          bar.position.set(side * 0.71, py, pz);
          g.add(bar);
        }
        for (const pz of [-2.05 + w / 2, -2.05 - w / 2]) {
          const bar = new THREE.Mesh(new THREE.BoxGeometry(0.02, h, 0.04), mat);
          bar.position.set(side * 0.71, 1.8, pz);
          g.add(bar);
        }
      }
      // stepped frames that shrink outward, so the module tapers off instead of ending flat
      for (let j = 0; j < 3; j++) {
        const k = 1 - j * 0.2;
        const fw = 3.4 * k;
        const fh = 5.0 * k;
        const fx = side * (0.95 + j * 0.85);
        const cy = 1.8 - (1 - k) * 1.2;
        const cz = -2.05 - (1 - k) * 0.4;
        for (const [bw, bh, by, bz] of [
          [0.14, fh, cy, cz + fw / 2],
          [0.14, fh, cy, cz - fw / 2],
        ]) {
          const m = new THREE.Mesh(new THREE.BoxGeometry(0.14, bh, 0.14), hullMat);
          m.position.set(fx, by, bz);
          g.add(m);
        }
        for (const by of [cy + fh / 2, cy - fh / 2]) {
          const m = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.14, fw), hullMat);
          m.position.set(fx, by, cz);
          g.add(m);
        }
        // glowing inner edge on the frame nearest the track
        const e = new THREE.Mesh(new THREE.BoxGeometry(0.03, fh - 0.2, 0.03), j === 0 ? glowSoft : glow);
        e.position.set(fx, cy, cz + fw / 2 - 0.1);
        g.add(e);
      }
      // a column of light on the bulkhead, the first thing seen as the station arrives
      const column = new THREE.Mesh(new THREE.BoxGeometry(0.08, 4.4, 0.08), glowSoft);
      column.position.set(side * 0.74, 1.8, -0.36);
      g.add(column);
      const endLight = new THREE.PointLight(0x5866ff, 3, 7, 1.6);
      endLight.position.set(side * 1.2, 2.0, -0.6);
      g.add(endLight);
      this.platform.add(g);
    }

    // station name boards
    const signCanvas = canvasTexture(1024, 256);
    this.signTex = signCanvas;
    for (const x of [0, -9, 9, -17, 17]) {
      const board = new THREE.Mesh(new THREE.PlaneGeometry(x === 0 ? 2.6 : 2.0, x === 0 ? 0.65 : 0.5), new THREE.MeshBasicMaterial({ map: signCanvas.tex, toneMapped: false }));
      board.position.set(x, x === 0 ? 1.55 : 1.7, -3.58);
      this.platform.add(board);
    }
    this.platformLight = new THREE.PointLight(0xeceeff, 0, 9, 1.6);
    this.platformLight.position.set(0, 2.6, -1.6);
    this.platform.add(this.platformLight);
    this.platform.position.x = PLATFORM_X0;
    s.add(this.platform);

    // --- Particles: space dust drifting past outside, and a few motes inside
    const count = this.lowPower ? 120 : 360;
    const pos = new Float32Array(count * 3);
    this.particleData = [];
    for (let i = 0; i < count; i++) {
      const inside = i % 7 === 0;
      const x = (Math.random() - 0.5) * 20;
      const y = Math.random() * 2.6 + 0.1;
      const z = inside ? Math.random() * 2.2 + 0.4 : -0.4 - Math.random() * 3.6;
      pos.set([x, y, z], i * 3);
      this.particleData.push({ inside, speed: 0.6 + Math.random() * 0.8, wob: Math.random() * 6 });
    }
    const pg = new THREE.BufferGeometry();
    pg.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const spr = canvasTexture(64, 64);
    const grad = spr.ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
    grad.addColorStop(0, 'rgba(225, 230, 255,1)');
    grad.addColorStop(0.3, 'rgba(120, 135, 255,0.35)');
    grad.addColorStop(1, 'rgba(15, 30, 211,0)');
    spr.ctx.fillStyle = grad;
    spr.ctx.fillRect(0, 0, 64, 64);
    this.particles = new THREE.Points(
      pg,
      new THREE.PointsMaterial({ size: 0.07, map: spr.tex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0.6 })
    );
    s.add(this.particles);

    // --- Lights
    s.add(new THREE.AmbientLight(0x1a1d3a, 1.2));
    s.add(new THREE.HemisphereLight(0x20234a, 0x040510, 0.9));
    const top = new THREE.PointLight(0x919aff, 3.2, 10, 1.4);
    top.position.set(0, 2.6, 1.8);
    s.add(top);
    // light from outside: faint starlight in space, bright platform light at a station
    this.sun = new THREE.DirectionalLight(0xaab8ff, 0.25);
    this.sun.position.copy(LIGHT_DIR).multiplyScalar(-10);
    this.sun.target.position.set(0, 0, 0);
    s.add(this.sun, this.sun.target);
    // each opening glows softly into the car: a wide, dim area light the size of the opening,
    // so the seats, floor and ceiling near a window are a little brighter than elsewhere
    RectAreaLightUniformsLib.init();
    const opening = (x0, x1, y0, y1) => {
      const l = new THREE.RectAreaLight(0xaab8ff, 0, x1 - x0, y1 - y0);
      l.position.set((x0 + x1) / 2, (y0 + y1) / 2, -0.02);
      l.lookAt((x0 + x1) / 2 + 0.3, (y0 + y1) / 2 - 1.2, 3);
      s.add(l);
      return l;
    };
    this.windowGlow = WINDOWS.map(([a, b]) => opening(a, b, WIN_Y0, WIN_Y1));
    const lw = DOOR_W / 2;
    this.doorGlassGlow = [-1, 1].map((side) => opening((side * lw) / 2 - lw / 2 + 0.12, (side * lw) / 2 + lw / 2 - 0.12, 1.02, 1.86));
    this.doorwayGlow = opening(-DOOR_W / 2, DOOR_W / 2, 0.02, DOOR_H);
    // light spilling onto the doorway area when the door opens at a station
    const doorLight = new THREE.PointLight(0xe8ecff, 0, 5, 1.5);
    doorLight.position.set(0, 1.5, -0.4);
    s.add(doorLight);
    this.doorLight = doorLight;
    this._spaceCol = new THREE.Color(0xaab8ff);
    this._stationCol = new THREE.Color(0xc4ccff);
    this._lightCol = new THREE.Color();
  }

  /** Glide the camera to the 'left' / 'right' screen, or back with null. */
  focusTo(name, dur = 0.6) {
    if (name) this.focus.name = name;
    this.focus.anim = { from: this.focus.amt, to: name ? 1 : 0, t: 0, dur: this.reducedMotion ? 0.25 : dur };
  }

  setStationSign(st, nextSt) {
    drawStationSign(this.signTex.ctx, 1024, 256, st, nextSt);
    this.signTex.tex.needsUpdate = true;
  }

  setLeftScreen(state) {
    const prev = this.leftState;
    const changed = prev && (prev.index !== state.index || prev.mode !== state.mode);
    if (changed && !this.reducedMotion) {
      // keep a snapshot of the old screen and play a wipe to the new one
      if (!this._leftOld) {
        this._leftOld = document.createElement('canvas');
        this._leftOld.width = 640;
        this._leftOld.height = 344;
        this._leftNew = document.createElement('canvas');
        this._leftNew.width = 640;
        this._leftNew.height = 344;
      }
      this._leftOld.getContext('2d').drawImage(this.leftTex.ctx.canvas, 0, 0);
      this.leftTrans = { t: 0, dur: 0.75 };
    }
    this.leftState = state;
    this.leftDirty = true;
  }

  /** Old screen slides out under red and black bars, then the new one slides in. */
  drawLeftTransition(dt, blink) {
    const tr = this.leftTrans;
    tr.t += dt;
    const p = Math.min(tr.t / tr.dur, 1);
    const W = 640;
    const H = 344;
    const nctx = this._leftNew.getContext('2d');
    drawLeftScreen(nctx, W, H, { ...this.leftState, blink });
    const ctx = this.leftTex.ctx;
    const eio = (x) => (x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2);
    ctx.fillStyle = '#020205';
    ctx.fillRect(0, 0, W, H);
    if (p < 0.5) {
      const k = eio(p / 0.5);
      ctx.drawImage(this._leftOld, -k * W * 0.35, 0);
    } else {
      const k = eio((p - 0.5) / 0.5);
      ctx.drawImage(this._leftNew, (1 - k) * W * 0.35, 0);
    }
    // two slanted bars sweep across (right to left), covering the swap at the midpoint
    const bar = (color, width, delay) => {
      const q = Math.min(Math.max((p - delay) / 0.8, 0), 1);
      const x = W + 140 - eio(q) * (W + width + 280);
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.moveTo(x + 120, 0);
      ctx.lineTo(x + 120 + width, 0);
      ctx.lineTo(x + width, H);
      ctx.lineTo(x, H);
      ctx.closePath();
      ctx.fill();
    };
    bar('#1123ed', W * 0.9, 0);
    bar('#05050a', W * 0.5, 0.08);
    bar('#ffffff', 26, 0.12);
    this.leftTex.tex.needsUpdate = true;
    if (p >= 1) {
      this.leftTrans = null;
      this.leftDirty = true;
    }
  }

  setGameLabels(labels) {
    this.gameLabels = labels;
  }

  resize() {
    const w = window.innerWidth;
    const h = window.innerHeight;
    this.renderer.setSize(w, h, false);
    const aspect = w / h;
    this.camera.aspect = aspect;
    // Keep the door and both screens in view on narrow screens.
    const needHalfW = 1.25;
    const dist = this.basePos.z;
    const fovForWidth = (2 * Math.atan(needHalfW / (dist * aspect)) * 180) / Math.PI;
    this.baseFov = Math.min(Math.max(52, fovForWidth), 92);
    this.camera.fov = this.baseFov;
    this.camera.updateProjectionMatrix();
  }

  /** Returns screen-space rect of a world-space box (for HTML hotspots). */
  projectRect(x0, y0, x1, y1, z = 0.06) {
    const w = window.innerWidth;
    const h = window.innerHeight;
    const pts = [
      [x0, y0],
      [x1, y0],
      [x0, y1],
      [x1, y1],
    ].map(([x, y]) => new THREE.Vector3(x, y, z).project(this.camera));
    const xs = pts.map((p) => ((p.x + 1) / 2) * w);
    const ys = pts.map((p) => ((1 - p.y) / 2) * h);
    return { left: Math.min(...xs), top: Math.min(...ys), right: Math.max(...xs), bottom: Math.max(...ys) };
  }

  /** Screen-space corners [tl, tr, bl, br] of a screen (for the embedded game). */
  screenQuad(side = 'right') {
    const x = side === 'right' ? SCREEN_X : -SCREEN_X;
    const w = window.innerWidth;
    const h = window.innerHeight;
    return [
      [x - SCREEN_W / 2, SCREEN_Y + SCREEN_H / 2],
      [x + SCREEN_W / 2, SCREEN_Y + SCREEN_H / 2],
      [x - SCREEN_W / 2, SCREEN_Y - SCREEN_H / 2],
      [x + SCREEN_W / 2, SCREEN_Y - SCREEN_H / 2],
    ].map(([px, py]) => {
      const v = new THREE.Vector3(px, py, 0.06).project(this.camera);
      return [((v.x + 1) / 2) * w, ((1 - v.y) / 2) * h];
    });
  }

  hotspotRects() {
    return {
      door: this.projectRect(-DOOR_W / 2, 0.05, DOOR_W / 2, DOOR_H),
      left: this.projectRect(-SCREEN_X - SCREEN_W / 2, SCREEN_Y - SCREEN_H / 2, -SCREEN_X + SCREEN_W / 2, SCREEN_Y + SCREEN_H / 2),
      right: this.projectRect(SCREEN_X - SCREEN_W / 2, SCREEN_Y - SCREEN_H / 2, SCREEN_X + SCREEN_W / 2, SCREEN_Y + SCREEN_H / 2),
    };
  }

  /**
   * @param dt seconds
   * @param ride { speed 0..1, accel, platformX, door 0..1, dolly 0..1, highlight {door,left,right} }
   */
  update(dt, ride) {
    this.time += dt;
    const t = this.time;
    const rm = this.reducedMotion;
    const v = ride.speed;
    const travel = v * dt * 22; // meters per second at full speed
    this.distance += travel;

    // tunnel
    const u = this.tunnelUniforms;
    u.uTime.value = t;
    u.uOffset.value = this.distance * 0.12; // space drifts left: the train heads right
    u.uSpeed.value = v;

    // platform
    this.platform.position.x = ride.platformX;
    const near = 1 - Math.min(Math.abs(ride.platformX) / 30, 1);
    this.platformLight.intensity = near * 4;

    // door leaves slide into the wall pockets
    const open = ride.door;
    for (const leaf of this.leaves) {
      const side = leaf.userData.side;
      leaf.position.x = (side * DOOR_W) / 4 + side * open * (DOOR_W / 2 - 0.02);
    }
    // stays blue; only brightens a little while hovered
    this.doorStrip.material.color.setHex(ride.highlight.door && open < 0.01 ? 0x4a5cff : 0x2033ff);

    // light from outside, felt rather than seen. In space: a faint, cool glow around each window
    // that breathes slowly. Nearing a station: the glow grows and whitens, wavering as pillars
    // pass the windows, and the doorway lights up when the door opens.
    const pillars = 0.78 + 0.22 * Math.cos((ride.platformX / 4) * Math.PI * 2);
    const station = near * near * (Math.abs(ride.platformX) < 0.01 ? 1 : pillars);
    const space = 1.5 + (rm ? 0 : Math.sin(t * 0.21) * 0.25);
    const col = this._lightCol.copy(this._spaceCol).lerp(this._stationCol, station);
    const glow = space + station * 1.6;
    for (const l of this.windowGlow) {
      l.color.copy(col);
      l.intensity = glow;
    }
    for (const l of this.doorGlassGlow) {
      l.color.copy(col);
      l.intensity = glow * (1 - open);
    }
    this.doorwayGlow.color.copy(col);
    this.doorwayGlow.intensity = glow * open;
    this.sun.color.copy(col);
    this.sun.intensity = 0.25 + station * 0.35;
    this.doorLight.intensity = near * open * 2.5;

    // straps swing with acceleration + gentle sway
    // forward is +x: braking swings things to the right
    this.lean += ((-ride.accel * 0.35) - this.lean) * Math.min(1, dt * 3);
    for (const sGroup of this.straps) {
      const sway = rm ? 0 : Math.sin(t * 1.7 + sGroup.userData.phase) * 0.05 * v;
      sGroup.rotation.z = this.lean + sway;
    }

    // particles
    const arr = this.particles.geometry.attributes.position.array;
    for (let i = 0; i < this.particleData.length; i++) {
      const d = this.particleData[i];
      const ix = i * 3;
      if (d.inside) {
        arr[ix] -= dt * 0.05 * d.speed;
        arr[ix + 1] += Math.sin(t * 0.6 + d.wob) * dt * 0.02;
      } else {
        arr[ix] -= dt * (0.15 + v * 5) * d.speed;
        arr[ix + 1] += Math.sin(t + d.wob) * dt * 0.05;
      }
      if (arr[ix] < -10) arr[ix] += 20;
    }
    this.particles.geometry.attributes.position.needsUpdate = true;

    // camera: drifts slowly as if floating, leans a little with braking, glides towards the door
    const cam = this.camera;
    const dolly = ride.dolly;
    const drift = rm ? 0 : 1;
    const fx = (Math.sin(t * 0.23) * 0.018 + Math.sin(t * 0.41 + 1.3) * 0.008) * drift;
    const fy = (Math.sin(t * 0.31 + 0.7) * 0.012 + Math.sin(t * 0.17) * 0.006) * drift;
    const leanX = this.lean * (rm ? 0.2 : 0.6);
    const rest = this._rest.set(
      this.basePos.x + fx + leanX * 0.4,
      this.basePos.y + fy - dolly * 0.08,
      this.basePos.z - dolly * 0.8
    );
    const restLook = this._restLook.set(leanX * 0.2 + fx * 0.3, 1.38 - dolly * 0.12 + fy * 0.3, 0);

    // glide towards a screen along a shallow arc, with a slight bank on the way
    const f = this.focus;
    let arc = 0;
    if (f.anim) {
      f.anim.t += dt;
      const p = Math.min(f.anim.t / f.anim.dur, 1);
      const e = 0.5 - Math.cos(p * Math.PI) / 2; // ease in-out sine
      f.amt = f.anim.from + (f.anim.to - f.anim.from) * e;
      arc = Math.sin(p * Math.PI) * (rm ? 0 : 1);
      if (p >= 1) f.anim = null;
    }
    const tgt = FOCUS[f.name] || FOCUS.left;
    // close enough that the screen fills most of the view, on any aspect ratio
    {
      const tanH = Math.tan(((this.baseFov - 3) * Math.PI) / 360);
      const dW = SCREEN_W / 2 / 0.9 / (tanH * cam.aspect);
      const dH = SCREEN_H / 2 / 0.8 / tanH;
      tgt.pos.z = 0.06 + Math.max(dW, dH, 0.45);
    }
    const a = f.amt;
    const settle = 1 - a; // the floating drift fades out while looking at a screen
    cam.position.lerpVectors(rest, tgt.pos, a);
    cam.position.y += arc * 0.06;
    this.lookAt.lerpVectors(restLook, tgt.look, a);
    cam.lookAt(this.lookAt);
    cam.rotation.z += (Math.sin(t * 0.19) * 0.004 * drift - leanX * 0.015) * settle + tgt.swing * arc;
    const fov = this.baseFov - a * 3;
    if (Math.abs(cam.fov - fov) > 0.01) {
      cam.fov = fov;
      cam.updateProjectionMatrix();
    }

    // screens
    if (this.leftTrans) {
      this.drawLeftTransition(dt, Math.floor(t * 1.6) % 2 === 0);
    } else if (this.leftState) {
      const blink = Math.floor(t * 1.6) % 2 === 0;
      if (this.leftDirty || blink !== this._blink) {
        drawLeftScreen(this.leftTex.ctx, 640, 344, { ...this.leftState, blink });
        this.leftTex.tex.needsUpdate = true;
        this.leftDirty = false;
        this._blink = blink;
      }
    }
    // until the game itself is on the screen, show a quiet loading panel
    this._loadAcc = (this._loadAcc || 0) + dt;
    if (this._loadAcc > 1 / 20 && !this.gameLive) {
      drawGameLoading(this.rightTex.ctx, 640, 344, t, this.gameLabels?.loading || 'LOADING');
      this.rightTex.tex.needsUpdate = true;
      this._loadAcc = 0;
    }

    // a full-screen page covers the scene: keep the ride moving but skip drawing it
    if (!this.covered) this.renderer.render(this.scene, cam);
    return travel;
  }
}
