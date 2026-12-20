// Melvi the Livyatan: loads the Tripo model, rigs it (or uses Tripo's own
// skeleton), and drives swimming, jaw, eyelids, eye glow and behaviours.
// All anatomy numbers are in the model's own units (length 1.0, head at +Z).
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';

const ss = THREE.MathUtils.smoothstep;
const lerp = THREE.MathUtils.lerp;
const clamp = THREE.MathUtils.clamp;
const ease = (p) => p < 0.5 ? 2 * p * p : 1 - Math.pow(-2 * p + 2, 2) / 2;
const bell = (p) => Math.sin(Math.PI * clamp(p, 0, 1));

// Where things are on the Livyatan model (measured from livyatan-realistic.glb).
export const ANATOMY = {
  centerY: 0.13,
  eye: { pos: [0.0978, 0.155, 0.288], normal: [0.97, 0.0, 0.12], size: [0.0105, 0.0075] },
  brow: [0.097, 0.169, 0.289],
  blowhole: [-0.035, 0.255, 0.47],
  hinge: [0, 0.116, 0.285],
  // lower jaw = below this line (z, y) from the mouth corner to the tip
  mouthLine: [[0.30, 0.122], [0.48, 0.100]],
  flipperRoot: [0.1, 0.05, 0.16],
  spineZ: [0.30, 0.15, 0.0, -0.15, -0.28, -0.38, -0.46],
};

export class Whale {
  constructor(scene, hooks = {}) {
    this.scene = scene;
    this.hooks = hooks;             // { sfx(name), bubble(pos, size, speed), z() }
    this.root = new THREE.Group();  // world position: drifting, breaching
    this.orient = new THREE.Group(); // which way it faces + overall scale
    this.body = new THREE.Group();  // pitch / roll / look in the whale's own axes
    this.body.rotation.order = 'YXZ';
    this.root.add(this.orient); this.orient.add(this.body);
    scene.add(this.root);
    this.ready = false;
    this.size = 1;
    this.facing = Math.PI / 2 - 0.35;   // head to the right, turned a little to the camera
    this.t = 0;
    this.state = {
      jaw: 0, lids: 0, glow: 0.4, brow: 0, look: 0, roll: 0, pitch: 0, x: 0, y: 0, z: 0,
      beat: 0.7, beatAmp: 1, bend: 0, flip: 0,
    };
    this.act = null;      // current behaviour or reaction {name, t0, dur, ...}
    this.nextIdle = 8 + Math.random() * 8;
    this.nextBlow = 25 + Math.random() * 30;
    this.blink = 3;
    this.particles = [];
    this.rings = [];
    this.squid = null;
    this.sleepAmt = 0;
  }

  // ---------------- loading & rigging ----------------
  load(url) {
    const loader = new GLTFLoader(); loader.setMeshoptDecoder(MeshoptDecoder);
    return new Promise((resolve, reject) => loader.load(url, (gltf) => {
      let mesh = null;
      gltf.scene.traverse(o => { if (o.isMesh && !mesh) mesh = o; });
      if (!mesh) return reject(new Error('no mesh in model'));
      if (mesh.geometry.attributes.tangent) mesh.geometry.deleteAttribute('tangent');
      mesh.frustumCulled = false;
      if (mesh.material) { mesh.material.side = THREE.FrontSide; }
      this.material = mesh.material;
      gltf.scene.updateMatrixWorld(true);

      if (mesh.isSkinnedMesh) this.useTripoRig(gltf.scene, mesh);
      else this.buildRig(mesh);

      this.buildFace();
      this.addBrowMorphs();
      this.ready = true;
      resolve(this);
    }, undefined, reject));
  }

