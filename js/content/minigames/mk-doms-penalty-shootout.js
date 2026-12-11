// MK Doms - Penalty Shootout: everyone takes a turn in goals. Each round one player keeps and everyone
// else lines up round the box and picks a spot in the goal on their phone. All the kicks go off at once,
// then time slows right down: the keeper gets 5 seconds of slow-mo to drag their glove to where they
// reckon the shots are going. The glove only covers so much of the goal, so unless the kickers all went
// to the same spot, some are getting through. Aim right in the corner and you might hit the post.
// Kickers get 1 a goal, keepers get 2 a save.
import { addSky } from '../../host/sky.js';

const GW = 7.32, GH = 2.44; // goal mouth (inside the posts), metres
const POST = 0.06, BALL = 0.11; // post radius, ball radius
const PX = GW / 2 + POST, BY = GH + POST; // post and crossbar centre lines
const SPOT = 11; // kickers stand round an arc this far out
const GLOVE = 1.05; // how far from the glove centre a shot is still saved
const SCATTER = 0.14; // shots land a bit off where they were aimed
const AIM_T = 8, INTRO_T = 2.2, STRIKE_T = 0.55, SLOW_T = 5, SHOW_T = 3;
const FLIGHT = 0.9; // real-speed time from boot to goal line
const SLOW_FROM = 0.1, SLOW_TO = 0.86; // how much of the flight happens in slow-mo
const GOAL_PTS = 1, SAVE_PTS = 2;
const DOLL = 0.8;

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
// phone 0..1 across / down the goal -> goal-plane metres (y up from the grass)
const toGoal = (u, v) => [clamp((u - 0.5) * GW, -GW / 2 + 0.11, GW / 2 - 0.11), clamp((1 - v) * GH, BALL, GH - 0.11)];
const toPad = (x, y) => [+(x / GW + 0.5).toFixed(3), +(1 - y / GH).toFixed(3)];

