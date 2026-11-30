// 레이스 화면 그리기: 배경·도로·장애물·아이템·캐릭터·지도·실시간 순위·카운트다운, 말풍선.
import { GT, ITEMS, LOSE_LINES, OFF, TRACK } from "../constants.js";
import { TH, cityBg, roadPools, stars } from "./background.js";
import { focusR } from "../camera.js";
import { EV } from "../events.js";
import { drawPerson } from "./character.js";
import { bubble as evBubble, evFx } from "./events.js";
import { drawHeli } from "./heli.js";
import { drawPodium } from "./podium.js";
import { drawPreview } from "./preview.js";
import { drawBattery } from "./robot.js";
import { hx, liveRank } from "../sim/race.js";
import { G } from "../state.js";
import { VR, hsh, ink, rr } from "../util.js";
// 카운트다운 중인지(실제 경기, 또는 리플레이의 음수 시간 구간)와 남은 초
export function counting() {
  return G.state === 'count' || G.state === 'replay' && G.rp < 0;
}
// 남은 카운트다운 초: 실제 카운트다운은 G.cd, 리플레이의 음수 구간은 -G.rp
const cdLeft = () => G.state === 'count' ? G.cd : -G.rp;
// 화면 그리기 진입점: 시상식·대기 화면은 따로 그리고, 흔들림(shake) 중이면 캔버스를 떨게 한 뒤 레이스를 그림
export function draw() {
  if (G.state === 'podium') {
    drawPodium();
    return;
  }
  if (G.state === 'idle') {
    // 지도를 끌어 출발선에서 벗어나 있으면 캐릭터 없이 트랙을 그대로 그림(출발선이면 미리보기)
    if (G.camX > .5) {
      const rs = G.racers;
      G.racers = [];
      try {
        drawRace();
      } finally {
        G.racers = rs;
      }
    } else drawPreview();
    return;
  }
  if (G.shake > 0) {
    G.shake -= G.fdt;
    G.ctx.save();
    G.ctx.translate(VR(-3, 3) * G.shake * 5, VR(-3, 3) * G.shake * 5);
    drawRace();
    G.ctx.restore();
  } else drawRace();
}
// 레이스 화면 한 프레임: 하늘·배경 → 도로 → 장애물 → 캐릭터 → 지도·순위·연출
export function drawRace() {
  const th = TH(),
    sky = th.night ? ['#0b1530', '#2b3d6e'] : th.place === 'busan' ? ['#9fd3f0', '#e6f4fb'] : th.place === 'hangang' ? ['#bfe3f2', '#eef6fa'] : th.place === 'stone' ? ['#f5c58a', '#fbe6c4'] : th.trad ? ['#cfe6f0', '#f4efe0'] : ['#bfe3f2', '#eaf5ee'];
  const g = G.ctx.createLinearGradient(0, 0, 0, GT);
  g.addColorStop(0, sky[0]);
  g.addColorStop(1, sky[1]);
  G.ctx.fillStyle = g;
  G.ctx.fillRect(0, 0, G.W, G.H);
  // 밤이면 별을 먼저 그리고, 그 위에 도시 배경을 그림
  if (th.night) stars();
  cityBg(th);
  // 도로: 도심은 아스팔트+흰 실선, 전통 마을은 흙길. 낮 도심은 회색 허들 기둥과 구분되게 진한 아스팔트, 낮 한강은 주황 러닝트랙
  G.ctx.fillStyle = th.place === 'busan' ? th.night ? '#655b4d' : '#c9ad78' : th.place === 'hangang' ? th.night ? '#435044' : '#c8673f' : th.place === 'stone' ? th.night ? '#493d35' : '#98754f' : th.trad ? th.night ? '#6f6550' : '#cdb98f' : th.night ? '#4a5058' : '#646b73';
  G.ctx.fillRect(0, GT, G.W, G.GD + 20);
  if (th.trad) {
    G.ctx.fillStyle = 'rgba(90,70,40,.3)';
    G.ctx.fillRect(0, GT, G.W, 3);
    G.ctx.fillRect(0, GT + G.GD + 17, G.W, 3);
  } else {
    G.ctx.fillStyle = th.night ? '#c9ced3' : '#eef1f3';
    G.ctx.fillRect(0, GT + 1, G.W, 2);
    G.ctx.fillRect(0, GT + G.GD + 16, G.W, 2);
  }
  // 밤 도로에는 물웅덩이 반사(roadPools)를 얹음
  if (th.night) roadPools(th);
  // 도로 아래쪽 그림자 띠
  G.ctx.fillStyle = 'rgba(30,43,51,.1)';
  G.ctx.fillRect(0, GT + G.GD + 20 - 6, G.W, 6);
  // 상공의 헬기 연출(끌 수 있음)
  if (!G.noHeli) drawHeli();
  G.ctx.fillStyle = 'rgba(255,255,255,.16)';
  // 레인 사이 흰 점선을 160 간격으로 그림(화면 안에 보이는 것만)
  const s0 = Math.floor((G.camX - OFF) / 160) * 160;
  for (let wx = Math.max(0, s0); wx < G.camX + G.W; wx += 160) G.ctx.fillRect(wx - G.camX + OFF, GT, 3, G.GD + 20);
  // 출발선(x=0) 흰 띠
  let sx = -G.camX + OFF;
  G.ctx.fillStyle = '#fff';
  G.ctx.fillRect(sx - 3, GT, 6, G.GD + 20);
  // 결승선: 체크무늬를 화면에 보일 때만 그림
  sx = TRACK - G.camX + OFF;
  if (sx > -30 && sx < G.W + 30) {
    for (let k = 0; k < (G.GD + 20) / 10; k++) for (let c = 0; c < 3; c++) {
      G.ctx.fillStyle = (k + c) % 2 ? '#1e2b33' : '#fff';
      G.ctx.fillRect(sx - 15 + c * 10, GT + k * 10, 10, 10);
    }
  }
  // 진흙 구역
  for (const z of G.muds) {
    const a = z.x0 - G.camX + OFF,
      b = z.x1 - G.camX + OFF;
    if (b < -20 || a > G.W + 20) continue;
    G.ctx.fillStyle = 'rgba(107,74,47,.55)';
    rr(a, GT + 3, b - a, G.GD + 14, 14);
    G.ctx.fill();
    G.ctx.fillStyle = 'rgba(74,50,30,.55)';
    for (let k = 0; k < (z.x1 - z.x0) / 26; k++) {
      const px = a + 13 + k * 26,
        py = GT + 12 + (k * 53 + Math.floor(z.x0)) % Math.max(1, G.GD) * .95;
      G.ctx.beginPath();
      G.ctx.ellipse(px, py, 9, 3.5, 0, 0, 7);
      G.ctx.fill();
    }
  }
  // 물웅덩이·허들(기본 장애물) 그림: 들어 올린 함정은 흐려지며 떠오름
  for (const t of G.traps) {
    const tx = t.x - G.camX + OFF;
    if (tx < -120 || tx > G.W + 120) continue;
    if (t.lifted > 0) {
      G.ctx.save();
      G.ctx.globalAlpha = Math.min(1, t.lifted * 1.5);
      G.ctx.translate(0, -28 * (1 - t.lifted / 1.2));
    }
    if (t.type === 'water') {
      // 물웅덩이: 트랙을 가로지르는 물길, 잔물결이 흐름
      G.ctx.fillStyle = '#4aa3df';
      rr(tx - 26, GT + 2, 52, G.GD + 16, 16);
      G.ctx.fill();
      G.ctx.strokeStyle = 'rgba(255,255,255,.7)';
      G.ctx.lineWidth = 2;
      for (let k = 0; k < (G.GD + 16) / 22; k++) {
        const y = GT + 12 + k * 22,
          o = Math.sin(performance.now() / 400 + k) * 5;
        G.ctx.beginPath();
        G.ctx.moveTo(tx - 12 + o, y);
        G.ctx.quadraticCurveTo(tx + o, y - 4, tx + 12 + o, y);
        G.ctx.stroke();
      }
    } else {
      // 허들: 일부 레인에만 한 칸씩 사선으로 놓임(위 레인부터 그려 아래 칸이 앞에 보이게)
      for (const u of t.u) if (u) hurdle(hx(t, u.d) - G.camX + OFF, GT + 16 + u.d + 4, u.down, u.ft);
    }
    if (t.lifted > 0) G.ctx.restore();
  }
  // 특수 함정(새 7종) 그림: 종류별 모양을 그리고, 들어 올린 함정은 떠오르며 흐려짐
  for (const t of G.specialTraps) {
    const tx = t.x - G.camX + OFF;
    if (tx < -140 || tx > G.W + 140) continue;
    const c = G.ctx, halfTop = GT + 16 + (t.half ? (G.GD + 20) / 2 : 0),
      halfHeight = (G.GD + 20) / 2, laneY = t.type === 'drum' ? halfTop + halfHeight / 2 : GT + 16 + (G.GD + 20) / 2;
    c.save();
    if (t.lifted > 0) { c.globalAlpha = Math.min(1, t.lifted * 1.5); c.translate(0, -28 * (1 - t.lifted / 1.2)); }
    if (t.type === 'cones') {
      for (let k = 0; k < G.n; k++) {
        const x = tx + (k % 2 ? 10 : -10), y = GT + 16 + (k + .5) * (G.GD + 20) / G.n;
        c.fillStyle = 'rgba(243,156,18,.15)'; c.beginPath(); c.arc(x, y, 16, 0, 7); c.fill();
        c.fillStyle = '#f39c12'; c.beginPath(); c.moveTo(x, y - 12); c.lineTo(x - 8, y + 5); c.lineTo(x + 8, y + 5); c.closePath(); c.fill();
        c.fillStyle = '#fff'; c.fillRect(x - 5, y - 1, 10, 3);
      }
    } else if (t.type === 'balloons') {
      c.fillStyle = 'rgba(76,201,240,.18)'; rr(tx - 50, GT + 3, 100, G.GD + 14, 12); c.fill();
      for (let k = 0; k < 5; k++) {
        const x = tx - 38 + k * 19, fall = (G.clock * 95 + k * 31) % (G.GD + 28), y = GT - 8 + fall;
        c.strokeStyle = 'rgba(76,201,240,.75)'; c.lineWidth = 1.5; c.beginPath(); c.moveTo(x, y - 18); c.lineTo(x, y - 8); c.stroke();
        c.fillStyle = '#4cc9f0'; c.beginPath(); c.arc(x, y, 6, 0, 7); c.fill();
      }
    } else if (t.type === 'fan') {
      c.fillStyle = 'rgba(112,214,255,.14)'; rr(tx - 38, GT + 3, 76, G.GD + 14, 10); c.fill();
      for (let k = 0; k < 4; k++) { const y = GT + 16 + (k + .5) * (G.GD + 20) / 4;
        c.strokeStyle = 'rgba(230,250,255,.9)'; c.lineWidth = 2; c.beginPath(); c.moveTo(tx - 34, y); c.lineTo(tx + 30, y); c.lineTo(tx + 22, y - 5); c.moveTo(tx + 30, y); c.lineTo(tx + 22, y + 5); c.stroke();
      }
      c.fillStyle = '#48a9d8'; c.beginPath(); c.arc(tx, laneY, 13, 0, 7); c.fill();
      for (let k = 0; k < 3; k++) { const a = G.clock * 8 + k * 2.1; c.beginPath(); c.ellipse(tx + Math.cos(a) * 7, laneY + Math.sin(a) * 7, 6, 2.5, a, 0, 7); c.fillStyle = '#e9f9ff'; c.fill(); }
    } else if (t.type === 'slick') {
      c.fillStyle = 'rgba(235,248,255,.65)'; rr(tx - 38, GT + 3, 76, G.GD + 14, 12); c.fill();
      c.fillStyle = 'rgba(255,255,255,.95)';
      for (let k = 0; k < 13; k++) { const y = GT + 10 + (k * 29) % G.GD; c.beginPath(); c.arc(tx + Math.sin(k * 5) * 23, y, 3 + (k % 2), 0, 7); c.fill(); }
    } else if (t.type === 'drum') {
      c.fillStyle = 'rgba(232,67,147,.18)';
      c.fillRect(tx - 18, halfTop, 36, halfHeight);
      c.fillStyle = 'rgba(232,67,147,.2)'; c.beginPath(); c.ellipse(tx, laneY + 4, 19, 8, 0, 0, 7); c.fill();
      c.fillStyle = '#d94c8a'; c.beginPath(); c.ellipse(tx, laneY, 12, 7, 0, 0, 7); c.fill();
      c.fillStyle = '#f7b7d3'; c.beginPath(); c.ellipse(tx, laneY - 2, 12, 6, 0, 0, 7); c.fill();
      c.strokeStyle = '#8a365f'; c.lineWidth = 1.5; c.beginPath(); c.ellipse(tx, laneY - 2, 12, 6, 0, 0, 7); c.stroke();
      c.strokeStyle = '#f4c430'; c.lineWidth = 3; c.beginPath(); c.moveTo(tx - 5, laneY - 20); c.lineTo(tx + 4, laneY - 7); c.moveTo(tx + 6, laneY - 20); c.lineTo(tx - 3, laneY - 7); c.stroke();
    } else if (t.type === 'trash') {
      // 쓰레기봉투 더미: 폭 100 구역(트랙 전체 폭) 안에 더미 6개가 불규칙하게 흩어져 쌓임. 위치는 hsh로 고정(결과와 무관)
      c.fillStyle = 'rgba(112,83,61,.14)'; rr(tx - 50, GT + 3, 100, G.GD + 14, 14); c.fill();
      for (let k = 0; k < 6; k++) {
        const px = tx - 36 + hsh(t.x + k * 7) * 72, py = GT + 24 + hsh(t.x + k * 3.7) * (G.GD - 10);
        const nb = 2 + (hsh(t.x + k) > .5 ? 1 : 0);
        for (let j = 0; j < nb; j++) {
          const x = px + (j === 2 ? 0 : j * 12 - 6), y = py - (j === 2 ? 9 : 0);
          c.fillStyle = j % 2 ? '#777d80' : '#5f686b'; c.beginPath(); c.moveTo(x - 7, y - 9); c.quadraticCurveTo(x, y - 15, x + 7, y - 9); c.lineTo(x + 5, y + 2); c.quadraticCurveTo(x, y + 6, x - 5, y + 2); c.closePath(); c.fill();
          c.strokeStyle = '#41494c'; c.lineWidth = 1; c.stroke();
          c.strokeStyle = '#c9a227'; c.beginPath(); c.moveTo(x - 2, y - 13); c.lineTo(x + 2, y - 13); c.stroke();
        }
      }
    } else if (t.type === 'conveyor') {
      c.fillStyle = '#454b53'; rr(tx - 38, GT + 3, 76, G.GD + 14, 8); c.fill();
      c.save(); c.beginPath(); rr(tx - 38, GT + 3, 76, G.GD + 14, 8); c.clip();
      c.strokeStyle = '#f4c430'; c.lineWidth = 6;
      for (let y = GT - 20 + (G.clock * 30 % 26); y < GT + G.GD + 40; y += 26) { c.beginPath(); c.moveTo(tx - 34, y); c.lineTo(tx + 34, y + 18); c.stroke(); }
      c.fillStyle = '#fff'; c.font = 'bold 17px sans-serif'; c.textAlign = 'center';
      for (let y = GT + 24; y < GT + G.GD + 10; y += 36) c.fillText('←', tx, y);
      c.restore();
    }
    c.restore();
  }
  // 스프링 발판
  for (const sp of G.springs) {
    const dm = (sp.d0 + sp.d1) / 2,
      xt = sp.x + (dm - sp.d0) * sp.s - G.camX + OFF,
      xb = sp.x - (sp.d1 - dm) * sp.s - G.camX + OFF;
    if (Math.max(xt, xb) < -40 || Math.min(xt, xb) > G.W + 40) continue;
    const yt = GT + 16 + sp.d0 - 5,
      yb = GT + 16 + sp.d1 + 5,
      hw = 17,
      cm = sp.t > 0 ? .4 : 1;
    const quad = i => {
      G.ctx.beginPath();
      G.ctx.moveTo(xt - hw + i, yt + i * .6);
      G.ctx.lineTo(xt + hw - i, yt + i * .6);
      G.ctx.lineTo(xb + hw - i, yb - i * .6);
      G.ctx.lineTo(xb - hw + i, yb - i * .6);
      G.ctx.closePath();
    };
    // 사선 받침 + 노랑·검정 경고 테두리 + 초록 발판
    G.ctx.fillStyle = 'rgba(30,43,51,.25)';
    G.ctx.save();
    G.ctx.translate(2, 3);
    quad(0);
    G.ctx.fill();
    G.ctx.restore();
    G.ctx.fillStyle = '#2b3138';
    quad(0);
    G.ctx.fill();
    G.ctx.strokeStyle = '#f4c430';
    G.ctx.lineWidth = 3;
    G.ctx.setLineDash([6, 5]);
    quad(1.5);
    G.ctx.stroke();
    G.ctx.setLineDash([]);
    G.ctx.fillStyle = '#2fb67c';
    quad(5);
    G.ctx.fill();
    G.ctx.fillStyle = 'rgba(255,255,255,.25)';
    quad(9);
    G.ctx.fill();
    // 사선을 따라 코일 여러 개(밟히면 눌림)
    const cnt = Math.max(2, Math.round((yb - yt) / 26));
    for (let k = 0; k < cnt; k++) {
      const u = (k + .5) / cnt,
        cx = xt + (xb - xt) * u,
        cy = yt + (yb - yt) * u + 4;
      G.ctx.strokeStyle = '#dfe5ea';
      G.ctx.lineWidth = 2;
      G.ctx.beginPath();
      G.ctx.moveTo(cx - 5, cy);
      for (let j = 1; j <= 5; j++) G.ctx.lineTo(cx + (j % 2 ? 5 : -5), cy - j * 3 * cm);
      G.ctx.stroke();
      G.ctx.fillStyle = '#f4c430';
      rr(cx - 9, cy - 15 * cm - 4, 18, 4, 2);
      G.ctx.fill();
      G.ctx.strokeStyle = '#1e2b33';
      G.ctx.lineWidth = 1;
      rr(cx - 9, cy - 15 * cm - 4, 18, 4, 2);
      G.ctx.stroke();
    }
  }
  G.ctx.font = '16px Jua,sans-serif';
  G.ctx.textAlign = 'left';
  // map
  const mx0 = 70,
    mx1 = G.W - 60,
    my = 10,
    mh = 26,
    mw = mx1 - mx0;
  // 지도 바탕(반투명 흰 판)
  G.ctx.fillStyle = 'rgba(255,255,255,.75)';
  rr(mx0 - 6, my - 4, mw + 12, mh + 8, 8);
  G.ctx.fill();
  // 지도 배경: 위쪽 풀 띠와 아래쪽 흙 띠
  G.ctx.fillStyle = '#7fb069';
  G.ctx.fillRect(mx0, my, mw, 5);
  G.ctx.fillStyle = '#e3d3a6';
  G.ctx.fillRect(mx0, my + 5, mw, mh - 5);
  for (const z of G.muds) {
    // 지도 위 진흙 구역(갈색 띠)
    G.ctx.fillStyle = 'rgba(107,74,47,.7)';
    G.ctx.fillRect(mx0 + z.x0 / TRACK * mw, my + 5, Math.max(2, (z.x1 - z.x0) / TRACK * mw), mh - 5);
  }
  // 지도 위 허들·물웅덩이 표시(물은 파랑, 허들은 빨강)
  for (const t of G.traps) {
    G.ctx.fillStyle = t.type === 'water' ? '#4aa3df' : '#e4572e';
    G.ctx.fillRect(mx0 + t.x / TRACK * mw - 1.5, my + 5, 3, mh - 5);
  }
  // 지도 위 함정 색 표시(종류별 색, 새 함정 포함)
  const marks = { cones: '#f39c12', balloons: '#087fa5', drum: '#e84393', fan: '#147da5', slick: '#276f9e', trash: '#70533d', conveyor: '#8e44ad' };
  for (const t of G.specialTraps) {
    // 지도에 함정 하나씩 표시: 칸 막대와 종류별 작은 도형
    const color = marks[t.type], x = mx0 + t.x / TRACK * mw, y = my + 15;
    G.ctx.strokeStyle = '#263238'; G.ctx.lineWidth = 1;
    G.ctx.strokeRect(x - 3.5, my + 4.5, 7, mh - 4);
    G.ctx.fillStyle = color; G.ctx.fillRect(x - 2.5, my + 5, 5, mh - 5);
    G.ctx.beginPath();
    if (t.type === 'cones') { G.ctx.moveTo(x, y - 6); G.ctx.lineTo(x - 6, y + 5); G.ctx.lineTo(x + 6, y + 5); G.ctx.closePath(); G.ctx.fill(); }
    else if (t.type === 'balloons') { G.ctx.arc(x, y - 1, 5, 0, 7); G.ctx.fill(); G.ctx.beginPath(); G.ctx.moveTo(x - 3, y + 3); G.ctx.lineTo(x, y + 8); G.ctx.lineTo(x + 3, y + 3); G.ctx.fill(); }
    else if (t.type === 'drum') { G.ctx.ellipse(x, y, 6, 4, 0, 0, 7); G.ctx.fill(); G.ctx.strokeStyle = '#fff'; G.ctx.lineWidth = 1; G.ctx.beginPath(); G.ctx.moveTo(x - 4, y - 1); G.ctx.lineTo(x + 4, y - 1); G.ctx.stroke(); }
    else if (t.type === 'fan') { G.ctx.moveTo(x - 7, y); G.ctx.lineTo(x + 2, y - 6); G.ctx.lineTo(x + 2, y - 2); G.ctx.lineTo(x + 7, y - 2); G.ctx.lineTo(x + 7, y + 2); G.ctx.lineTo(x + 2, y + 2); G.ctx.lineTo(x + 2, y + 6); G.ctx.closePath(); G.ctx.fill(); }
    else if (t.type === 'slick') { G.ctx.moveTo(x, y - 7); G.ctx.lineTo(x + 6, y); G.ctx.lineTo(x, y + 7); G.ctx.lineTo(x - 6, y); G.ctx.closePath(); G.ctx.fill(); }
    else if (t.type === 'trash') { G.ctx.fillRect(x - 5, y - 5, 10, 10); G.ctx.strokeStyle = '#fff'; G.ctx.lineWidth = 1; G.ctx.strokeRect(x - 5, y - 5, 10, 10); }
    else { G.ctx.moveTo(x + 7, y - 5); G.ctx.lineTo(x - 2, y - 5); G.ctx.lineTo(x - 2, y - 8); G.ctx.lineTo(x - 8, y); G.ctx.lineTo(x - 2, y + 8); G.ctx.lineTo(x - 2, y + 5); G.ctx.lineTo(x + 7, y + 5); G.ctx.closePath(); G.ctx.fill(); }
  }
  // 지도 위 스프링 발판 표시(초록 막대)
  for (const sp of G.springs) {
    G.ctx.fillStyle = '#2fb67c';
    G.ctx.fillRect(mx0 + sp.x / TRACK * mw - 1.5, my + 5 + (sp.d0 + 12) / (G.GD + 20) * (mh - 5), 3, Math.max(2, (sp.d1 - sp.d0) / (G.GD + 20) * (mh - 5)));
  }
  G.ctx.fillStyle = '#f4c430';
  // 지도 위 상자(노란 점)와 바나나 표시
  for (const b of G.boxes) G.ctx.fillRect(mx0 + b.x / TRACK * mw - 1, my + 7 + b.d / G.GD * 10, 2, 2);
  if (G.bananas.length) {
    G.ctx.fillStyle = '#ffd43b';
    for (const b of G.bananas) if (b.life > 0) G.ctx.fillRect(mx0 + b.x / TRACK * mw - 1.5, my + 7 + b.d / G.GD * 10, 3, 3);
  }
  // 지도 오른쪽 끝 도착선(체크무늬)
  for (let k = 0; k < 4; k++) {
    G.ctx.fillStyle = k % 2 ? '#1e2b33' : '#fff';
    G.ctx.fillRect(mx1 - 4, my + k * 6.5, 4, 6.5);
  }
  // 지도 위에 현재 화면이 보이는 범위(사각형)를 표시
  const vx = mx0 + (G.camX - OFF) / TRACK * mw,
    vw = G.W / TRACK * mw;
  G.ctx.strokeStyle = '#1e2b33';
  G.ctx.lineWidth = 2;
  G.ctx.strokeRect(vx, my - 2, vw, mh + 4);
  for (const r of G.racers) {
    // 지도 위 주자 점: 옷 색 원에 흰 테두리
    const px = mx0 + Math.min(r.x / TRACK, 1) * mw,
      py = my + 9 + r.d / G.GD * (mh - 14);
    G.ctx.fillStyle = r.color;
    G.ctx.strokeStyle = '#fff';
    G.ctx.lineWidth = 1.5;
    G.ctx.beginPath();
    G.ctx.arc(px, py, 4.5, 0, 7);
    G.ctx.fill();
    G.ctx.stroke();
  }
  // 밤 맵은 하늘이 어두워 지도 양옆 글자를 밝게
  G.ctx.fillStyle = TH().night ? '#e6eef2' : '#1e2b33';
  G.ctx.font = '15px Jua,sans-serif';
  G.ctx.textAlign = 'left';
  // 지도 양옆 글자(지도·도착)
  G.ctx.fillText('지도', 16, my + 19);
  G.ctx.fillText('도착', mx1 + 12, my + 19);
  for (const b of G.boxes) {
    // 먹히지 않은 상자(t가 0 이하)만 3D 상자로 그림
    if (b.t > 0) continue;
    const x = b.x - G.camX + OFF;
    if (x < -30 || x > G.W + 30) continue;
    const y = GT + 16 + b.d - 6;
    G.ctx.fillStyle = 'rgba(30,43,51,.2)';
    G.ctx.beginPath();
    G.ctx.ellipse(x, y + 2, 10, 3, 0, 0, 7);
    G.ctx.fill();
    // 상자: 노란 사각형에 '?', 위아래로 떠다니고 3초마다 빛줄기가 대각선으로 훑고 지나감(시간·hsh만 써서 결과와 무관)
    const tm = G.clock + hsh(b.x) * 8,
      by = y - 28 + Math.sin(tm * 2.2) * 3;
    G.ctx.fillStyle = '#f4c430';
    rr(x - 11, by, 22, 22, 4);
    G.ctx.fill();
    G.ctx.save();
    rr(x - 11, by, 22, 22, 4);
    G.ctx.clip();
    G.ctx.fillStyle = '#ffe27a';
    G.ctx.fillRect(x - 11, by, 22, 5);
    const sw = (tm % 3) / 3 * 70 - 35;
    G.ctx.fillStyle = 'rgba(255,255,255,.55)';
    G.ctx.beginPath();
    G.ctx.moveTo(x + sw - 6, by + 22); G.ctx.lineTo(x + sw + 2, by + 22); G.ctx.lineTo(x + sw + 14, by); G.ctx.lineTo(x + sw + 6, by); G.ctx.closePath();
    G.ctx.fill();
    G.ctx.restore();
    G.ctx.strokeStyle = '#75510a';
    G.ctx.lineWidth = 1.5;
    rr(x - 11, by, 22, 22, 4);
    G.ctx.stroke();
    G.ctx.fillStyle = '#fff6cf';
    G.ctx.font = 'bold 17px Jua,sans-serif';
    G.ctx.textAlign = 'center';
    G.ctx.fillText('?', x, by + 17);
    // 4초 주기로 별 반짝임(상자마다 위상이 달라 엇갈림)
    if (tm % 4 < .45) {
      G.ctx.globalAlpha = .5 + Math.sin(tm * 14) * .4;
      G.ctx.fillStyle = '#fff';
      G.ctx.font = '12px sans-serif';
      G.ctx.fillText('✦', x + (hsh(b.x + 2) * 20 - 10), by - 8);
      G.ctx.globalAlpha = 1;
    }
  }
  G.ctx.font = '20px sans-serif';
  G.ctx.textAlign = 'center';
  // 바나나 이모지를 바닥 위치에 그림
  for (const b of G.bananas) {
    G.ctx.fillText('🍌', b.x - G.camX + OFF, GT + 16 + b.d);
  }
  // 흙먼지
  // 흙먼지 입자: 속도·중력으로 움직이고 점점 옅어지며 커짐
  for (const p of G.dust) {
    p.x += p.vx * G.fdt;
    p.y += p.vy * G.fdt;
    p.vy -= (p.g === 1 ? 260 : p.g === -1 ? 0 : 60) * G.fdt;
    if (p.y < 0) p.y = 0;
    p.a -= G.fdt * (p.g === -1 ? .9 : 1.8);
    p.r += G.fdt * (p.g === 1 ? 0 : 3);
  }
  G.dust = G.dust.filter(p => p.a > 0);
  G.ctx.fillStyle = '#c9b483';
  for (const p of G.dust) {
    const x = p.x - G.camX + OFF;
    if (x < -20 || x > G.W + 20) continue;
    G.ctx.globalAlpha = p.a * .7;
    G.ctx.fillStyle = p.c || '#c9b483';
    G.ctx.beginPath();
    G.ctx.arc(x, GT + 16 + p.d - p.y, p.r, 0, 7);
    G.ctx.fill();
  }
  G.ctx.globalAlpha = 1;
  liveRank();
  // 깊이(d)가 작은 주자(뒤쪽)부터 그려 앞 주자가 위에 보이게 함
  const order = G.racers.slice().sort((a, b) => a.d - b.d),
    labels = [];
  for (const r of order) {
    const px = r.x - G.camX + OFF;
    if (px < -60 || px > G.W + 60) continue;
    const base = GT + 16 + r.d,
      py = base - r.h;
    G.ctx.fillStyle = 'rgba(30,43,51,.25)';
    G.ctx.beginPath();
    G.ctx.ellipse(px, base + 4, 13 - r.h / 6, 4, 0, 0, 7);
    G.ctx.fill();
    // 울음 표정: 꼴찌가 도착했거나, 달리는 중 꼴찌 자리이고 막판(또는 꼴찌 확정)일 때
    const cry = r.fin && r.rank === G.n && G.n > 1 || !r.fin && (G.state === 'run' || G.state === 'replay') && r.cur === G.n && (r.x > TRACK - 1800 || G.fin.length >= G.n - 1);
    // 도착 후 거의 멈춘 주자는 자세를 바꾸고, 3위 안이면 환호함
    const stop = r.fin && r.speed < 20,
      e = r.ev && EV[r.ev],
      eq = e ? Math.min(1, r.et / e.dur) : 0;
    // 캐릭터 그림: 동작·상태 값(기절·도착·배터리·탈것 등)을 넘김
    drawPerson(px, py, r, {
      ev: e ? { id: r.ev, q: eq } : null,
      flip: !!(e && e.flip && e.flip(eq)),
      ph: r.x * .09,
      stun: r.stun > 0,
      cry: cry,
      run: r.stun <= 0 && !stop,
      veh: r.veh && r.veh.k,
      t: G.clock,
      ready: counting(),
      h: r.h,
      spr: r.spr,
      spr0: r.spr0,
      trip: r.trip,
      trip0: r.trip0,
      act: r.act > 0 ? r.ak : '',
      actT: r.act,
      sprint: !r.fin && r.mult > 1.2 && (G.state === 'run' || G.state === 'replay'),
      cheer: stop && r.rank <= 3,
      wx: r.x,
      wd: r.d,
      bat: r.bat,
      heat: r.heat,
      boost: r.boost,
      ovh: r.ovh,
      chg: r.chg,
      rp: r.stun > 0 ? 1 - r.stun / 3.6 : 0
    });
    if (r.ghost) {
      G.ctx.strokeStyle = 'rgba(180,235,255,' + (.18 + (Math.sin(G.clock * 5 + r.i) + 1) * .08) + ')';
      G.ctx.lineWidth = 2;
      G.ctx.beginPath(); G.ctx.ellipse(px, py - 25, 23, 37, 0, 0, 7); G.ctx.stroke();
    }
    // 랜덤 이벤트 연출 효과
    if (e) evFx(r.ev, px, py, eq, performance.now() / 1000);
    // 상태 표시: 방패(파란 타원), 휠체어(파란 테두리), 염력(보라 원), 번개(노란 번개)
    if (r.shield > 0) {
      G.ctx.strokeStyle = 'rgba(120,220,255,' + (.45 + Math.sin(G.clock * 8) * .12) + ')';
      G.ctx.lineWidth = 3;
      G.ctx.beginPath(); G.ctx.ellipse(px, py - 26, 24, 39, 0, 0, 7); G.ctx.stroke();
    }
    if (r.veh && r.veh.k === 'wheel') {
      G.ctx.strokeStyle = 'rgba(80,190,255,.5)'; G.ctx.lineWidth = 2;
      G.ctx.beginPath(); G.ctx.ellipse(px, py - 24, 20, 34, 0, 0, 7); G.ctx.stroke();
    }
    if (r.float > 0) {
      G.ctx.fillStyle = 'rgba(160,95,245,.22)';
      G.ctx.beginPath(); G.ctx.arc(px, py - 27, 29, 0, 7); G.ctx.fill();
    }
    if (r.zap > 0) {
      G.ctx.strokeStyle = '#ffe500'; G.ctx.lineWidth = 3; G.ctx.beginPath();
      G.ctx.moveTo(px - 4, py - 66); G.ctx.lineTo(px + 2, py - 57); G.ctx.lineTo(px - 2, py - 57); G.ctx.lineTo(px + 5, py - 47); G.ctx.stroke();
    }
    // 탈것 남은 시간 막대(택시는 노랑, 나머지는 초록)
    if (r.veh && r.veh.total) {
      const bw = 34, q = Math.max(0, r.veh.t / r.veh.total), by = GT + 16 + r.d + 11;
      G.ctx.fillStyle = 'rgba(30,43,51,.65)'; rr(px - bw / 2, by, bw, 4, 2); G.ctx.fill();
      G.ctx.fillStyle = r.veh.k === 'taxi' ? '#f1c40f' : '#43c982'; rr(px - bw / 2 + 1, by + 1, (bw - 2) * q, 2, 1); G.ctx.fill();
    }
    // 이름표·등수는 모아 두었다가 drawLabels에서 겹침 처리 후 그림
    labels.push({ r, px, py });
    if (!r.fin) {
      G.ctx.textAlign = 'center';
      G.ctx.font = '14px Jua,sans-serif';
      // 기절: 머리 위에서 별 세 개가 돌아감
      if (r.stun > 0) {
        G.ctx.fillStyle = '#b8860b';
        for (let k = 0; k < 3; k++) {
          const a = G.clock * 6 + k * 2.1;
          G.ctx.fillText('★', px + Math.cos(a) * 14, py - 58 + Math.sin(a) * 4);
        }
      } else if (G.state === 'run' || G.state === 'replay') {
        // 지친 상태: 이마 옆에 땀방울이 맺혀 흘러내림(질주는 자세·속도선으로 보여서 표시 없음)
        if (r.mult < .8 && r.age !== 'r') {
          const t = (G.clock * 1.6 + r.i * .37) % 1,
            sx = px + 11,
            sy = py - 54 + t * 10;
          G.ctx.globalAlpha = Math.min(1, (1 - t) * 3);
          G.ctx.fillStyle = '#7fd0ff';
          G.ctx.beginPath();
          G.ctx.moveTo(sx, sy - 7);
          G.ctx.quadraticCurveTo(sx + 5, sy, sx, sy + 3.4);
          G.ctx.quadraticCurveTo(sx - 5, sy, sx, sy - 7);
          G.ctx.fill();
          G.ctx.strokeStyle = '#2e86de';
          G.ctx.lineWidth = .8;
          G.ctx.stroke();
          G.ctx.globalAlpha = 1;
        }
      }
    }
  }
  drawLabels(labels);
  // 포탈 입구·출구: 색이 있는 타원 테두리
  for (const o of G.portals) {
    const x = o.x - G.camX + OFF,
      y = GT + 16 + o.d - 18;
    G.ctx.globalAlpha = Math.min(1, o.t * 2);
    G.ctx.strokeStyle = o.c;
    G.ctx.lineWidth = 4;
    G.ctx.beginPath();
    G.ctx.ellipse(x, y, 9, 24, 0, 0, 7);
    G.ctx.stroke();
  }
  // 스턴건을 든 주자는 목표까지 점선을 그음(목표가 없으면 빨간 점선)
  for (const r of G.racers) if (r.item && r.item.k === 'stun') {
    const a = r.x - G.camX + OFF,
      target = G.racers.filter(o => o !== r && !o.fin && o.x > r.x && o.x - r.x <= 600).sort((x, y) => x.x - y.x)[0],
      b = target ? target.x - G.camX + OFF : Math.min(G.W, a + 82),
      y = GT + 16 + r.d - 34;
    G.ctx.strokeStyle = target ? 'rgba(244,196,48,.75)' : 'rgba(192,57,43,.45)';
    G.ctx.lineWidth = 2; G.ctx.setLineDash([4, 4]); G.ctx.beginPath(); G.ctx.moveTo(a + 8, y); G.ctx.lineTo(b, target ? GT + 16 + target.d - 34 : y); G.ctx.stroke(); G.ctx.setLineDash([]);
  }
  // 포탈 두 개가 모두 있으면 입구와 출구 사이를 점선으로 잇음
  const bluePortal = G.portals.find(o => o.c === '#2e86de'), orangePortal = G.portals.find(o => o.c === '#f39c12');
  if (bluePortal && orangePortal) {
    G.ctx.globalAlpha = Math.min(bluePortal.t, orangePortal.t) * .45;
    G.ctx.strokeStyle = '#fff'; G.ctx.lineWidth = 2; G.ctx.setLineDash([6, 5]);
    G.ctx.beginPath(); G.ctx.moveTo(bluePortal.x - G.camX + OFF, GT + 16 + bluePortal.d - 18); G.ctx.lineTo(orangePortal.x - G.camX + OFF, GT + 16 + orangePortal.d - 18); G.ctx.stroke(); G.ctx.setLineDash([]); G.ctx.globalAlpha = 1;
  }
  // 스턴건 발사 선: 공격자에서 대상까지 노란 지그재그 선(시간이 지나며 흐려짐)
  for (const o of G.bolts) {
    G.ctx.globalAlpha = Math.min(1, o.t * 3);
    G.ctx.strokeStyle = '#f4c430';
    G.ctx.lineWidth = 3;
    G.ctx.beginPath();
    const x0 = o.a.x - G.camX + OFF,
      y0 = GT + 16 + o.a.d - 30,
      x1 = o.b.x - G.camX + OFF,
      y1 = GT + 16 + o.b.d - 30;
    G.ctx.moveTo(x0, y0);
    for (let k = 1; k < 8; k++) G.ctx.lineTo(x0 + (x1 - x0) * k / 8, y0 + (y1 - y0) * k / 8 + (k % 2 ? -9 : 9));
    G.ctx.lineTo(x1, y1);
    G.ctx.stroke();
  }
  G.ctx.globalAlpha = 1;
  // grab lines
  for (const r of G.racers) {
    // 잡아당기기 중인 두 주자를 점선으로 연결
    if (r.pull) {
      const a = r.x - G.camX + OFF,
        b = r.pull.v.x - G.camX + OFF;
      G.ctx.strokeStyle = '#1e2b33';
      G.ctx.lineWidth = 3;
      G.ctx.setLineDash([5, 4]);
      G.ctx.beginPath();
      G.ctx.moveTo(a, GT + 16 + r.d - 20);
      G.ctx.lineTo(b, GT + 16 + r.pull.v.d - 20);
      G.ctx.stroke();
      G.ctx.setLineDash([]);
    }
  }
  // effects
  G.ctx.font = '19px Jua,sans-serif';
  G.ctx.textAlign = 'center';
  G.ctx.lineWidth = 4;
  G.ctx.strokeStyle = '#fff';
  for (const f of G.fx) {
    // 떠오르는 글자(말풍선이 아닌 것)를 흰 테두리 글씨로 그림. 말풍선은 아래에서 따로 그림
    if (f.b || f.cr) continue;
    const x = f.x - G.camX + OFF,
      y = GT + 16 + f.d - 70 - f.t * 24;
    G.ctx.globalAlpha = 1 - f.t;
    G.ctx.strokeText(f.s, x, y);
    G.ctx.fillStyle = '#1e2b33';
    G.ctx.fillText(f.s, x, y);
  }
  G.ctx.globalAlpha = 1;
  // 말풍선: 주자 한마디는 그 주자 머리 위를 따라다니고, 관중 말은 위쪽 인도에
  for (const f of G.fx) {
    // 말풍선 투명도: 수명 끝 25% 구간에서 서서히 사라짐
    const al = Math.max(0, Math.min(1, (1 - f.t) / .25));
    if (f.cr) evBubble(f.x - G.camX + OFF, GT - 34, f.s, al, true);
    else if (f.b) {
      const r = G.racers.find(o => o.i === f.ri);
      if (r) evBubble(r.x - G.camX + OFF, GT + 16 + r.d - r.h - (r.age === 'c' ? 66 : 80), f.s, al);
    }
  }
  // 개 산책 행인 말풍선(배경에서 모아 둔 것)
  if (G.dogBub) {
    for (const b of G.dogBub) evBubble(b[0], b[1], b[2], b[3]);
    G.dogBub = [];
  }
  // 실시간 순위(작은 1열): 6명 이하는 전원, 7명 이상은 1~4위 · '⋯ 외 N명' · 꼴찌만
  const lr = liveRank();
  if (lr.length) {
    const many = lr.length > 6,
      rows = many ? [...lr.slice(0, 4).map((r, k) => [r, k]), null, [lr[lr.length - 1], lr.length - 1]] : lr.map((r, k) => [r, k]);
    const w = 132,
      rh = 17,
      x0 = G.W - 12 - w,
      y0 = 42;
    G.ctx.fillStyle = 'rgba(255,255,255,.74)';
    rr(x0, y0, w, rows.length * rh + 10, 8);
    G.ctx.fill();
    G.ctx.font = '13px Jua,sans-serif';
    // 순위가 바뀐 줄은 1초간 초록(오름)·빨강(내림)으로 반짝이고 ▲▼ 표시(그리기 전용 상태)
    const tn = G.state === 'replay' ? G.rp : G.rt,
      prev = G.rkPrev || (G.rkPrev = {}),
      fx = G.rkFx || (G.rkFx = {});
    // 순위가 바뀌면 바뀐 시각과 방향(위·아래)을 기록해 1초 동안 반짝이게 함
    lr.forEach((r, k) => {
      if (prev[r.i] !== undefined && prev[r.i] !== k && tn > 1) fx[r.i] = { t: tn, up: k < prev[r.i] };
      prev[r.i] = k;
    });
    // 순위 줄 그리기: null은 '⋯ 외 N명' 줄
    rows.forEach((e, k) => {
      const y = y0 + 5 + rh * k + 13;
      if (!e) {
        G.ctx.textAlign = 'center';
        G.ctx.fillStyle = '#7b8a93';
        G.ctx.fillText('⋯ 외 ' + (lr.length - 5) + '명', x0 + w / 2, y - 1);
        return;
      }
      const [r, i] = e;
      const fl = fx[r.i], fa = fl ? 1 - (tn - fl.t) : 0;
      if (fa > 0 && fa <= 1) {
        G.ctx.fillStyle = fl.up ? 'rgba(46,204,113,' + .35 * fa + ')' : 'rgba(231,76,60,' + .3 * fa + ')';
        rr(x0 + 4, y - 13, w - 8, rh - 1, 5);
        G.ctx.fill();
        G.ctx.textAlign = 'right';
        G.ctx.fillStyle = fl.up ? '#16895a' : '#c0392b';
        G.ctx.fillText(fl.up ? '▲' : '▼', x0 + w - (r.fin ? 22 : 8), y);
      }
      G.ctx.textAlign = 'right';
      G.ctx.fillStyle = '#5d6e78';
      G.ctx.fillText(String(i + 1), x0 + 22, y);
      G.ctx.fillStyle = r.color;
      G.ctx.beginPath();
      G.ctx.arc(x0 + 31, y - 4.5, 4.5, 0, 7);
      G.ctx.fill();
      G.ctx.textAlign = 'left';
      G.ctx.fillStyle = '#1e2b33';
      let nm = r.name;
      while (nm.length > 1 && G.ctx.measureText(nm).width > 78) nm = nm.slice(0, -1);
      G.ctx.fillText(nm === r.name ? nm : nm + '…', x0 + 40, y);
      if (r.fin) {
        G.ctx.textAlign = 'right';
        G.ctx.fillStyle = '#1f8a5b';
        G.ctx.fillText('✓', x0 + w - 8, y);
      }
    });
  }
  // 리플레이 중 표시: 왼쪽 위 빨간 REPLAY 배지와 아래 진행 막대
  if (G.state === 'replay' && !G.rec && !G.exporting) {
    const dur = G.frames[G.frames.length - 1].t;
    G.ctx.fillStyle = 'rgba(192,57,43,.92)';
    rr(14, 44, 112, 26, 8);
    G.ctx.fill();
    G.ctx.fillStyle = '#fff';
    G.ctx.font = '16px Jua,sans-serif';
    G.ctx.textAlign = 'left';
    G.ctx.fillText('● REPLAY', 26, 62);
    G.ctx.fillStyle = '#c0392b';
    G.ctx.fillRect(0, G.H - 5, G.W * Math.min(1, G.rp / dur), 5);
  }
  // 순위 배너(1~3위 도착): 화면을 어둡게 덮고 가운데에 큰 글씨
  if (G.banner && G.banner.t > 0) {
    G.ctx.fillStyle = 'rgba(30,43,51,.25)';
    G.ctx.fillRect(0, 0, G.W, G.H);
    G.ctx.textAlign = 'center';
    G.ctx.font = '64px Jua,sans-serif';
    G.ctx.lineWidth = 8;
    G.ctx.strokeStyle = '#1e2b33';
    G.ctx.fillStyle = '#fff';
    G.ctx.strokeText(G.banner.s, G.W / 2, G.H / 2);
    G.ctx.fillText(G.banner.s, G.W / 2, G.H / 2);
  }
  // 카운트다운 숫자를 화면 가운데 크게 그림(3·2·1)
  if (counting()) {
    G.ctx.fillStyle = 'rgba(30,43,51,.5)';
    G.ctx.fillRect(0, 0, G.W, G.H);
    G.ctx.fillStyle = '#fff';
    G.ctx.textAlign = 'center';
    G.ctx.font = '120px Jua,sans-serif';
    G.ctx.fillText(String(Math.max(1, Math.ceil(cdLeft()))), G.W / 2, G.H / 2 + 40);
  }
}
// 허들 한 칸(레인 하나). down이면 앞으로 넘어간 모습(ft: 0→1 넘어가는 진행도)
export function hurdle(x, y, down, ft) {
  const p = down ? Math.min(1, ft) : 0;
  if (p < 1) {
    G.ctx.fillStyle = 'rgba(30,43,51,.18)';
    G.ctx.beginPath();
    G.ctx.ellipse(x, y + 2, 13, 3, 0, 0, 7);
    G.ctx.fill();
  }
  G.ctx.save();
  G.ctx.translate(x, y);
  G.ctx.transform(1, 0, .9 * p, 1 - .8 * p, 0, 0);
  G.ctx.strokeStyle = '#2c3e50';
  G.ctx.lineWidth = 2.4;
  G.ctx.lineCap = 'round';
  G.ctx.beginPath();
  G.ctx.moveTo(-13, 0);
  G.ctx.lineTo(-5, 0);
  G.ctx.moveTo(5, 0);
  G.ctx.lineTo(13, 0);
  G.ctx.stroke();
  G.ctx.strokeStyle = '#8a97a3';
  G.ctx.lineWidth = 2.6;
  G.ctx.beginPath();
  G.ctx.moveTo(-9, 0);
  G.ctx.lineTo(-9, -18);
  G.ctx.moveTo(9, 0);
  G.ctx.lineTo(9, -18);
  G.ctx.stroke();
  G.ctx.fillStyle = '#e4572e';
  G.ctx.fillRect(-12, -2, 5, 2);
  G.ctx.fillRect(7, -2, 5, 2);
  G.ctx.fillStyle = '#fff';
  G.ctx.fillRect(-12, -23, 24, 6);
  G.ctx.fillStyle = '#e4572e';
  G.ctx.fillRect(-12, -23, 5, 6);
  G.ctx.fillRect(-2.5, -23, 5, 6);
  G.ctx.fillRect(7, -23, 5, 6);
  G.ctx.strokeStyle = '#1e2b33';
  G.ctx.lineWidth = 1;
  G.ctx.strokeRect(-12, -23, 24, 6);
  G.ctx.restore();
}
// 이름표: 카운트다운 중에는 숨기고, 출발 후 0.5초 동안 서서히 나타남.
// 중요한 순서(1위 → 꼴찌 → 카메라가 따라가는 캐릭터 → 나머지 순위순)로 그리면서
// 이미 그린 이름표와 겹치면 건너뛰고, 대신 머리 위에 옷 색 점만 남김(흩어지면 다시 보임)
export function drawLabels(list) {
  if (counting()) return;
  const tn = G.state === 'replay' ? G.rp : G.rt,
    alpha = Math.max(0, Math.min(1, tn / .5));
  if (alpha <= 0) return;
  // 이름표 순위: 도착자는 확정 순위, 나머지는 현재 등수
  const rank = (r) => r.fin ? r.rank : r.cur,
    f = focusR(),
    prio = (r) => rank(r) === 1 ? 0 : rank(r) === G.n ? 1 : r === f ? 2 : 3;
  list.sort((a, b) => prio(a.r) - prio(b.r) || rank(a.r) - rank(b.r));
  // 이미 그린 이름표 칸(placed)과 겹치는지 검사하는 도우미(hit)
  const placed = [],
    dots = [],
    hit = (q) => placed.some((o) => q.x < o.x + o.w + 2 && o.x < q.x + q.w + 2 && q.y < o.y + o.h + 1 && o.y < q.y + q.h + 1);
  let bub = null,
    lose = null;
  G.ctx.globalAlpha = alpha;
  // 꼴찌가 정해진 순간(나머지가 모두 도착)부터 들어와서 3초까지 우는 말풍선. 말은 그 시각으로 골라 게임 난수를 쓰지 않음
  const before = G.n > 1 && G.fin.length >= G.n - 1 ? G.fin[G.n - 2] : null;
  for (const { r, px, py } of list) {
    // 말풍선은 이름표가 겹쳐 숨겨져도 보이게 먼저 정함
    // 1등 소감 말풍선 위치: 도착 후 3.5초 동안 1등 머리 위에 띄움(이름표가 가려져도 보임)
    if (r.fin && r.rank === 1 && G.winLine && tn - r.time < 3.5) bub = [px, py - 90];
    if (before && r !== before && (!r.fin || r.rank === G.n && tn - r.time < 3)) {
      const L = r.age === 'r' ? LOSE_LINES.r : LOSE_LINES.h;
      lose = [px, py - 90, L[Math.floor(hsh(Math.round(before.time * 100)) * L.length)]];
    }
    if (r.fin) {
      const badge = r.item ? 20 : 0,
        box = { x: px - 17, y: py - 83, w: 34 + badge, h: 21 };
      if (hit(box)) { dots.push([px, py, r.color]); continue; }
      placed.push(box);
      G.ctx.textAlign = 'center';
      G.ctx.fillStyle = '#1e2b33';
      G.ctx.font = '18px Jua,sans-serif';
      G.ctx.fillText(r.rank + '위', px, py - 66);
      if (r.item) {
        G.ctx.fillStyle = '#fff'; G.ctx.strokeStyle = r.color; G.ctx.lineWidth = 1.5;
        G.ctx.beginPath(); G.ctx.arc(px + 25, py - 70.5, 9, 0, 7); G.ctx.fill(); G.ctx.stroke();
        G.ctx.font = '13px sans-serif'; G.ctx.fillText(ITEMS.find(i => i.k === r.item.k).e, px + 25, py - 65.5);
      }
    } else {
      G.ctx.font = '14px Jua,sans-serif';
      const tw = Math.max(34, G.ctx.measureText(r.name).width + 14),
        badge = r.item ? 20 : 0,
        box = { x: px - tw / 2, y: py - 79, w: tw + badge + (r.age === 'r' ? 21 : 0), h: badge ? 19 : 17 };
      if (hit(box)) { dots.push([px, py, r.color]); continue; }
      placed.push(box);
      G.ctx.fillStyle = r.color;
      rr(px - tw / 2, py - 79, tw, 17, 8);
      G.ctx.fill();
      G.ctx.textAlign = 'center';
      G.ctx.fillStyle = ink(r.color);
      G.ctx.fillText(r.name, px, py - 66);
      if (r.item) {
        G.ctx.fillStyle = '#fff'; G.ctx.strokeStyle = r.color; G.ctx.lineWidth = 1.5;
        G.ctx.beginPath(); G.ctx.arc(px + tw / 2 + 9, py - 70.5, 9, 0, 7); G.ctx.fill(); G.ctx.stroke();
        G.ctx.font = '13px sans-serif'; G.ctx.fillText(ITEMS.find(i => i.k === r.item.k).e, px + tw / 2 + 9, py - 65.5);
      }
      // 로봇은 이름표 옆에 배터리 막대를 그림
      if (r.age === 'r') drawBattery(px + tw / 2 + 3, py - 79, r);
      // 지금 1등(아직 도착 전): 이름표 위 작은 왕관
      if (r.cur === 1 && (G.state === 'run' || G.state === 'replay')) crown(px, py - 84);
    }
  }
  // 겹쳐서 이름표를 숨긴 주자는 머리 위에 옷 색 점으로 표시
  for (const [px, py, c] of dots) {
    G.ctx.fillStyle = c;
    G.ctx.strokeStyle = '#fff';
    G.ctx.lineWidth = 1.5;
    G.ctx.beginPath();
    G.ctx.arc(px, py - 72, 3.5, 0, 7);
    G.ctx.fill();
    G.ctx.stroke();
  }
  G.ctx.globalAlpha = 1;
  // 말풍선은 이름표를 그린 뒤 따로 그려 항상 위에 보이게 함
  if (bub) bubble(bub[0], bub[1], G.winLine);
  if (lose) bubble(lose[0], lose[1], lose[2]);
  G.ctx.textAlign = 'center';
}
// 말풍선: (x, y)가 꼬리 끝. 화면 밖으로 나가지 않게 좌우로 맞춤
export function bubble(x, y, t) {
  G.ctx.font = '16px Jua,sans-serif';
  const w = G.ctx.measureText(t).width + 20,
    h = 28,
    bx = Math.max(4, Math.min(G.W - w - 4, x - w / 2)),
    tx = Math.max(bx + 12, Math.min(bx + w - 12, x));
  G.ctx.fillStyle = '#fff';
  G.ctx.strokeStyle = '#1e2b33';
  G.ctx.lineWidth = 2;
  rr(bx, y - h, w, h, 12);
  G.ctx.fill();
  G.ctx.stroke();
  G.ctx.beginPath();
  G.ctx.moveTo(tx - 6, y - 1);
  G.ctx.lineTo(tx, y + 8);
  G.ctx.lineTo(tx + 6, y - 1);
  G.ctx.closePath();
  G.ctx.fill();
  G.ctx.stroke();
  G.ctx.fillRect(tx - 5, y - 3, 10, 3);
  G.ctx.fillStyle = '#1e2b33';
  G.ctx.textAlign = 'center';
  G.ctx.fillText(t, bx + w / 2, y - 9);
}
// 작은 왕관(이름표 위): 세 갈래 금색 + 보석 점
function crown(x, y) {
  const c = G.ctx;
  c.fillStyle = '#f4c430';
  c.strokeStyle = '#8a6d1f';
  c.lineWidth = 1.2;
  c.beginPath();
  c.moveTo(x - 9, y);
  c.lineTo(x - 9, y - 7);
  c.lineTo(x - 4.5, y - 3);
  c.lineTo(x, y - 9);
  c.lineTo(x + 4.5, y - 3);
  c.lineTo(x + 9, y - 7);
  c.lineTo(x + 9, y);
  c.closePath();
  c.fill();
  c.stroke();
  c.fillStyle = '#e4572e';
  c.beginPath();
  c.arc(x, y - 3, 1.4, 0, 7);
  c.fill();
}
