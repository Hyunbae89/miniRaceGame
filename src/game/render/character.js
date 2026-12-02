import { AGEP, ARM1, ARM2, HAIR, HIPS, LEG, SKIN } from "../constants.js";
import { cane, hat, shoe } from "./accessories.js";
import { evNoCane, evPose, evProp } from "./events.js";
import { reactPose } from "./reactions.js";
import { robotBody } from "./robot.js";
import { drawRig, rigReady } from "./rig.js";
import { drawVeh } from "./vehicles.js";
import { G } from "../state.js";
import { VR, vrand, easeIO, lerp, rr, shade } from "../util.js";
// 각도는 아래 방향이 0, 앞(+x)이 양수. 정강이 = 허벅지 - 무릎(뒤로 접힘), 아래팔 = 위팔 + 팔꿈치(앞으로 접힘)
// fk: 관절 두 마디의 끝점 계산(무릎·발 또는 팔꿈치·손)
export function fk(x, y, a1, l1, a2, l2) {
  const kx = x + Math.sin(a1) * l1,
    ky = y + Math.cos(a1) * l1;
  return [kx, ky, kx + Math.sin(a2) * l2, ky + Math.cos(a2) * l2];
}
export function limb(x, y, a1, l1, a2, l2, w, col) {
  const p = fk(x, y, a1, l1, a2, l2);
  G.ctx.strokeStyle = col;
  G.ctx.lineWidth = w;
  G.ctx.lineJoin = 'round';
  G.ctx.beginPath();
  G.ctx.moveTo(x, y);
  G.ctx.lineTo(p[0], p[1]);
  G.ctx.lineTo(p[2], p[3]);
  G.ctx.stroke();
  return [p[2], p[3]];
}
// 사람 팔다리: 두 마디를 굵기가 다른 사다리꼴로 이어 그리고 관절에 둥근 점을 찍음
function humanLimb(x, y, a1, l1, a2, l2, w1, w2, w3, col) {
  const c = G.ctx,
    p = fk(x, y, a1, l1, a2, l2),
    segment = (ax, ay, bx, by, wa, wb) => {
      const dx = bx - ax,
        dy = by - ay,
        n = Math.hypot(dx, dy) || 1,
        nx = -dy / n,
        ny = dx / n;
      c.beginPath();
      c.moveTo(ax + nx * wa / 2, ay + ny * wa / 2);
      c.lineTo(bx + nx * wb / 2, by + ny * wb / 2);
      c.lineTo(bx - nx * wb / 2, by - ny * wb / 2);
      c.lineTo(ax - nx * wa / 2, ay - ny * wa / 2);
      c.closePath();
      c.fill();
    };
  c.fillStyle = col;
  segment(x, y, p[0], p[1], w1, w2);
  segment(p[0], p[1], p[2], p[3], w2, w3);
  c.beginPath();
  c.arc(p[0], p[1], w2 / 2, 0, 7);
  c.fill();
  c.beginPath();
  c.arc(p[2], p[3], w3 * .48, 0, 7);
  c.fill();
  return [p[2], p[3]];
}
// 발끝이 닿는 높이(발 y)를 구함
export function footY(lg, s) {
  const y = fk(HIPS[s], -14, lg.t, LEG, lg.t - lg.k, LEG)[3];
  // 4단계부터 발바닥 두께를 포함해 접지 높이를 맞춤
  return G.charStage >= 4 ? y + 2.3 : y;
}
// 빠진 값은 기본값을 채운 자세 객체를 만듦
export function pose(legs, arms, o) {
  return Object.assign({
    legs: legs,
    arms: arms,
    lean: 0,
    lift: 0,
    rot: 0,
    sx: 1,
    sy: 1,
    head: 0
  }, o || {});
}
// 걸음 위상 phi로 다리·팔 자세를 만듦(보폭·무릎·팔 계수는 p로 받음)
export function gait(phi, p, stage = G.charStage) {
  // 5단계 달리기는 무릎 들기·뒤차기 신전과 반대 팔 스윙을 키움
  if (stage >= 5) {
    const legs = [], arms = [];
    for (let s = 0; s < 2; s++) {
      const psi = phi + s * Math.PI,
        sn = Math.sin(psi),
        cs = Math.cos(psi),
        front = Math.max(0, sn),
        back = Math.max(0, -sn),
        lift = Math.max(0, cs),
        contact = Math.max(0, Math.min(1, (sn + .15) / .8));
      const t = p.stride * (.76 * front - .68 * back) + .08 * Math.sin(2 * psi);
      const k = .06 + 1.42 * p.knee * lift + .34 * (1 - Math.abs(sn)) * back;
      legs.push({ t, k, fa: -.26 * contact + .48 * back * (1 - contact) });
      arms.push({ u: -1.02 * p.arm * sn, f: .62 + .88 * Math.max(0, sn) });
    }
    return pose(legs, arms);
  }
  const A = .55 * p.stride,
    legs = [],
    arms = [];
  for (let s = 0; s < 2; s++) {
    const psi = phi + s * Math.PI,
      sn = Math.sin(psi),
      cs = Math.cos(psi);
    legs.push({
      t: A * sn,
      k: .15 + 1.15 * p.knee * Math.max(0, cs) + .3 * Math.max(0, -cs) * (1 - Math.abs(sn)),
      fa: sn > .2 ? -.2 : sn < -.2 ? .32 : 0
    });
    arms.push({
      u: -.85 * p.arm * sn,
      f: 1.2 + .3 * Math.max(0, sn)
    });
  }
  return pose(legs, arms);
}
// 디딘 발은 앞에서 뒤로 보내고, 발을 거두는 동안 무릎을 접어 지면을 넘김
function runFootX(reach, contact, u, swing) {
  return contact ? lerp(reach, -reach, u) : lerp(-reach, reach, swing) -
    reach * u * (1 - u) * (1 - 2 * u);
}

function runPose(phi, p, elderly, bob) {
  const cycle = phi / (2 * Math.PI),
    stance = elderly ? .54 : .42,
    reach = (elderly ? 5.4 : 10.2) * p.stride,
    legs = [],
    arms = [];
  for (let s = 0; s < 2; s++) {
    const phase = cycle + s / 2 - Math.floor(cycle + s / 2),
      contact = phase < stance,
      u = contact ? phase / stance : (phase - stance) / (1 - stance),
      swing = u * u * (3 - 2 * u),
      x = runFootX(reach, contact, u, swing),
      y = Math.sqrt((2 * LEG - .15) ** 2 - x ** 2) -
        (contact ? 0 : (3.5 + 1.4 * p.knee) * Math.sin(Math.PI * u) ** 2),
      k = 2 * Math.acos(Math.min(1, Math.hypot(x, y) / (2 * LEG)));
    legs.push({
      t: Math.atan2(x, y) + k / 2,
      k,
      fa: contact ? -.2 + .2 * u + .42 * u ** 5 : lerp(.42, -.2, swing) - .28 * Math.sin(Math.PI * u)
    });
    const a = Math.cos(2 * Math.PI * (phase - stance * .1));
    arms.push({ u: -.68 * p.arm * a, f: .91 - .25 * a });
  }
  const half = cycle - Math.floor(cycle * 2) / 2,
    flight = stance < .5 && half > stance ? Math.sin(Math.PI * (half - stance) / (.5 - stance)) : 0;
  return pose(legs, arms, { lift: bob * 2.8 * flight * flight });
}

