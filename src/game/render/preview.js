// 시작 전 미리보기: 레인 구분선과 서 있는 캐릭터, 카드 호버 시 해당 캐릭터만 선명하게 강조.
import { BACK, GT, OFF } from "../constants.js";
import { drawPerson } from "./character.js";
import { bubble } from "./events.js";
import { reactView, stepReact } from "./reactions.js";
import { drawHeli } from "./heli.js";
import { drawRace } from "./race.js";
import { G } from "../state.js";
// 시작 전 미리보기: 배경 위에 트랙 라인·레인 번호·이름표와 서 있는 캐릭터
export function drawPreview() {
  // 배경과 레이스 그림을 한 번만 미리 그려 캐시(그동안 레이스 목록은 비우고 출전자는 뺌)
  if (!G.pv) {
    const rs = G.racers;
    G.racers = [];
    G.noHeli = true;
    try {
      drawRace();
    } finally {
      G.noHeli = false;
      G.racers = rs;
    }
    G.pv = document.createElement('canvas');
    G.pv.width = G.W;
    G.pv.height = G.H;
    const p = G.pv.getContext('2d');
    p.drawImage(G.cv, 0, 0);
  }
  // 캐시한 배경을 붙이고 헬기를 그림
  G.ctx.drawImage(G.pv, 0, 0);
  drawHeli();
  // 출발선(위·아래 두 줄)과 가운데 세로 기준선 그리기
  const top = GT,
    bot = GT + G.GD + 20;
  G.ctx.strokeStyle = '#fff';
  G.ctx.lineWidth = 2;
  G.ctx.beginPath();
  G.ctx.moveTo(0, top);
  G.ctx.lineTo(G.W, top);
  G.ctx.moveTo(0, bot);
  G.ctx.lineTo(G.W, bot);
  G.ctx.stroke();
  G.ctx.fillStyle = '#fff';
  G.ctx.fillRect(OFF - 3, top, 6, bot - top);
  // 레인 구분선
  const gap = (G.GD + 20) / G.n;
  // 시작하면 사라지는 준비 화면용 선이라 옅게
  G.ctx.strokeStyle = 'rgba(255,255,255,.32)';
  G.ctx.lineWidth = 1;
  G.ctx.setLineDash([6, 6]);
  G.ctx.beginPath();
  for (let k = 1; k < G.n; k++) {
    const y = GT + k * gap;
    G.ctx.moveTo(0, y);
    G.ctx.lineTo(G.W, y);
  }
  G.ctx.stroke();
  G.ctx.setLineDash([]);
  // 레인 번호 글자 크기(레인 높이에 맞춤)
  const fs = Math.max(11, Math.min(15, gap - 2));
  // 커스터마이징 카드에 마우스를 올린 캐릭터는 마지막에 따로 그림(focusOne)
  const hr = G.hover >= 0 ? G.racers.find(r => r.i === G.hover) : null;
  // 편집 반응 움직임을 한 단계 진행하고, 캐릭터를 뒤(d가 작은 쪽)부터 그림
  stepReact(G.fdt);
  for (const r of G.racers.slice().sort((a, b) => a.d - b.d)) {
    if (r === hr) continue;
    const base = GT + 16 + r.d,
      rv = reactView(r.i);
    G.ctx.fillStyle = 'rgba(30,43,51,.25)';
    G.ctx.beginPath();
    G.ctx.ellipse(OFF - BACK, base + 4, 13, 4, 0, 0, 7);
    G.ctx.fill();
    drawPerson(OFF - BACK + (rv ? rv.dx : 0), base, r, {
      run: false,
      rx: rv,
      flip: rv && rv.flip
    });
  }
  // 레인 번호는 화면 왼쪽 끝
  G.ctx.font = fs + 'px Jua,sans-serif';
  for (const r of G.racers) {
    const y = GT + 16 + r.d + 4,
      ln = (G.lanes[r.i] ?? r.i) + 1;
    G.ctx.textAlign = 'center';
    G.ctx.fillStyle = '#1e2b33';
    G.ctx.fillText(String(ln), 11, y);
  }
  if (hr) focusOne(hr);
  // 편집 반응 말풍선(강조한 캐릭터 위에도 보이도록 마지막에)
  for (const r of G.racers) {
    const rv = reactView(r.i);
    if (rv) bubble(OFF - BACK + rv.dx + 14, GT + 16 + r.d - (r.age === 'c' ? 64 : 76), rv.line, rv.alpha);
  }
}
// 호버한 캐릭터 강조: 지금까지 그린 화면 전체를 흐리게 덮고, 그 캐릭터만 선명하게 + 흰 외곽선
export function focusOne(r) {
  // 흐림·강조용 임시 캔버스 3장(처음 한 번만 만들고 재사용)
  if (!G.fb) G.fb = [0, 0, 0].map(() => document.createElement('canvas'));
  for (const c of G.fb) if (c.width !== G.W || c.height !== G.H) {
    c.width = G.W;
    c.height = G.H;
  }
  const snap = G.fb[0].getContext('2d'),
    one = G.fb[1].getContext('2d'),
    sil = G.fb[2].getContext('2d');
  // 지금까지 그린 화면을 스냅샷으로 떠 둠
  snap.clearRect(0, 0, G.W, G.H);
  snap.drawImage(G.cv, 0, 0);
  // 흐림 필터를 지원하는 브라우저는 배경을 흐리게, 아니면 그대로 둠
  if ('filter' in G.ctx) {
    G.ctx.filter = 'blur(3px)';
    G.ctx.drawImage(G.fb[0], 0, 0);
    G.ctx.filter = 'none';
  }
  // 배경 전체를 반투명 흰색으로 덮어 밝고 흐리게 만듦
  G.ctx.fillStyle = 'rgba(255,255,255,.2)';
  G.ctx.fillRect(0, 0, G.W, G.H);
  const base = GT + 16 + r.d;
  G.ctx.fillStyle = 'rgba(30,43,51,.3)';
  G.ctx.beginPath();
  G.ctx.ellipse(OFF - BACK, base + 4, 14, 4.5, 0, 0, 7);
  G.ctx.fill();
  // 강조할 캐릭터만 임시 캔버스에 따로 그림(G.ctx를 잠깐 바꿔 씀)
  one.clearRect(0, 0, G.W, G.H);
  const main = G.ctx;
  G.ctx = one;
  try {
    const rv = reactView(r.i);
    drawPerson(OFF - BACK + (rv ? rv.dx : 0), base, r, {
      run: false,
      rx: rv,
      flip: rv && rv.flip
    });
  } finally {
    G.ctx = main;
  }
  // 캐릭터 실루엣을 흰색으로 만들어 외곽선 바탕을 준비
  sil.clearRect(0, 0, G.W, G.H);
  sil.globalCompositeOperation = 'source-over';
  sil.drawImage(G.fb[1], 0, 0);
  sil.globalCompositeOperation = 'source-in';
  sil.fillStyle = '#fff';
  sil.fillRect(0, 0, G.W, G.H);
  sil.globalCompositeOperation = 'source-over';
  // 여덟 방향으로 흰 실루엣을 조금씩 밀어 그려 외곽선을 만듦
  for (const [dx, dy] of [[-2.5, 0], [2.5, 0], [0, -2.5], [0, 2.5], [-1.8, -1.8], [1.8, -1.8], [-1.8, 1.8], [1.8, 1.8]]) G.ctx.drawImage(G.fb[2], dx, dy);
  // 마지막으로 선명한 캐릭터를 그 위에 올림
  G.ctx.drawImage(G.fb[1], 0, 0);
}
