import { ITEMS, TRACK } from "../constants.js";
import { say } from "./race.js";
import { G } from "../state.js";
import { R } from "../util.js";

// 맞은 주자 머리 위에 '공격자 이름의 아이템!' 말풍선을 띄움
function hitBubble(r, attacker, item) {
  G.fx.push({ x: r.x, d: r.d, t: 0, s: attacker.name + '의 ' + item + '!', b: 1, ri: r.i });
}
// 방패가 있으면 한 번 막고 '퐁!'을 말한 뒤 true를 돌려줌
function shieldHit(r) {
  if (!(r.shield > 0 && r.shieldHits > 0)) return false;
  r.shieldHits--;
  r.shield = 0;
  say(r, '퐁!');
  return true;
}

// 보유 아이템 한 개를 사용: 탈것은 r.veh에 실어 시간 동안 달리고, 나머지는 종류별 효과를 바로 적용
export function useItem(r) {
  const k = r.item.k,
    it = ITEMS.find(i => i.k === k);
  if (it.m) {
    // 탈것: 지속 시간 t와 속도 배율 m을 r.veh에 실음(장화·풍선은 전용 값도 함께 기록)
    const t = it.t;
    r.veh = { k, t, total: t, m: it.m };
    if (k === 'boots') r.boots = t;
    if (k === 'balloon') { r.balloon = t; r.balloonUsed = false; }
    r.item = null;
    r.jt = -1;
    say(r, k === 'taxi' ? '택시 잡았다!' : k === 'coffee' ? '충전 완료!' : it.n + ' 탑승!');
  } else if (k === 'banana') {
    // 바나나: 뒤쪽 55 자리에 설치. g 0.15초 뒤부터 밟히고 8초 동안 남음
    G.bananas.push({ x: Math.max(0, r.x - 55), d: r.d, g: .15, life: 8, owner: r });
    r.item = null;
    say(r, '바나나 설치!');
  } else if (k === 'portal') {
    // 포탈건: 파란 입구를 현재 자리에, 주황 출구를 420 앞에 남기고 그 자리로 순간이동(0.8초 무적)
    const nx = Math.min(TRACK - 30, r.x + 420);
    G.portals.push({ x: r.x, d: r.d, t: 1, c: '#2e86de' }, { x: nx, d: r.d, t: 1, c: '#f39c12' });
    r.x = nx;
    r.inv = .8;
    r.item = null;
    say(r, '슝!');
  } else if (k === 'stun') {
    // 스턴건: 앞 600 안에서 가장 가까운 주자를 1.3초 멈춤(방패는 막음). 대상이 없으면 아이템을 남겨 두고 다시 확인
    let v = null, bd = 600;
    for (const o of G.racers) if (o !== r && !o.fin && !o.ghost && o.x > r.x && o.x - r.x <= bd) {
      bd = o.x - r.x;
      v = o;
    }
    if (v) {
      r.noTargetShown = false;
      if (!shieldHit(v)) {
        v.stun = 1.3;
        v.speed = 0;
        v.jt = -1;
        v.h = 0;
        v.pull = null;
        hitBubble(v, r, '스턴건');
      }
      G.bolts.push({ a: r, b: v, t: .5 });
      r.item = null;
    } else {
      if (!r.noTargetShown) say(r, '앞에 상대가 없어!');
      r.noTargetShown = true;
      r.item.d = .3;
      r.item.life -= .3;
      if (r.item.life <= 0) r.item = null;
    }
  } else if (k === 'bubble') {
    // 방울 방패: 3초 동안 방패를 씌우고, 한 번 막을 수 있게 함
    r.shield = 3;
    r.shieldHits = 1;
    r.item = null;
    say(r, '방울 방패!');
  } else if (k === 'jump') {
    // 점프화: 1.5초 동안 함정을 뛰어넘어 통과(jumpBoots)
    r.jumpBoots = 1.5;
    r.item = null;
    say(r, '가볍게 점프!');
  } else if (k === 'lightning') {
    // 번개: 나보다 앞선 주자 전원을 0.8초 감속(zap). 방패는 막음
    for (const o of G.racers) if (o !== r && !o.fin && !o.ghost && o.x > r.x) {
      if (!shieldHit(o)) { o.zap = .8; hitBubble(o, r, '번개'); }
    }
    r.item = null;
    say(r, '번쩍!');
  } else if (k === 'telekinesis') {
    // 염력: 가장 가까운 앞 주자를 1.2초 띄우고, 가장 가까운 앞 함정을 1.2초 들어 올려 무력화
    let v = null, bd = 900;
    for (const o of G.racers) if (o !== r && !o.fin && !o.ghost && o.x > r.x && o.x - r.x < bd) {
      bd = o.x - r.x;
      v = o;
    }
    if (v && !shieldHit(v)) { v.float = 1.2; hitBubble(v, r, '염력'); }
    let trap = null, td = 900;
    for (const o of [...G.traps, ...G.specialTraps]) if (!o.lifted && o.x > r.x && o.x - r.x < td) {
      td = o.x - r.x;
      trap = o;
    }
    if (trap) trap.lifted = 1.2;
    r.item = null;
    say(r, '염력 발동!');
  } else {
    r.item = null;
  }
}