// 디딤 중간에 가장 낮고, 두 발이 뜨는 구간에서 가장 높은 골반 곡선
const RUN_CYCLE = {
  c: { stance: .42, reach: 10.2, base: -1.75, bob: .95, swing: 6.4, arm: .68 },
  a: { stance: .42, reach: 10.5, base: -2.45, bob: .78, swing: 6.2, arm: .68 },
  e: { stance: .44, reach: 13.6, base: -1.65, bob: .47, swing: 4.2, arm: 1.5 },
  r: { stance: .39, reach: 12.8, base: -2.55, bob: .8, swing: 6.8, arm: 1.55 }
};

const RIG_RUN = {
  c: { ...RUN_CYCLE.c, stance: .45, reach: 7.3, base: -1.6, swing: 4.9 },
  a: RUN_CYCLE.a,
  e: { ...RUN_CYCLE.e, stance: .56, reach: 5.4, base: -1.1, swing: 2.4, arm: .88 },
  r: { ...RUN_CYCLE.r, reach: 8.1, base: -1.6, swing: 4.4, arm: 1.12 },
  rev: { ...RUN_CYCLE.r, stance: .56, reach: 4.4, base: -.1, bob: .31, swing: 2.7, arm: .92 }
};

function runningBody(ph0, phi, gp, age, lean, run = RUN_CYCLE[age] || RUN_CYCLE.a) {
  const rise = run.bob * Math.cos(2 * ph0 - 2 * Math.PI * (run.stance + .5)),
    armWave = Math.cos(phi - 2 * Math.PI * run.stance * .1),
    bend = age === 'r' ? 1.06 : .94;
  return pose([], [armWave, -armWave].map(swing => ({
    u: -run.arm * gp.arm * swing,
    f: bend - .25 * swing
  })), { lean, lift: run.base + rise, head: -(age === 'r' ? .85 : .55) * lean,
    headDrop: .65 * rise / Math.cos(lean) });
}

function plantRunFeet(P, r, ph0, phi, gp, blending = false) {
  const run = RUN_CYCLE[r.age] || RUN_CYCLE.a,
    robo = r.age === 'r',
    lean = robo ? 0 : P.lean,
    wx = Math.sin(lean + P.rot) * P.sx,
    wy = Math.cos(lean + P.rot) * P.sy,
    vertical = Math.hypot(wx, wy),
    reach = run.reach * gp.stride,
    length = 2 * LEG - .05;
  P.legs = HIPS.map((hip, s) => {
    const phase = ph0 / (2 * Math.PI) + s / 2,
      step = phase - Math.floor(phase),
      contact = step < run.stance,
      u = contact ? step / run.stance : (step - run.stance) / (1 - run.stance),
      clearance = contact ? 0 : run.swing * Math.sin(Math.PI * u),
      fa = contact ? -.2 + .2 * u + .42 * u ** 5 : lerp(.42, -.2, u ** 2 * (3 - 2 * u)) - .28 * Math.sin(Math.PI * u),
      curl = robo ? Math.min(1, clearance / 4) : undefined;
    // 로봇의 앞뒤 움직임만 45도 단위로 끊고, 바닥과의 간격은 위상에 맞춰 연속으로 바꿈
    const tick = phi / (2 * Math.PI) + s / 2,
      footStep = robo ? tick - Math.floor(tick) : step,
      onFloor = footStep < run.stance,
      v = onFloor ? footStep / run.stance : (footStep - run.stance) / (1 - run.stance);
    let x = runFootX(reach, onFloor, v, v ** 2 * (3 - 2 * v));
    if (blending) {
      const lg = P.legs[s];
      x = fk(0, 0, lg.t, LEG, lg.t - lg.k, LEG)[2];
    }
    const [, hipY] = bodyPoint(P, hip, -14, lean),
      sole = robo ? robotRunSole(r.foot, curl) * wy + (wx < 0 ? -3 : 5.5) * wx :
        Math.max(humanSole(P, { fa }, r.shoe, wx, wy), r.shoe === 'boot' ? 3 * vertical : 0);
    // 수직 좌표는 발바닥 높이로 정하고, 다리가 닿는 범위에서 수평 보폭을 유지함
    const height = (P.lift - clearance - hipY - sole) / vertical,
      along = Math.max(-length, Math.min(length, height)),
      limit = Math.sqrt(length ** 2 - along ** 2),
      across = Math.max(-limit, Math.min(limit, (x * vertical - along * wx) / wy)),
      dx = (along * wx + across * wy) / vertical,
      dy = (along * wy - across * wx) / vertical,
      k = 2 * Math.acos(Math.min(1, Math.hypot(dx, dy) / (2 * LEG)));
    return { t: Math.atan2(dx, dy) + k / 2, k, fa, curl };
  });
}

