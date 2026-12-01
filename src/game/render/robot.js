import { ARM1, ARM2, COLORS, HIPS, LEG } from "../constants.js";
import { antenna, backUnit, hazard, robotFoot } from "./accessories.js";
import { fk, limb } from "./character.js";
import { G } from "../state.js";
import { vrand, rr, shade } from "../util.js";
// 머리 눈 표시등: 상태(f)에 따라 색과 글자(REBOOT·ERROR·LOW 등)를 그림
export function led(f, now, o, eye) {
  const c = f === 'hot' || f === 'sad' ? '#ff6a5a' : f === 'low' || f === 'error' ? '#ffd166' : eye || '#5ff5c8';
  G.ctx.fillStyle = c;
  G.ctx.strokeStyle = c;
  G.ctx.lineWidth = 1.1;
  G.ctx.lineCap = 'square';
  // 머리 위 글자를 한 줄 가운데에 씀
  const tx = s => {
    G.ctx.font = 'bold 4.3px monospace';
    G.ctx.textAlign = 'center';
    G.ctx.fillText(s, 0, -43.6);
  };
  // 재부팅: 잡음 줄, REBOOT 글자, 진행 막대
  if (f === 'reboot') {
    for (let k = 0; k < 4; k++) {
      if (vrand() < .6) {
        G.ctx.globalAlpha = .5;
        G.ctx.fillRect(-7, -51 + vrand() * 10, 14, .8);
      }
    }
    G.ctx.globalAlpha = 1;
    G.ctx.font = 'bold 3.2px monospace';
    G.ctx.textAlign = 'center';
    G.ctx.fillText('REBOOT', 0, -46.5);
    G.ctx.strokeRect(-5.5, -44.5, 11, 2.6);
    G.ctx.fillRect(-5.5, -44.5, 11 * Math.max(0, Math.min(1, o.rp || 0)), 2.6);
  } else if (f === 'error') {
    if (now % 0.5 < .32) tx('ERROR');
  } else if (f === 'low') {
    G.ctx.font = 'bold 3.4px monospace';
    G.ctx.textAlign = 'center';
    G.ctx.fillText('LOW', 0, -46.5);
    G.ctx.strokeRect(-4.5, -45, 8, 3.4);
    G.ctx.fillRect(3.5, -44, 1, 1.4);
    G.ctx.fillRect(-4.5, -45, 8 * (now * .8 % 1), 3.4);
  } else if (f === 'happy') {
    G.ctx.beginPath();
    G.ctx.moveTo(-4.5, -46.5);
    G.ctx.lineTo(-3, -48.5);
    G.ctx.lineTo(-1.5, -46.5);
    G.ctx.moveTo(1.5, -46.5);
    G.ctx.lineTo(3, -48.5);
    G.ctx.lineTo(4.5, -46.5);
    G.ctx.stroke();
    G.ctx.fillRect(-2, -43.5, 4, 1);
  } else if (f === 'hot') {
    G.ctx.beginPath();
    G.ctx.moveTo(-4.5, -49);
    G.ctx.lineTo(-2, -47.5);
    G.ctx.lineTo(-4.5, -46);
    G.ctx.moveTo(4.5, -49);
    G.ctx.lineTo(2, -47.5);
    G.ctx.lineTo(4.5, -46);
    G.ctx.stroke();
    G.ctx.fillRect(-2, -43.5, 4, 1);
  } else if (f === 'sad') {
    G.ctx.fillRect(-3.5, -49, 1.2, 3);
    G.ctx.fillRect(2.5, -49, 1.2, 3);
    const u = now * 1.5 % 1;
    G.ctx.fillRect(-3.5, -45.5 + u * 4, 1.2, 1.2);
    G.ctx.fillRect(-2, -42.5, 4, .9);
  } else if (f === 'focus') {
    G.ctx.fillRect(-4, -47.5, 3, 1.2);
    G.ctx.fillRect(1.5, -47.5, 3, 1.2);
    G.ctx.fillRect(-1.5, -43.5, 3, .9);
  } else {
    const bl = now % 3.2 < .12;
    G.ctx.fillRect(-4, bl ? -47 : -48.5, 2.2, bl ? .6 : 2.2);
    G.ctx.fillRect(2, bl ? -47 : -48.5, 2.2, bl ? .6 : 2.2);
    G.ctx.fillRect(-2, -43.6, 4, .9);
  }
  // 우승 표시: 머리 위 왕관 모양
  if (o.win) {
    G.ctx.fillStyle = '#ffd166';
    G.ctx.beginPath();
    G.ctx.moveTo(-4.2, -50.8);
    G.ctx.lineTo(-3.6, -52.5);
    G.ctx.lineTo(-1.2, -50.9);
    G.ctx.lineTo(0, -52.9);
    G.ctx.lineTo(1.4, -50.9);
    G.ctx.lineTo(3.8, -52.5);
    G.ctx.lineTo(4.2, -50.8);
    G.ctx.closePath();
    G.ctx.fill();
    G.ctx.fillRect(-4.2, -50.4, 8.4, .9);
  }
  G.ctx.lineCap = 'round';
}
// 로봇 몸체 그리기: 다리·발 → 뒤쪽 팔 → 등 장비 → 몸통 → 목 → 머리 → 앞쪽 팔 → 환호 폭죽 순
export function robotBody(P, r, o, f, now) {
  const metal = '#b4c0ca',
    dark = '#7d8a95',
    joint = '#4b5863',
    an = G.anim[r.i],
    sp = an ? an.bag : 0;
  // 다리 두 개: 무릎 위치를 구해 관절과 발을 이어 그림
  for (let s = 0; s < 2; s++) {
    const lg = P.legs[s],
      legCol = s ? dark : shade('#7d8a95', .3),
      kn = fk(HIPS[s], -14, lg.t, LEG, lg.t - lg.k, LEG);
    let e;
    if (r.foot === 'rev') {
      // 역관절: 발 위치는 그대로 두고 조금 긴 마디로 다시 풀어 무릎이 뒤로 접히게
      const hx = HIPS[s],
        dx = kn[2] - hx,
        dy = kn[3] + 14,
        dd = Math.hypot(dx, dy) || 1,
        l = LEG * 1.18,
        hh = Math.sqrt(l * l - Math.min(dd, 2 * l - .01) ** 2 / 4);
      kn[0] = hx + dx / 2 - dy / dd * hh;
      kn[1] = -14 + dy / 2 + dx / dd * hh;
      G.ctx.strokeStyle = legCol;
      G.ctx.lineWidth = 5;
      G.ctx.lineJoin = 'round';
      G.ctx.beginPath();
      G.ctx.moveTo(hx, -14);
      G.ctx.lineTo(kn[0], kn[1]);
      G.ctx.lineTo(kn[2], kn[3]);
      G.ctx.stroke();
      e = [kn[2], kn[3]];
    } else e = limb(HIPS[s], -14, lg.t, LEG, lg.t - lg.k, LEG, 5, legCol);
    G.ctx.fillStyle = joint;
    G.ctx.beginPath();
    G.ctx.arc(kn[0], kn[1], 1.8, 0, 7);
    G.ctx.fill();
    // 발 장비가 있으면 그 모양으로, 없으면 기본 발판을 그림
    if (r.foot) robotFoot(r.foot, e[0], e[1], lg.curl ?? Math.max(0, Math.min(1, (P.lift - e[1] - .5) / 4)), s ? joint : shade(joint, .25), legCol);else {
      rr(e[0] - 3, e[1] - 2.4, 8.5, 3.6, 1);
      G.ctx.fill();
    }
  }
  // 상체 기울기 적용: 목(-14) 근처를 축으로 돌림
  G.ctx.save();
  G.ctx.translate(0, -14);
  G.ctx.rotate(P.lean);
  G.ctx.translate(0, 14);
  // 뒤쪽 팔(몸통보다 먼저 그려 뒤에 보이게)
  limb(-1.5, -29, P.arms[0].u, ARM1, P.arms[0].u + P.arms[0].f, ARM2, 4, shade(metal, .35));
  // 등 장비(제트팩·코어 탱크)
  if (r.back) backUnit(r.back, r, sp, o.run, now, joint);
  // 부스터가 켜져 있으면 뒤쪽에 불꽃을 그림
  if (o.boost > 0) {
    const fl = 9 + vrand() * 7;
    G.ctx.fillStyle = '#ff9f1c';
    G.ctx.beginPath();
    G.ctx.moveTo(-8, -28);
    G.ctx.lineTo(-8 - fl, -24);
    G.ctx.lineTo(-8, -20);
    G.ctx.fill();
    G.ctx.fillStyle = '#ffe08a';
    G.ctx.beginPath();
    G.ctx.moveTo(-8, -26.5);
    G.ctx.lineTo(-8 - fl * .55, -24);
    G.ctx.lineTo(-8, -21.5);
    G.ctx.fill();
  }
  // 몸통: 금속 상자, 옷 색 패널, 열 표시등
  G.ctx.fillStyle = metal;
  rr(-8, -34, 16, 21, 3);
  G.ctx.fill();
  G.ctx.fillStyle = r.color;
  rr(-5, -30, 10, 8, 2);
  G.ctx.fill();
  // 열(과열) 정도에 따라 표시등 색을 초록에서 빨강으로 바꿈
  const ht = Math.min(1, (o.heat || 0) / 100);
  G.ctx.fillStyle = 'rgb(' + Math.round(80 + 175 * ht) + ',' + Math.round(220 - 170 * ht) + ',90)';
  G.ctx.beginPath();
  G.ctx.arc(0, -18, 1.6, 0, 7);
  G.ctx.fill();
  // 과열 상태면 몸통 위에 붉은 막을 깜빡이며 덧씀
  if (o.ovh > 0) {
    G.ctx.fillStyle = 'rgba(255,70,40,' + (.25 + .15 * Math.sin(now * 14)) + ')';
    rr(-8, -34, 16, 21, 3);
    G.ctx.fill();
  }
  // 목과 목 장식은 몸에 붙어 머리가 회전해도 움직이지 않는다.
  G.ctx.fillStyle = dark;
  rr(-2.8, -41.5, 5.6, 8.5, 2);
  G.ctx.fill();
  G.ctx.fillStyle = '#c5cdd2';
  G.ctx.fillRect(-.7, -40.5, 1, 5.2);
  G.ctx.fillStyle = joint;
  G.ctx.fillRect(-2.2, -34.5, 4.4, 1.2);
  if (r.neck) hazard(r.neckC, sp, o.run ? 1 : 0);
  // 머리(환호 때 360도 회전)
  G.ctx.save();
  if (P.headDrop) G.ctx.translate(0, P.headDrop);
  G.ctx.translate(0, -45);
  G.ctx.rotate(P.head + (o.cheer || o.win || o.swagger ? now * 6 % (Math.PI * 2) : 0));
  G.ctx.translate(0, 45);
  // 안테나: 장비가 있으면 그 모양, 없으면 기본 안테나
  if (r.ant) antenna(r.ant, r.antC, Math.max(-6, Math.min(6, sp * 8 - (o.run ? 2.5 : 0))), now, joint);else {
    G.ctx.strokeStyle = joint;
    G.ctx.lineWidth = 1.4;
    G.ctx.beginPath();
    G.ctx.moveTo(0, -53);
    G.ctx.lineTo(0, -57.5);
    G.ctx.stroke();
    G.ctx.fillStyle = now * 2 % 1 < .5 ? r.color : '#fff';
    G.ctx.beginPath();
    G.ctx.arc(0, -58.5, 1.7, 0, 7);
    G.ctx.fill();
  }
  // 머리 상자와 눈 화면(눈 표시등은 led가 그림)
  G.ctx.fillStyle = metal;
  rr(-9, -53, 18, 15, 4);
  G.ctx.fill();
  G.ctx.fillStyle = '#0f1a20';
  rr(-7, -51, 14, 11, 2);
  G.ctx.fill();
  led(f, now, o, r.eye);
  G.ctx.restore();
  // 앞쪽 팔과 손 관절(몸통 위에 그려짐)
  const hand = limb(1.5, -29, P.arms[1].u, ARM1, P.arms[1].u + P.arms[1].f, ARM2, 4, metal);
  G.ctx.fillStyle = joint;
  G.ctx.beginPath();
  G.ctx.arc(hand[0], hand[1], 1.8, 0, 7);
  G.ctx.fill();
  // 환호: 가슴에서 폭죽
  if (o.cheer) {
    for (let k = 0; k < 8; k++) {
      const u = (now * 1.4 + k % 2 * .5) % 1,
        a = k * Math.PI / 4 + k % 2 * .4,
        rad = 3 + u * 18;
      G.ctx.globalAlpha = 1 - u;
      G.ctx.fillStyle = COLORS[k % COLORS.length];
      G.ctx.beginPath();
      G.ctx.arc(Math.cos(a) * rad, -26 + Math.sin(a) * rad, 1.4, 0, 7);
      G.ctx.fill();
    }
    G.ctx.globalAlpha = 1;
  }
  G.ctx.restore();
}
// 배터리 표시: 잔량 막대, 과열이면 테두리 빨강, 충전 중이면 번개
export function drawBattery(x, y, r) {
  const b = Math.max(0, Math.min(100, r.bat)) / 100;
  G.ctx.fillStyle = 'rgba(255,255,255,.85)';
  rr(x, y, 16, 8, 2);
  G.ctx.fill();
  G.ctx.strokeStyle = r.heat > 70 || r.ovh > 0 ? '#e4572e' : '#1e2b33';
  G.ctx.lineWidth = 1.3;
  rr(x, y, 16, 8, 2);
  G.ctx.stroke();
  G.ctx.fillStyle = '#1e2b33';
  G.ctx.fillRect(x + 16, y + 2.5, 2, 3);
  G.ctx.fillStyle = b > .5 ? '#2fb67c' : b > .2 ? '#f2b705' : '#e4572e';
  G.ctx.fillRect(x + 1.5, y + 1.5, 13 * b, 5);
  // 충전 중이면 번개 표시를 350ms씩 깜빡임
  if (r.chg > 0 && performance.now() % 600 < 350) {
    G.ctx.fillStyle = '#1e2b33';
    G.ctx.font = '9px sans-serif';
    G.ctx.textAlign = 'center';
    G.ctx.fillText('⚡', x + 8, y + 7.5);
  }
}
