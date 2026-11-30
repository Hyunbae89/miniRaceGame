import { G } from "../state.js";
import { rr } from "../util.js";
// 탈것 그림: 발 기준 (0,0)에 종류(k)별 모양을 그림. t는 시간(바퀴·깃발 흔들림용)
// 점프화·번개·염력·방패는 탈것이 아니라서 여기서 그리지 않음
export function drawVeh(k, t) {
  const c = G.ctx, wob = Math.sin(t * 30) * 2;
  c.lineWidth = 2; c.strokeStyle = '#1e2b33'; c.fillStyle = '#1e2b33';
  if (k === 'bike') {
    // 자전거: 바퀴 두 개와 노란 프레임, 가운데 페달이 돎
    c.beginPath(); c.arc(-11, -6, 6, 0, 7); c.arc(11, -6, 6, 0, 7); c.stroke();
    c.beginPath(); c.moveTo(-11, -6); c.lineTo(-2, -18); c.lineTo(11, -6); c.moveTo(-2, -18); c.lineTo(8, -18); c.lineTo(11, -6); c.stroke();
    c.strokeStyle = '#ffe36e'; c.lineWidth = 1.5; c.beginPath(); c.moveTo(-11, -6); c.lineTo(-2, -18); c.lineTo(11, -6); c.stroke();
    c.strokeStyle = '#1e2b33'; c.lineWidth = 2; c.beginPath(); c.arc(0, -6, 4, t * 12, t * 12 + 5); c.stroke();
  } else if (k === 'moto') {
    // 오토바이: 바퀴 두 개와 빨간 차체, 가끔 회색 연기가 피어오름
    c.beginPath(); c.arc(-12, -7, 7, 0, 7); c.arc(12, -7, 7, 0, 7); c.fill();
    c.fillStyle = '#c0392b'; rr(-12, -20, 24, 11, 4); c.fill(); c.fillStyle = '#f4c430'; c.fillRect(12, -19, 4, 4);
    if (Math.sin(t * 8) > .25) { c.fillStyle = 'rgba(160,170,175,.55)'; c.beginPath(); c.arc(-18 - Math.sin(t * 10) * 3, -20, 3, 0, 7); c.fill(); }
  } else if (k === 'kick' || k === 'ekick') {
    // 킥보드: 발판과 바퀴, 전동 킥보드는 노란 배터리와 깜빡이는 표시등
    c.fillStyle = k === 'ekick' ? '#2686ef' : '#35c6a3'; rr(-12, -5, 24, 4, 2); c.fill();
    c.fillStyle = '#1e2b33'; c.beginPath(); c.arc(-10, -1, 3, 0, 7); c.arc(10, -1, 3, 0, 7); c.fill();
    c.beginPath(); c.moveTo(9, -5); c.lineTo(8, -30); c.stroke();
    if (k === 'ekick') { c.fillStyle = '#f4c430'; c.fillRect(-8, -9, 10, 4); c.beginPath(); c.arc(-10, -1, 1.5 + Math.sin(t * 12), 0, 7); c.fill(); }
    else { c.lineWidth = 3; c.beginPath(); c.moveTo(8, -30); c.lineTo(8, -37); c.lineTo(3, -39); c.stroke(); }
  } else if (k === 'cart') {
    // 카트: 주황 차체와 바퀴, 번호표 1
    c.fillStyle = '#e67e22'; rr(-16, -13, 32, 9, 4); c.fill(); c.fillStyle = '#1e2b33'; c.beginPath(); c.arc(-11, -3, 4.5, 0, 7); c.arc(11, -3, 4.5, 0, 7); c.fill();
    c.fillStyle = '#fff'; c.font = 'bold 7px sans-serif'; c.textAlign = 'center'; c.fillText('1', 0, -7);
  } else if (k === 'wheel') {
    // 휠체어: 큰 바퀴와 등받이 기둥
    c.beginPath(); c.arc(-4, -10, 10, 0, 7); c.stroke(); c.beginPath(); c.arc(13, -3, 3, 0, 7); c.fill();
    c.fillStyle = '#34495e'; c.fillRect(-10, -17, 14, 3); c.fillRect(-11, -31, 3, 15);
  } else if (k === 'jet') {
    // 제트팩: 등의 연료 탱크와 흔들리는 불꽃(wob)
    c.fillStyle = '#7f8c8d'; rr(-15, -38, 8, 17, 3); c.fill(); c.fillStyle = '#ff9f1c';
    c.beginPath(); c.moveTo(-16, -21); c.lineTo(-5, -21); c.lineTo(-10.5, 2 + wob); c.fill();
    c.fillStyle = '#ffdf57'; c.beginPath(); c.moveTo(-13, -20); c.lineTo(-8, -20); c.lineTo(-10.5, -2 + wob); c.fill();
  } else if (k === 'boots') {
    // 고무장화: 노란 장화 한 짝
    c.fillStyle = '#f1c40f'; rr(-9, -14, 10, 13, 3); c.fill(); c.fillRect(-12, -5, 14, 4); c.strokeStyle = '#8a6d1f'; c.lineWidth = 1; c.strokeRect(-9, -14, 10, 13);
  } else if (k === 'coffee') {
    // 커피: 머그 컵과 김(흔들리는 곡선)
    c.fillStyle = '#a65e2e'; rr(-8, -24, 14, 15, 3); c.fill(); c.strokeStyle = '#f5e6d3'; c.beginPath(); c.arc(7, -17, 4, -Math.PI / 2, Math.PI / 2); c.stroke();
    c.strokeStyle = 'rgba(255,255,255,.8)'; c.beginPath(); c.moveTo(-4, -27 - Math.sin(t * 4)); c.quadraticCurveTo(-7, -32, -3, -34); c.stroke();
  } else if (k === 'flag') {
    // 응원 깃발: 깃대와 바람에 흔들리는 빨간 깃발
    c.strokeStyle = '#75510a'; c.lineWidth = 2; c.beginPath(); c.moveTo(-12, -18); c.lineTo(-12, -46); c.stroke(); c.fillStyle = '#e74c3c';
    c.beginPath(); c.moveTo(-11, -45); c.lineTo(4, -41 + Math.sin(t * 7) * 2); c.lineTo(-11, -36); c.closePath(); c.fill();
  } else if (k === 'balloon') {
    // 풍선 세 개: 실을 늘어뜨리고 천천히 흔들림
    for (let j = 0; j < 3; j++) { const bx = -8 + j * 8, by = -48 - Math.sin(t * 3 + j) * 2; c.strokeStyle = '#777'; c.lineWidth = 1; c.beginPath(); c.moveTo(bx, by + 6); c.lineTo(0, -24); c.stroke(); c.fillStyle = ['#ed6a9e','#55b8ee','#f5c542'][j]; c.beginPath(); c.ellipse(bx, by, 5, 7, 0, 0, 7); c.fill(); }
  } else if (k === 'taxi') {
    // 역전 택시: 노란 차체와 흰 지붕 등, 바퀴 두 개
    c.fillStyle = '#f1c40f'; rr(-17, -16, 34, 12, 4); c.fill(); c.fillStyle = '#fff'; c.fillRect(-6, -20, 12, 4);
    c.fillStyle = '#1e2b33'; c.beginPath(); c.arc(-11, -2, 4, 0, 7); c.arc(11, -2, 4, 0, 7); c.fill(); c.fillStyle = '#fff'; c.fillRect(-10, -13, 9, 4); c.fillRect(2, -13, 9, 4);
  }
}