function robotRunSole(foot, curl) {
  if (foot === 'toe') return 2.95 + 1.5 * curl;
  if (foot !== 'rev') return 1.2;
  const a = curl * .35;
  return Math.max(7 * Math.sin(a) + 2.2 * Math.cos(a), 9.2 * Math.sin(a) + 1.3 * Math.cos(a));
}
// 몸통의 기울기와 눌림을 거친 위치를 캐릭터의 지면 좌표계로 옮김
function bodyPoint(P, x, y, lean) {
  const c = Math.cos(lean), s = Math.sin(lean),
    bx = P.sx * x * c - (P.sy * y + 14) * s,
    by = P.sx * x * s + (P.sy * y + 14) * c - 14;
  return [bx * Math.cos(P.rot) - by * Math.sin(P.rot), bx * Math.sin(P.rot) + by * Math.cos(P.rot)];
}
// 발의 목표 각도를 지면 기준으로 정하고 몸의 기울기와 배율을 역으로 적용함
function soleAngle(P, lg) {
  const a = (lg.fa || 0) - P.lean - P.rot;
  return Math.atan2(Math.sin(a) * P.sx, Math.cos(a) * P.sy);
}
function humanSole(P, lg, shoeType, wx, wy) {
  const a = soleAngle(P, lg),
    tx = wx * Math.cos(a) + wy * Math.sin(a),
    ty = wy * Math.cos(a) - wx * Math.sin(a),
    bare = 1.6 * wx + Math.hypot(4.5 * tx, 2 * ty);
  if (!shoeType) return bare;
  const shoeTop = 1.8 * wx - .3 * wy + Math.hypot(5.2 * tx, 2.5 * ty),
    sole = 1.8 * wx + (tx < 0 ? -5 : 5.6) * tx + 2.4 * ty;
  return Math.max(bare, shoeTop, sole);
}
// 회전하고 눌린 뒤 가장 낮은 발바닥을 찾아 지면 보정에 씀
function groundY(P, r) {
  const robo = r.age === 'r',
    rot = P.rot + (robo ? 0 : P.lean),
    wx = Math.sin(rot) * P.sx,
    wy = Math.cos(rot) * P.sy;
  return Math.max(...P.legs.map((lg, i) => {
    const [, , x, y] = fk(HIPS[i], -14, lg.t, LEG, lg.t - lg.k, LEG),
      [, ankle] = bodyPoint(P, x, y, robo ? 0 : P.lean);
    if (robo) return ankle + (r.foot === 'toe' ? 3 : r.foot ? 2.2 : 1.2) * wy + (wx < 0 ? -3 : 5.5) * wx;
    return ankle + humanSole(P, lg, r.shoe, wx, wy);
  }));
}
// 두 자세를 w 비율로 섞음(표정 말고 몸 관절만)
export function mixPose(a, b, w) {
  const m = (x, y) => lerp(x, y, w);
  return {
    legs: a.legs.map((l, i) => ({
      t: m(l.t, b.legs[i].t),
      k: m(l.k, b.legs[i].k),
      fa: m(l.fa || 0, b.legs[i].fa || 0),
      curl: l.curl === undefined && b.legs[i].curl === undefined ? undefined : m(l.curl ?? 0, b.legs[i].curl ?? 0)
    })),
    arms: a.arms.map((l, i) => ({
      u: m(l.u, b.arms[i].u),
      f: m(l.f, b.arms[i].f)
    })),
    lean: m(a.lean, b.lean),
    lift: m(a.lift, b.lift),
    rot: m(a.rot, b.rot),
    sx: m(a.sx, b.sx),
    sy: m(a.sy, b.sy),
    head: m(a.head, b.head),
    headDrop: m(a.headDrop || 0, b.headDrop || 0)
  };
}
// 표정을 숫자로: 눈 뜸 eo(1 점, 0 감음) · 감은 눈 모양 ec(+1 웃는 ^, -1 우는 —) · X눈 x · 입 곡선 mc(+웃음, -찡그림) · 입 벌림 mo · 눈물 tr
const FACES = {
  n: { eo: 1, ec: 0, x: 0, mc: .8, mo: 0, tr: 0 },
  focus: { eo: .8, ec: 0, x: 0, mc: 0, mo: 0, tr: 0 },
  happy: { eo: 0, ec: 1, x: 0, mc: 1, mo: .8, tr: 0 },
  x: { eo: 1, ec: 0, x: 1, mc: -.2, mo: .6, tr: 0 },
  cry: { eo: 0, ec: -1, x: 0, mc: -1, mo: 0, tr: 1 }
};
// 표정 그리기: 이전 표정에서 0.25초 동안 서서히 바뀌고(an.fp), 눈을 뜬 표정이면 캐릭터마다 다른 주기로 깜빡임
export function face(f, tilt, an, i) {
  const T = FACES[f] || FACES.n;
  if (!an.fp) an.fp = { ...T };
  const k = 1 - Math.exp(-G.fdt / .08);
  for (const key in T) an.fp[key] += (T[key] - an.fp[key]) * k;
  const fp = an.fp,
    now = performance.now() / 1000,
    blink = fp.eo > .5 && fp.x < .5 && (now + i * .77) % 3.3 < .12 ? .1 : 1;
  G.ctx.save();
  G.ctx.translate(0, -36);
  G.ctx.rotate(tilt);
  G.ctx.translate(0, 36);
  G.ctx.strokeStyle = '#1e2b33';
  G.ctx.fillStyle = '#1e2b33';
  G.ctx.lineWidth = 1.6;
  for (const ex of [3, 7.5]) {
    G.ctx.beginPath();
    if (fp.x > .5) {
      G.ctx.moveTo(ex - 1.5, -44.5);
      G.ctx.lineTo(ex + 1.5, -41.5);
      G.ctx.moveTo(ex + 1.5, -44.5);
      G.ctx.lineTo(ex - 1.5, -41.5);
      G.ctx.stroke();
    } else if (fp.eo < .35) {
      if (fp.ec > 0) G.ctx.arc(ex - .5, -43, 1.6, Math.PI, 0);else {
        G.ctx.moveTo(ex - 2, -44);
        G.ctx.lineTo(ex + 1, -43);
      }
      G.ctx.stroke();
    } else {
      G.ctx.ellipse(ex, -43, 1.4, Math.max(.25, 1.4 * fp.eo * blink), 0, 0, 7);
      G.ctx.fill();
    }
  }
  // 입: 곡선(+웃음/-찡그림), 벌리면 아래쪽을 한 번 더 그려 채움
  const my = -39,
    cy = my + fp.mc * 2.6;
  G.ctx.beginPath();
  G.ctx.moveTo(2.4, my);
  G.ctx.quadraticCurveTo(5, cy, 7.6, my);
  if (fp.mo > .05) {
    G.ctx.quadraticCurveTo(5, cy + fp.mo * 4, 2.4, my);
    G.ctx.fill();
  }
  G.ctx.stroke();
  if (fp.tr > .5) {
    G.ctx.fillStyle = '#4fc3f7';
    for (let k = 0; k < 2; k++) {
      const u = (performance.now() / 320 + k * .5) % 1;
      G.ctx.beginPath();
      G.ctx.arc(3 + k * 4.5, -42 + u * 14, 1.8, 0, 7);
      G.ctx.fill();
    }
  }
  G.ctx.restore();
}
// 목도리 꼬리 사슬은 맞바람, 중력, 펄럭임과 몸의 위아래 반동을 받음
function scarfChain(an, spd, lv, dt, staged, ax, ay) {
  const n = staged ? 7 : 8,
    seg = staged ? 2.5 : 3;
  if (!an.scarf) an.scarf = Array.from({
    length: n
  }, (_, i) => {
    const x = ax - i * seg,
      y = ay + (staged ? i * seg * .6 + i * i * .04 : 0);
    return { x, y, px: x, py: y };
  });
  const ch = an.scarf,
    t = performance.now() / 1000;
  if (dt > 0) for (let i = 1; i < n; i++) {
    const p = ch[i],
      vx = (p.x - p.px) * .9,
      vy = (p.y - p.py) * .9,
      fx = -(20 + 150 * spd),
      fy = 60 + 70 * spd * Math.sin(t * 13 - i * .9) * (i / n) - lv * 4;
    p.px = p.x;
    p.py = p.y;
    p.x += vx + fx * dt * dt;
    p.y += vy + fy * dt * dt;
  }
  ch[0].x = ax;
  ch[0].y = ay;
  for (let it = 0; it < 6; it++) for (let i = 1; i < n; i++) {
    const a = ch[i - 1],
      b = ch[i],
      dx = b.x - a.x,
      dy = b.y - a.y,
      d = Math.hypot(dx, dy) || 1,
      f = (d - seg) / d;
    if (i === 1) {
      b.x -= dx * f;
      b.y -= dy * f;
    } else {
      a.x += dx * f * .5;
      a.y += dy * f * .5;
      b.x -= dx * f * .5;
      b.y -= dy * f * .5;
    }
  }
  return ch;
}
// 7단계처럼 끝으로 갈수록 처지는 곡선에 속도와 반동을 더함
function scarf(an, r, spd, lv, dt, motion, now) {
  const c = G.ctx,
    staged = G.charStage >= 7,
    ax = staged ? -4.1 : -3.5,
    ay = -34.5;
  c.strokeStyle = r.scarf;
  c.lineCap = 'round';
  c.lineJoin = 'round';
  c.lineWidth = 2.2;
  c.beginPath();
  if (motion) {
    const wind = an.scarfWind = lerp(an.scarfWind ?? spd, spd, 1 - Math.exp(-9 * dt)),
      flow = Math.min(1, wind),
      sway = Math.max(-.1, Math.min(.1, lv * .0007));
    let x = ax, y = ay;
    c.moveTo(x, y);
    for (let i = 1; i <= 6; i++) {
      const u = i / 6,
        a = lerp(.96 + .38 * u, .44 + .55 * u, flow) - .10 * Math.max(0, wind - 1) +
          u * ((.08 + .11 * flow) * Math.sin(now * 11 - 3.6 * u) - sway),
        nx = x - 2.5 * Math.cos(a),
        ny = y + 2.5 * Math.sin(a);
      c.quadraticCurveTo(x, y, (x + nx) / 2, (y + ny) / 2);
      x = nx;
      y = ny;
    }
    c.lineTo(x, y);
  } else {
    const ch = scarfChain(an, spd, lv, dt, staged, ax, ay);
    c.moveTo(ch[0].x, ch[0].y);
    for (let i = 1; i < ch.length; i++) c.lineTo(ch[i].x, ch[i].y);
  }
  c.stroke();
  c.lineWidth = 2.2;
  c.beginPath();
  c.ellipse(0, -34.5, 4.8, 1.4, 0, 0, 7);
  c.stroke();
}
// o: ph(걸음 위상), run, stun, cry, sad, cheer, veh, t, ready(카운트다운), h(점프 높이), act('push'|'pull'), actT, sprint, wx/wd(월드 좌표: 먼지용)
export function drawPerson(px, py, r, o) {
  const el = r.age === 'e',
    ch = r.age === 'c',
    fe = r.gender === 'f',
    v = o.veh;
  // 탈것에 앉았는지, 자전거형인지 구분
  const seat = v === 'moto' || v === 'cart' || v === 'wheel',
    ride = v === 'bike' || v === 'kick' || v === 'ekick';
  // 머리색·피부색은 참가자 번호로 고정해 매번 같게 함
  const hair = el ? '#d8d8d8' : HAIR[r.i % HAIR.length],
    skin = SKIN[r.i % SKIN.length];
  // 참가자별 애니메이션 상태(없으면 새로 만듦)
  const an = G.anim[r.i] || (G.anim[r.i] = {
    kind: '',
    prev: null,
    cur: null,
    w: 1,
    hair: .3,
    hv: 0,
    prevLift: 0,
    prevCos: [1, 1],
    prevH: 0,
    land: 0,
    brake: 0,
    bag: 0,
    bv: 0,
    scarf: null
  });
  // 개인 차이(보폭·팔·기울기·박자) 계수. 없으면 1
  const q = G.quirks[r.i] || {
      stride: 1,
      arm: 1,
      lean: 1,
      cad: 1
    },
    ap = AGEP[r.age] || AGEP.a;
  // 걸음에 쓸 보폭·무릎·팔 값(질주면 더 크게)
  const gp = {
    stride: ap.stride * q.stride * (o.sprint ? 1.15 : 1),
    knee: ap.knee,
    arm: ap.arm * q.arm * (o.sprint ? 1.15 : 1)
  };
  const rig = G.rigChars && rigReady(),
    run = rig ? RIG_RUN[r.foot === 'rev' && r.age === 'r' ? 'rev' : r.age] || RIG_RUN.a : undefined,
    stage = rig ? 8 : G.charStage || 3,
    motion = stage >= 8 && !v,
    lean0 = (stage >= 6 && r.age !== 'r' ? (ch ? .12 : el ? .32 : .23) : ap.lean) * q.lean * (o.sprint ? 1.4 : 1);
  // 로봇 여부와 걸음 위상(ph)을 계산
  const robo = r.age === 'r',
    ph0 = (o.ph || 0) * ap.cad * q.cad,
    STEP = Math.PI / 4;
  // 로봇은 위상을 45도 단위로 끊어 '틱틱' 끊기는 기계식 걸음
  const phi = robo ? Math.round(ph0 / STEP) * STEP : ph0,
    now = performance.now() / 1000,
    h = o.h || 0,
    canGround = motion && !(o.spr > 0 || o.ev || (o.rx && o.rx.mv) || (robo && o.chg > 0));
  // 위로 올라가는 중인지(예비 동작 판단에 씀)
  const rising = h > an.prevH;
  // 착지 감지: 공중에 있다가 내려오면 눌렸다가 살짝 늘어나며 반동(0.34초)
  const touched = an.prevH > (motion ? .5 : 3) && h <= .5;
  if (touched) {
    an.land = .34;
    if (robo && o.wx !== undefined && (!motion || an.prevH > 3)) {
      G.shake = Math.max(G.shake, .18);
      for (let k = 0; k < 10; k++) G.dust.push({
        x: o.wx + VR(-8, 8),
        d: o.wd,
        y: 1,
        vx: VR(-120, 120),
        vy: VR(40, 120),
        r: VR(.8, 1.6),
        a: 1,
        c: k % 2 ? '#ffb020' : '#ffe08a',
        g: 1
      });
    }
  }
  an.prevH = h;
  an.land = Math.max(0, an.land - G.fdt);
  // ---- 상태별 포즈 ----
  let kind,
    P,
    smoothRun = false,
    f = 'n';
  // 넘어짐: 발이 걸려 몸이 뒤로 젖혀짐(가장 먼저 검사)
  if (o.trip > 0) {
    kind = 'trip';
    const p = 1 - o.trip / (o.trip0 || 1.5),
      fa = p < .18 ? p / .18 : p < .78 ? 1 : 1 - (p - .78) / .22;
    P = pose([{
      t: -.2 * fa,
      k: .2 + .6 * fa
    }, {
      t: .1,
      k: .2
    }], [{
      u: 1.5 + .6 * fa,
      f: .2
    }, {
      u: 1.7 + .5 * fa,
      f: .15
    }], {
      rot: 1.35 * fa
    });
    f = 'x';
  } else if (o.sad) {
    kind = 'sad';
    // 우는 자세: 고개를 숙이고 팔을 얼굴 쪽으로
    P = pose([{
      t: -.05,
      k: .1
    }, {
      t: .08,
      k: .12
    }], [{
      u: 1.9,
      f: 1.9
    }, {
      u: 2.1,
      f: 1.8
    }], {
      rot: .14,
      lean: .1
    });
    f = 'cry';
  } else if (o.win) {
    kind = 'win';
    // 이긴 사람 춤: 로봇은 점프, 어린이는 깡충, 어르신은 팔 흔들기, 성인은 주먹 펌프
    const beat = Math.sin(now * (el ? 5.5 : 6.5)), wave = Math.sin(now * 7.5);
    if (robo) {
      P = pose([{ t: .08 * beat, k: .12 }, { t: -.08 * beat, k: .12 }], [
        { u: -.28 + .38 * beat, f: .35 }, { u: .28 - .38 * beat, f: .35 }
      ], { lean: .08 * beat, lift: 1.5 * Math.max(0, Math.sin(now * 6.5)), head: .1 * beat });
      if (motion) {
        const hop = Math.sin(now * 6.5);
        P.legs = P.legs.map(lg => ({ ...lg, k: .14 + .45 * Math.max(0, -hop) }));
        P.lift = 3.4 * Math.max(0, hop) ** 2;
      }
    } else if (ch) {
      const hop = Math.max(0, Math.sin(now * 8));
      P = pose([{ t: -.18, k: .42 }, { t: .18, k: .42 }], [
        { u: -2.5 + .12 * wave, f: -.1 }, { u: 2.5 - .12 * wave, f: .1 }
      ], { lift: hop * 3.2, lean: -.035 * beat, head: .035 * beat });
      if (motion) {
        const bend = .13 + .62 * Math.max(0, -Math.sin(now * 8));
        P.legs = [{ t: bend / 2 - .18, k: bend }, { t: bend / 2 + .17, k: bend }];
        P.arms[0].f = .22;
        P.lift = 5 * hop ** 2;
      }
    } else if (el) {
      P = pose([{ t: -.04, k: .09 }, { t: .04, k: .09 }], [
        { u: -2.25 + .18 * wave, f: .1 }, { u: 2.55 + .12 * wave, f: .12 }
      ], { lean: -.08 - .025 * beat, lift: .25 * beat, head: -.08 + .035 * beat });
      if (motion) {
        P.arms[1] = { u: 2.12 + .12 * wave, f: .32 };
        P.lift = 0;
      }
    } else {
      const pump = .5 + .5 * Math.sin(now * 4.2);
      P = pose([{ t: -.035, k: .08 }, { t: .035, k: .08 }], [
        { u: 1.45, f: -1.08 }, { u: 2.55 + .15 * pump, f: .12 }
      ], { lean: -.04, head: -.09 * Math.max(0, beat) });
      if (motion) P.arms = [{ u: -.35, f: .9 }, { u: 1.24 + .94 * pump, f: .45 - .18 * pump }];
    }
    f = 'happy';
  } else if (o.cheer) {
    kind = 'cheer';
    // 환호: 두 팔을 번쩍 듦
    const w = Math.sin(now * 10) * .15;
    P = pose([{
      t: -.06,
      k: .06
    }, {
      t: .06,
      k: .06
    }], [{
      u: 2.8 + w,
      f: .15
    }, {
      u: 3 - w,
      f: .1
    }], {
      lean: -.06
    });
    if (motion) {
      const pump = Math.sin(now * 8) * .18;
      P.arms = [{ u: -2.45 + pump, f: .28 }, { u: 2.15 + pump, f: .24 }];
      P.head = -.07;
    }
    f = 'happy';
  } else if (o.stun) {
    kind = 'stun';
    // 멍한 자세(스턴): 비틀거리며 팔을 흔듦
    const s = Math.sin(now * 9);
    P = pose([{
      t: -.12,
      k: .12
    }, {
      t: .14,
      k: .18
    }], [{
      u: -.25 + .1 * s,
      f: .2
    }, {
      u: .28 - .1 * s,
      f: .25
    }], {
      rot: Math.sin(now * 11) * .16,
      lean: -.05
    });
    if (motion) {
      const brace = .45 + .18 * s;
      P = pose([{ t: -.13, k: brace }, { t: .37, k: .57 }], [
        { u: -1.05 + .24 * s, f: .32 },
        { u: (el ? .37 : .93) - .18 * s, f: .42 }
      ], { rot: .09 * s, lean: robo ? .04 : .08, head: -.22 - .07 * s });
    }
    f = 'x';
  } else if (seat) {
    kind = 'seat';
    // 탈것에 앉은 자세(무릎 굽힘, 몸은 탈것 위에)
    P = pose([{
      t: 1.25,
      k: 1.35
    }, {
      t: 1.4,
      k: 1.4
    }], [{
      u: 1.1,
      f: .25
    }, {
      u: 1.25,
      f: .2
    }], {
      lean: .18,
      lift: -5
    });
    f = o.sprint ? 'focus' : 'n';
  } else if (v === 'jet') {
    kind = 'jet';
    // 제트 탈것 자세: 몸을 앞으로 기울이고 다리를 살짝 흔듦
    const s = Math.sin(now * 6) * .12;
    P = pose([{
      t: .15 + s,
      k: .45
    }, {
      t: .3 - s,
      k: .5
    }], [{
      u: .5,
      f: .9
    }, {
      u: .7,
      f: .8
    }], {
      lean: .3
    });
    f = 'focus';
  } else if (o.ready) {
    kind = 'ready';
    // 출발 준비 자세: 낮게 웅크리고 몸을 앞으로 기울임
    P = pose([{
      t: -.55,
      k: .85
    }, {
      t: .8,
      k: 1.55
    }], [{
      u: -.75,
      f: .5
    }, {
      u: .55,
      f: 1.3
    }], {
      lean: .4,
      lift: -3.2 + .35 * Math.sin(now * 5)
    });
    f = 'focus';
  } else if (h > 2 && !v) {
    kind = 'jump';
    // 높이에 따라 달리기 자세에서 공중 자세로 서서히 바꿈(30까지)
    const a = Math.min(1, h / 30);
    P = mixPose(gait(phi, gp, stage), pose([{
      t: .75,
      k: 1.9
    }, {
      t: 1,
      k: 1.75
    }], [{
      u: 2.2,
      f: .45
    }, {
      u: 2.6,
      f: .3
    }], {
      lean: .08
    }), a);
    // 예비 동작: 뛰어오르기 시작할 때는 아직 웅크린 자세가 남아 있음
    if (rising && h < 14) P = mixPose(P, pose([{
      t: -.45,
      k: 1.2
    }, {
      t: .6,
      k: 1.5
    }], [{
      u: -.7,
      f: .6
    }, {
      u: -.5,
      f: .6
    }], {
      lean: .35,
      lift: -3
    }), .8 * (1 - h / 14));
    if (motion) {
      // 점프 높이에 따라 접었던 다리를 펴서 착지를 준비함
      const air = Math.min(1, h / 18),
        tuck = ch ? 1.26 : el ? .72 : 1.04;
      const start = robo ? gait(phi, gp, stage) : runPose(phi, gp, el, ap.bob);
      start.lean = lean0;
      start.lift = 0;
      P = mixPose(start, pose([
        { t: -.16, k: tuck * .9, fa: .34 },
        { t: .72, k: tuck, fa: -.15 }
      ], [
        { u: -.72, f: .63 },
        { u: el ? .66 : 1.36, f: .68 }
      ], { lean: .12, head: -.07 }), air * (2 - air));
    }
  } else if (o.run) {
    kind = ride ? 'ride' : 'run';
    smoothRun = canGround;
    // 달리기: 걸음 자세. 탈것에 타면 앉은 자세로 바꿈
    P = smoothRun ? runningBody(ph0, phi, gp, r.age, robo ? lean0 + .22 : lean0, run) : gait(phi, ride ? {
      stride: .6,
      knee: .8,
      arm: .2
    } : gp, stage);
    if (motion && !smoothRun && !robo) P = runPose(phi, gp, el, ap.bob);
    if (ride) {
      P.arms = [{
        u: 1.15,
        f: .3
      }, {
        u: 1.3,
        f: .25
      }];
      P.lean = .2;
    } else if (!smoothRun) {
      P.lean = lean0;
      // 반동: 디딘 발이 땅에 붙게 맞추고, 두 발이 뜨는 순간 살짝 떠오름. 머리는 반 박자 늦게 끄덕임
      if (!motion || robo) {
        const m = motion ? 0 : Math.max(footY(P.legs[0], 0), footY(P.legs[1], 1));
        P.lift = m + ap.bob * 3.2 * Math.max(0, (Math.abs(Math.sin(phi)) - .55) / .45);
      }
      P.head = .07 * ap.bob * Math.cos(2 * phi - .9);
    }
    // 밀치기·당기기 동작: 손을 앞으로 뻗거나 몸 쪽으로 당김
    if (o.act === 'push') {
      const e = Math.min(1, (.4 - (o.actT || 0)) / .12);
      P.arms = [{
        u: lerp(P.arms[0].u, 1.45, e),
        f: lerp(P.arms[0].f, .05, e)
      }, {
        u: lerp(P.arms[1].u, 1.55, e),
        f: lerp(P.arms[1].f, 0, e)
      }];
      P.lean += .15 * e;
      f = 'focus';
    } else if (o.act === 'pull') {
      P.arms = [{
        u: 1.2,
        f: .9
      }, {
        u: 1.35,
        f: .8
      }];
      P.lean -= .12;
      f = 'focus';
    } else if (o.cry) f = 'cry';else if (o.sprint) f = 'focus';
    if (o.act) kind += '-' + o.act;
  } else {
    kind = 'stand';
    // 가만히 서 있는 자세: 숨 쉬듯 몸이 천천히 오르내림
    const b = Math.sin(now * 2.4);
    P = pose([{
      t: stage >= 6 ? -.15 : stage >= 4 ? 0 : -.05,
      k: stage >= 6 ? .14 : stage >= 4 ? 0 : .06,
      fa: 0
    }, {
      t: stage >= 6 ? .1 : stage >= 4 ? 0 : .06,
      k: stage >= 6 ? .12 : stage >= 4 ? 0 : .08,
      fa: 0
    }], [{
      u: -.1 + .03 * b,
      f: .25
    }, {
      u: .12 - .03 * b,
      f: .3
    }], {
      lift: .3 * b,
      lean: stage >= 6 ? (el ? .19 : ch ? -.015 : .015) : el ? .2 : 0
    });
    if (motion) {
      P.lift = 0;
      P.sy = 1 + .012 * b;
      P.head = .035 * b;
    }
  }
  // 우는 중이면 슬픈 자세가 아니어도 우는 표정으로
  if (o.cry && !o.sad && f === 'n') f = 'cry';
  // 로봇 뽐내기: 몸을 좌우로 흔들고 팔을 번갈아 들어 올림
  if (robo && o.swagger) {
    const beat = Math.sin(now * 5.5), bounce = Math.max(0, Math.sin(now * 5.5));
    P.lean += .11 * beat;
    if (!motion || kind !== 'win') P.lift += 1.3 * bounce;
    P.head += .16 * beat;
    P.arms = P.arms.map((arm, i) => ({ u: arm.u + (i ? -1 : 1) * .24 * beat, f: arm.f + .08 * Math.cos(now * 5.5) }));
  }
  // 로봇 전용: 상태에 따라 머리 화면 문구(REBOOT·ERROR·LOW 등)와 표정을 고름
  if (robo) {
    if (kind === 'stun' && !motion) P.rot = (vrand() - .5) * .05;
    f = o.stun ? 'reboot' : o.chg > 1.5 ? 'error' : o.chg > 0 ? 'low' : o.ovh > 0 ? 'hot' : o.cheer || o.win ? 'happy' : o.sad || f === 'cry' ? 'sad' : o.boost > 0 || f === 'focus' ? 'focus' : 'n';
    if (o.chg > 0 && kind !== 'stun') {
      P = pose([{
        t: -.05,
        k: .08
      }, {
        t: .06,
        k: .1
      }], [{
        u: -.1,
        f: .2
      }, {
        u: .1,
        f: .2
      }], {
        lean: -.03,
        lift: -1
      });
    }
  }
  // 회전 효과(spr 남은 시간만큼 한 바퀴 돎)
  if (o.spr > 0) {
    P.rot = -(1 - o.spr / (o.spr0 || .75)) * Math.PI * 2;
  }
  const grounded = canGround &&
    (kind.startsWith('run') || kind === 'stand' || kind === 'stun' || kind === 'cheer' || kind === 'win');
  // 착지 반동: 눌렸다가 늘어나는 찌그러짐(0.34초)
  if (an.land > 0) {
    const u = 1 - an.land / .34;
    if (u < .55) {
      const s = Math.sin(Math.PI * u / .55);
      P.sy *= 1 - .2 * s;
      P.sx *= 1 + .13 * s;
      if (!grounded && (!motion || kind !== 'jump')) P.lift -= 2.5 * s;
    } else {
      const s = Math.sin(Math.PI * (u - .55) / .45);
      P.sy *= 1 + .06 * s;
      P.sx *= 1 - .04 * s;
    }
  }
  if (smoothRun) plantRunFeet(P, r, ph0, phi, gp);
  else if (grounded) P.lift += groundY(P, r);
  // 상태가 바뀌면 0.25초 동안 이전 자세에서 부드럽게(천천히 시작·끝) 이어짐.
  // 달리다 멈추면(도착 후 서기·환호) 0.4초 동안 몸이 뒤로 젖혀졌다 돌아옴
  if (kind !== an.kind) {
    if (an.kind.startsWith('run') && (kind === 'stand' || kind === 'cheer')) an.brake = .4;
    an.prev = an.cur;
    an.w = an.prev ? 0 : 1;
    an.kind = kind;
  }
  // 이전 자세에서 새 자세로 넘어가는 진행도(0.25초) 갱신
  an.w = Math.min(1, an.w + G.fdt / (motion && kind === 'jump' ? .1 : .25));
  const blending = an.w < 1 && an.prev;
  if (blending) P = mixPose(an.prev, P, easeIO(an.w));
  an.brake = Math.max(0, an.brake - G.fdt);
  if (an.brake > 0) P.lean -= .3 * Math.sin(Math.PI * (1 - an.brake / .4));
  if (smoothRun && (blending || an.brake > 0) && Math.abs(P.rot) < .2) plantRunFeet(P, r, ph0, phi, gp, true);
  if (grounded && !smoothRun && (an.w < 1 || an.brake > 0 || touched)) {
    const floor = groundY(P, r);
    P.lift = touched ? floor : Math.max(P.lift, floor);
  }
  // 랜덤 이벤트(o.ev)·편집 반응(o.rx): 자세를 덮어쓰고 표정을 정함(로봇의 놀람은 ERROR 화면)
  const xf = o.ev ? evPose(o.ev.id, P, o.ev.q, now) : o.rx && o.rx.mv ? reactPose(o.rx.mv, P, o.rx.p, o.rx.a, now) : null;
  // 로봇 표정: 반응 결과가 x면 ERROR 화면, n이면 그대로 둠
  if (xf) f = robo ? xf === 'x' ? 'error' : xf === 'n' ? f : xf : xf;
  an.cur = P;
  // 머리카락 스프링: 몸이 튀면 반대로 처지고, 빠를수록 뒤로 날림
  const dl = (P.lift - an.prevLift) / Math.max(G.fdt, 1e-3),
    lv = motion ? (an.hasLift ? Math.max(-150, Math.min(150, dl)) : 0) : dl;
  an.prevLift = P.lift;
  if (motion) an.hasLift = true;
  // 속도 값(머리카락·목도리 흔들림에 씀)
  const spd = o.run ? o.sprint ? 1.5 : 1 : 0,
    target = .15 + .55 * spd + lv * .012;
  an.hv += (140 * (target - an.hair) - 11 * an.hv) * Math.min(G.fdt, .05);
  an.hair += an.hv * Math.min(G.fdt, .05);
  // 2차 동작 장신구(참가자 설정의 색, ''이면 없음). 가방은 몸이 튈 때 한 박자 늦게 출렁임
  const hasBag = !robo && !!r.bag,
    hasScarf = !robo && !!r.scarf,
    sdt = Math.min(G.fdt, 1 / 30);
  // 이 스프링 값은 가방 말고도 비니 방울, 로봇 안테나·푯말·탱크 액체 흔들림에 같이 씀
  an.bv += (160 * (-lv * .02 - an.bag) - 9 * an.bv) * sdt;
  an.bag += an.bv * sdt;
  // 캐릭터 크기 배율(어린이는 작게)
  const sc = 1.15 * (ch && !rig ? .82 : 1);
  // 속도선: 질주 중 몸 뒤로
  if (o.sprint && o.run && !seat) {
    G.ctx.strokeStyle = 'rgba(255,255,255,.85)';
    G.ctx.lineWidth = 2;
    for (let k = 0; k < 3; k++) {
      const u = (now * 2.3 + k * .37 + r.i * .13) % 1;
      G.ctx.globalAlpha = (1 - u) * .7;
      const y = py - (12 + k * 13) * sc,
        x0 = px - 16 * sc - u * 40;
      G.ctx.beginPath();
      G.ctx.moveTo(x0, y);
      G.ctx.lineTo(x0 - (14 + k * 6), y);
      G.ctx.stroke();
    }
    G.ctx.globalAlpha = 1;
  }
  G.ctx.save();
  G.ctx.translate(px, py);
  G.ctx.scale(o.flip ? -sc : sc, sc);
  G.ctx.lineCap = 'round';
  // 탈것이 있으면 몸보다 먼저 그림
  if (v) drawVeh(v, o.t || 0);
  // 탈것마다 몸을 올리는 높이
  G.ctx.translate(0, -({
    bike: 6,
    moto: 7,
    cart: 6,
    wheel: 5
  }[v] || 0));
  let feet = [],
    hand = [0, 0];
  if (rig) {
    const hasCane = el && !v && !o.sad && !o.cheer && r.cane !== 'none' && !(o.ev && evNoCane(o.ev.id, o.ev.q));
    feet = drawRig(P, r, o, { kind, grounded, smoothRun, ph0, phi, gp, run, runFootX, now, f, hair, scale: sc,
      cane: hasCane ? r.cane || 'wood' : '', blending: blending ? easeIO(an.w) : null });
  }
  G.ctx.translate(0, -P.lift);
  G.ctx.rotate(P.rot);
  // 6단계 기울기는 허리가 아니라 발목을 축으로 몸 전체에 적용
  if (stage >= 6 && !(robo && (grounded || (motion && kind === 'jump')))) {
    G.ctx.translate(0, -14);
    G.ctx.rotate(P.lean);
    G.ctx.translate(0, 14);
  }
  G.ctx.scale(P.sx, P.sy);
  // 발 위치와 손 위치를 기록해 두었다가 흙먼지·지팡이에 씀
  // 몸 그리기: 로봇은 robot.js, 사람은 아래 블록
  if (!rig && robo) robotBody(P, r, o, f, now);else if (!rig) {
    // 다리: 뒤쪽은 한 톤 어둡게
    for (let s = 0; s < 2; s++) {
      const lg = P.legs[s],
        e = humanLimb(HIPS[s], -14, lg.t, LEG, lg.t - lg.k, LEG, 5.4, 3.7, 2.4, s ? '#2c3e50' : shade('#34495e', .35));
      G.ctx.fillStyle = s ? '#1e2b33' : '#1b2730';
      G.ctx.beginPath();
      const fa = grounded ? soleAngle(P, lg) : stage >= 4 ? (lg.fa || 0) : (lg.t - lg.k) * -.35;
      G.ctx.ellipse(e[0] + 1.6, e[1], 4.5, 2, fa, 0, 7);
      G.ctx.fill();
      // 신발 장비가 있으면 발 모양을 덧그림
      if (r.shoe) {
        const k = fk(HIPS[s], -14, lg.t, LEG, lg.t - lg.k, LEG);
        shoe(r.shoe, r.shoeC, k[0], k[1], k[2], k[3], fa, !s);
      }
      feet.push(e);
    }
    // 상체(몸통·팔·머리)는 기울기를 적용한 좌표계에서 그림
    G.ctx.save();
    if (stage < 6) {
      G.ctx.translate(0, -14);
      G.ctx.rotate(P.lean);
      G.ctx.translate(0, 14);
    }
    // 여자는 어깨·허리를 좁게(sw)
    const sw = fe ? .76 : 1;
    const rearShoulder = [-5.2 * sw, -30.2];
    const rearHand = humanLimb(rearShoulder[0], rearShoulder[1], P.arms[0].u, ARM1, P.arms[0].u + P.arms[0].f, ARM2, 4.2, 3.1, 2.3, shade(skin, .22));
    G.ctx.beginPath();
    G.ctx.ellipse(rearHand[0] + .35, rearHand[1], 1.8, 1.45, P.arms[0].u + P.arms[0].f, 0, 7);
    G.ctx.fill();
    // 가방: 어깨에 멘 모습, 몸이 튈 때 한 박자 늦게 출렁임
    const bagY = motion ? Math.max(-2, Math.min(2, an.bag)) : an.bag;
    if (hasBag) {
      G.ctx.save();
      G.ctx.translate(-8, -27 + bagY);
      G.ctx.rotate(bagY * .04);
      G.ctx.fillStyle = r.bag;
      rr(-4, -6, 7, 12, 2);
      G.ctx.fill();
      G.ctx.fillStyle = 'rgba(0,0,0,.2)';
      G.ctx.fillRect(-4, -1, 7, 1.2);
      G.ctx.restore();
    }
    // 여자 긴 머리: 뒤쪽에 그림
    if (fe) {
      G.ctx.save();
      if (P.headDrop) G.ctx.translate(0, P.headDrop);
      G.ctx.translate(-8, -47);
      G.ctx.rotate(an.hair);
      G.ctx.fillStyle = hair;
      rr(-4, 0, 8, 20, 3);
      G.ctx.fill();
      G.ctx.restore();
    }
    // 목
    G.ctx.fillStyle = shade(skin, .12);
    rr(-2.3, -37, 4.6, 7, 2.2);
    G.ctx.fill();
    G.ctx.fillStyle = r.color;
    G.ctx.beginPath();
    G.ctx.ellipse(-5.2 * sw, -30.2, 1.8, 2.5, 0, 0, 7);
    G.ctx.fill();
    G.ctx.fillStyle = r.color;
    // 상의 몸통(허리 곡선으로 그림)
    const waist = ch ? 5.7 : el ? 5.1 : 4.8;
    G.ctx.beginPath();
    G.ctx.moveTo(-6.2 * sw, -32.5);
    G.ctx.bezierCurveTo(-6.8 * sw, -29, -6.1, -25, -waist, -21.5);
    G.ctx.bezierCurveTo(ch ? -6.1 : -5.7, -18.8, -6.2, -16, -6.2, -14.2);
    G.ctx.quadraticCurveTo(-3.1, -12.7, 0, -13.4);
    G.ctx.quadraticCurveTo(3.2, -12.7, 5.8, -14.2);
    G.ctx.bezierCurveTo(5.7, -17, 5.3, -19.1, waist, -21.5);
    G.ctx.bezierCurveTo(6.8, -25, 6.8 * sw, -29, 7.2 * sw, -32.5);
    G.ctx.quadraticCurveTo(.5, -34, -6.2 * sw, -32.5);
    G.ctx.closePath();
    G.ctx.fill();
    // 7단계 가방끈은 어깨에서 가방 윗부분까지 몸을 따라 붙임
    if (stage >= 7 && hasBag) {
      G.ctx.strokeStyle = shade(r.bag, .2);
      G.ctx.lineWidth = 1.3;
      G.ctx.beginPath();
      G.ctx.moveTo(-5.2 * sw, -32.5);
      if (motion) {
        // 가방과 끈이 서로 다른 점에서 움직이지 않도록 윗모서리에 끝을 고정함
        const a = bagY * .04;
        G.ctx.quadraticCurveTo(-6.4, -33 + bagY * .5, -8 + 2 * Math.cos(a) + 5 * Math.sin(a),
          -27 + bagY + 2 * Math.sin(a) - 5 * Math.cos(a));
      } else G.ctx.quadraticCurveTo(-7.2, -29.5 + an.bag, -5.2, -23 + an.bag);
      G.ctx.stroke();
    }
    // 하의 띠(짙은 색 밴드)
    G.ctx.fillStyle = '#34495e';
    G.ctx.beginPath();
    G.ctx.moveTo(-5.8, -16.1);
    G.ctx.quadraticCurveTo(0, -14.5, 5.7, -16.1);
    G.ctx.lineTo(5.8, -13.7);
    G.ctx.quadraticCurveTo(0, -12.6, -5.8, -13.7);
    G.ctx.closePath();
    G.ctx.fill();
    // 여자 옷자락: 달릴 때·이길 때 펄럭임
    if (fe) {
      const fl = o.run && !seat ? 2 + 2.5 * Math.abs(Math.sin(2 * phi)) + (o.sprint ? 1.5 : 0) : o.win ? 2 + 1.4 * Math.abs(Math.sin(now * 7.5)) : 0;
      G.ctx.fillStyle = r.color;
      G.ctx.beginPath();
      G.ctx.moveTo(-5.4, -18);
      G.ctx.quadraticCurveTo(0, -17.2, 5.5, -18);
      G.ctx.lineTo(11 + fl * .6, -7 + fl * .15);
      G.ctx.quadraticCurveTo(0, -5.9 - fl * .1, -11 - fl * 1.4, -7 - fl * .5);
      G.ctx.closePath();
      G.ctx.fill();
    }
    // 머리 회전: 목 위치(-36)를 축으로 P.head만큼 기울임
    if (P.headDrop) {
      G.ctx.save();
      G.ctx.translate(0, P.headDrop);
    }
    G.ctx.save();
    G.ctx.translate(0, -36);
    G.ctx.rotate(P.head);
    G.ctx.translate(0, 36);
    // 얼굴: 피부색 원, 머리카락 호, 앞머리 사각형 순서로 그림
    G.ctx.fillStyle = skin;
    G.ctx.beginPath();
    G.ctx.arc(0, -44, 8.5, 0, 7);
    G.ctx.fill();
    G.ctx.fillStyle = hair;
    G.ctx.beginPath();
    G.ctx.arc(0, -45, 9, Math.PI * 1.02, Math.PI * 1.98);
    G.ctx.fill();
    G.ctx.fillRect(-9, -46, 5, 5);
    // 모자(장신구)
    if (r.hat) hat(r.hat, r.hatC, Math.max(-4, Math.min(4, an.bag * 6)));
    G.ctx.restore();
    // 표정(눈·입·눈물)을 얼굴 위에 그림
    face(f, P.head, an, r.i);
    if (P.headDrop) G.ctx.restore();
    // 목도리 흔들림 그리기(장비가 있을 때)
    if (hasScarf) scarf(an, r, spd, lv, sdt, motion, now);
    // 앞쪽 어깨 장식(옷 색 원)
    G.ctx.fillStyle = r.color;
    G.ctx.beginPath();
    G.ctx.arc(5 * sw, -30, 2.9, 0, 7);
    G.ctx.fill();
    // 앞팔 그리기. 손 위치는 hand에 저장해 지팡이·소품에 씀
    hand = humanLimb(5 * sw, -30, P.arms[1].u, ARM1, P.arms[1].u + P.arms[1].f, ARM2, 4.2, 3.1, 2.3, skin);
    G.ctx.beginPath();
    G.ctx.ellipse(hand[0] + .35, hand[1], 1.9, 1.55, P.arms[1].u + P.arms[1].f, 0, 7);
    G.ctx.fill();
    G.ctx.restore();
  }
  // 어르신 지팡이(걸어갈 때만): 앞손에서 땅까지
  const motionCane = !rig && el && (grounded || (motion && kind === 'jump')) &&
    !o.cheer && (!o.win || r.cane) && !(o.ev && evNoCane(o.ev.id, o.ev.q));
  if (!rig && !motionCane && el && o.win && !v && r.cane && !(o.ev && evNoCane(o.ev.id, o.ev.q))) {
    const a = P.lean,
      hx = hand[0] * Math.cos(a) - (hand[1] + 14) * Math.sin(a),
      hy = hand[0] * Math.sin(a) + (hand[1] + 14) * Math.cos(a) - 14,
      sway = Math.sin(now * 7.5) * 2.4;
    cane(r.cane, r.caneC, hx, hy, hx + 7 + sway, -61 + sway * .45);
  } else if (!rig && !motionCane && el && !v && !o.sad && !o.cheer && !o.win && !(o.ev && evNoCane(o.ev.id, o.ev.q))) {
    const a = P.lean,
      hx = hand[0] * Math.cos(a) - (hand[1] + 14) * Math.sin(a),
      hy = hand[0] * Math.sin(a) + (hand[1] + 14) * Math.cos(a) - 14;
    cane(r.cane, r.caneC, hx, hy, hx + 3.5, P.lift / P.sy);
  }
  // 랜덤 이벤트 소품이 있으면 몸 변환 안에서 그림
  if (o.ev) evProp(o.ev.id, P, o.ev.q, now, r, robo);
  G.ctx.restore();
  if (motionCane) {
    // 달릴 때는 손 바로 앞을 짚고, 점프하거나 이기면 지팡이를 들어 올림
    const [hx, handY] = bodyPoint(P, hand[0], hand[1], P.lean),
      hy = handY - P.lift,
      tip = r.cane === 'umbrella' ? .65 : 1.35,
      running = kind.startsWith('run'),
      a = kind === 'win' ? 2.62 + .13 * Math.sin(now * 7.5) : kind === 'jump' ? .43 : .18,
      length = 20,
      dy = kind === 'win' || kind === 'jump' ? length * Math.cos(a) :
        Math.max(-length, Math.min(length * Math.cos(a), -tip - hy)),
      gx = hx + (running ? 1.2 + .6 * Math.sin(2 * phi) : Math.sqrt(Math.max(0, length ** 2 - dy ** 2)));
    G.ctx.save();
    G.ctx.translate(px, py);
    G.ctx.scale(o.flip ? -sc : sc, sc);
    cane(r.cane, r.caneC, hx, hy, gx, running ? -tip : hy + dy);
    G.ctx.restore();
  }
  // 흙먼지: 발이 땅을 딛는 순간(허벅지가 뒤로 가기 시작) 월드 좌표에 생성
  // 과열·재부팅 연기
  if (robo && o.wx !== undefined && (o.ovh > 0 || o.stun) && G.fdt > 0 && vrand() < G.fdt * 14 && G.dust.length < 300) G.dust.push({
    x: o.wx + VR(-6, 6),
    d: o.wd,
    y: 52 * sc,
    vx: VR(-25, -5),
    vy: VR(25, 45),
    r: VR(2, 3.5),
    a: .9,
    c: '#8d99a3',
    g: -1
  });
  // 달리는 중 발이 땅을 딛는 순간 흙먼지 생성(사람 달리기만)
  if (o.wx !== undefined && o.run && !v && !robo && h <= .5 && G.fdt > 0) {
    for (let s = 0; s < 2; s++) {
      // 8단계는 걸음 주기가 시작되는 순간에 앞발을 디딤
      const cs = Math.cos(phi + s * Math.PI + (motion ? Math.PI / 2 : 0));
      if (an.prevCos[s] > 0 && cs <= 0 && G.dust.length < 300) for (let k = 0; k < 3; k++) G.dust.push({
        x: o.wx + feet[s][0] * sc * (rig && o.flip ? -1 : 1),
        d: o.wd,
        y: 0,
        vx: -VR(20, 70),
        vy: VR(10, 35),
        r: VR(1.5, 3),
        a: 1
      });
      an.prevCos[s] = cs;
    }
  }
}