  // Our own skeleton: a spine along the body, a hinged jaw and two flippers.
  buildRig(src) {
    const A = ANATOMY;
    const geo = src.geometry.clone();
    geo.applyMatrix4(src.matrixWorld);       // bake any node transform
    const pos = geo.attributes.position;
    const yc = (z) => z > 0 ? A.centerY : lerp(0.085, A.centerY, (z + 0.5) / 0.5);

    // bones (positions are absolute model coords; converted to parent-local below)
    const spine = A.spineZ.map((z, i) => { const b = new THREE.Bone(); b.name = `spine${i}`; b.userData.abs = new THREE.Vector3(0, yc(z), z); return b; });
    const jaw = new THREE.Bone(); jaw.name = 'jaw'; jaw.userData.abs = new THREE.Vector3(...A.hinge);
    const finR = new THREE.Bone(); finR.name = 'finR'; finR.userData.abs = new THREE.Vector3(...A.flipperRoot);
    const finL = new THREE.Bone(); finL.name = 'finL'; finL.userData.abs = new THREE.Vector3(-A.flipperRoot[0], A.flipperRoot[1], A.flipperRoot[2]);
    for (let i = 1; i < spine.length; i++) spine[i - 1].add(spine[i]);
    spine[0].add(jaw); spine[1].add(finR); spine[1].add(finL);
    const all = [...spine, jaw, finR, finL];
    const setLocal = (b) => { const p = b.parent && b.parent.isBone ? b.parent.userData.abs : new THREE.Vector3(); b.position.copy(b.userData.abs).sub(p); b.children.forEach(setLocal); };
    setLocal(spine[0]);

    const n = pos.count;
    const si = new Uint16Array(n * 4), sw = new Float32Array(n * 4);
    const zs = A.spineZ;
    const iJaw = spine.length, iFinR = iJaw + 1, iFinL = iJaw + 2;
    for (let v = 0; v < n; v++) {
      const x = pos.getX(v), y = pos.getY(v), z = pos.getZ(v);
      // spine: blend the two nearest bones along the body
      let a = 0, b = 0, t = 0;
      if (z >= zs[0]) { a = b = 0; t = 0; }
      else if (z <= zs[zs.length - 1]) { a = b = zs.length - 1; }
      else for (let i = 0; i < zs.length - 1; i++) if (z <= zs[i] && z >= zs[i + 1]) { a = i; b = i + 1; t = (zs[i] - z) / (zs[i] - zs[i + 1]); break; }
      let wa = 1 - t, wb = t;
      // jaw
      const [[z0, y0], [z1, y1]] = A.mouthLine;
      const split = y0 + (z - z0) * (y1 - y0) / (z1 - z0);
      const wj = ss(z, 0.255, 0.315) * (1 - ss(y, split - 0.005, split + 0.005));
      // flippers
      const ax = Math.abs(x);
      const wf = ss(ax, 0.096, 0.125) * ss(z, 0.06, 0.1) * (1 - ss(z, 0.24, 0.27)) * (1 - ss(y, 0.085, 0.1));
      const rest = Math.max(0, 1 - wj - wf);
      si[v * 4] = a; sw[v * 4] = wa * rest;
      si[v * 4 + 1] = b; sw[v * 4 + 1] = wb * rest;
      si[v * 4 + 2] = iJaw; sw[v * 4 + 2] = wj;
      si[v * 4 + 3] = x > 0 ? iFinR : iFinL; sw[v * 4 + 3] = wf;
    }
    geo.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(si, 4));
    geo.setAttribute('skinWeight', new THREE.Float32BufferAttribute(sw, 4));

