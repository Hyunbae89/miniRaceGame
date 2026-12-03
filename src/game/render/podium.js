// 시상식: 시상대·꼴등 표지판·말풍선, 결과산출 조명(스포트라이트), 색종이.
import { COLORS } from "../constants.js";
import { drawPerson } from "./character.js";
import { bubble } from "./race.js";
import { G } from "../state.js";
import { VR, fitText, hsh, ink, rr, backOut, bounceOut, lerp } from "../util.js";
// 등장 순서: 응원단(0~1.4초) → 3·2·1위 착지(OFF만큼 늦춤) → 꼴찌(LT초부터 걸어 들어옴)
const OFF = 1.2, LT = OFF + 2.4;
// 시상식 색종이: 2.9+OFF초가 넘으면 매 프레임 3장씩 떨어뜨림
export function podiumStep(dt) {
  if (G.snapT > 0) G.snapT -= dt;
  // 순위표가 덮는 동안 그림 영역을 0.2초쯤에 걸쳐 왼쪽 64%로(녹화·내보내기 중엔 가운데 그대로)
  G.podK = lerp(G.podK || 0, G.podPanel && !G.rec && !G.exporting ? 1 : 0, Math.min(1, dt * 10));
  if (G.pt > 2.9 + OFF) for (let k = 0; k < 3; k++) G.conf.push({
    x: VR(0, G.W),
    y: -10,
    vx: VR(-40, 40),
    vy: VR(90, 170),
    // 색종이 10장 중 4장은 우승자 옷 색
    c: G.fin[0] && VR(0, 1) < .4 ? G.fin[0].color : COLORS[Math.floor(VR(0, 8))],
    a: VR(0, 6)
  });
  // 색종이 위치·회전을 갱신하고, 화면 아래로 나간 것은 지움
  for (const c of G.conf) {
    c.x += c.vx * dt;
    c.y += c.vy * dt;
    c.a += dt * 5;
  }
  G.conf = G.conf.filter(c => c.y < G.H + 10);
}
// 조명 세기: t0초부터 0.6초 페이드인 → 4.5초 유지 → 0.6초 페이드아웃 후 전체 컬러로 복귀
const SPOT_FI = .6,
  SPOT_HOLD = 4.5,
  SPOT_T0 = { first: 3.4 + OFF, last: LT + 1.6, nth: 3 + OFF };