export default {
  id: 'mk-doms-penalty-shootout',
  name: 'MK Doms - Penalty Shootout',
  blurb: 'Everyone gets a go in goals. Everyone else shoots at once, and the keeper gets 5 seconds of slow-mo to guess where.',
  howTo: "Each round someone different is in goals. Everyone else: touch the goal on your phone to pick your spot, then hit SHOOT (or it goes where your marker is when time's up). All the kicks go off together, then it's slow-mo: the keeper drags the glove on their phone to where the shots are heading. The glove only covers part of the goal, so spread your shots out. Right in the corner is hard to save but you might hit the post. Goal = 1, save = 2.",
  padText: 'Pick your spot, SHOOT. In goals: drag the glove',
  duration: 150,
  perPlayer: 22,
  untimed: true,
  pad: { kind: 'goal', buttons: [{ label: '⚽ SHOOT', tone: 'go' }], glove: GLOVE / GW },

  create(mg) {
    const { THREE, kit, scene, players, rng, renderer, sfx } = mg;
    const n = players.length;

    // ----- the pitch and the stand -----
    const { sun } = addSky(scene, renderer, { elevation: 34, azimuth: 150, turbidity: 3, sunIntensity: 2.6, sky: 0xcfe2ff, ground: 0x3a5a2a, hemi: 0.6, env: 0.5, shadowSize: 34, fog: [0xd8e4ee, 70, 190] });
    sun.target.position.set(0, 0, 6);
    const grass = new THREE.Mesh(new THREE.PlaneGeometry(140, 140), kit.surf('grass', { unit: 3, tint: 0x5f9a38 })); grass.rotation.x = -Math.PI / 2; grass.receiveShadow = true; scene.add(grass);
    for (let k = -8; k < 14; k++) { const s = new THREE.Mesh(new THREE.PlaneGeometry(90, 2.5), kit.mat(k % 2 ? 0x4f8a2c : 0x67a43e, { transparent: true, opacity: 0.4 })); s.rotation.x = -Math.PI / 2; s.position.set(0, 0.01, k * 2.5 + 1.25); s.receiveShadow = true; scene.add(s); }
    const lineMat = kit.mat(0xffffff, { roughness: 0.9 });
    const line = (w, d, x, z) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, d), lineMat); m.rotation.x = -Math.PI / 2; m.position.set(x, 0.02, z); scene.add(m); };
    line(70, 0.12, 0, 0); // goal line
    line(18.32, 0.12, 0, 5.5); for (const s of [-1, 1]) line(0.12, 5.5, s * 9.16, 2.75); // six-yard box
    line(40.3, 0.12, 0, 16.5); for (const s of [-1, 1]) line(0.12, 16.5, s * 20.15, 8.25); // penalty box
    { const spot = new THREE.Mesh(new THREE.CircleGeometry(0.12, 16), lineMat); spot.rotation.x = -Math.PI / 2; spot.position.set(0, 0.02, SPOT); scene.add(spot); }
    { const arc = new THREE.Mesh(new THREE.RingGeometry(9.15, 9.27, 64, 1, Math.PI * 0.29, Math.PI * 0.42), lineMat); arc.rotation.x = -Math.PI / 2; arc.position.set(0, 0.02, SPOT); arc.rotation.z = Math.PI; scene.add(arc); }

    // the goal: posts, bar, stanchions and a net
    const white = kit.mat(0xffffff, { roughness: 0.35, metalness: 0.1 });
    for (const s of [-1, 1]) kit.rod([s * PX, 0, 0], [s * PX, BY, 0], POST, white);
    kit.rod([-PX, BY, 0], [PX, BY, 0], POST, white);
    const back = -2.0, backTop = 1.6;
    for (const s of [-1, 1]) { kit.rod([s * PX, BY, 0], [s * PX, backTop, back], 0.025, 0xd8d8d8); kit.rod([s * PX, backTop, back], [s * PX, 0, back], 0.025, 0xd8d8d8); kit.rod([s * PX, 0, back], [s * PX, 0, 0], 0.02, 0xd8d8d8); }
    kit.rod([-PX, backTop, back], [PX, backTop, back], 0.025, 0xd8d8d8);
    const netC = document.createElement('canvas'); netC.width = netC.height = 64;
    { const g = netC.getContext('2d'); g.strokeStyle = 'rgba(255,255,255,0.9)'; g.lineWidth = 3; g.beginPath(); g.moveTo(32, 0); g.lineTo(64, 32); g.lineTo(32, 64); g.lineTo(0, 32); g.closePath(); g.stroke(); }
    const netTex = new THREE.CanvasTexture(netC); netTex.wrapS = netTex.wrapT = THREE.RepeatWrapping; netTex.colorSpace = THREE.SRGBColorSpace;
    const netMat = (rx, ry) => { const t = netTex.clone(); t.repeat.set(rx, ry); t.needsUpdate = true; return new THREE.MeshBasicMaterial({ map: t, transparent: true, alphaTest: 0.3, side: THREE.DoubleSide, opacity: 0.85 }); };
    { // back sheet, roof and two sides
      const backNet = new THREE.Mesh(new THREE.PlaneGeometry(PX * 2, backTop), netMat(PX * 2 / 0.16, backTop / 0.16)); backNet.position.set(0, backTop / 2, back); scene.add(backNet);
      const roofLen = Math.hypot(back, BY - backTop);
      const roof = new THREE.Mesh(new THREE.PlaneGeometry(PX * 2, roofLen), netMat(PX * 2 / 0.16, roofLen / 0.16)); roof.position.set(0, (BY + backTop) / 2, back / 2); roof.rotation.x = -Math.PI / 2 + Math.atan2(BY - backTop, -back); scene.add(roof);
      for (const s of [-1, 1]) {
        const shape = new THREE.Shape([new THREE.Vector2(0, 0), new THREE.Vector2(0, BY), new THREE.Vector2(-back, backTop), new THREE.Vector2(-back, 0)]);
        const g = new THREE.ShapeGeometry(shape); const uv = g.attributes.uv, pos = g.attributes.position; for (let i = 0; i < uv.count; i++) uv.setXY(i, pos.getX(i) / 0.16, pos.getY(i) / 0.16);
        const side = new THREE.Mesh(g, netMat(1, 1)); side.rotation.y = Math.PI / 2; side.position.set(s * PX, 0, 0); scene.add(side);
      }
    }

    // stand behind the goal, full of punters, with MK DOMS boards along the front
    const crowdC = document.createElement('canvas'); crowdC.width = 1024; crowdC.height = 256;
    { const g = crowdC.getContext('2d'); g.fillStyle = '#2a2f3a'; g.fillRect(0, 0, 1024, 256); const cols = ['#c8102e', '#ffd23f', '#1a4ad8', '#f0f0f0', '#2a8a3a', '#ff7a1a', '#222']; for (let r = 0; r < 8; r++) for (let c = 0; c < 64; c++) { g.fillStyle = cols[Math.floor(rng() * cols.length)]; const x = c * 16 + (r % 2) * 8 + rng() * 3, y = r * 32 + 8; g.beginPath(); g.arc(x, y + 6, 5, 0, Math.PI * 2); g.fill(); g.fillRect(x - 6, y + 11, 12, 12); } }
    const crowdTex = new THREE.CanvasTexture(crowdC); crowdTex.colorSpace = THREE.SRGBColorSpace; crowdTex.wrapS = THREE.RepeatWrapping; crowdTex.repeat.set(3, 1);
    { const stand = new THREE.Mesh(new THREE.PlaneGeometry(72, 12), new THREE.MeshStandardMaterial({ map: crowdTex, roughness: 0.95 })); stand.position.set(0, 7.2, -14); stand.rotation.x = -0.55; scene.add(stand); }
    kit.box(74, 1.4, 6, 0x3a3f4a, 0, 0, -11.5);
    kit.box(74, 2, 1, 0x2a2f3a, 0, 11.8, -18.5); // stand roof edge
    for (let i = -4; i <= 4; i++) kit.sign(i % 2 ? 'MK DOMS' : 'PENALTY SHOOTOUT', 7.6, 0.9, i * 8, 0.45, -5.5, undefined, { bg: i % 2 ? '#c8102e' : '#101828', fg: i % 2 ? '#ffffff' : '#ffd23f' });
    for (const s of [-1, 1]) for (let i = 0; i < 4; i++) { const b = kit.sign(i % 2 ? 'MK DOMS' : 'BOGAN-O PARTY', 7.6, 0.9, s * 24, 0.45, -1 + i * 8, undefined, { bg: i % 2 ? '#c8102e' : '#101828', fg: i % 2 ? '#ffffff' : '#ffd23f' }); b.rotation.y = -s * Math.PI / 2; }
    for (const [x, z] of [[-34, -8], [34, -8]]) { kit.cyl(0.25, 0.35, 22, 0x8a8a90, x, 0, z, undefined, { metalness: 0.6 }); kit.box(4, 2, 0.6, 0xf0f0e8, x, 22, z, undefined, { emissive: 0xffffff, emissiveIntensity: 0.6 }); }

    // ----- balls -----
    const ballC = document.createElement('canvas'); ballC.width = 256; ballC.height = 128;
    { const g = ballC.getContext('2d'); g.fillStyle = '#f6f6f2'; g.fillRect(0, 0, 256, 128); g.fillStyle = '#16161a';
      for (let r = 0; r < 4; r++) for (let c = 0; c < 6; c++) { const x = c * 44 + (r % 2) * 22 + 10, y = r * 34 + 14; g.beginPath(); for (let k = 0; k < 5; k++) { const a = k / 5 * Math.PI * 2 - Math.PI / 2; g.lineTo(x + Math.cos(a) * 9, y + Math.sin(a) * 9); } g.fill(); } }
    const ballTex = new THREE.CanvasTexture(ballC); ballTex.colorSpace = THREE.SRGBColorSpace;
    const ballGeo = new THREE.SphereGeometry(BALL, 24, 16), ballMat = new THREE.MeshStandardMaterial({ map: ballTex, roughness: 0.45 });
    const shadowMat = new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.3, depthWrite: false });
    const shadowGeo = new THREE.CircleGeometry(BALL * 1.1, 16);

    // ----- the keeper's glove marker on the goal plane -----
    const gloveG = new THREE.Group(); gloveG.position.z = 0.05; gloveG.visible = false; scene.add(gloveG);
    const gloveDisc = new THREE.Mesh(new THREE.CircleGeometry(GLOVE, 48), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.18, depthWrite: false })); gloveG.add(gloveDisc);
    const gloveRing = new THREE.Mesh(new THREE.RingGeometry(GLOVE - 0.06, GLOVE, 48), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.9, depthWrite: false })); gloveG.add(gloveRing);
    const gloveIcon = (() => { const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d'); g.font = '96px system-ui'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('🧤', 64, 70); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, transparent: true, depthTest: false })); sp.scale.set(0.7, 0.7, 1); sp.renderOrder = 950; return sp; })();
    gloveG.add(gloveIcon);

    // ----- pops / banners (sprites) -----
    const pops = [];
    const pop = (x, y, z, text, color, size = 1, stay = 1.1, rise = true) => {
      const c = document.createElement('canvas'); c.width = 768; c.height = 160;
      const g = c.getContext('2d'); g.font = '900 104px system-ui'; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.lineWidth = 16; g.strokeStyle = '#0a1008'; g.strokeText(text, 384, 84, 750); g.fillStyle = color; g.fillText(text, 384, 84, 750);
      const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
      const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, transparent: true, depthTest: false })); sp.scale.set(4.8 * size, 1 * size, 1); sp.renderOrder = 1000;
      sp.position.set(x, y, z); scene.add(sp); pops.push({ sp, life: 0, stay, rise }); return sp;
    };
    let bannerSp = null;
    const banner = (text, color = '#ffffff', size = 1, stay = 1.8) => { if (bannerSp) { const q = pops.find((q) => q.sp === bannerSp); if (q) q.stay = Math.min(q.stay, q.life); } bannerSp = pop(0, 4.6, 3, text, color, size * 1.3, stay, false); return bannerSp; };
    const tagTex = (text, color) => { const c = document.createElement('canvas'); c.width = 256; c.height = 96; const g = c.getContext('2d'); g.font = '900 64px system-ui'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineWidth = 10; g.strokeStyle = '#0a1008'; g.strokeText(text, 128, 52); g.fillStyle = color; g.fillText(text, 128, 52); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t; };
    const glowTex = (() => { const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d'); const gr = g.createRadialGradient(32, 32, 6, 32, 32, 32); gr.addColorStop(0, 'rgba(255,255,255,0)'); gr.addColorStop(0.45, 'rgba(255,255,255,0.95)'); gr.addColorStop(0.6, 'rgba(255,255,255,0.5)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = gr; g.fillRect(0, 0, 64, 64); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t; })();
    const lockTex = tagTex('✔ READY', '#7dff8a'), aimTex = tagTex('aiming…', '#ffffff');

    // ----- players -----
    const P = players.map((p, i) => {
      const doll = mg.makeDoll(p, { scale: DOLL });
      scene.add(doll.group);
      const ball = new THREE.Mesh(ballGeo, ballMat); ball.castShadow = true; scene.add(ball);
      const shadow = new THREE.Mesh(shadowGeo, shadowMat); shadow.rotation.x = -Math.PI / 2; scene.add(shadow);
      // a trail in their colour, so the keeper can tell the shots apart in the slow-mo
      const trailN = 24, trailPos = new Float32Array(trailN * 3);
      const trailGeo = new THREE.BufferGeometry(); trailGeo.setAttribute('position', new THREE.BufferAttribute(trailPos, 3));
      const trail = new THREE.Line(trailGeo, new THREE.LineBasicMaterial({ color: p.color, transparent: true, opacity: 0.85 })); trail.frustumCulled = false; trail.visible = false; scene.add(trail);
      // a soft glow in their colour round the ball, so it reads from up in the stand
      const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color: p.color, transparent: true, depthWrite: false, opacity: 0.9 })); glow.scale.setScalar(0.62); glow.visible = false; scene.add(glow);
      const tag = new THREE.Sprite(new THREE.SpriteMaterial({ map: aimTex, transparent: true, depthTest: false })); tag.scale.set(1.3, 0.49, 1); tag.renderOrder = 960; tag.visible = false; scene.add(tag);
      return {
        p, i, doll, ball, shadow, trail, trailPos, trailN, tag, glow,
        goals: 0, saves: 0, aimX: 0, aimY: GH / 2, locked: false, touched: false,
        x: 0, z: SPOT, bx: 0, bz: SPOT - 0.8, shot: null,
        bot: p.bot ? { skill: 0.35 + rng() * 0.6, lockAt: 1.5 + rng() * 4.5, react: 0.6 + rng() * 1.6, next: 0 } : null,
      };
    });
    const score = (K) => K.goals * GOAL_PTS + K.saves * SAVE_PTS;

    // the order of keepers: everyone once (twice each with 2 or 3 players). On your own, a CPU keeps.
    const extraKeeper = n === 1 ? (() => {
      const kp = { id: 'mkdoms-keeper', name: 'Big Kev', color: '#2a2a2a', body: 'bloke', bot: true };
      const doll = mg.makeDoll(kp, { scale: DOLL }); scene.add(doll.group);
      return { p: kp, doll, saves: 0, goals: 0, bot: { skill: 0.6, react: 1.2, next: 0 }, ball: null, extra: true };
    })() : null;
    const order = extraKeeper ? [extraKeeper, extraKeeper, extraKeeper, extraKeeper] : [...P, ...(n <= 3 ? P : [])];
    const ROUNDS = order.length;

    // ----- camera -----
    const camera = new THREE.PerspectiveCamera(40, 16 / 9, 0.3, 300);
    // up high behind the kickers, so their heads sit below the goal and every shot can be followed
    const camWide = { pos: new THREE.Vector3(0, 6.6, SPOT + 12), look: new THREE.Vector3(0, 1.0, 3), fov: 40 };
    const camSlow = { pos: new THREE.Vector3(0, 7.6, SPOT + 12), look: new THREE.Vector3(0, 1.1, 0), fov: 24 };
    camera.position.copy(camWide.pos); camera.lookAt(camWide.look);
    const camLook = camWide.look.clone();

    // ----- round state -----
    let round = 0, phase = 'pre', phaseT = 1.2, keeper = null, kickers = [], tAll = 0, finishAt = null;
    let ts = 1, flightF = 0, gloveX = 0, gloveY = GH / 2, gloveTX = 0, gloveTY = GH / 2, dive = 0;
    let lastSync = 0;

    // what each phone shows, sent on changes and every second (the pad doesn't remember it)
    const say = (K, role, extra = {}) => {
      if (!K || K.p.bot || K.extra) return;
      const t = phase === 'aim' ? phaseT : phase === 'slow' ? phaseT : 0;
      mg.padSend(K.p, { goal: { role, rd: round, t: +Math.max(0, t).toFixed(1), x: toPad(K === keeper ? gloveX : K.aimX, K === keeper ? gloveY : K.aimY)[0], y: toPad(K === keeper ? gloveX : K.aimX, K === keeper ? gloveY : K.aimY)[1], ...extra } });
    };
    const roleOf = (K) => {
      if (phase === 'aim') return K === keeper ? 'keepwait' : K.locked ? 'locked' : 'kick';
      if (phase === 'slow') return K === keeper ? 'keep' : 'watch';
      if (phase === 'show') return 'result';
      return 'wait';
    };
    const resultText = (K) => {
      if (K === keeper) { const s = kickers.filter((k) => k.shot?.res === 'save').length; return s ? `${s} SAVE${s > 1 ? 'S' : ''}! +${s * SAVE_PTS}` : 'No saves'; }
      const r = K.shot?.res; return r === 'goal' ? 'GOAL! +1' : r === 'save' ? 'SAVED' : r === 'post' ? 'OFF THE POST' : r ? 'MISSED' : '';
    };
    const syncAll = () => { for (const K of P) say(K, roleOf(K), phase === 'show' ? { msg: resultText(K) } : phase === 'intro' ? { msg: K === keeper ? "You're in goals" : `${keeper.p.name} is in goals` } : {}); lastSync = tAll; };

    const place = () => {
      kickers = P.filter((K) => K !== keeper);
      const m = kickers.length, spread = Math.min(1.25, 0.24 * (m - 1));
      kickers.forEach((K, k) => {
        const a = m === 1 ? 0 : (k / (m - 1) - 0.5) * spread;
        K.bx = Math.sin(a) * SPOT; K.bz = Math.cos(a) * SPOT;
        const ux = -Math.sin(a), uz = -Math.cos(a); // toward the goal
        K.ux = ux; K.uz = uz;
        K.x = K.bx - ux * 1.6; K.z = K.bz - uz * 1.6; K.x0 = K.x; K.z0 = K.z;
        K.doll.group.position.set(K.x, 0, K.z); K.doll.group.rotation.set(0, Math.atan2(ux, uz), 0); K.doll.group.visible = true;
        K.ball.visible = true; K.ball.position.set(K.bx, BALL, K.bz); K.shadow.visible = true; K.shadow.position.set(K.bx, 0.015, K.bz);
        K.locked = false; K.touched = false; K.shot = null; K.aimX = 0; K.aimY = GH / 2; K.trail.visible = false;
        K.tag.visible = true; K.tag.material.map = aimTex;
        if (K.bot) {
          const B = K.bot; B.lockAt = 1.2 + rng() * 5;
          const r = rng();
          if (r < 0.6) { K.aimX = (rng() < 0.5 ? -1 : 1) * (2.3 + rng() * (1.1 + B.skill * 0.15)); K.aimY = rng() < 0.55 ? 0.25 + rng() * 0.45 : 1.6 + rng() * 0.7; }
          else if (r < 0.85) { K.aimX = (rng() * 2 - 1) * 2.2; K.aimY = 0.2 + rng() * 1.9; }
          else { K.aimX = (rng() * 2 - 1) * 1.2; K.aimY = 1.4 + rng() * 0.9; }
          [K.aimX, K.aimY] = toGoal(...toPad(K.aimX, K.aimY));
        }
      });
      // spare players (the keeper) off to the side
      for (const K of P) if (K === keeper) { K.ball.visible = false; K.shadow.visible = false; K.tag.visible = false; K.trail.visible = false; }
      const kd = keeper.doll; kd.group.visible = true; kd.group.position.set(0, 0, 0.35); kd.group.rotation.set(0, 0, 0);
      if (extraKeeper && keeper !== extraKeeper) extraKeeper.doll.group.visible = false;
    };

    const startRound = () => {
      keeper = order[round]; round++;
      phase = 'intro'; phaseT = INTRO_T; ts = 1; flightF = 0; dive = 0;
      gloveX = gloveTX = 0; gloveY = gloveTY = GH * 0.45; gloveG.visible = false;
      place();
      banner(`${keeper.p.name.toUpperCase()} IN GOALS`, keeper.p.color || '#ffffff', 0.9);
      sfx.play('whistle');
      syncAll();
    };

    const kickOff = () => {
      phase = 'strike'; phaseT = STRIKE_T;
      for (const K of kickers) K.tag.visible = false;
      syncAll();
    };

    const launch = () => {
      // every ball goes at once; where it actually ends up is a touch off where it was aimed
      for (const K of kickers) {
        const g1 = (rng() + rng() + rng() - 1.5) * 2 * SCATTER, g2 = (rng() + rng() + rng() - 1.5) * 2 * SCATTER;
        const tx = K.aimX + g1, ty = Math.max(BALL, K.aimY + g2);
        K.shot = { sx: K.bx, sz: K.bz, tx, ty, h: 0.15 + rng() * 0.35 + ty * 0.15, curl: (rng() * 2 - 1) * 0.35, res: null, post: null, v: null };
        K.trail.visible = true;
        for (let j = 0; j < K.trailN; j++) K.trailPos.set([K.bx, BALL, K.bz], j * 3);
        K.trail.geometry.attributes.position.needsUpdate = true;
      }
      sfx.play('kick'); flightF = 0;
    };

    const shotAt = (s, f) => {
      const c = 4 * f * (1 - f);
      return [s.sx + (s.tx - s.sx) * f + s.curl * c, BALL + (s.ty - BALL) * f + s.h * c, s.sz * (1 - f)];
    };

    // where each shot crosses the line, against the frame and the glove
    const judge = (K) => {
      const s = K.shot, ax = Math.abs(s.tx), y = s.ty;
      const r = POST + BALL;
      if (ax < PX - r && y < BY - r) s.res = Math.hypot(s.tx - gloveX, s.ty - gloveY) <= GLOVE ? 'save' : 'goal';
      else if ((Math.abs(ax - PX) < r && y < BY + r) || (Math.abs(y - BY) < r && ax < PX + r)) s.res = 'post';
      else s.res = 'miss';
      const sp = 14;
      if (s.res === 'goal') s.v = [s.curl * 0.5, 0.6, -sp];
      else if (s.res === 'save') s.v = [(s.tx - gloveX) * 4 + (rng() - 0.5) * 3, 2 + rng() * 2.5, 5 + rng() * 3];
      else if (s.res === 'post') s.v = [(s.tx > 0 ? -1 : 1) * (1 + rng() * 2), 1.5 + rng() * 2, 6 + rng() * 3];
      else s.v = [s.tx * 0.2, 0.5, -sp];
      s.p = [s.tx, s.ty, 0];
      if (s.res === 'goal') K.goals++;
      else if (s.res === 'save') keeper.saves++;
    };

    const finish = () => {
      for (const K of kickers) judge(K);
      phase = 'show'; phaseT = SHOW_T; ts = 1;
      const goals = kickers.filter((K) => K.shot.res === 'goal').length, saves = kickers.filter((K) => K.shot.res === 'save').length;
      for (const K of kickers) {
        const r = K.shot.res, [x, y] = [K.shot.tx, K.shot.ty];
        pop(x, y + 0.7, 0.4, r === 'goal' ? 'GOAL!' : r === 'save' ? 'SAVED!' : r === 'post' ? 'POST!' : 'WIDE', r === 'goal' ? '#ffd23f' : r === 'save' ? '#7dd8ff' : '#ff8a6a', 0.38, 2.2);
        if (r === 'goal') { K.doll.bounce(1.4); K.doll.setArms(1.7, 0); } else K.doll.setArms(-0.4, 0.3);
      }
      if (saves) { sfx.play('bonk'); keeper.doll.bounce?.(1.2); }
      if (kickers.some((K) => K.shot.res === 'post')) sfx.play('clank');
      sfx.play(goals ? 'crowd' : 'wah');
      banner(`${goals} GOAL${goals === 1 ? '' : 'S'} · ${saves} SAVE${saves === 1 ? '' : 'S'}`, '#ffffff', 0.8, 2.6);
      syncAll();
    };

    // the CPU keeper: guesses where the shots are going (better as they get closer) and covers the most it can
    const botKeeper = (dt, slowT) => {
      const B = keeper.bot;
      if (slowT < B.react) return;
      B.next -= dt;
      if (B.next <= 0) {
        B.next = 0.45;
        const err = (1 - Math.min(1, flightF)) * 1.6 * (1.2 - keeper.bot.skill) + 0.1;
        const pts = kickers.map((K) => [K.shot.tx + (rng() * 2 - 1) * err, K.shot.ty + (rng() * 2 - 1) * err * 0.6]);
        let best = [0, GH / 2], bc = -1;
        const cands = [...pts];
        for (let a = 0; a < pts.length; a++) for (let b = a + 1; b < pts.length; b++) cands.push([(pts[a][0] + pts[b][0]) / 2, (pts[a][1] + pts[b][1]) / 2]);
        for (const c of cands) {
          const cnt = pts.filter((q) => Math.hypot(q[0] - c[0], q[1] - c[1]) <= GLOVE * 0.92).length - Math.abs(c[0]) * 0.01;
          if (cnt > bc) { bc = cnt; best = c; }
        }
        [gloveTX, gloveTY] = toGoal(...toPad(best[0], best[1]));
      }
    };

    const status = () => (finishAt != null ? 'Full time' : round ? `Keeper ${round}/${ROUNDS}` : '');

    return {
      camera,
      status,
      update(dt, t, running) {
        tAll += dt;
        if (running && finishAt == null) {
          phaseT -= dt;
          if (phase === 'pre' && phaseT <= 0) startRound();
          else if (phase === 'intro' && phaseT <= 0) { phase = 'aim'; phaseT = AIM_T; sfx.play('beep'); syncAll(); }
          else if (phase === 'aim') {
            for (const K of kickers) if (K.bot && !K.locked && AIM_T - phaseT > K.bot.lockAt) { K.locked = true; K.tag.material.map = lockTex; }
            if (kickers.every((K) => K.locked) && phaseT > 0.7) phaseT = 0.7;
            if (phaseT <= 0) { for (const K of kickers) K.locked = true; kickOff(); }
          } else if (phase === 'strike') {
            // the run-up: everyone steps in together
            const f = clamp(1 - phaseT / STRIKE_T, 0, 1);
            for (const K of kickers) { K.x = K.x0 + K.ux * 1.25 * f; K.z = K.z0 + K.uz * 1.25 * f; K.doll.group.position.set(K.x, Math.abs(Math.sin(f * Math.PI * 3)) * 0.08, K.z); }
            if (phaseT <= 0) { launch(); phase = 'fly'; for (const K of kickers) K.doll.bounce(0.8); }
          } else if (phase === 'fly' || phase === 'slow' || phase === 'land') {
            flightF += dt * ts / FLIGHT;
            if (phase === 'fly' && flightF >= SLOW_FROM) { phase = 'slow'; phaseT = SLOW_T; ts = (SLOW_TO - SLOW_FROM) * FLIGHT / SLOW_T; gloveG.visible = true; sfx.play('whoosh'); banner('SLOW-MO! KEEPER, PICK YOUR SPOT', '#7dd8ff', 0.75, SLOW_T - 0.4); syncAll(); }
            if (phase === 'slow') {
              if (keeper.bot) botKeeper(dt, SLOW_T - phaseT);
              gloveX += (gloveTX - gloveX) * Math.min(1, dt * (keeper.bot ? 3 : 14)); gloveY += (gloveTY - gloveY) * Math.min(1, dt * (keeper.bot ? 3 : 14));
              if (phaseT <= 0) { phase = 'land'; ts = 1; flightF = Math.max(flightF, SLOW_TO); gloveRing.material.color.set(0xffd23f); sfx.play('swing'); }
            }
            if (phase === 'land') dive = Math.min(1, dive + dt / 0.18);
            const f = Math.min(1, flightF);
            for (const K of kickers) {
              const [x, y, z] = shotAt(K.shot, f);
              K.ball.position.set(x, y, z); K.ball.rotation.x -= dt * ts * 30; K.ball.rotation.z += dt * ts * K.shot.curl * 20;
              K.shadow.position.set(x, 0.015, z);
            }
            if (flightF >= 1) finish();
          } else if (phase === 'show') {
            for (const K of kickers) {
              const s = K.shot; if (!s?.v) continue;
              s.v[1] -= 9.8 * dt;
              s.p[0] += s.v[0] * dt; s.p[1] += s.v[1] * dt; s.p[2] += s.v[2] * dt;
              if (s.res === 'goal' && s.p[2] < back + 0.25) { s.p[2] = back + 0.25; s.v[2] = 0; s.v[0] *= 0.5; } // into the net
              if (s.p[1] < BALL) { s.p[1] = BALL; s.v[1] = Math.abs(s.v[1]) * 0.45; s.v[0] *= 0.8; s.v[2] *= 0.8; }
              K.ball.position.set(...s.p); K.shadow.position.set(s.p[0], 0.015, s.p[2]);
            }
            dive = Math.max(0, dive - dt * 0.6);
            if (phaseT <= 0) {
              if (round >= ROUNDS) {
                finishAt = tAll; gloveG.visible = false;
                const top = Math.max(...P.map(score));
                banner(`${P.filter((K) => score(K) === top).map((K) => K.p.name).join(' & ')} WINS THE SHOOTOUT`, '#ffd23f', 0.75, 4); sfx.play('cheers');
                for (const K of P) say(K, 'wait', { msg: 'Full time!' });
              } else { phase = 'pre'; phaseT = 0.4; }
            }
          }
          if (tAll - lastSync > 1) syncAll();
        }

        // trails follow the balls
        for (const K of kickers) if (K.trail.visible) {
          const a = K.trailPos; a.copyWithin(3, 0, (K.trailN - 1) * 3); a[0] = K.ball.position.x; a[1] = K.ball.position.y; a[2] = K.ball.position.z;
          K.trail.geometry.attributes.position.needsUpdate = true;
          K.trail.material.opacity = phase === 'show' ? Math.max(0, K.trail.material.opacity - dt) : 0.85;
        }
        for (const K of kickers) if (K.tag.visible) K.tag.position.set(K.x, 2.35, K.z);
        const flying = phase === 'fly' || phase === 'slow' || phase === 'land';
        for (const K of P) { K.glow.visible = flying && K !== keeper; if (K.glow.visible) K.glow.position.copy(K.ball.position); }

        // the glove marker and the keeper doll diving at it
        gloveG.position.set(gloveX, gloveY, 0.05);
        if (phase !== 'land' && phase !== 'show') gloveRing.material.color.set(keeper?.p.color || 0xffffff);
        gloveDisc.material.color.set(keeper?.p.color || 0xffffff);
        if (keeper) {
          const kd = keeper.doll, side = gloveX >= 0 ? 1 : -1;
          // during the slow-mo the keeper shuffles toward the glove (in slow motion), then throws themself at it
          const shuffle = phase === 'slow' ? 0.35 : 0;
          const tx = gloveX * (shuffle + dive * 0.75), ty = Math.max(0, (gloveY - 1.0) * dive * 0.8);
          const g = kd.group;
          g.position.x += (tx - g.position.x) * Math.min(1, dt * (phase === 'land' ? 30 : 4));
          g.position.y += (ty - g.position.y) * Math.min(1, dt * (phase === 'land' ? 30 : 4));
          const lean = -side * Math.min(1.35, Math.abs(gloveX) / (GW / 2) * 1.5 + 0.2) * dive;
          g.rotation.z += (lean - g.rotation.z) * Math.min(1, dt * (phase === 'land' ? 25 : 5));
          kd.setArms(phase === 'slow' || phase === 'land' || dive > 0.2 ? 1.6 : 0.5, 0);
          kd.update(dt * (phase === 'slow' ? 0.3 : 1));
        }
        for (const K of P) if (K !== keeper) K.doll.update(dt * (phase === 'slow' ? 0.25 : 1));
        if (extraKeeper && keeper !== extraKeeper) extraKeeper.doll.update(dt);

        // camera: wide for the setup, in tight behind the kickers for the slow-mo
        const tight = phase === 'strike' || phase === 'slow' || phase === 'land' || phase === 'fly' || phase === 'show' ? 1 : 0;
        // name tags off while the shots fly, so they don't sit over the goal
        for (const K of kickers) if (K.doll.tag) K.doll.tag.visible = !tight;
        const cp = tight ? camSlow : camWide, k = Math.min(1, dt * (tight ? 2.2 : 1.6));
        camera.position.lerp(cp.pos, k); camLook.lerp(cp.look, k); camera.lookAt(camLook);
        if (Math.abs(camera.fov - cp.fov) > 0.01) { camera.fov += (cp.fov - camera.fov) * k; camera.updateProjectionMatrix(); }

        for (let i = pops.length - 1; i >= 0; i--) { const q = pops[i]; q.life += dt; q.sp.material.opacity = Math.max(0, Math.min(1, q.life * 5, q.stay - q.life + 1)); if (q.rise) q.sp.position.y += dt * 0.4; if (q.life > q.stay + 1) { scene.remove(q.sp); q.sp.material.map.dispose(); q.sp.material.dispose(); pops.splice(i, 1); } }
      },
      input(p, m) {
        const K = P.find((x) => x.p === p);
        if (!K) return;
        if (m.b !== 'aim' && m.b !== 'shot') return;
        const [x, y] = toGoal(clamp(Number(m.x) || 0, 0, 1), clamp(Number(m.y) || 0, 0, 1));
        if (K === keeper) {
          if (phase === 'slow') { gloveTX = x; gloveTY = y; }
          return;
        }
        if (phase !== 'aim' || K.locked || !kickers.includes(K)) return;
        if ('x' in m) { K.aimX = x; K.aimY = y; K.touched = true; }
        if (m.b === 'shot') { K.locked = true; K.tag.material.map = lockTex; sfx.play('tick'); say(K, 'locked'); }
      },
      scores() { return Object.fromEntries(P.map((K) => [K.p.id, score(K)])); },
      done: () => finishAt != null && tAll - finishAt > 3.5,
    };
  },
};
