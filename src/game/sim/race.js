import { ACC_KEYS, BACK, GT, ITEMS, JT, PASS_LINES, TRACK, WIN_LINES } from "../constants.js";
import { push } from "../engine.js";
import { useItem } from "./items.js";
import { robotStep } from "./robot.js";
import { EV, eventPool, evCrowd, evLines } from "../events.js";
import { sfx } from "../sound.js";
import { G } from "../state.js";
import { R, hsh } from "../util.js";
export function say(r, t) {
  G.fx.push({
    x: r.x,
    d: r.d,
    t: 0,
    s: t
  });
}
function hitBanana(r, owner) {
  const name = owner && owner.name ? owner.name : '누군가';
  G.fx.push({ x: r.x, d: r.d, t: 0, s: name + '의 바나나!', b: 1, ri: r.i });
}

// 레인 s의 발 위치(d): 트랙(GT ~ GT+GD+20)을 n등분한 칸의 가운데
export function laneD(s) {
  return (s + .5) * (G.GD + 20) / G.n - 16;
}
// 장애물의 깊이 d 위치 x(허들은 사선), 깊이 d의 허들 칸
export function hx(t, d) {
  return t.x - (d - ((G.GD + 20) / 2 - 16)) * (t.s || 0);
}
export function unitAt(t, d) {
  return t.u[Math.max(0, Math.min(G.n - 1, Math.floor((d + 16) / ((G.GD + 20) / G.n))))];
}
export function setup() {
  G.GD = 152 + Math.max(0, G.n - 8) * 12;
  G.H = GT + G.GD + 50;
  G.cv.width = G.W;
  G.cv.height = G.H;
  G.pv = null;
  G.racers = [];
  G.fin = [];
  G.fx = [];
  G.traps = [];
  G.muds = [];
  G.springs = [];
  G.specialTraps = [];
  G.heli.x = 0;
  G.camX = 0;
  G.clock = 0;
  G.endWait = 0;
  G.passG = -9;
  G.loseT = -1;
  G.rt = 0;
  G.slowT = 0;
  G.banner = null;
  G.manual = false;
  G.boxes = [];
  G.bananas = [];
  G.portals = [];
  G.bolts = [];
  G.frames = [];
  G.ready = null;
  G.betMsg = '';
  G.winLine = '';
  G.anim = [];
  G.dogs = [];
  G.rkPrev = {};
  G.rkFx = {};
  G.dino = { state: 'wait', x: 260, waitT: 0, runT: 0, pantIn: 9, pantT: 0, jumpT: 0, turnT: 0 };
  G.dust = [];
  G.quirks = Array.from({
    length: G.n
  }, () => ({
    stride: R(.88, 1.12),
    arm: R(.8, 1.25),
    lean: R(.75, 1.3),
    cad: R(.92, 1.08)
  }));
  if (G.mode === 'item') {
    let bx = R(900, 1100);
    while (bx < TRACK - 500) {
      for (let d = 20; d <= G.GD - 20; d += 37) G.boxes.push({
        x: bx,
        d: d,
        t: 0
      });
      bx += R(650, 950);
    }
  }
  // 장애물을 끈 경기는 허들·물웅덩이·진흙·스프링 발판을 만들지 않음
  let x = G.obstacles === false ? TRACK : R(700, 850);
  // 장애물: 허들(점프로 넘음), 물웅덩이(점프로 넘음, 빠지면 오래 멈춤)
  // 허들은 레인마다 한 칸씩 사선으로 늘어섬. 걸려 넘어진 칸은 쓰러져서 그 레인은 다음 사람부터 그냥 통과
  while (x < TRACK - 400) {
    const w = G.traps.length >= 2 && Math.random() < .17;
    G.traps.push(w ? {
      x: x,
      type: 'water',
      s: 0
    } : {
      x: x,
      type: 'hurdle',
      s: .45,
      u: Array.from({
        length: G.n
      }, (_, k) => ({
        d: laneD(k),
        down: false,
        ft: 0
      }))
    });
    x += R(450, 800);
  }
  // 진흙: 장애물 사이 넓은 틈에 최대 3곳. 점프로 못 피하고 지나는 동안 느려짐
  for (let k = 0; k + 1 < G.traps.length && G.muds.length < 3; k++) {
    const a = G.traps[k].x,
      b = G.traps[k + 1].x;
    if (b - a >= 620 && Math.random() < .4) {
      const len = R(150, 220),
        c = (a + b) / 2;
      G.muds.push({
        x0: c - len / 2,
        x1: c + len / 2
      });
    }
  }
  // 스프링 발판 4개: 트랙 중반(40%)부터 결승 250 앞 사이 무작위 위치. 무작위 레인(맨 아래 포함)을 중심으로
  // 트랙 폭의 42%를 사선(s: 깊이 1당 x 이동량)으로 덮음. 밟으면 뒤로 튕겨 나감(발판마다 캐릭터당 한 번만 작동)
  for (let tries = 0; G.obstacles !== false && G.springs.length < 4 && tries < 300; tries++) {
    const sx = R(TRACK * .4, TRACK - 250);
    if (G.traps.some(t => Math.abs(sx - t.x) < 140) || G.muds.some(z => sx > z.x0 - 70 && sx < z.x1 + 70) || G.springs.some(p => Math.abs(sx - p.x) < 300)) continue;
    const w = (G.GD + 20) * .42,
      c = laneD(Math.floor(R(0, G.n))),
      d0 = Math.max(-12, Math.min(G.GD - w, c - w / 2));
    G.springs.push({
      x: sx,
      d0: d0,
      d1: d0 + w,
      t: 0,
      s: .45
    });
  }
  G.springs.sort((a, b) => a.x - b.x);
  // 새 함정은 종류별 1개. 트랙에 고르게 놓고 허들·진흙·스프링과 간격을 둠
  if (G.obstacles !== false) {
    const types = ['cones', 'balloons', 'drum', 'fan', 'slick', 'trash', 'conveyor'];
    const start = 700, end = TRACK - 300, spacing = 320;
    const available = x => !G.traps.some(t => Math.abs(x - t.x) < 140) &&
      !G.springs.some(t => Math.abs(x - t.x) < 140) &&
      !G.muds.some(t => x >= t.x0 - 100 && x <= t.x1 + 100) &&
      !G.specialTraps.some(t => Math.abs(x - t.x) < spacing);
    for (let i = 0; i < types.length; i++) {
      const type = types[i], slot = start + (i + .5) * (end - start) / types.length;
      let x = null;
      for (let tries = 0; tries < 60; tries++) {
        const candidate = Math.max(start, Math.min(end, slot + R(-180, 180)));
        if (available(candidate)) { x = candidate; break; }
      }
      // 난수 후보가 막히면 일정 간격으로 훑어 반드시 배치
      if (x === null) {
        for (let candidate = start; candidate <= end; candidate += 10) {
          if (available(candidate)) { x = candidate; break; }
        }
      }
      // 앞의 간격 조건까지 꽉 찬 경우에도 종류별 함정은 모두 남김
      if (x === null) x = slot;
      G.specialTraps.push({
        type, x, half: type === 'drum' ? Math.floor(R(0, 2)) : null,
        width: type === 'balloons' ? 100 : type === 'fan' || type === 'slick' || type === 'conveyor' ? 76 : 36
      });
    }
  }
  G.specialTraps.sort((a, b) => a.x - b.x);
  for (let i = 0; i < G.n; i++) {
    const s = G.lanes[i] ?? i,
      d = laneD(s);
    G.racers.push({
      i: i,
      name: G.cfg[i].name,
      color: G.cfg[i].color,
      gender: G.cfg[i].gender,
      age: G.cfg[i].age,
      ...Object.fromEntries(ACC_KEYS.map(k => [k, G.cfg[i][k]])),
      veh: null,
      item: null,
      shield: 0,
      shieldHits: 0,
      jumpBoots: 0,
      zap: 0,
      float: 0,
      hop: 0,
      hop0: .24,
      x: -BACK,
      d: d,
      td: d,
      vd: 0,
      kx: 0,
      speed: 0,
      base: R(215, 232),
      mult: 1,
      change: 0,
      skill: R(.6, .9) + (G.cfg[i].age === 'c' ? .1 : 0),
      dd: {},
      jt: -1,
      h: 0,
      stun: 0,
      inv: 0,
      slow: 0,
      cool: R(.5, 1.5),
      pull: null,
      act: 0,
      ak: '',
      spr: 0,
      spr0: .75,
      sh: 0,
      trip: 0,
      trip0: 1.5,
      inMud: false,
      trapHits: {},
      coneT: 0,
      balloonT: 0,
      fanT: 0,
      fanM: .72,
      slickT: 0,
      trashT: 0,
      drumT: 0,
      conveyorT: 0,
      bat: 100,
      heat: 0,
      boost: 0,
      ovh: 0,
      chg: 0,
      fin: false,
      rank: 0,
      time: 0,
      cur: i + 1,
      ev: '',
      et: 0,
      evL: 0,
      evAt: -1,
      evId: ''
    });
  }
  // 랜덤 이벤트: 약 60%가 트랙 15~80% 지점 중 한 곳에서 한 번. 좋은 일·나쁜 일 반반, 공통 + 자기 종류 중에서
  if (G.events !== false) for (const r of G.racers) {
    if (R(0, 1) >= .6) continue;
    r.evAt = R(TRACK * .15, TRACK * .8);
    const pool = eventPool(r.age, R(0, 1) < .5);
    r.evId = pool[Math.min(pool.length - 1, Math.floor(R(0, pool.length)))].id;
  }
}
export function update(dt) {
  G.clock += dt;
  const act = G.racers.filter(r => !r.fin);
  let lead = 0;
  for (const r of act) lead = Math.max(lead, r.x);
  for (const r of G.racers) {
    if (r.fin) {
      r.speed *= Math.pow(.03, dt);
      r.x += r.speed * dt;
      continue;
    }
    r.cool -= dt;
    r.inv -= dt;
    r.slow -= dt;
    r.coneT = Math.max(0, r.coneT - dt);
    r.balloonT = Math.max(0, r.balloonT - dt);
    r.fanT = Math.max(0, r.fanT - dt);
    r.slickT = Math.max(0, r.slickT - dt);
    r.trashT = Math.max(0, r.trashT - dt);
    r.drumT = Math.max(0, r.drumT - dt);
    r.conveyorT = Math.max(0, r.conveyorT - dt);
    r.shield = Math.max(0, r.shield - dt);
    r.jumpBoots = Math.max(0, r.jumpBoots - dt);
    r.zap = Math.max(0, r.zap - dt);
    r.float = Math.max(0, r.float - dt);
    if (r.act > 0) r.act -= dt;
    if (r.stun > 0) {
      r.stun -= dt;
      r.speed = 0;
      r.h = 0;
      r.jt = -1;
    }
    // 랜덤 이벤트: 정해 둔 지점에 오면 시작(넘어짐·탈것·점프 중이면 미룸). 진행 중에는 속도 배율을 이벤트가 정하고 말풍선을 띄움
    let evm = null;
    if (r.evAt >= 0 && r.x >= r.evAt && r.stun <= 0 && r.trip <= 0 && !r.veh && r.jt < 0) {
      r.ev = r.evId;
      r.et = 0;
      r.evL = 0;
      r.evAt = -1;
      const cr = evCrowd(EV[r.ev], r);
      if (cr) G.fx.push({
        x: r.x + 40,
        d: 0,
        t: 0,
        s: cr,
        cr: 1
      });
    }
    if (r.ev) {
      const e = EV[r.ev],
        q = (r.et += dt) / e.dur,
        ls = evLines(e, r);
      // 같은 주자의 새 말풍선은 앞 말풍선을 바로 지움(겹치지 않게)
      while (r.evL < ls.length && q >= ls[r.evL][0]) (G.fx = G.fx.filter(f => !(f.b && f.ri === r.i))).push({
        x: r.x,
        d: r.d,
        t: 0,
        s: ls[r.evL++][1],
        b: 1,
        ri: r.i
      });
      if (q >= 1) r.ev = '';else evm = e.spd(q);
    }
    if (r.trip > 0) r.trip -= dt;else {
      r.change -= dt;
      if (r.change <= 0) {
        const late = r.x > TRACK - 1000,
          q = Math.random();
        r.mult = q < (late ? .45 : .35) ? R(1.3, 1.7) : q < .7 ? R(.5, .75) : R(.95, 1.15);
        r.change = R(.6, 1.8) * (r.age === 'a' && r.mult > 1.2 ? 1.7 : 1);
        // 아이템전은 아이템이 속도 변화를 맡으므로 질주·지침 없이 보통 속도(성인은 질주 대신 1.04배). 난수는 똑같이 써서 다른 계산 순서는 그대로
        if (G.mode === 'item') r.mult = r.age === 'a' ? 1.04 : 1;
      }
      const gap = lead - r.x;
      let m = r.mult + Math.min(gap / 450, 1) * .28 - (gap < 1 ? .08 : 0);
      if (r.age === 'r') m = robotStep(r, dt, gap);
      if (r.age === 'c' && r.x > TRACK * .7) m *= .95;
      if (r.slow > 0) m *= .55;
      if (r.zap > 0) m *= .78;
      if (r.coneT > 0) m *= .78;
      if (r.balloonT > 0) m *= .65;
      if (r.fanT > 0) m *= r.fanM;
      if (r.slickT > 0) m *= r.boots > 0 || r.veh && r.veh.k === 'boots' ? .9 : .8;
      if (r.trashT > 0) m *= .78;
      if (r.drumT > 0) m *= 1.18;
      if (r.veh) m *= r.veh.m;
      const mud = r.h < 14 && !r.jumpBoots && !(r.veh && (r.veh.k === 'jet' || r.veh.k === 'taxi')) && G.muds.some(z => r.x >= z.x0 && r.x <= z.x1);
      if (mud) {
        m *= r.age === 'r' ? .42 : r.boots > 0 || r.veh && r.veh.k === 'boots' ? .85 : .55;
        if (!r.inMud) say(r, r.age === 'r' ? '오작동!' : '진흙!');
      }
      r.inMud = mud;
      if (evm !== null) m = evm;
      if (r.float > 0) m = 0;
      r.speed += (r.base * m - r.speed) * Math.min(1, dt * (r.age === 'c' ? 6 : r.age === 'e' ? 2.5 : 4));
    }
    r.x += (r.speed + r.kx) * dt;
    if (r.conveyorT > 0) r.x -= Math.max(250, r.speed + 50) * dt;
    r.kx *= Math.pow(.02, dt);
    if (r.x < -BACK) r.x = -BACK;
    if (r.pull) {
      r.pull.t -= dt;
      const v = r.pull.v;
      if (r.pull.t <= 0 || v.fin) r.pull = null;else {
        r.x += 150 * dt;
        v.x -= 150 * dt;
        if (v.x < -BACK) v.x = -BACK;
      }
    }
    // depth steering
    if (Math.random() < dt * .7) r.td = R(-8, G.GD - 4);
    const steer = r.slickT > 0 ? r.boots > 0 || r.veh && r.veh.k === 'boots' ? .9 : .8 : 1;
    const st = Math.max(-60 * dt, Math.min(60 * dt, r.td - r.d)) * steer;
    r.d += st + r.vd * dt;
    r.vd *= Math.pow(.01, dt);
    for (const o of G.racers) {
      if (o !== r && Math.abs(o.x - r.x) < 22 && Math.abs(o.d - r.d) < 12) r.d += (r.d >= o.d ? 1 : -1) * 45 * dt;
    }
    r.d = Math.max(-12, Math.min(G.GD, r.d));
    if (r.float > 0) {
      r.speed = 0;
      r.h = 58 + Math.sin(G.clock * 8 + r.i) * 4;
    }
    if (r.stun <= 0 && r.float <= 0 && r.hop <= 0) {
      // jump AI
      if (r.jt < 0 && !(r.veh && (r.veh.k === 'jet' || r.veh.k === 'taxi')) && !r.jumpBoots) {
        for (let k = 0; k < G.traps.length; k++) {
          if (G.traps[k].u && unitAt(G.traps[k], r.d).down) continue;
          const d = hx(G.traps[k], r.d) - r.x;
          if (d > 0) {
            if (d < 260) {
              if (r.dd[k] === undefined) r.dd[k] = Math.random() < r.skill;
              if (r.dd[k] && d <= Math.max(40, r.speed) * .3) r.jt = 0;
            }
            break;
          }
        }
        if (r.jt < 0) for (let k = 0; k < G.specialTraps.length; k++) {
          const t = G.specialTraps[k], d = t.x - r.x;
          if (r.trapHits[k] || d <= 0) continue;
          if (d < 260) {
            if (r.dd['s' + k] === undefined) r.dd['s' + k] = R(0, 1) < r.skill;
            if (r.dd['s' + k] && d <= Math.max(40, r.speed) * .3) r.jt = 0;
          }
          break;
        }
      }
      if (r.jt >= 0) {
        r.jt += dt;
        if (r.jt >= JT) {
          r.jt = -1;
          r.h = 0;
        } else r.h = Math.sin(Math.PI * r.jt / JT) * (r.age === 'r' ? 28 : 42);
      }
      if (r.veh && r.veh.k === 'jet') r.h = 26 + Math.sin(G.clock * 8) * 3;else if (r.jt < 0) r.h = 0;
      // trap hit
      if (r.inv <= 0 && r.h < 14 && !r.jumpBoots && !(r.veh && r.veh.k === 'taxi')) {
        for (const t of G.traps) {
          if (t.lifted > 0) continue;
          const u = t.u ? unitAt(t, r.d) : null;
          if (u && u.down) continue;
          if (Math.abs(r.x - hx(t, r.d)) < (u ? 14 : 22)) {
            if (u) {
              u.down = true;
              u.ft = 0;
            }
            if (r.age === 'r' && Math.random() < .25) {
              r.inv = 1.5;
              say(r, '끄떡없음!');
              break;
            }
            if (r.age === 'e' && Math.random() < .3) {
              r.inv = 1.5;
              say(r, '어이쿠, 버텼다!');
              break;
            }
            if (t.type === 'water') {
              r.stun = 2.2;
              r.speed = 0;
              r.kx = 0;
              r.inv = 3;
              r.jt = -1;
              r.h = 0;
              r.pull = null;
              say(r, r.age === 'r' ? '합선!' : '첨벙!');
            } else {
              r.stun = 1.5;
              r.speed = 0;
              r.kx = 0;
              r.inv = 2.4;
              r.jt = -1;
              r.h = 0;
              r.pull = null;
              say(r, '꽈당!');
            }
            if (r.age === 'r') {
              r.stun *= 1.5;
              r.inv = r.stun + .6;
              say(r, '재부팅…');
            }
            if (u) r.trip = r.trip0 = r.stun;
            break;
          }
        }
      }
      // 특수 함정은 한 번만 발동. 점프화와 택시는 통과하고 제트팩은 선풍기만 영향을 받는다.
      if (!r.jumpBoots && !(r.veh && r.veh.k === 'taxi')) for (let k = 0; k < G.specialTraps.length; k++) {
        const t = G.specialTraps[k];
        if (t.lifted > 0 || r.trapHits[k] || Math.abs(r.x - t.x) > t.width / 2 + 8) continue;
        if (r.veh && r.veh.k === 'jet' && t.type !== 'fan') continue;
        if (t.type === 'drum') {
          const lane = Math.max(0, Math.min(G.n - 1, Math.floor((r.d + 16) / ((G.GD + 20) / G.n))));
          if ((lane < G.n / 2 ? 0 : 1) !== t.half) continue;
        }
        r.trapHits[k] = true;
        if (r.h >= 14) continue;
        if (t.type === 'cones') { r.coneT = Math.max(r.coneT, 1.2); say(r, '꼬깔꼬깔!'); }
        if (t.type === 'balloons') { r.balloonT = Math.max(r.balloonT, 1.5); say(r, '철퍽!'); }
        if (t.type === 'drum') { r.drumT = Math.max(r.drumT, 1); say(r, '둥둥!'); }
        if (t.type === 'fan') { r.fanT = Math.max(r.fanT, 1); r.fanM = r.veh && r.veh.k === 'jet' ? .9 : r.age === 'r' ? .85 : .72; say(r, '맞바람!'); }
        if (t.type === 'slick') { r.slickT = Math.max(r.slickT, .7); say(r, '미끌!'); }
        if (t.type === 'trash') { r.trashT = Math.max(r.trashT, .5); G.fx.push({ x: r.x, d: r.d, t: 0, s: '으엑!', b: 1, ri: r.i }); }
        if (t.type === 'conveyor') { r.conveyorT = Math.max(r.conveyorT, .5); say(r, '뒤로 밀려!'); }
        break;
      }
    }
    if (!r.fin) {
      if (r.hop > 0) {
        r.hop = Math.max(0, r.hop - dt);
        r.h = Math.sin(Math.PI * (1 - r.hop / r.hop0)) * 30;
      }
      if (r.spr > 0) {
        r.spr -= dt;
        const p = 1 - Math.max(0, r.spr) / r.spr0;
        r.h = Math.sin(Math.PI * p) * 55;
        r.x -= 560 * dt;
        r.speed = 0;
        r.kx = 0;
        if (r.x < -BACK) r.x = -BACK;
        if (r.spr <= 0) {
          r.h = 0;
          r.spr = 0;
        }
      } else if (r.hop <= 0 && r.inv <= 0 && r.h < 14 && !r.jumpBoots && !(r.veh && (r.veh.k === 'jet' || r.veh.k === 'taxi'))) for (let si = 0; si < G.springs.length; si++) {
        const sp = G.springs[si];
        if (!(r.sh & 1 << si) && r.d >= sp.d0 && r.d <= sp.d1 && Math.abs(r.x - (sp.x - (r.d - (sp.d0 + sp.d1) / 2) * sp.s)) < 18) {
          r.sh |= 1 << si;
          if (r.balloon > 0 && !r.balloonUsed) {
            r.balloonUsed = true;
            r.hop0 = r.hop = .24;
            r.kx = 0;
            r.speed = Math.max(r.speed, r.base * .8);
            r.inv = .5;
            say(r, '풍선 점프!');
            break;
          }
          r.spr0 = r.spr = r.age === 'r' ? .45 : .75;
          r.jt = -1;
          r.pull = null;
          r.inv = r.spr + .6;
          sp.t = .4;
          sfx('boing');
          say(r, '뿅! 뒤로~');
          break;
        }
      }
    }
    if (r.x >= TRACK) {
      r.fin = true;
      G.fin.push(r);
      // 꼴찌가 정해진 순간(남은 사람이 1명)부터 우는 말풍선이 보이므로 그때부터 시간을 잼
      if (G.fin.length === G.n - 1) G.loseT = 0;
      r.rank = G.fin.length;
      r.time = G.rt;
      r.pull = null;
      if (r.rank === 1) {
        const L = WIN_LINES[r.age] || WIN_LINES.a;
        G.winLine = L[Math.floor(Math.random() * L.length)];
      }
      if (r.rank <= 3) {
        G.slowT = 1.4;
        G.banner = {
          t: 1.4,
          s: r.rank + '위 ' + r.name
        };
      }
    }
  }
  if (G.mode === 'item') {
    for (const b of G.boxes) if (b.t > 0) b.t -= dt;
    for (const b of G.bananas) { b.g -= dt; b.life -= dt; }
    G.bananas = G.bananas.filter(b => b.life > 0);
    for (const t of [...G.traps, ...G.specialTraps]) if (t.lifted > 0) t.lifted = Math.max(0, t.lifted - dt);
    for (const r of G.racers) {
      if (r.fin) continue;
      if (r.veh) {
        r.veh.t -= dt;
        if (r.veh.t <= 0) r.veh = null;
      }
      if (r.boots > 0) r.boots = Math.max(0, r.boots - dt);
      if (r.balloon > 0) r.balloon = Math.max(0, r.balloon - dt);
      if (!r.item && !r.veh && r.stun <= 0) for (const b of G.boxes) if (b.t <= 0 && Math.abs(b.x - r.x) < 20 && Math.abs(b.d - r.d) < 20) {
        b.t = 6;
        if (r.age === 'r' && R(0, 1) < .3) {
          r.bat = Math.min(100, r.bat + 40);
          say(r, '🔋 충전!');
          break;
        }
        const ranked = G.racers.filter(o => !o.fin).slice().sort((a, b) => b.x - a.x),
          place = ranked.indexOf(r),
          last = place === ranked.length - 1,
          back = place >= Math.floor(ranked.length / 2),
          pool = ITEMS.filter(i => i.k !== 'taxi'),
          weights = pool.map(i => ({
            i,
            w: back ? ['jet','moto','cart','ekick','portal','lightning','telekinesis','boots','flag','taxi'].includes(i.k) ? 2.2 : .75 : ['bubble','boots','coffee','jump','bike','kick'].includes(i.k) ? 1.8 : .8
          }));
        if (last) weights.push({ i: ITEMS.find(i => i.k === 'taxi'), w: 2.4 });
        let pick = R(0, weights.reduce((s, o) => s + o.w, 0));
        let it = weights[0].i;
        for (const o of weights) { pick -= o.w; if (pick <= 0) { it = o.i; break; } }
        r.item = {
          k: it.k,
          d: R(.5, 1.2),
          life: 5
        };
        say(r, it.e + it.n);
        break;
      }
      if (r.item && r.stun <= 0) {
        r.item.d -= dt;
        if (r.item.d <= 0) useItem(r);
      }
      if (r.inv <= 0 && r.h < 14 && r.stun <= 0) for (let k = 0; k < G.bananas.length; k++) {
        const b = G.bananas[k];
        if (b.g <= 0 && Math.abs(b.x - r.x) < 16 && Math.abs(b.d - r.d) < 18) {
          G.bananas.splice(k, 1);
          if (r.shield > 0 && r.shieldHits > 0) {
            r.shieldHits--;
            r.shield = 0;
            say(r, '퐁!');
          } else {
            r.stun = .9;
            r.speed = 0;
            r.inv = 1.5;
            r.jt = -1;
            r.h = 0;
            hitBanana(r, b.owner);
          }
          break;
        }
      }
    }
  }
  // shoving and grabbing
  for (const a of G.racers) {
    if (a.fin || a.stun > 0 || a.cool > 0) continue;
    let v = null,
      bd = 1e9;
    for (const o of G.racers) {
      if (o === a || o.fin) continue;
      const dx = o.x - a.x,
        dd = o.d - a.d;
      if (Math.abs(dx) < 44 && Math.abs(dd) < 26) {
        const s = Math.abs(dx) + Math.abs(dd);
        if (s < bd) {
          bd = s;
          v = o;
        }
      }
    }
    if (v && Math.random() < dt * 2.2) {
      a.cool = R(1.3, 2.3);
      if (v.x - a.x > 8 && Math.random() < .4 && !a.pull) {
        a.pull = {
          v: v,
          t: .8
        };
        v.slow = .5;
        a.ak = 'pull';
        a.act = .8;
        say(a, '잡아당기기!');
      } else if (v.veh && v.veh.k === 'wheel') {
        a.kx -= 120;
        say(v, '끄떡없음!');
      } else {
        const pw = (v.age === 'r' ? .3 : 1) * (a.age === 'r' ? 1.5 : 1);
        v.kx -= 240 * pw;
        v.vd += (v.d === a.d ? Math.random() < .5 ? -1 : 1 : v.d < a.d ? -1 : 1) * 90 * pw;
        a.kx += 100;
        v.slow = .4;
        a.ak = 'push';
        a.act = .4;
        say(a, '밀치기!');
      }
    }
  }
  if (G.loseT >= 0) G.loseT += dt;
  for (const sp of G.springs) if (sp.t > 0) sp.t -= dt;
  for (const t of G.traps) if (t.u) for (const u of t.u) if (u.down && u.ft < 1) u.ft = Math.min(1, u.ft + dt * 4);
  // 말풍선(b: 주자, cr: 관중)은 약 1.8초, 떠오르는 글자는 1초
  for (const f of G.fx) f.t += dt * (f.b || f.cr ? .55 : 1);
  for (const o of G.portals) o.t -= dt;
  for (const o of G.bolts) o.t -= dt;
  G.portals = G.portals.filter(o => o.t > 0);
  G.bolts = G.bolts.filter(o => o.t > 0);
  G.fx = G.fx.filter(f => f.t < 1);
  // 추월 말풍선: 순위가 오르면 한마디. 같은 사람은 6초, 전체는 1.5초에 한 번만(말풍선이 넘치지 않게)
  liveRank();
  for (const r of G.racers) {
    if (!r.fin && r.pcur && r.cur < r.pcur && G.rt > 3 && G.rt - (r.passT ?? -9) > 6 && G.rt - (G.passG ?? -9) > 1.5 && !r.ev) {
      const L = PASS_LINES[r.age] || PASS_LINES.a;
      (G.fx = G.fx.filter(f => !(f.b && f.ri === r.i))).push({ x: r.x, d: r.d, t: 0, s: L[Math.floor(hsh(r.i * 31 + Math.floor(G.rt * 10)) * L.length)], b: 1, ri: r.i });
      r.passT = G.passG = G.rt;
    }
    r.pcur = r.cur;
  }
  if (G.racers.every(r => r.fin)) {
    G.endWait += dt;
    // 꼴찌 말풍선이 정해진 뒤 2.8초는 보이게: 일찍 정해졌으면 1.3초만 기다리고 바로 시상식으로
    if (G.endWait > 1.3 && G.loseT > 2.8) finish();
  }
}
export function liveRank() {
  const a = G.racers.slice().sort((p, q) => {
    if (p.fin && q.fin) return p.rank - q.rank;
    if (p.fin !== q.fin) return p.fin ? -1 : 1;
    return q.x - p.x;
  });
  a.forEach((r, k) => r.cur = k + 1);
  return a;
}
export function finish() {
  sfx('clap');
  G.state = 'podium';
  G.pt = 0;
  G.conf = [];
  G.betMsg = '';
  // 결과 산출: 원하는 순위(1등/꼴등)에 해당하는 캐릭터 발표
  {
    if (G.want === 'nth') G.wantN = Math.max(2, Math.min(G.wantN, G.n - 1));
    const r = G.want === 'first' ? G.fin[0] : G.want === 'nth' ? G.fin[G.wantN - 1] : G.fin[G.fin.length - 1];
    if (r) G.betMsg = '결과 산출 · ' + (G.want === 'first' ? '1등' : G.want === 'nth' ? G.wantN + '등' : '꼴등') + ': ' + r.name;
  }
  G.result = {
    bet: G.betMsg,
    want: G.want,
    wantN: G.wantN,
    rank: G.fin.map(r => ({
      pos: r.rank + '위',
      color: r.color,
      name: r.name,
      right: r.time.toFixed(2) + '초'
    }))
  };
  G.msg = G.fin[0].name + '이(가) 우승했습니다!';
  push();
}