// t0 시점에 켠 조명의 현재 세기(0~1)
export function spotA(t0) {
  return Math.min((G.pt - t0) / SPOT_FI, (t0 + SPOT_FI + SPOT_HOLD + SPOT_FI - G.pt) / SPOT_FI);
}
// 녹화(MP4·GIF)를 끝낼 시상식 시각: 결과산출 조명이 완전히 꺼지고 2초 뒤
export function podiumEnd() {
  return (SPOT_T0[G.want] ?? SPOT_T0.first) + SPOT_FI * 2 + SPOT_HOLD + 2;
}
// 원형 스포트라이트: 배경을 흑백·어둡게 덮고 원 안만 컬러로 확대해 보여 줌
export function spotlight(cx, cy, rad, a) {
  a = Math.max(0, Math.min(1, a));
  if (a <= 0) return;
  const e = 1 - (1 - a) * (1 - a);
  // 배경 복사본 캔버스(처음 한 번만 만들고 재사용)
  // 크기는 캔버스 전체(순위표 때문에 시상식 그림 영역 G.W가 좁아져도 어둡게 덮는 막은 전체 폭)
  const cw = G.cv.width;
  if (!G.sp) G.sp = document.createElement('canvas');
  if (G.sp.width !== cw || G.sp.height !== G.H) {
    G.sp.width = cw;
    G.sp.height = G.H;
  }
  const s = G.sp.getContext('2d');
  s.clearRect(0, 0, cw, G.H);
  s.drawImage(G.cv, 0, 0);
  // 전체 화면을 흑백·어둡게 깔아 두고, 세기 e만큼 보이게 함
  G.ctx.save();
  G.ctx.globalAlpha = e;
  if ('filter' in G.ctx) {
    G.ctx.filter = 'grayscale(1) brightness(.55)';
    G.ctx.drawImage(G.sp, 0, 0);
    G.ctx.filter = 'none';
  } else {
    G.ctx.fillStyle = 'rgba(0,0,0,.6)';
    G.ctx.fillRect(0, 0, cw, G.H);
  }
  G.ctx.restore();
  // 원 안 확대 배율(켜질 때 커졌다 조금 줄어듦)
  const z = 1 + .25 * e,
    r = rad * (.85 + .15 * e) * z;
  // 원 모양으로 잘라 확대한 컬러 배경을 그림
  G.ctx.save();
  G.ctx.beginPath();
  G.ctx.arc(cx, cy, r, 0, 7);
  G.ctx.clip();
  G.ctx.translate(cx, cy);
  G.ctx.scale(z, z);
  G.ctx.drawImage(G.sp, -cx, -cy);
  G.ctx.restore();
  // 원 테두리에 노란 빛 그림자
  G.ctx.save();
  G.ctx.globalAlpha = e;
  G.ctx.strokeStyle = '#fff6c8';
  G.ctx.lineWidth = 4;
  G.ctx.shadowColor = '#ffd166';
  G.ctx.shadowBlur = 18;
  G.ctx.beginPath();
  G.ctx.arc(cx, cy, r, 0, 7);
  G.ctx.stroke();
  G.ctx.restore();
}
// 꼴찌 자리: 왼쪽에 꽂힌 '꼴등' 화살표 표지판이 캐릭터를 가리킴. 2위 시상대와 겹치지 않게 모바일 폭에선 조금 왼쪽
export function lastX() {
  const dx = Math.min(150, G.W * .23);
  return Math.max(70, Math.min(90, G.W / 2 - dx - 84));
}
// 꼴등 표지판(기둥 + 화살표 판)을 lx 위치에 그림
export function lastSign(lx) {
  const px = lx - 36,
    y0 = 304,
    y1 = 326,
    x0 = px - 22,
    x1 = px + 30;
  G.ctx.strokeStyle = '#6b4a2f';
  G.ctx.lineWidth = 5;
  G.ctx.lineCap = 'butt';
  G.ctx.beginPath();
  G.ctx.moveTo(px, y1);
  G.ctx.lineTo(px, 372);
  G.ctx.stroke();
  G.ctx.lineCap = 'round';
  G.ctx.fillStyle = '#d9b27a';
  G.ctx.strokeStyle = '#6b4a2f';
  G.ctx.lineWidth = 2;
  G.ctx.beginPath();
  G.ctx.moveTo(x0, y0);
  G.ctx.lineTo(x1 - 10, y0);
  G.ctx.lineTo(x1, (y0 + y1) / 2);
  G.ctx.lineTo(x1 - 10, y1);
  G.ctx.lineTo(x0, y1);
  G.ctx.closePath();
  G.ctx.fill();
  G.ctx.stroke();
  G.ctx.fillStyle = '#3b2a1a';
  G.ctx.textAlign = 'center';
  G.ctx.font = '15px Jua,sans-serif';
  G.ctx.fillText('꼴등', (x0 + x1 - 10) / 2, y1 - 6);
}
// 시상식 화면 한 프레임
export function drawPodium() {
  G.podPos = {};
  G.podBub = null;
  G.lastBub = null;
  G.nthBub = null;
  // 하늘 그라데이션을 배경으로 깖
  const g = G.ctx.createLinearGradient(0, 0, 0, G.H);
  g.addColorStop(0, '#26325c');
  g.addColorStop(1, '#6f86c9');
  G.ctx.fillStyle = g;
  G.ctx.fillRect(0, 0, G.W, G.H);
  // 순위표가 오른쪽을 덮으면 시상식 그림 영역을 왼쪽으로 좁힘(G.W를 잠시 바꿔 아래 배치가 모두 따라옴). 배경은 전체 폭
  const W0 = G.W;
  G.W = Math.round(lerp(W0, W0 * .64, G.podK || 0));
  try {
    podiumScene(W0);
  } finally {
    G.W = W0;
  }
}
// 시상식 그림(배경 하늘 위): 빛줄기·바닥·제목·시상대·꼴찌·N등·색종이·응원단·조명·말풍선·강조. W0은 원래 캔버스 폭
function podiumScene(W0) {
  // 뒤쪽 빛줄기 세 개(반투명, 가운데가 더 넓음)
  G.ctx.fillStyle = 'rgba(255,255,255,.07)';
  for (const lx of [G.W / 4, G.W / 2, G.W * .75]) {
    const c = G.W / 2,
      q = G.W / 4,
      mid = lx === c;
    G.ctx.beginPath();
    G.ctx.moveTo(lx - 14, 0);
    G.ctx.lineTo(lx + 14, 0);
    G.ctx.lineTo(lx + 120 * (lx - c) / q + (mid ? 70 : 0), 370);
    G.ctx.lineTo(lx - 120 * (c - lx) / q - (mid ? 70 : 0), 370);
    G.ctx.fill();
  }
  // 바닥 띠
  G.ctx.fillStyle = '#3b2f3f';
  G.ctx.fillRect(0, 360, W0, G.H - 360);
  // 제목 '시상식'
  G.ctx.textAlign = 'center';
  G.ctx.fillStyle = '#fff';
  G.ctx.font = '36px Jua,sans-serif';
  G.ctx.fillText('시상식', G.W / 2, 48);
  // 1·2·3위 시상대의 가로 위치와 높이 정하기
  const dx = Math.min(150, G.W * .23),
    slots = [{
      x: G.W / 2,
      h: 100,
      c: '#f4c430',
      d: 2.2 + OFF
    }, {
      x: G.W / 2 - dx,
      h: 70,
      c: '#c0c6cc',
      d: 1.4 + OFF
    }, {
      x: G.W / 2 + dx,
      h: 50,
      c: '#cd7f32',
      d: .6 + OFF
    }];
  // 시상대마다: 대 그리기 → 이름 → 착지 애니메이션 → 사람·말풍선·트로피
  slots.forEach((sl, k) => {
    const r = G.fin[k];
    // 빈 자리나 꼴찌(아래에서 따로 그림)는 건너뜀
    if (!r || G.n > 1 && r === G.fin[G.n - 1]) return;
    const top = 360 - sl.h;
    G.ctx.fillStyle = sl.c;
    rr(sl.x - 62, top, 124, sl.h + 4, 6);
    G.ctx.fill();
    G.ctx.fillStyle = '#1e2b33';
    G.ctx.font = '20px Jua,sans-serif';
    G.ctx.fillText(k + 1 + '위', sl.x, top + 22);
    fitText(r.name, sl.x, top + 43, 16, 112);
    // 이 사람이 도착한 뒤 경과 시간(음수면 아직 기다리는 중)
    const a = G.pt - sl.d;
    if (a < 0) return;
    // 떨어져 튕기며 착지(bounce.out), 착지 직후 0.4초 눌렸다가 넘치며 펴짐(back.out)
    const off = -320 * (1 - bounceOut(Math.min(1, a / .7))),
      sq = a > .7 ? backOut(Math.min(1, (a - .7) / .4), 3) : 1;
    // 사람 그림을 착지 변형(찌그러짐)과 함께 그림
    G.ctx.save();
    G.ctx.translate(sl.x, top + off);
    G.ctx.scale(lerp(1.15, 1, sq), lerp(.75, 1, sq));
    glowIf(r, () => drawPerson(0, 0, r, {
      win: k === 0 && a > .7,
      swagger: r.age === 'r' && a > .7,
      cheer: a > .7 && k !== 0,
      run: false
    }));
    G.ctx.restore();
    // 등장 뒤 이름표를 머리 위에 띄움
    if (a > .7) {
      G.ctx.font = '19px Jua,sans-serif';
      const tw = G.ctx.measureText(r.name).width + 16;
      G.ctx.fillStyle = r.color;
      rr(sl.x - tw / 2, top + off - 80, tw, 22, 10);
      G.ctx.fill();
      G.ctx.fillStyle = ink(r.color);
      G.ctx.fillText(r.name, sl.x, top + off - 63);
      if (k === 0) {
        // 트로피가 커지며 튀어나옴(back.out)
        G.ctx.save();
        G.ctx.translate(sl.x + 30, top + off - 30);
        G.ctx.scale(backOut(Math.min(1, (a - .7) / .6), 2.5), backOut(Math.min(1, (a - .7) / .6), 2.5));
        G.ctx.font = '30px sans-serif';
        G.ctx.fillText('🏆', 0, 10);
        G.ctx.restore();
        G.podBub = {
          x: sl.x,
          y: top + off - 88
        };
      }
      if (k >= 0) {
        G.podPos[k + 1] = { x: sl.x, y: top + off - 84 };
      }
    }
  });
  // 꼴찌: 오른쪽 아래 방향에서 걸어 들어와 꼴등 표지판 앞에서 멈춤
  if (G.n > 1 && G.fin[G.n - 1]) {
    const lx = lastX(),
      r = G.fin[G.n - 1],
      u = Math.min(1, Math.max(0, (G.pt - LT) / 1.6)),
      x = -40 + (lx + 40) * u,
      walk = u < 1;
    // 꼴찌 쪽 어두운 바닥 삼각형
    G.ctx.fillStyle = '#2a3350';
    G.ctx.beginPath();
    G.ctx.moveTo(0, 200);
    G.ctx.lineTo(150, 372);
    G.ctx.lineTo(0, 372);
    G.ctx.fill();
    lastSign(lx);
    const fy = 372;
    // 멈춘 뒤 로봇이 아니면 발밑에 파란 눈물 웅덩이를 그림
    if (!walk && r.age !== 'r') {
      G.ctx.fillStyle = 'rgba(79,195,247,.5)';
      G.ctx.beginPath();
      G.ctx.ellipse(x + 6, 374, Math.max(0, Math.min(34, (G.pt - LT - 1.6) * 14)), 6, 0, 0, 7);
      G.ctx.fill();
    }
    // 꼴찌 캐릭터: 걷는 중이면 걸음, 멈추면 우는 자세
    glowIf(r, () => drawPerson(x, fy, r, {
      run: walk,
      ph: G.pt * 14,
      cry: true,
      sad: !walk
    }));
    // 꼴찌: 이름표 '이름(꼴등)' + 말풍선(조명 효과 위에 그리도록 위치만 기억)
    if (!walk) {
      const lb = r.name;
      G.ctx.textAlign = 'center';
      G.ctx.font = '17px Jua,sans-serif';
      const tw = G.ctx.measureText(lb).width + 16;
      G.ctx.fillStyle = r.color;
      rr(x - tw / 2, fy - 98, tw, 22, 10);
      G.ctx.fill();
      G.ctx.fillStyle = ink(r.color);
      G.ctx.fillText(lb, x, fy - 81);
      G.lastBub = {
        x: x,
        y: fy - 106,
        t: r.age === 'r' ? '삐빅… 패배 감지' : '흑흑…'
      };
      G.podPos[G.n] = { x: x, y: fy - 104 };
    }
  }
  // N등 원함(4등부터): 꼴등 자리와 대칭으로 오른쪽에서 걸어 들어와 'N등' 표지판 옆에 섬
  const N = G.wantN;
  if (G.want === 'nth' && N > 3 && N < G.n && G.fin[N - 1]) {
    const nx = G.W - lastX(),
      r = G.fin[N - 1],
      u = Math.min(1, Math.max(0, (G.pt - .6 - OFF) / 1.6)),
      x = G.W + 40 - (G.W + 40 - nx) * u,
      walk = u < 1,
      fy = 372;
    G.ctx.fillStyle = '#2a3350';
    G.ctx.beginPath();
    G.ctx.moveTo(G.W, 200);
    G.ctx.lineTo(G.W - 150, 372);
    G.ctx.lineTo(G.W, 372);
    G.ctx.fill();
    // 오른쪽 표지판은 왼쪽 것을 좌우 뒤집어 그림(같은 그림을 재사용)
    G.ctx.save();
    G.ctx.translate(G.W, 0);
    G.ctx.scale(-1, 1);
    lastSign(lastX());
    G.ctx.restore();
    // 뒤집어 그린 표지판 위에 글자만 바로 다시 씀
    const sx = nx + 36 - 4;
    G.ctx.fillStyle = '#d9b27a';
    G.ctx.fillRect(sx - 16, 308, 32, 15);
    G.ctx.fillStyle = '#3b2a1a';
    G.ctx.textAlign = 'center';
    G.ctx.font = '15px Jua,sans-serif';
    G.ctx.fillText(N + '등', sx, 320);
    G.ctx.save();
    G.ctx.translate(x, 0);
    G.ctx.scale(walk ? -1 : 1, 1);
    glowIf(r, () => drawPerson(0, fy, r, { run: walk, ph: G.pt * 14, cheer: !walk }));
    G.ctx.restore();
    if (!walk) {
      G.ctx.textAlign = 'center';
      G.ctx.font = '17px Jua,sans-serif';
      const tw = G.ctx.measureText(r.name).width + 16;
      G.ctx.fillStyle = r.color;
      rr(x - tw / 2, fy - 98, tw, 22, 10);
      G.ctx.fill();
      G.ctx.fillStyle = ink(r.color);
      G.ctx.fillText(r.name, x, fy - 81);
      G.podPos[N] = { x: x, y: fy - 104 };
      G.nthBub = { x: x, y: fy - 106, t: r.age === 'r' ? N + '위 확인. 나쁘지 않음' : '제가 ' + N + '등이에요!' };
    }
  }
  // 색종이 그리기
  for (const c of G.conf) {
    G.ctx.save();
    G.ctx.translate(c.x, c.y);
    G.ctx.rotate(c.a);
    G.ctx.fillStyle = c.c;
    G.ctx.fillRect(-4, -2, 8, 4);
    G.ctx.restore();
  }
  // 응원단은 사람들 중 맨 위에 그림(조명 흑백 처리 전)
  cheerCrowd();
  pressCams();
  // 응원 포커스: 1등 원함이면 1위, 꼴등 원함이면 꼴찌에게 컬러 조명, 나머지는 흑백
  // N등 원함: 2·3등은 그 시상대, 4등부터는 오른쪽에서 걸어 들어온 자리
  const nd = Math.min(150, G.W * .23);
  if (G.want === 'nth' && G.fin[N - 1]) {
    if (N <= 3) spotlight(G.W / 2 + (N === 2 ? -nd : nd), 360 - (N === 2 ? 70 : 50) - 40, 72, spotA(SPOT_T0.nth));else spotlight(G.W - lastX() + 8, 328, 90, spotA(SPOT_T0.nth));
  } else if (G.want === 'first' && G.fin[0]) spotlight(G.W / 2, 360 - 100 - 40, 72, spotA(SPOT_T0.first));else if (G.want === 'last' && G.n > 1 && G.fin[G.n - 1]) spotlight(lastX() - 8, 328, 90, spotA(SPOT_T0.last));
  // 말풍선들: 1위, 꼴찌, N등
  if (G.podBub && G.winLine) bubble(G.podBub.x, G.podBub.y, G.winLine);
  if (G.lastBub) bubble(G.lastBub.x, G.lastBub.y, G.lastBub.t);
  if (G.nthBub) bubble(G.nthBub.x, G.nthBub.y, G.nthBub.t);
  // 결과에서 고른 사람 강조(마지막에 그려 위에 보이게)
  podiumFocusMark();
}
// 응원단: 4명 이상일 때 시상대(1·2·3위)·꼴찌·N등 원함 대상이 아닌 사람들이 시상대 아래 바닥에 작게(앞줄 0.7배, 뒷줄 0.6배) 늘어서 응원.
// 시상식 맨 처음(0~1.4초) 가까운 쪽 옆에서 걸어 들어옴. 이름표는 생략
function cheerCrowd() {
  if (G.n < 4) return;
  const N = Math.min(G.wantN, G.n - 1),
    skip = new Set([G.fin[0], G.fin[1], G.fin[2], G.fin[G.n - 1], G.want === 'nth' && N > 3 ? G.fin[N - 1] : null]),
    list = G.fin.filter((r) => r && !skip.has(r));
  if (!list.length) return;
  // 자리: 시상대 아래 바닥 띠에서 꼴찌(왼쪽)와 N등(오른쪽) 사이에 고르게(시상대·이름표·말풍선과 안 겹침).
  // 한 줄에 36px 간격으로 다 못 서면(좁은 모바일) 두 줄: 뒷줄은 조금 위·작게
  const x0 = lastX() + 60, x1 = G.W - lastX() - 60, cap = Math.max(1, Math.floor((x1 - x0) / 36)),
    rows = list.length > cap ? 2 : 1, per = Math.ceil(list.length / rows);
  const at = (u) => lerp(x0, x1, u);
  const spots = list.map((r, k) => {
    const row = Math.floor(k / per), j = k - row * per, m = Math.min(per, list.length - row * per);
    return { r, row, x: at((j + (row ? .9 : .5)) / (m + (row ? .4 : 0))), k };
  }).sort((a, b) => b.row - a.row);
  for (const sp of spots) {
    const sc = sp.row ? .6 : .7, y = sp.row ? 396 : 412,
      a = Math.min(1, Math.max(0, (G.pt - sp.k * .03) / 1)),
      from = sp.x < G.W / 2 ? -30 : G.W + 30,
      x = lerp(from, sp.x, 1 - Math.pow(1 - a, 2));
    G.ctx.save();
    G.ctx.translate(x, y);
    // 가운데보다 오른쪽(3위 쪽) 사람은 왼쪽(시상대 쪽)을 바라봄
    G.ctx.scale(sp.x > G.W / 2 ? -sc : sc, sc);
    // 걸어오는 동안은 걷기, 도착하면 박자가 서로 다른 환호
    glowIf(sp.r, () => drawPerson(0, 0, sp.r, a < 1 ? { run: true, ph: G.pt * 14 } : { cheer: true, ph: G.pt * 8 + sp.k * 1.7 }));
    G.ctx.restore();
  }
}
// 취재 카메라: 시상식 2.4+OFF초부터 위쪽 빈 하늘(제목 양옆~아래)에 7대가 차례로 튀어나와, 저마다 다른 박자로 플래시를 터뜨림.
// 위치·박자는 hsh·시간으로만 정해 경기 결과와 무관. 렌즈 위치는 G.podCams에 남겨 누르면 사진을 찍게 함(engine)
const CAMS = 7;
function pressCams() {
  G.podCams = [];
  const c = G.ctx, t0 = 2.4 + OFF;
  for (let k = 0; k < CAMS; k++) {
    const a = G.pt - t0 - k * .18;
    if (a <= 0) continue;
    // 가운데(1위 위) 카메라는 1위 말풍선과 겹치지 않게 '시상식' 글자 바로 아래에
    const mid = k === CAMS >> 1,
      s = bounceOut(Math.min(1, a / .45)),
      x = mid ? G.W / 2 : G.W * (.08 + .84 * (k + .5) / CAMS) + (hsh(k * 3.1) - .5) * 30,
      y = mid ? 80 : 92 + hsh(k * 7.3) * 46 + (k % 2 ? 18 : 0),
      tilt = (hsh(k * 5.7) - .5) * .5;
    c.save();
    c.translate(x, y);
    c.rotate(tilt);
    c.scale(s, s);
    // 몸체·셔터 단추·플래시 받침
    c.fillStyle = '#2b2d42';
    rr(-17, -11, 34, 23, 5);
    c.fill();
    c.fillRect(-12, -15, 10, 5);
    c.fillStyle = '#e4572e';
    c.fillRect(8, -14, 6, 3);
    // 렌즈(누르는 곳): 회색 테 + 파란 유리 + 반짝임
    c.fillStyle = '#8a97a3';
    c.beginPath(); c.arc(0, 1, 9, 0, 7); c.fill();
    c.fillStyle = '#1e3a5f';
    c.beginPath(); c.arc(0, 1, 6.5, 0, 7); c.fill();
    c.fillStyle = 'rgba(255,255,255,.75)';
    c.beginPath(); c.arc(-2.2, -1.4, 1.8, 0, 7); c.fill();
    // 플래시: 카메라마다 1.6~2.8초 간격, 0.14초 동안 하얗게 번쩍
    const per = 1.6 + hsh(k * 2.9) * 1.2, ph = (G.pt + hsh(k * 4.1) * per) % per;
    if (a > .45 && ph < .14) {
      const f = 1 - ph / .14;
      const g = c.createRadialGradient(-7, -13, 0, -7, -13, 40 * f + 10);
      g.addColorStop(0, 'rgba(255,255,255,.95)');
      g.addColorStop(1, 'rgba(255,255,255,0)');
      c.fillStyle = g;
      c.beginPath(); c.arc(-7, -13, 40 * f + 10, 0, 7); c.fill();
    }
    c.restore();
    G.podCams.push({ x, y: y + 1, r: 11 * s });
  }
  // 렌즈를 눌러 사진을 찍은 직후 화면 전체가 하얗게 번쩍했다 사라짐(0.4초)
  if (G.snapT > 0) {
    c.fillStyle = 'rgba(255,255,255,' + Math.min(.85, G.snapT * 2.2) + ')';
    c.fillRect(0, 0, G.W, G.H);
  }
}
// 최종 순위에서 가리키거나(G.podHover) 고른(G.podFocus, 3초) 사람이면 둘레에 노란 빛 외곽선을 둘러 그림
function glowIf(r, draw) {
  const k = G.fin.indexOf(r) + 1, f = G.podFocus,
    on = k > 0 && (G.podHover === k || !!f && f.rank === k && G.pt - f.t <= 3);
  if (on) G.ctx.filter = 'drop-shadow(0 0 1.5px #fff) drop-shadow(0 0 3px #ffd84a) drop-shadow(0 0 3px #ffd84a)';
  draw();
  if (on) G.ctx.filter = 'none';
}
// 최종 순위에서 가리키거나 고른 사람 강조: 시상식에 서 있으면 머리 위 화살표, 아니면 가운데 위에 작은 카드.
// 가리키는 동안은 계속, 고른 사람은 3초
function podiumFocusMark() {
  const f = G.podHover ? { rank: G.podHover, t: G.pt - .5 } : G.podFocus;
  if (!f || G.pt - f.t > 3) return;
  const r = G.fin[f.rank - 1];
  if (!r) return;
  const a = G.pt - f.t,
    fade = Math.min(1, a / .2, (3 - a) / .3),
    p = G.podPos[f.rank],
    c = G.ctx;
  c.save();
  c.globalAlpha = Math.max(0, fade);
  // 시상식 위치를 아는 사람은 머리 위 화살표를 위아래로 살짝 튀게 그림
  if (p) {
    const y = p.y - 14 - Math.abs(Math.sin(a * 6)) * 8;
    c.fillStyle = '#ffd84a';
    c.strokeStyle = '#1e2b33';
    c.lineWidth = 2.5;
    c.beginPath();
    c.moveTo(p.x - 11, y - 14);
    c.lineTo(p.x + 11, y - 14);
    c.lineTo(p.x, y);
    c.closePath();
    c.fill();
    c.stroke();
  } else {
    // 시상식에 없는 사람은 화면 위쪽 가운데 작은 카드로 보여 줌
    const w = 210,
      h = 64,
      x = G.W / 2 - w / 2,
      y = 62;
    c.fillStyle = 'rgba(20,30,40,.85)';
    rr(x, y, w, h, 12);
    c.fill();
    c.strokeStyle = r.color;
    c.lineWidth = 3;
    rr(x, y, w, h, 12);
    c.stroke();
    c.save();
    c.translate(x + 34, y + h - 6);
    c.scale(.62, .62);
    drawPerson(0, 0, r, { cheer: false, run: false });
    c.restore();
    c.fillStyle = '#fff';
    c.textAlign = 'left';
    c.font = '18px Jua,sans-serif';
    c.fillText(f.rank + '위 ' + r.name, x + 66, y + 28);
    c.font = '14px Jua,sans-serif';
    c.fillStyle = '#cfd8dd';
    c.fillText(r.time.toFixed(2) + '초', x + 66, y + 49);
  }
  c.restore();
}
