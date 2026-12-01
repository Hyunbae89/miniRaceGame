import { ITEMS, TRACK } from "../constants.js";
import { say } from "./race.js";
import { G } from "../state.js";
import { R } from "../util.js";

// 맞은 주자 머리 위에 '공격자 이름의 아이템!' 말풍선을 띄움
function hitBubble(r, attacker, item) {
  G.fx.push({ x: r.x, d: r.d, t: 0, s: attacker.name + '의 ' + item + '!', b: 1, ri: r.i });
}
// 번개·낙뢰 알림: 미니맵 아래에 '시전자 ⚡번개 → 맞은 사람들'을 3초 띄움(최근 3개까지, 4명 넘으면 '외 N명')
function note(r, it, hit) {
  const ns = hit.map(o => o.name), who = ns.length ? ns.slice(0, 4).join('·') + (ns.length > 4 ? ` 외 ${ns.length - 4}명` : '') : '빗나감';
  G.notes = [...(G.notes || []).slice(-2), { s: `${r.name} ${it.e}${it.n} → ${who}`, t: 3 }];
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
    // 탈것: 지속 시간 t와 속도 배율 m을 r.veh에 실음(풍선은 전용 값도 함께 기록)
    const t = it.t;
    r.veh = { k, t, total: t, m: it.m };
    if (k === 'balloon') { r.balloon = t; r.balloonUsed = false; }
    r.item = null;
    r.jt = -1;
    say(r, k === 'taxi' ? '택시 잡았다!' : it.n + ' 탑승!');
  } else if (k === 'banana') {
    // 바나나: 뒤쪽 55 자리에 설치. g 0.15초 뒤부터 밟히고 8초 동안 남음
    G.bananas.push({ x: Math.max(0, r.x - 55), d: r.d, g: .15, life: 8, owner: r });
    r.item = null;
    say(r, '바나나 설치!');
  } else if (k === 'portal') {
    // 포탈건: 70% 확률로 성공해 420 앞으로, 실패하면 260 뒤로 순간이동(0.8초 무적). 파란 입구는 현재 자리, 주황 출구는 도착 자리
    const ok = R(0, 1) < .7, nx = ok ? Math.min(TRACK - 30, r.x + 420) : Math.max(0, r.x - 260);
    G.portals.push({ x: r.x, d: r.d, t: 1, c: '#2e86de' }, { x: nx, d: r.d, t: 1, c: '#f39c12' });
    r.x = nx;
    r.inv = .8;
    r.item = null;
    say(r, ok ? '슝!' : '앗, 뒤로 슝…');
  } else if (k === 'stun') {
    // 스턴건: 앞 600 안에서 가장 가까운 주자를 1초 멈춤(방패는 막음). 대상이 없으면 아이템을 남겨 두고 다시 확인
    let v = null, bd = 600;
    for (const o of G.racers) if (o !== r && !o.fin && !o.ghost && o.x > r.x && o.x - r.x <= bd) {
      bd = o.x - r.x;
      v = o;
    }
    if (v) {
      r.noTargetShown = false;
      if (!shieldHit(v)) {
        v.stun = 1;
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
    // 점프화: 2초 동안 함정을 뛰어넘어 통과(jumpBoots)
    r.jumpBoots = 2;
    r.item = null;
    say(r, '가볍게 점프!');
  } else if (k === 'lightning') {
    // 번개: 나보다 앞선 주자 전원이 1초 동안 감전(zap, 속도 .55배, 맞는 순간 하늘에서 번개가 내리꽂힘). 방패는 막음. 맞은 사람 머리 위엔 '번개!'만
    const hit = [];
    for (const o of G.racers) if (o !== r && !o.fin && !o.ghost && o.x > r.x) {
      if (!shieldHit(o)) { o.zap = 1; say(o, '번개!'); hit.push(o); }
    }
    note(r, it, hit);
    r.item = null;
  } else if (k === 'thunder') {
    // 낙뢰: 1등(아직 안 들어온 주자 중 맨 앞) 한 명만 1.5초 기절(내리꽂는 번개 그림은 zap으로). 내가 1등이면 헛방. 방패는 막음
    let v = null, hit = [];
    for (const o of G.racers) if (!o.fin && !o.ghost && (!v || o.x > v.x)) v = o;
    if (v && v !== r) {
      if (!shieldHit(v)) {
        hit = [v];
        v.stun = 1.5;
        v.zap = 1;
        v.speed = 0;
        v.jt = -1;
        v.h = 0;
        v.pull = null;
        say(v, '낙뢰!');
      }
    }
    note(r, it, hit);
    r.item = null;
  } else if (k === 'boots') {
    // 고무장화: 경기 끝날 때까지 신음(진흙 .85배·물웅덩이 .9배로 덜 느려짐, 발밑이 반짝임)
    r.boots = 1;
    r.item = null;
    say(r, '장화 신었다!');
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
