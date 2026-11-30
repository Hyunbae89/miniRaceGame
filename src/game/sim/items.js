import { ITEMS, TRACK } from "../constants.js";
import { say } from "./race.js";
import { G } from "../state.js";
import { R } from "../util.js";

function hitBubble(r, attacker, item) {
  G.fx.push({ x: r.x, d: r.d, t: 0, s: attacker.name + '의 ' + item + '!', b: 1, ri: r.i });
}
function shieldHit(r) {
  if (!(r.shield > 0 && r.shieldHits > 0)) return false;
  r.shieldHits--;
  r.shield = 0;
  say(r, '퐁!');
  return true;
}

export function useItem(r) {
  const k = r.item.k,
    it = ITEMS.find(i => i.k === k);
  if (it.m) {
    const t = it.t;
    r.veh = { k, t, total: t, m: it.m };
    if (k === 'boots') r.boots = t;
    if (k === 'balloon') { r.balloon = t; r.balloonUsed = false; }
    r.item = null;
    r.jt = -1;
    say(r, k === 'taxi' ? '택시 잡았다!' : k === 'coffee' ? '충전 완료!' : it.n + ' 탑승!');
  } else if (k === 'banana') {
    G.bananas.push({ x: Math.max(0, r.x - 55), d: r.d, g: .15, life: 8, owner: r });
    r.item = null;
    say(r, '바나나 설치!');
  } else if (k === 'portal') {
    const nx = Math.min(TRACK - 30, r.x + 420);
    G.portals.push({ x: r.x, d: r.d, t: 1, c: '#2e86de' }, { x: nx, d: r.d, t: 1, c: '#f39c12' });
    r.x = nx;
    r.inv = .8;
    r.item = null;
    say(r, '슝!');
  } else if (k === 'stun') {
    let v = null, bd = 600;
    for (const o of G.racers) if (o !== r && !o.fin && o.x > r.x && o.x - r.x <= bd) {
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
    r.shield = 3;
    r.shieldHits = 1;
    r.item = null;
    say(r, '방울 방패!');
  } else if (k === 'jump') {
    r.jumpBoots = 1.5;
    r.item = null;
    say(r, '가볍게 점프!');
  } else if (k === 'lightning') {
    for (const o of G.racers) if (o !== r && !o.fin && o.x > r.x) {
      if (!shieldHit(o)) { o.zap = .8; hitBubble(o, r, '번개'); }
    }
    r.item = null;
    say(r, '번쩍!');
  } else if (k === 'telekinesis') {
    let v = null, bd = 900;
    for (const o of G.racers) if (o !== r && !o.fin && o.x > r.x && o.x - r.x < bd) {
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