    const mesh = new THREE.SkinnedMesh(geo, src.material);
    mesh.frustumCulled = false;
    mesh.add(spine[0]);
    mesh.bind(new THREE.Skeleton(all));
    mesh.position.set(0, -A.centerY, 0);
    this.body.add(mesh);
    this.mesh = mesh;
    this.bones = { spine, jaw, finR, finL, head: spine[0] };
    this.bind = all.map(b => b.quaternion.clone());
  }

  // Tripo's Aquatic skeleton: find the spine chain and flippers by position, add a jaw.
  useTripoRig(sceneRoot, mesh) {
    // Bring everything into our body group, keeping the bind pose.
    const holder = new THREE.Group();
    holder.add(sceneRoot);
    holder.position.set(0, -ANATOMY.centerY, 0);
    this.body.add(holder);
    this.mesh = mesh;
    const bones = mesh.skeleton.bones;
    sceneRoot.updateMatrixWorld(true);
    const abs = new Map(bones.map(b => [b, new THREE.Vector3().setFromMatrixPosition(b.matrixWorld)]));
    // spine = bones near the middle (|x| small), sorted head to tail
    const mid = bones.filter(b => Math.abs(abs.get(b).x) < 0.03).sort((a, b) => abs.get(b).z - abs.get(a).z);
    const fins = bones.filter(b => Math.abs(abs.get(b).x) >= 0.06 && abs.get(b).z > 0 && abs.get(b).z < 0.3);
    const finR = fins.filter(b => abs.get(b).x > 0).sort((a, b) => abs.get(a).x - abs.get(b).x)[0] || null;
    const finL = fins.filter(b => abs.get(b).x < 0).sort((a, b) => abs.get(b).x - abs.get(a).x)[0] || null;
    const head = mid.find(b => abs.get(b).z > 0.2) || mid[0];
    // Add a jaw bone under the head bone and move lower-jaw weight onto it.
    const jaw = new THREE.Bone(); jaw.name = 'jaw';
    const hingeWorld = new THREE.Vector3(...ANATOMY.hinge).applyMatrix4(mesh.matrixWorld);
    head.add(jaw); head.updateMatrixWorld(true);
    jaw.position.copy(head.worldToLocal(hingeWorld));
    jaw.updateMatrixWorld(true);
    const skel = mesh.skeleton;
    skel.bones.push(jaw);
    skel.boneInverses.push(new THREE.Matrix4().copy(jaw.matrixWorld).invert().multiply(mesh.matrixWorld));
    skel.boneMatrices = new Float32Array(skel.bones.length * 16);
    if (skel.boneTexture) { skel.boneTexture.dispose(); skel.boneTexture = null; }
    const iJaw = skel.bones.length - 1;
    const geo = mesh.geometry, pos = geo.attributes.position, si = geo.attributes.skinIndex, sw = geo.attributes.skinWeight;
    const [[z0, y0], [z1, y1]] = ANATOMY.mouthLine;
    for (let v = 0; v < pos.count; v++) {
      const y = pos.getY(v), z = pos.getZ(v);
      const split = y0 + (z - z0) * (y1 - y0) / (z1 - z0);
      const wj = ss(z, 0.255, 0.315) * (1 - ss(y, split - 0.005, split + 0.005));
      if (wj <= 0.001) continue;
      // replace the smallest influence with the jaw and rescale the rest
      let minK = 0; for (let k = 1; k < 4; k++) if (sw.getComponent(v, k) < sw.getComponent(v, minK)) minK = k;
      let sum = 0; for (let k = 0; k < 4; k++) if (k !== minK) sum += sw.getComponent(v, k);
      for (let k = 0; k < 4; k++) if (k !== minK) sw.setComponent(v, k, sum > 0 ? sw.getComponent(v, k) / sum * (1 - wj) : 0);
      si.setComponent(v, minK, iJaw); sw.setComponent(v, minK, wj);
    }
    si.needsUpdate = sw.needsUpdate = true;
    this.bones = { spine: mid, jaw, finR, finL, head };
    this.bind = skel.bones.map(b => b.quaternion.clone());
    this.tripoRig = true;
  }

  // Eyelids and glowing eyes, attached to the head bone so they follow it.
  buildFace() {
    const A = ANATOMY, head = this.bones.head;
    head.updateMatrixWorld(true); this.mesh.updateMatrixWorld(true);
    const skinColor = this.sampleSkin(new THREE.Vector3(...A.brow)) || new THREE.Color(0x2b2f36);
    const lidMat = new THREE.MeshStandardMaterial({ color: skinColor, roughness: 0.75 });
    const glowTex = (() => {
      const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d');
      const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
      gr.addColorStop(0, 'rgba(220,255,255,1)'); gr.addColorStop(0.25, 'rgba(95,246,255,.9)'); gr.addColorStop(1, 'rgba(95,246,255,0)');
      g.fillStyle = gr; g.fillRect(0, 0, 64, 64); return new THREE.CanvasTexture(c);
    })();
    this.eyes = [1, -1].map(side => {
      const p = new THREE.Vector3(A.eye.pos[0] * side, A.eye.pos[1], A.eye.pos[2]);
      const nrm = new THREE.Vector3(A.eye.normal[0] * side, A.eye.normal[1], A.eye.normal[2]).normalize();
      const g = new THREE.Group();
      // position in head-bone space (mesh space → world → head local)
      const world = p.clone().applyMatrix4(this.mesh.matrixWorld);
      head.add(g); g.position.copy(head.worldToLocal(world));
      // orient: local +Z = outward normal, local +Y = up
      const m = new THREE.Matrix4().lookAt(new THREE.Vector3(), nrm, new THREE.Vector3(0, 1, 0));
      g.quaternion.setFromRotationMatrix(m); g.rotateY(Math.PI);
      // upper lid: a half-dome that slides down over the eye
      const [w, h] = A.eye.size;
      const lidGeo = new THREE.SphereGeometry(1, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2);
      lidGeo.rotateX(Math.PI / 2);        // dome bulges along +Z (outwards)
      lidGeo.scale(w, h, 0.004);
      lidGeo.translate(0, -h * 0.0, 0.0008);
      const lidPivot = new THREE.Group(); lidPivot.position.y = h;   // hinge at the top of the eye
      const lid = new THREE.Mesh(lidGeo, lidMat); lid.position.y = -h;
      lidPivot.add(lid); g.add(lidPivot);
      const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color: 0x5ff6ff, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, depthTest: false }));
      glow.scale.setScalar(w * 3.2); glow.position.z = 0.003; glow.renderOrder = 5;
      g.add(glow);
      return { g, lidPivot, lid, glow, side, nrm };
    });
  }

  // Read the skin colour from the model's texture near a point, so the eyelids match.
  sampleSkin(pt) {
    try {
      const map = this.material && this.material.map; if (!map || !map.image) return null;
      const geo = this.mesh.geometry, pos = geo.attributes.position, uv = geo.attributes.uv;
      let best = -1, bd = 1e9; const v = new THREE.Vector3();
      for (let i = 0; i < pos.count; i++) { v.fromBufferAttribute(pos, i); const d = v.distanceToSquared(pt); if (d < bd) { bd = d; best = i; } }
      const img = map.image, c = document.createElement('canvas'); c.width = 64; c.height = 64;
      const g = c.getContext('2d');
      const u = uv.getX(best), w = map.flipY ? 1 - uv.getY(best) : uv.getY(best);
      const sx = Math.floor(u * img.width) - 8, sy = Math.floor(w * img.height) - 8;
      g.drawImage(img, sx, sy, 16, 16, 0, 0, 16, 16);
      const d = g.getImageData(0, 0, 16, 16).data; let r = 0, gg = 0, b = 0;
      for (let i = 0; i < d.length; i += 4) { r += d[i]; gg += d[i + 1]; b += d[i + 2]; }
      const k = d.length / 4;
      return new THREE.Color().setRGB(r / k / 255, gg / k / 255, b / k / 255, THREE.SRGBColorSpace);
    } catch { return null; }
  }

  // Brow up / brow down as morph targets around both eyes.
  addBrowMorphs() {
    const geo = this.mesh.geometry, pos = geo.attributes.position, n = pos.count;
    const up = new Float32Array(n * 3), down = new Float32Array(n * 3);
    const B = ANATOMY.brow, R = 0.022;
    for (let i = 0; i < n; i++) {
      const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
      const dx = Math.abs(x) - B[0], dy = y - B[1], dz = z - B[2];
      const d = Math.sqrt(dx * dx + dy * dy * 1.4 + dz * dz);
      if (d > R || Math.abs(x) < 0.07) continue;
      const w = Math.pow(1 - d / R, 2);
      up[i * 3 + 1] = 0.007 * w; up[i * 3] = Math.sign(x) * 0.0015 * w;
      down[i * 3 + 1] = -0.006 * w; down[i * 3 + 2] = 0.002 * w; down[i * 3] = Math.sign(x) * 0.002 * w;
    }
    geo.morphAttributes.position = [new THREE.Float32BufferAttribute(up, 3), new THREE.Float32BufferAttribute(down, 3)];
    geo.morphTargetsRelative = true;
    this.mesh.updateMorphTargets();
    this.mesh.morphTargetInfluences[0] = 0; this.mesh.morphTargetInfluences[1] = 0;
  }

  // ---------------- helpers ----------------
  local(v) { return new THREE.Vector3(v[0], v[1] - ANATOMY.centerY, v[2]); }
  headWorld(v = [0, 0.27, 0.42]) {
    // a point on the head, following the head bone
    const head = this.bones.head; head.updateWorldMatrix(true, false);
    const p = new THREE.Vector3(...v).applyMatrix4(this.mesh.matrixWorld);   // bind-pose world
    const inv = new THREE.Vector3(...v).sub(this.bones.head.userData.abs || new THREE.Vector3(0, ANATOMY.centerY, 0.3));
    if (!this.tripoRig) return inv.applyMatrix4(head.matrixWorld);
    return p;
  }
  headPos() { return this.ready ? this.headWorld([0, 0.28, 0.36]) : new THREE.Vector3(); }

  // Stage mode: the overlay covers the whole OBS canvas and Melvi swims around Alcom.
  setStage(layout, layer) { this.stage = { layout, layer }; }
  startOrbit(startMs, durS) {
    this.orbit = { start: startMs, dur: durS, from: null };
  }
  unproject(camera, fx, fy) {
    // screen fraction -> point on the z = 0 plane (where Alcom stands)
    const v = new THREE.Vector3(fx * 2 - 1, -(fy * 2 - 1), 0.5).unproject(camera);
    const dir = v.sub(camera.position).normalize();
    return camera.position.clone().addScaledVector(dir, -camera.position.z / dir.z);
  }
  orbitPos(p) {
    const o = this.orbit, C = this.alcom, rx = this.rx, rz = this.rz;
    const right = this.home.x >= C.x;
    const th0 = right ? 0 : Math.PI, dir = right ? 1 : -1;      // first heads towards the camera
    const circ = (q) => { const th = th0 + dir * q * Math.PI * 2; return new THREE.Vector3(C.x + rx * Math.cos(th), C.y + Math.sin(q * Math.PI * 2) * rz * 0.12, rz * Math.sin(th)); };
    const a = 0.14, b = 0.86;
    if (p < a) return o.from.clone().lerp(circ(0), ease(p / a));
    if (p > b) return circ(1).lerp(this.home, ease((p - b) / (1 - b)));
    return circ((p - a) / (b - a));
  }

  fit(camera, size) {
    const dist = camera.position.z;
    const visH = 2 * dist * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
    const visW = visH * camera.aspect;
    if (this.stage) {
      const L = this.stage.layout;
      const len = L.whaleSize * visW * size;
      this.scale = len; this.orient.scale.setScalar(len);
      this.home = this.unproject(camera, L.homeX, L.homeY); this.home.z = len * 0.5;   // in front of Alcom
      this.alcom = this.unproject(camera, L.alcomX, L.alcomY); this.alcom.z = 0;
      this.rx = L.alcomR * visW; this.rz = Math.max(len * 0.75, this.rx * 0.9);
      this.range = len * 0.25;
      this.visH = visH; this.visW = visW;
      return;
    }
    this.home = null;
    // box mode: make the whale fill most of the overlay width
    const len = Math.min(visW * 0.6, visH * 2.1) * size;
    this.scale = len;
    this.orient.scale.setScalar(this.scale);
    // how far it can drift sideways and still stay inside the box
    this.range = Math.max(0, (visW - len * Math.sin(this.facing) * 1.1) / 2 - 0.15);
    this.visH = visH; this.visW = visW;
  }

  // ---------------- behaviours ----------------
  react(name) {
    const D = { laugh: 2.2, gasp: 1.6, hype: 3.6, chomp: 1.6, roast: 3, smug: 3, love: 3.5, sad: 4, wake: 1.4, yawn: 3.2, blow: 3, slap: 2.4, roll: 4, look: 3, squid: 4.5, sonar: 2.6, glance: 1.2 };
    if (!D[name]) return;
    this.act = { name, t0: this.t, dur: D[name], fired: {} };
    if (name === 'squid') this.spawnSquid();
    if (['squid', 'wake', 'yawn', 'blow'].includes(name)) setTimeout(() => this.hooks.event && this.hooks.event(name), name === 'squid' ? 3200 : 600);
    if (name === 'sonar') this.sonar();
  }

  sonar() {
    for (let i = 0; i < 4; i++) setTimeout(() => {
      const ring = new THREE.Mesh(new THREE.RingGeometry(0.9, 1, 48), new THREE.MeshBasicMaterial({ color: 0x5ff6ff, transparent: true, opacity: 0.6, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
      ring.position.copy(this.headWorld([0, 0.17, 0.5])); ring.scale.setScalar(0.05);
      this.scene.add(ring); this.rings.push({ m: ring, life: 1 });
      this.hooks.sfx && this.hooks.sfx('click');
    }, i * 260);
  }

  spawnSquid() {
    // a little glowing squid drawn on a canvas, swimming towards the whale (mantle first)
    const c = document.createElement('canvas'); c.width = 128; c.height = 64; const g = c.getContext('2d');
    g.fillStyle = '#ff8fae'; g.strokeStyle = '#ff8fae'; g.lineCap = 'round';
    g.beginPath(); g.moveTo(6, 32); g.lineTo(22, 16); g.lineTo(22, 48); g.closePath(); g.fill();           // fins
    g.beginPath(); g.ellipse(46, 32, 30, 12, 0, 0, Math.PI * 2); g.fill();                                // mantle
    for (let i = 0; i < 6; i++) { g.lineWidth = i < 2 ? 4 : 3; g.beginPath(); g.moveTo(72, 26 + i * 2.4); g.quadraticCurveTo(96, 14 + i * 8, 124, 20 + i * 6); g.stroke(); }
    g.fillStyle = '#ffffff'; g.beginPath(); g.arc(66, 28, 4, 0, 7); g.fill();
    g.fillStyle = '#10202c'; g.beginPath(); g.arc(67, 28, 2, 0, 7); g.fill();
    g.fillStyle = '#5ff6ff'; for (const [x, y] of [[36, 26], [46, 36], [54, 27]]) { g.beginPath(); g.arc(x, y, 2.2, 0, 7); g.fill(); }
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(c), transparent: true, depthWrite: false }));
    s.scale.set(1.0, 0.5, 1); s.material.rotation = 0;
    const h = this.headWorld([0, 0.13, 0.5]);
    s.position.set(Math.min(h.x + 1.3, this.visW / 2 - 0.4), h.y + 0.15, h.z + 0.4);
    this.scene.add(s); this.squid = { s, eaten: false };
  }

  blowSpout(n) {
    const from = this.headWorld(ANATOMY.blowhole);
    for (let i = 0; i < n; i++) {
      const p = this.particles.find(p => p.life <= 0) || this.newParticle();
      p.s.position.copy(from);
      // sperm whales blow forward and to the left, in a bushy angled plume
      p.v.set(0.3 + Math.random() * 0.9, 1.4 + Math.random() * 1.8, (Math.random() - 0.5) * 0.9);
      p.life = 1; p.decay = 0.7 + Math.random() * 0.5; p.s.visible = true; p.grow = 0.1 + Math.random() * 0.16;
    }
  }
  newParticle() {
    if (!this.mistTex) {
      const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d');
      const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32); gr.addColorStop(0, 'rgba(235,250,255,.85)'); gr.addColorStop(1, 'rgba(235,250,255,0)');
      g.fillStyle = gr; g.fillRect(0, 0, 64, 64); this.mistTex = new THREE.CanvasTexture(c);
    }
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.mistTex, transparent: true, depthWrite: false }));
    this.scene.add(s); const p = { s, v: new THREE.Vector3(), life: 0, decay: 1, grow: 0.3 }; this.particles.push(p); return p;
  }

  // ---------------- per frame ----------------
  // ctx: { dt, mood: 'idle'|'excited'|'sleepy', talk: 0..1, hidden, camera, size, thinking, glance }
  update(ctx) {
    if (!this.ready) return;
    const dt = ctx.dt;
    // shared clock, so the front and back layers swim exactly in step
    const t = this.t = (Date.now() / 1000) % 100000;
    this.fit(ctx.camera, ctx.size || 1);
    const S = this.state;
    const tgt = { jaw: 0, lids: 0, glow: 0.35, brow: 0, look: 0, roll: 0, pitch: 0, x: 0, y: 0, z: 0, beat: 0.5, beatAmp: 1, bend: 0, flip: 0 };

    // mood
    const sleepy = ctx.mood === 'sleepy';
    this.sleepAmt += ((sleepy ? 1 : 0) - this.sleepAmt) * (1 - Math.exp(-dt * 0.6));
    if (ctx.mood === 'excited') Object.assign(tgt, { beat: 1.2, beatAmp: 1.25, glow: 1.6, brow: 0.6, y: 0.1 });
    // drifting left and right inside the box
    const base = this.home || new THREE.Vector3(0, -0.15, 0);
    tgt.x = base.x + Math.sin(t * 0.09) * this.range * 0.55;
    tgt.y += base.y; tgt.z = base.z;
    tgt.y += Math.sin(t * 0.45) * 0.06;
    tgt.pitch = -Math.sin(t * 0.45 + 0.8) * 0.03;
    tgt.bend = Math.sin(t * 0.13) * 0.06;     // gentle turning

    // vertical sleep: head up, drifting deeper, eyes shut, flukes barely moving
    const sl = ease(this.sleepAmt);
    tgt.pitch = lerp(tgt.pitch, -1.25, sl);
    tgt.z = lerp(tgt.z, this.home ? base.z : -5.5, sl); tgt.x = lerp(tgt.x, base.x, sl);
    tgt.y = lerp(tgt.y, this.home ? base.y + this.scale * 0.18 : base.y - 0.2, sl);
    tgt.lids = lerp(tgt.lids, 1, sl); tgt.beat = lerp(tgt.beat, 0.18, sl); tgt.beatAmp = lerp(tgt.beatAmp, 0.4, sl); tgt.glow = lerp(tgt.glow, 0.05, sl);
    if (sleepy && this.sleepAmt > 0.6 && Math.random() < dt * 0.7) this.hooks.z && this.hooks.z();

    // talking
    tgt.jaw = Math.max(tgt.jaw, ctx.talk * 0.75);
    if (ctx.talk > 0.05) { tgt.glow = Math.max(tgt.glow, 0.7); tgt.look = -0.3; tgt.brow = 0.25; }
    if (ctx.thinking) { tgt.look = -0.35; tgt.brow = 0.4; }
    if (ctx.glance) tgt.look = -0.25;

    // idle variety
    // circling Alcom
    this.inOrbit = false;
    if (this.orbit && this.home) {
      const p = (Date.now() - this.orbit.start) / (this.orbit.dur * 1000);
      if (p >= 0 && p < 1 && !sleepy && !ctx.hidden) {
        if (!this.orbit.from) { this.orbit.from = new THREE.Vector3(S.x, S.y, S.z); this.act = null; setTimeout(() => this.hooks.event && this.hooks.event('orbit'), 3000); }
        const pos = this.orbitPos(p), ahead = this.orbitPos(Math.min(p + 0.006, 1));
        const v = ahead.clone().sub(pos);
        tgt.x = pos.x; tgt.y = pos.y; tgt.z = pos.z;
        if (v.lengthSq() > 1e-8) this.orbitYaw = Math.atan2(v.x, v.z);
        tgt.pitch = clamp(-Math.atan2(v.y, Math.hypot(v.x, v.z)), -0.6, 0.6) * 0.8;   // nose follows the climb
        tgt.beat = 1.25; tgt.beatAmp = 1.25; tgt.glow = Math.max(tgt.glow, 0.7);
        const right = this.home.x >= this.alcom.x;
        tgt.roll = (p > 0.14 && p < 0.86 ? 0.28 : 0.1) * (right ? -1 : 1);   // bank into the turn
        this.inOrbit = true;
      } else if (p >= 1) this.orbit = null;
    }

    if (!this.act && !sleepy && !ctx.hidden && !this.inOrbit) {
      this.nextIdle -= dt; this.nextBlow -= dt;
      if (this.nextBlow <= 0) { this.react('blow'); this.nextBlow = 45 + Math.random() * 45; }
      else if (this.nextIdle <= 0) {
        const pool = ctx.mood === 'excited' ? ['slap', 'roll', 'squid'] : ['yawn', 'roll', 'look', 'squid', 'sonar', 'slap'];
        this.react(pool[Math.floor(Math.random() * pool.length)]);
        this.nextIdle = 14 + Math.random() * 18;
      }
    }

    // current behaviour / reaction
    if (this.act) {
      const a = this.act, p = (t - a.t0) / a.dur, e = bell(p);
      const once = (k, at) => { if (p >= at && !a.fired[k]) { a.fired[k] = true; return true; } return false; };
      switch (a.name) {
        case 'laugh': tgt.jaw = 0.35 + 0.3 * Math.abs(Math.sin(p * 30)); tgt.roll = Math.sin(p * 22) * 0.12 * (1 - p); tgt.lids = 0.55; tgt.brow = 0.5; tgt.y += Math.abs(Math.sin(p * 15)) * 0.12 * (1 - p); if (once('s', 0)) this.hooks.sfx && this.hooks.sfx('laugh'); break;
        case 'gasp': { const k = p < 0.12 ? p / 0.12 : 1 - (p - 0.12) / 0.88; tgt.jaw = 0.95 * k; tgt.x -= 0.6 * k; tgt.pitch -= 0.2 * k; tgt.lids = -0.2; tgt.brow = 1; tgt.glow = 1.8 * k + 0.4; if (once('s', 0)) this.hooks.sfx && this.hooks.sfx('gasp'); break; }
        case 'hype': {   // breach: leap out the top and crash back down
          const up = ss(p, 0, 0.45), down = ss(p, 0.45, 0.95);
          tgt.y += (up - down) * this.visH * 0.95; tgt.pitch = lerp(-0.9, 0.9, ss(p, 0.15, 0.75)) * e; tgt.roll = 0.6 * e;
          tgt.beat = 2.6; tgt.beatAmp = 1.6; tgt.glow = 2.5; tgt.jaw = 0.3 * e; tgt.brow = 0.8;
          if (once('b', 0.05) || once('c', 0.9)) for (let i = 0; i < 14; i++) this.hooks.bubble && this.hooks.bubble(this.headWorld(), 0.16, 1.6);
          if (once('s', 0.88)) this.hooks.sfx && this.hooks.sfx('splash');
          break;
        }
        case 'chomp': {
          const lunge = p < 0.5 ? ss(p, 0, 0.45) : 1 - ss(p, 0.55, 1);
          tgt.z += lunge * 2.2; tgt.look = -0.5 * lunge; tgt.jaw = p < 0.45 ? ss(p, 0.05, 0.4) * 1.3 : 0; tgt.brow = -0.8; tgt.glow = 1.6 * lunge;
          if (once('snap', 0.45)) { this.hooks.sfx && this.hooks.sfx('chomp'); this.shake = 0.3; }
          break;
        }
        case 'roast': case 'smug': tgt.look = -0.55 * e; tgt.lids = 0.5 * e; tgt.brow = -0.7 * e; tgt.jaw = Math.max(tgt.jaw, 0.12 * e); tgt.roll = -0.12 * e; break;
        case 'love': tgt.roll = Math.PI * 0.9 * e; tgt.glow = 2.2; tgt.lids = 0.4; tgt.brow = 0.6; if (Math.random() < 0.2) this.hooks.bubble && this.hooks.bubble(this.headWorld(), 0.12, 0.8); break;
        case 'sad': tgt.y -= 0.45 * e; tgt.pitch += 0.25 * e; tgt.lids = 0.45; tgt.brow = 0.9 * e; tgt.beat = 0.3; tgt.glow = 0.1; break;
        case 'wake': tgt.y += 0.3 * e; tgt.lids = -0.2; tgt.brow = 1; tgt.jaw = 0.4 * e; tgt.glow = 1.4 * e; break;
        case 'yawn': { const k = ss(p, 0.1, 0.45) * (1 - ss(p, 0.7, 0.95)); tgt.jaw = 1.35 * k; tgt.lids = 0.85 * k; tgt.pitch -= 0.25 * k; tgt.brow = 0.6 * k; if (once('s', 0.15)) this.hooks.sfx && this.hooks.sfx('yawn'); break; }
        case 'blow': tgt.y += 0.35 * e; tgt.pitch -= 0.15 * e; if (once('b', 0.35)) this.hooks.sfx && this.hooks.sfx('blow'); if (p > 0.35 && p < 0.62) this.blowSpout(3); break;
        case 'slap': { const k = Math.sin(p * Math.PI * 2) * (1 - p); tgt.pitch += 0.45 * k; tgt.beatAmp = 0.2; tgt.flip = -0.5 * e; this.slapK = k; if (once('s', 0.55)) { this.hooks.sfx && this.hooks.sfx('splash'); for (let i = 0; i < 10; i++) this.hooks.bubble && this.hooks.bubble(this.tailWorld(), 0.12, 1.2); } break; }
        case 'roll': tgt.roll = Math.PI * 0.5 * e; tgt.flip = 0.4 * e; break;
        case 'look': tgt.look = Math.sin(p * Math.PI * 2) * 0.5; tgt.brow = 0.3; break;
        case 'glance': tgt.look = -0.45 * e; break;
        case 'sonar': tgt.look = -0.2 * e; tgt.brow = 0.4 * e; tgt.glow = 1 + e; break;
        case 'squid': {
          if (this.squid && !this.squid.eaten) {
            const sq = this.squid.s; sq.position.y += Math.sin(t * 6) * 0.004; sq.position.x -= dt * 0.15;
            const lunge = ss(p, 0.35, 0.6) * (1 - ss(p, 0.65, 0.95));
            tgt.x += lunge * 1.1; tgt.jaw = p < 0.6 ? ss(p, 0.3, 0.55) * 1.2 : 0; tgt.brow = -0.6; tgt.glow = 1.3; tgt.beat = 1.4;
            if (p > 0.6) { this.squid.eaten = true; this.scene.remove(sq); this.hooks.sfx && this.hooks.sfx('chomp'); for (let i = 0; i < 6; i++) this.hooks.bubble && this.hooks.bubble(this.headWorld([0, 0.12, 0.5]), 0.07, 1); }
          }
          break;
        }
      }
      if (p >= 1) { if (this.squid) { this.scene.remove(this.squid.s); this.squid = null; } this.act = null; this.slapK = 0; }
    }

    // blinking
    this.blink -= dt;
    let blink = 0;
    if (this.blink < 0.18 && this.blink > 0) blink = bell(1 - this.blink / 0.18);
    if (this.blink <= 0) this.blink = 3 + Math.random() * 4;

    // smooth everything
    // first frame: start at the resting spot instead of gliding in from the middle
    if (!this.started) { this.started = true; S.x = tgt.x; S.y = tgt.y; S.z = tgt.z; }
    // smoothing: slow, heavy body; quick jaw and eyelids
    const k = 1 - Math.exp(-dt * 2.4), kl = 1 - Math.exp(-dt * 1.8), kf = 1 - Math.exp(-dt * 14);
    for (const n in S) S[n] += (tgt[n] - S[n]) * (n === 'jaw' || n === 'lids' ? kf : n === 'look' ? kl : k);
    if (this.inOrbit) { S.x = tgt.x; S.y = tgt.y; S.z = tgt.z; }   // exact path so both layers line up
    // heading: follow the orbit, otherwise face right
    const wantYaw = this.inOrbit ? this.orbitYaw : this.facing + ease(this.sleepAmt) * 0.3;
    if (this.yaw === undefined) this.yaw = wantYaw;
    let dy = wantYaw - this.yaw; dy = Math.atan2(Math.sin(dy), Math.cos(dy));
    this.yaw += dy * (1 - Math.exp(-dt * (this.inOrbit ? 6 : 2.5)));

    // hide / show: dive out of frame
    this.hideAmt = (this.hideAmt || 0) + ((ctx.hidden ? 1 : 0) - (this.hideAmt || 0)) * (1 - Math.exp(-dt * 2.5));

    // ---- apply ----
    this.root.position.set(S.x, S.y - this.hideAmt * this.visH * 1.2, S.z);
    this.root.visible = this.hideAmt < 0.98;
    this.orient.rotation.y = this.yaw;
    // looking turns the head; the body only follows a little (no tail swing)
    this.body.rotation.set(S.pitch + this.hideAmt * 0.6, S.look * 0.9, S.roll);

    // spine: whales beat their flukes up and down; a travelling wave from head to tail
    const B = this.bones, sp = B.spine, nS = sp.length;
    const phase = t * Math.PI * 2 * S.beat;
    for (let i = 1; i < nS; i++) {
      const f = i / (nS - 1);
      const amp = (0.003 + 0.15 * Math.pow(f, 2.3)) * S.beatAmp;
      sp[i].quaternion.copy(this.bind[this.skelIndex(sp[i])]);
      sp[i].rotateX(Math.sin(phase - f * 2.2) * amp + (this.slapK || 0) * -0.35 * f);
      sp[i].rotateY(S.bend * (0.4 + f) - (i === 1 ? S.look * 0.75 : 0));
    }
    // head turns a little ahead of the body when it looks at you
    sp[0].quaternion.copy(this.bind[this.skelIndex(sp[0])]);
    sp[0].rotateX(Math.sin(phase + 0.6) * 0.004 * S.beatAmp);
    // jaw opens downward
    B.jaw.quaternion.copy(this.bind[this.skelIndex(B.jaw)] || new THREE.Quaternion());
    B.jaw.rotateX(clamp(S.jaw, -0.05, 1.4) * 0.32);
    // flippers paddle
    for (const [fin, sgn] of [[B.finR, 1], [B.finL, -1]]) if (fin) {
      fin.quaternion.copy(this.bind[this.skelIndex(fin)]);
      fin.rotateZ(sgn * (Math.sin(phase * 0.5) * 0.12 + S.flip * 0.6));
      fin.rotateX(Math.sin(phase * 0.5 + 1) * 0.1);
    }
    // brow
    const inf = this.mesh.morphTargetInfluences;
    inf[0] = clamp(S.brow, 0, 1); inf[1] = clamp(-S.brow, 0, 1);
    // eyelids (+1 closed, 0 relaxed, negative = wide open) and glow
    const lid = clamp(Math.max(S.lids, blink), -0.3, 1);
    ctx.camera.updateMatrixWorld();
    const T = this._tmp || (this._tmp = { wp: new THREE.Vector3(), wn: new THREE.Vector3(), q: new THREE.Quaternion(), to: new THREE.Vector3() });
    for (const e of this.eyes) {
      e.lidPivot.scale.y = clamp(0.12 + 0.88 * lid, 0.02, 1);
      e.g.getWorldPosition(T.wp);
      T.wn.set(0, 0, 1).applyQuaternion(e.g.getWorldQuaternion(T.q));
      const facing = T.wn.dot(T.to.copy(ctx.camera.position).sub(T.wp).normalize());
      e.glow.material.opacity = clamp(S.glow * 0.45, 0, 0.85) * (1 - clamp(lid, 0, 1)) * ss(facing, -0.05, 0.25);
      e.glow.scale.setScalar(ANATOMY.eye.size[0] * (1.6 + S.glow * 0.55));
    }
    if (this.material && this.material.emissive !== undefined) { /* keep texture glow untouched */ }

    // particles: blow spray and sonar rings
    for (const p of this.particles) {
      if (p.life <= 0) continue;
      p.life -= dt * p.decay; p.v.y -= dt * 1.2; p.v.multiplyScalar(1 - dt * 0.8);
      p.s.position.addScaledVector(p.v, dt);
      const sz = p.grow * (1.4 - p.life); p.s.scale.set(sz, sz, 1);
      p.s.material.opacity = clamp(p.life, 0, 1) * 0.5;
      if (p.life <= 0) p.s.visible = false;
    }
    for (const r of this.rings) {
      r.life -= dt * 0.7; r.m.scale.setScalar(0.05 + (1 - r.life) * 1.3);
      r.m.material.opacity = Math.max(0, r.life) * 0.6; r.m.quaternion.copy(ctx.camera.quaternion);
      if (r.life <= 0) this.scene.remove(r.m);
    }
    this.rings = this.rings.filter(r => r.life > 0);
    if (this.shake > 0) this.shake = Math.max(0, this.shake - dt);
  }

  tailWorld() { const sp = this.bones.spine; const b = sp[sp.length - 1]; return new THREE.Vector3().setFromMatrixPosition(b.matrixWorld); }
  skelIndex(bone) { return this.mesh.skeleton.bones.indexOf(bone); }
}
