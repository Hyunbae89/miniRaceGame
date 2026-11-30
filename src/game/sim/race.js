import { ACC_KEYS, BACK, GT, ITEMS, JT, PASS_LINES, TRACK, WIN_LINES } from "../constants.js";
import { push } from "../engine.js";
import { useItem } from "./items.js";
import { robotStep } from "./robot.js";
import { EV, eventPool, evCrowd, evLines } from "../events.js";
import { sfx } from "../sound.js";
import { G } from "../state.js";
import { R, hsh } from "../util.js";
// 주자 머리 위에 한마디 말풍선(fx)을 띄움. 말풍선의 수명은 fx 쪽에서 관리
export function say(r, t) {
  G.fx.push({
    x: r.x,
    d: r.d,
    t: 0,
    s: t
  });
}
// 바나나에 미끄러진 주자 머리 위에 '주인 이름의 바나나!' 말풍선을 띄움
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
// 허들 함정에서 깊이 d가 속한 칸(레인)을 찾음
export function unitAt(t, d) {
  return t.u[Math.max(0, Math.min(G.n - 1, Math.floor((d + 16) / ((G.GD + 20) / G.n))))];
}
// 경기 준비: 트랙 크기와 함정·상자·이벤트를 만들고, 참가자 객체를 생성함. 난수를 부르는 순서가 결과를 정하므로 바꾸지 않음
export function setup() {
  // 인원이 8명을 넘으면 트랙 깊이를 1명당 12px 넓히고, 캔버스 높이를 그에 맞춤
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
    // 아이템 상자: 1100~1500 간격의 지점마다 (인원 − 1)개를 깊이 방향으로 고르게, 0→30→60→30 톱니 지그재그로 트랙 폭을 덮음
    // 장애물과 겹친 열은 장애물을 다 놓은 뒤(setup 끝) 앞으로 옮김
    const boxCount = Math.max(0, G.n - 1);
    const boxDepths = Array.from({ length: boxCount }, (_, i) => boxCount === 1
      ? G.GD / 2
      : 20 + i * (G.GD - 40) / (boxCount - 1));
    let bx = R(900, 1100);
    while (boxCount > 0 && bx < TRACK - 500) {
      for (let i = 0; i < boxCount; i++) G.boxes.push({
        col: bx,
        x: bx + [0, 30, 60, 30][i % 4], // 0→30→60→30 톱니로 트랙 폭을 지그재그로 덮음
        d: boxDepths[i],
        t: 0
      });
      bx += R(1100, 1500);
    }
  }
  // 장애물을 끈 경기는 허들·물웅덩이·진흙·스프링 발판을 만들지 않음
  let x = G.obstacles === false ? TRACK : R(700, 850);
  // 장애물: 허들(점프로 넘음), 물웅덩이(달려서 지나가며 잠깐 느려짐)
  // 허들은 일부 레인에만 한 칸씩 사선으로 늘어섬. 걸려 넘어진 칸은 쓰러져 다음 사람부터 그냥 통과
  while (x < TRACK - 400) {
    // 두 번째 장애물부터 17% 확률로 물웅덩이, 나머지는 허들. 장애물 간격은 450~800
    const w = G.traps.length >= 2 && Math.random() < .17;
    const trap = w ? {
      x: x,
      type: 'water',
      s: 0
    } : {
      x: x,
      type: 'hurdle',
      s: .45,
      u: Array.from({ length: G.n }, (_, k) => R(0, 1) < .6 ? ({
        d: laneD(k),
        down: false,
        ft: 0
      }) : null)
    };
    if (!w && !trap.u.some(Boolean)) {
      const k = Math.floor(R(0, G.n));
      trap.u[k] = { d: laneD(k), down: false, ft: 0 };
    }
    G.traps.push(trap);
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
    if (G.boxes.some(b => Math.abs(b.x - (sx - (b.d - (d0 + w / 2)) * .45)) < 140)) continue;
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
    // 놓을 수 있는 자리: 허들·물웅덩이·스프링은 140, 진흙은 100 떨어져야 하고, 특수 함정끼리는 320 이상 떨어져야 함
    const available = x => !G.traps.some(t => Math.abs(x - t.x) < 140) &&
      !G.springs.some(t => Math.abs(x - t.x) < 140) &&
      !G.muds.some(t => x >= t.x0 - 100 && x <= t.x1 + 100) &&
      !G.boxes.some(b => Math.abs(x - b.x) < 140) &&
      !G.specialTraps.some(t => Math.abs(x - t.x) < spacing);
    // 특수 함정 7종을 종류별 구역(slot)에 한 개씩 놓음. 구역 가운데에서 ±180 안 무작위 위치를 고르고, 막히면 10 단위로 훑음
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
      // 간격 조건이 꽉 차도 상자와 겹치지 않을 때만 구역 가운데에 둠
      if (x === null) {
        if (G.boxes.some(b => Math.abs(slot - b.x) < 140)) continue;
        x = slot;
      }
      // 함정 한 개 추가: 북은 위·아래 절반 중 한쪽(half), 풍선은 폭 100, 선풍기·미끄럼·컨베이어는 76, 나머지는 36
      G.specialTraps.push({
        type, x, half: type === 'drum' ? Math.floor(R(0, 2)) : null,
        width: type === 'balloons' || type === 'trash' ? 100 : type === 'fan' || type === 'slick' || type === 'conveyor' ? 76 : 36
      });
    }
  }
  G.specialTraps.sort((a, b) => a.x - b.x);
  // 상자 열이 허들·물웅덩이·스프링·새 함정(앞뒤 90)이나 진흙 위에 있으면 앞뒤로 60씩(0, +60, −60, … ±360) 빈자리를 찾아 옮기고, 없으면 그 열은 뺌
  // 열을 dx만큼 옮겼을 때 그 열 상자 중 하나라도 장애물에 닿는지: 허들은 그 상자 깊이에서의 사선 위치(앞뒤 45), 물웅덩이·스프링·새 함정은 앞뒤 70, 진흙은 구간 앞뒤 40
  const busy = (col, dx) => G.boxes.some(b => {
    if (b.col !== col) return false;
    const x = b.x + dx;
    return G.traps.some(t => Math.abs(hx(t, b.d) - x) < (t.type === 'hurdle' ? 45 : 70)) || G.springs.some(t => Math.abs(t.x - x) < 70) ||
      G.specialTraps.some(t => Math.abs(t.x - x) < 70) || G.muds.some(z => x > z.x0 - 40 && x < z.x1 + 40);
  });
  for (const col of [...new Set(G.boxes.map(b => b.col))]) {
    const dx = [0, 60, -60, 120, -120, 180, -180, 240, -240, 300, -300, 360, -360].find(v => !busy(col, v) && col + v > 600 && col + v < TRACK - 300);
    if (dx === undefined) G.boxes = G.boxes.filter(b => b.col !== col);
    else if (dx) for (const b of G.boxes) if (b.col === col) b.x += dx;
  }
  // 참가자 객체 생성: 출발 자리(lanes)에 따라 레인 깊이를 정하고, 함정·아이템·배터리 등 상태 초기값을 넣음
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
      // skill: 함정 앞에서 점프를 시도할 확률(AI 점프 판단에 쓰임)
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
      evId: '',
      ghost: false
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
// 시뮬레이션 한 프레임(dt초): 타이머 → 이벤트·속도 → 함정·스프링 → 아이템 → 밀치기·잡기 → 도착 순서로 주자를 갱신
export function update(dt) {
  G.clock += dt;
  const act = G.racers.filter(r => !r.fin);
  // 가장 앞선 살아 있는 주자의 x. 뒤처진 주자는 이 차이(gap)만큼 속도를 더 받음
  let lead = 0;
  for (const r of act) lead = Math.max(lead, r.x);
  for (const r of G.racers) {
    if (r.fin) {
      r.speed *= Math.pow(.03, dt);
      r.x += r.speed * dt;
      continue;
    }
    // 꼴찌가 확정되고 결승선이 800보다 더 남으면 장애물 무시 모드로 질주
    if (!r.ghost && G.n > 1 && G.fin.length === G.n - 1 && TRACK - r.x > 800) {
      r.ghost = true;
      r.stun = r.trip = r.spr = r.hop = r.float = r.h = r.splashT = r.coneT = r.balloonT = r.fanT = r.slickT = r.trashT = r.drumT = r.conveyorT = r.zap = 0;
      r.slow = 0;
      r.inMud = false;
      r.pull = null;
      say(r, r.age === 'r' ? '장애물 무시 모드' : '이제 장애물은 안 봐!');
    }
    // 쿨다운·무적·감속과 각 함정·아이템 효과 시간을 dt만큼 줄임
    r.cool -= dt;
    r.inv -= dt;
    r.slow -= dt;
    r.splashT = Math.max(0, (r.splashT || 0) - dt);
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
    // 기절 중에는 속도와 점프를 0으로 둠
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
    // 넘어진 동안은 쉬고, 일어나면 속도 목표(배율)를 새로 정함
    if (r.trip > 0) r.trip -= dt;else {
      // 목표 배율 타이머: 끝나면 새 배율을 뽑음(질주 1.3~1.7, 지침 .5~.75, 보통 .95~1.15). 성인이 질주하면 그 시간을 1.7배로 늘림
      r.change -= dt;
      if (r.change <= 0) {
        const late = r.x > TRACK - 1000,
          q = Math.random();
        r.mult = q < (late ? .45 : .35) ? R(1.3, 1.7) : q < .7 ? R(.5, .75) : R(.95, 1.15);
        r.change = R(.6, 1.8) * (r.age === 'a' && r.mult > 1.2 ? 1.7 : 1);
        // 아이템전은 아이템이 속도 변화를 맡으므로 질주·지침 없이 보통 속도(성인은 질주 대신 1.04배). 난수는 똑같이 써서 다른 계산 순서는 그대로
        if (G.mode === 'item') r.mult = r.age === 'a' ? 1.04 : 1;
      }
      // 목표 속도 = 배율 + 앞과의 거리 보정(최대 +.28, 거의 붙어 있으면 -.08)
      const gap = lead - r.x;
      let m = r.mult + Math.min(gap / 450, 1) * .28 - (gap < 1 ? .08 : 0);
      // 로봇은 배터리·부스터 규칙(robot.js)이 목표 속도를 정함
      if (r.age === 'r') m = robotStep(r, dt, gap);
      // 어린이는 막판(결승선 70% 이후) 조금 느려짐
      if (r.age === 'c' && r.x > TRACK * .7) m *= .97;
      // 상태별 속도 배율을 곱함: 밀림·잡힘 감속, 번개, 꼬깔, 풍선, 선풍기, 미끄럼, 쓰레기, 북(가속) 순
      if (r.slow > 0) m *= .55;
      if (r.zap > 0) m *= .78;
      if (r.splashT > 0) m *= .6;
      if (r.coneT > 0) m *= .78;
      if (r.balloonT > 0) m *= .65;
      if (r.fanT > 0) m *= r.fanM;
      if (r.slickT > 0) m *= r.boots > 0 || r.veh && r.veh.k === 'boots' ? .9 : .8;
      if (r.trashT > 0) m *= .78;
      if (r.drumT > 0) m *= 1.18;
      // 탈것을 타고 있으면 탈것 배율(m)을 곱함
      if (r.veh) m *= r.veh.m;
      // 진흙 구역: 낮게 있으면 느려짐(로봇 .42, 장화 .85, 그 밖 .55). 제트팩·택시·점프화는 면제
      const mud = !r.ghost && r.h < 14 && !r.jumpBoots && !(r.veh && (r.veh.k === 'jet' || r.veh.k === 'taxi')) && G.muds.some(z => r.x >= z.x0 && r.x <= z.x1);
      if (mud) {
        m *= r.age === 'r' ? .42 : r.boots > 0 || r.veh && r.veh.k === 'boots' ? .85 : .55;
        if (!r.inMud) say(r, r.age === 'r' ? '오작동!' : '진흙!');
      }
      r.inMud = mud;
      // 진행 중인 랜덤 이벤트가 있으면 그 속도로 덮어씀
      if (evm !== null) m = evm;
      // 염력으로 떠 있으면 목표 속도는 0
      if (r.float > 0) m = 0;
      // 현재 속도를 목표 쪽으로 천천히 바꿈(어린이는 빠르고, 어르신은 느리고, 나머지는 보통)
      r.speed += (r.base * m - r.speed) * Math.min(1, dt * (r.age === 'c' ? 6 : r.age === 'e' ? 2.5 : 4));
    }
    // 위치 = 속도 + 밀림 속도(kx)
    r.x += (r.speed + r.kx) * dt;
    // 역방향 컨베이어 위에서는 최소 250의 속도로 뒤로 밀림
    if (r.conveyorT > 0) r.x -= Math.max(250, r.speed + 50) * dt;
    // 밀림 속도는 빠르게 줄고, 출발선 뒤쪽은 BACK까지만 허용
    r.kx *= Math.pow(.02, dt);
    if (r.x < -BACK) r.x = -BACK;
    // 잡아당기기 중: 잡은 쪽과 잡힌 쪽이 서로 끌려감(0.8초, 도착하면 해제)
    if (r.pull) {
      r.pull.t -= dt;
      const v = r.pull.v;
      if (r.pull.t <= 0 || v.fin || v.ghost) r.pull = null;else {
        r.x += 150 * dt;
        v.x -= 150 * dt;
        if (v.x < -BACK) v.x = -BACK;
      }
    }
    // depth steering
    // 레인 이동 목표(td)를 가끔 새로 뽑음(초당 약 .7회)
    if (Math.random() < dt * .7) r.td = R(-8, G.GD - 4);
    const steer = r.slickT > 0 ? r.boots > 0 || r.veh && r.veh.k === 'boots' ? .9 : .8 : 1;
    const st = Math.max(-60 * dt, Math.min(60 * dt, r.td - r.d)) * steer;
    r.d += st + r.vd * dt;
    r.vd *= Math.pow(.01, dt);
    for (const o of G.racers) {
      // 가까이 있는 주자끼리는 서로 밀어냄(같은 칸에 겹치지 않게)
      if (o !== r && Math.abs(o.x - r.x) < 22 && Math.abs(o.d - r.d) < 12) r.d += (r.d >= o.d ? 1 : -1) * 45 * dt;
    }
    r.d = Math.max(-12, Math.min(G.GD, r.d));
    // 염력으로 떠 있으면 속도 0, 높이 58 근처에서 흔들림
    if (r.float > 0) {
      r.speed = 0;
      r.h = 58 + Math.sin(G.clock * 8 + r.i) * 4;
    }
    // 기절·염력·스프링에 튕기는 중이 아닐 때만 점프 판단과 함정 충돌을 처리
    if (!r.ghost && r.stun <= 0 && r.float <= 0 && r.hop <= 0) {
      // jump AI
      // 점프 판단(AI): 앞의 허들이 가까우면 확률(skill)로 점프를 시작. 물웅덩이·진흙·새 함정은 점프 없이 달려서 지나감
      if (r.jt < 0 && !(r.veh && (r.veh.k === 'jet' || r.veh.k === 'taxi')) && !r.jumpBoots) {
        for (let k = 0; k < G.traps.length; k++) {
          const t = G.traps[k], u = t.u ? unitAt(t, r.d) : null;
          if (t.type === 'water' || t.u && (!u || u.down)) continue;
          const d = hx(G.traps[k], r.d) - r.x;
          if (d > 0) {
            if (d < 260) {
              if (r.dd[k] === undefined) r.dd[k] = Math.random() < r.skill;
              if (r.dd[k] && d <= Math.max(40, r.speed) * .3) r.jt = 0;
            }
            break;
          }
        }
      }
      // 점프 진행: JT초 동안 사인 곡선으로 뜸(로봇은 낮게)
      if (r.jt >= 0) {
        r.jt += dt;
        if (r.jt >= JT) {
          r.jt = -1;
          r.h = 0;
        } else r.h = Math.sin(Math.PI * r.jt / JT) * (r.age === 'r' ? 28 : 42);
      }
      // 제트팩은 높이 26 근처에 떠 있고, 나머지는 점프가 끝나면 높이 0
      if (r.veh && r.veh.k === 'jet') r.h = 26 + Math.sin(G.clock * 8) * 3;else if (r.jt < 0) r.h = 0;
      // trap hit
      // 무적이 없고 낮게 있으면 허들·물웅덩이에 걸림(점프화·택시는 통과). 쓰러진 허들 칸은 제외
      if (r.inv <= 0 && r.h < 14 && !r.jumpBoots && !(r.veh && r.veh.k === 'taxi')) {
        for (const t of G.traps) {
          if (t.lifted > 0) continue;
          const u = t.u ? unitAt(t, r.d) : null;
          if (t.u && (!u || u.down)) continue;
          if (Math.abs(r.x - hx(t, r.d)) < (u ? 14 : 22)) {
            if (u) {
              u.down = true;
              u.ft = 0;
            }
            // 물웅덩이: 점프하지 않고 달려서 지나가며 첨벙, 1.2초 동안 0.6배(넘어지지 않음)
            if (t.type === 'water') {
              r.splashT = 1.2;
              r.inv = .9;
              say(r, r.age === 'r' ? '지지직, 방수 모드!' : '첨벙!');
              break;
            }
            // 허들: 로봇은 25%, 어르신은 40% 확률로 버티고 1.5초 무적
            if (r.age === 'r' && Math.random() < .25) {
              r.inv = 1.5;
              say(r, '끄떡없음!');
              break;
            }
            if (r.age === 'e' && Math.random() < .4) {
              r.inv = 1.5;
              say(r, '어이쿠, 버텼다!');
              break;
            }
            // 허들: 1.5초 스턴과 2.4초 무적
            r.stun = 1.5;
            r.speed = 0;
            r.kx = 0;
            r.inv = 2.4;
            r.jt = -1;
            r.h = 0;
            r.pull = null;
            sfx('thud');
            say(r, '꽈당!');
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
        // 발동 조건: 들어 올려진 함정, 이미 밟은 함정, 닿지 않은 거리는 건너뜀
        if (t.lifted > 0 || r.trapHits[k] || Math.abs(r.x - t.x) > t.width / 2 + 8) continue;
        if (r.veh && r.veh.k === 'jet' && t.type !== 'fan') continue;
        if (t.type === 'drum') {
          // 북은 주자의 레인이 위쪽 절반인지 아래쪽 절반인지 맞을 때만 발동
          const lane = Math.max(0, Math.min(G.n - 1, Math.floor((r.d + 16) / ((G.GD + 20) / G.n))));
          if ((lane < G.n / 2 ? 0 : 1) !== t.half) continue;
        }
        // 한 번 밟은 특수 함정은 기록해 다시 발동하지 않게 함
        r.trapHits[k] = true;
        // 충분히 뜬 주자(높이 14 이상)는 특수 함정 효과를 받지 않음
        if (r.h >= 14) continue;
        // 종류별 효과: 꼬깔 1.2초 감속, 풍선 1.5초 감속, 북 1초 가속, 선풍기 1초 맞바람(배율 .72·.85·.9), 미끄럼 .7초, 쓰레기 .5초, 역방향 컨베이어 .5초 뒤로 밀림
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
    // 스프링 발판 튕김과 점프 후 착지(hop) 처리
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
      } else if (!r.ghost && r.hop <= 0 && r.inv <= 0 && r.h < 14 && !r.jumpBoots && !(r.veh && (r.veh.k === 'jet' || r.veh.k === 'taxi'))) for (let si = 0; si < G.springs.length; si++) {
        const sp = G.springs[si];
        // 발판마다 주자당 한 번만 작동(sh 비트). 풍선이 있으면 한 번 떠서 넘어감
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
          // 발판에 튕기면 뒤로 밀리고 공중에 잠시 뜸(로봇은 짧게). 발판 애니메이션 시간도 켬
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
    // 결승선 통과: 도착 순서와 기록을 정하고, 1등 소감과 3위 안 배너를 띄움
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
        // 연출이라 경기 난수 대신 도착 시각으로 고름(경기 결과에 영향 없음)
        G.winLine = L[Math.floor(hsh(G.rt * 997) * L.length)];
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
    // 아이템전: 상자 재생성 시간, 바나나 수명, 들어 올린 함정 시간, 탈것·장화·풍선 시간을 줄임
    for (const b of G.boxes) if (b.t > 0) b.t -= dt;
    for (const b of G.bananas) { b.g -= dt; b.life -= dt; }
    G.bananas = G.bananas.filter(b => b.life > 0);
    // 들어 올린 함정은 시간이 0이 되면 다시 작동
    for (const t of [...G.traps, ...G.specialTraps]) if (t.lifted > 0) t.lifted = Math.max(0, t.lifted - dt);
    for (const r of G.racers) {
      if (r.fin) continue;
      if (r.veh) {
        // 탈것 시간이 끝나면 내림
        r.veh.t -= dt;
        if (r.veh.t <= 0) r.veh = null;
      }
      // 고무장화·풍선 효과 시간 감소
      if (r.boots > 0) r.boots = Math.max(0, r.boots - dt);
      if (r.balloon > 0) r.balloon = Math.max(0, r.balloon - dt);
      // 빈손·탈것 없음·기절 아님이면 상자를 집음. 상자는 6초 뒤 다시 나옴
      if (!r.ghost && !r.item && !r.veh && r.stun <= 0) for (const b of G.boxes) if (b.t <= 0 && Math.abs(b.x - r.x) < 20 && Math.abs(b.d - r.d) < 20) {
        b.t = 6;
        sfx('pop');
        // 로봇은 30% 확률로 아이템 대신 배터리를 40 충전
        if (r.age === 'r' && R(0, 1) < .3) {
          r.bat = Math.min(100, r.bat + 40);
          say(r, '🔋 충전!');
          break;
        }
        // 가중치: 뒤쪽 절반에는 역전용 아이템(2.2), 앞쪽에는 방어·가벼운 아이템(1.8)을 높임
        const ranked = G.racers.filter(o => !o.fin).slice().sort((a, b) => b.x - a.x),
          place = ranked.indexOf(r),
          last = place === ranked.length - 1,
          back = place >= Math.floor(ranked.length / 2),
          pool = ITEMS.filter(i => i.k !== 'taxi'),
          weights = pool.map(i => ({
            i,
            w: back ? ['jet','moto','cart','ekick','portal','lightning','telekinesis','boots','flag','taxi'].includes(i.k) ? 2.2 : .75 : ['bubble','boots','coffee','jump','bike','kick'].includes(i.k) ? 1.8 : .8
          }));
        // 꼴찌는 역전 택시 후보(가중치 2.4)가 추가로 들어감
        if (last) weights.push({ i: ITEMS.find(i => i.k === 'taxi'), w: 2.4 });
        // 가중치 합 안에서 난수 하나를 뽑아 아이템을 고름
        let pick = R(0, weights.reduce((s, o) => s + o.w, 0));
        let it = weights[0].i;
        for (const o of weights) { pick -= o.w; if (pick <= 0) { it = o.i; break; } }
        // 보유 아이템: d초 뒤 자동 사용(useItem). life는 스턴건이 대상을 못 찾을 때 남는 시간
        r.item = {
          k: it.k,
          d: R(.5, 1.2),
          life: 5
        };
        say(r, it.e + it.n);
        break;
      }
      // 보유 아이템 사용 대기: 기절 중이 아니면 d를 줄여 0이 되면 사용
      if (r.item && r.stun <= 0) {
        r.item.d -= dt;
        if (r.item.d <= 0) useItem(r);
      }
      // 바나나: 설치 후 g초가 지나야 밟히고, 밟으면 1.5초 무적과 0.9초 스턴(방패는 막음)
      if (!r.ghost && r.inv <= 0 && r.h < 14 && r.stun <= 0) for (let k = 0; k < G.bananas.length; k++) {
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
    if (a.fin || a.ghost || a.stun > 0 || a.cool > 0) continue;
    let v = null,
      bd = 1e9;
    for (const o of G.racers) {
      if (o === a || o.fin || o.ghost) continue;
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
    // 가까운 상대가 있으면 초당 약 2.2번꼴로 잡아당기기 또는 밀치기를 시도
    if (v && Math.random() < dt * 2.2) {
      a.cool = R(1.3, 2.3);
      // 앞선 상대는 40% 확률로 잡아당기고, 나머지는 밀침. 휠체어는 버팀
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
        // 밀치는 힘: 로봇 대상은 .3배, 로봇이 밀면 1.5배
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
  // 꼴찌 말풍선 시간과 스프링·함정 쓰러짐 애니메이션 시간을 진행
  if (G.loseT >= 0) G.loseT += dt;
  for (const sp of G.springs) if (sp.t > 0) sp.t -= dt;
  // 쓰러진 허들 칸은 ft가 1까지 넘어가는 애니메이션
  for (const t of G.traps) if (t.u) for (const u of t.u) if (u && u.down && u.ft < 1) u.ft = Math.min(1, u.ft + dt * 4);
  // 말풍선(b: 주자, cr: 관중)은 약 1.8초, 떠오르는 글자는 1초
  for (const f of G.fx) f.t += dt * (f.b || f.cr ? .55 : 1);
  // 포탈·번개 선의 남은 시간을 줄이고, 다 된 것은 목록에서 뺌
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
  // 전원 도착하면 꼴찌 말풍선을 보여 주고 시상식으로 넘어감
  if (G.racers.every(r => r.fin)) {
    G.endWait += dt;
    // 꼴찌 말풍선이 정해진 뒤 2.8초는 보이게: 일찍 정해졌으면 1.3초만 기다리고 바로 시상식으로
    if (G.endWait > 1.3 && G.loseT > 2.8) finish();
  }
}
// 실시간 순위 계산: 도착자는 도착 순서, 나머지는 x가 큰 순서. 각 주자의 현재 등수(cur)를 갱신
export function liveRank() {
  const a = G.racers.slice().sort((p, q) => {
    if (p.fin && q.fin) return p.rank - q.rank;
    if (p.fin !== q.fin) return p.fin ? -1 : 1;
    return q.x - p.x;
  });
  a.forEach((r, k) => r.cur = k + 1);
  return a;
}
// 경기 종료: 시상식 상태로 바꾸고, 원하는 순위(want) 결과 문구와 결과 표를 만듦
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
