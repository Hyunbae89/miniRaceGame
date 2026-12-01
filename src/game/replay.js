// 리플레이: 레이스를 프레임 단위로 기록하고 다시 재생.
import { push } from "./engine.js";
import { ACC_KEYS } from "./constants.js";
import { G } from "./state.js";
// 현재 프레임을 G.frames에 쌓음. 리플레이·저장 때 applyFrame으로 되살림
export function record() {
  // 직전 기록과 1/40초 안이면 건너뜀(프레임 수 줄이기)
  if (G.frames.length && G.rt - G.frames[G.frames.length - 1].t < 1 / 40) return;
  G.frames.push({
    t: G.rt,
    camX: G.camX,
    clock: G.clock,
    // 순위 배너 상태
    bn: G.banner && G.banner.t > 0 ? {
      s: G.banner.s,
      t: G.banner.t
    } : null,
    // 번개·낙뢰 알림
    nt: G.notes && G.notes.length ? G.notes.map(n => ({ ...n })) : null,
    // 주자별 상태 복사(그리기·판정에 필요한 값만)
    r: G.racers.map(r => ({
      i: r.i,
      name: r.name,
      color: r.color,
      gender: r.gender,
      age: r.age,
      bag: r.bag,
      scarf: r.scarf,
      x: r.x,
      d: r.d,
      h: r.h,
      speed: r.speed,
      mult: r.mult,
      stun: r.stun,
      ghost: r.ghost,
      veh: r.veh ? { ...r.veh } : null,
      item: r.item ? {
        k: r.item.k
      } : null,
      // 아이템전 전용 값(방패·점프화·번개·떠 있음·뜀·장화)은 아이템전일 때만 기록
      ...(G.mode === 'item' ? { shield: r.shield, jumpBoots: r.jumpBoots, zap: r.zap, float: r.float, hop: r.hop, boots: r.boots } : {}),
      fin: r.fin,
      rank: r.rank,
      cur: r.cur,
      act: r.act,
      ak: r.ak,
      spr: r.spr,
      spr0: r.spr0,
      trip: r.trip,
      trip0: r.trip0,
      bat: r.bat,
      heat: r.heat,
      boost: r.boost,
      ovh: r.ovh,
      chg: r.chg,
      pt: r.pull ? G.racers.indexOf(r.pull.v) : -1,
      ev: r.ev,
      et: r.et
    })),
    // 허들 쓰러짐 상태: 함정마다 칸별 0/1 문자열이고, 함정 사이는 | 로 구분
    hd: G.traps.map(t => t.u ? t.u.map(u => u.down ? '1' : '0').join('') : '').join('|'),
    // 아이템전: 들어 올린 함정의 남은 시간
    ...(G.mode === 'item' ? { lt: G.traps.map(t => t.lifted || 0) } : {}),
    // 아이템 상자 상태(열림 0, 있음 1)
    bx: G.boxes.map(b => b.t > 0 ? '0' : '1').join(''),
    // 바나나 위치·수명과 주인(주자 번호)
    ba: G.bananas.map(b => ({ x: b.x, d: b.d, g: b.g, life: b.life, owner: b.owner && b.owner.i })),
    // 포탈 위치·남은 시간·색
    po: G.portals.map(o => ({
      x: o.x,
      d: o.d,
      t: o.t,
      c: o.c
    })),
    // 스턴건 연결선의 양 끝 위치와 남은 시간
    bo: G.bolts.map(o => ({
      a: {
        x: o.a.x,
        d: o.a.d
      },
      b: {
        x: o.b.x,
        d: o.b.d
      },
      t: o.t
    })),
    // 말풍선·떠오르는 글자 상태
    fx: G.fx.map(f => ({
      x: f.x,
      d: f.d,
      t: f.t,
      s: f.s,
      b: f.b,
      ri: f.ri,
      cr: f.cr
    }))
  });
}
// 프레임 f를 G에 되살림: 주자·상자·함정·바나나·포탈·이펙트 순서로 복원
export function applyFrame(f) {
  G.racers = f.r.map(o => Object.assign({}, o));
  G.racers.forEach((r, k) => {
    // 장신구는 프레임에 다 담지 않고 참가자 설정에서 다시 읽음(리플레이 중에는 바뀌지 않음)
    for (const a of ACC_KEYS) r[a] = G.cfg[r.i][a];
    r.pull = f.r[k].pt >= 0 ? {
      v: G.racers[f.r[k].pt]
    } : null;
  });
  // 도착자 목록을 등수 순으로 다시 만듦
  G.fin = G.racers.filter(r => r.fin).sort((a, b) => a.rank - b.rank);
  // 상자 위치는 원래 경기(bk)에서 가져오고, 열림 상태만 프레임에서 가져옴
  G.boxes = G.bk.boxes.map((b, k) => ({
    x: b.x,
    d: b.d,
    t: f.bx[k] === '1' ? 0 : 1
  }));
  // 허들 쓰러짐 상태 복원(넘어가는 진행도 포함)
  if (f.hd) {
    const p = f.hd.split('|');
    G.traps.forEach((t, k) => {
      if (t.u) t.u.forEach((u, j) => {
        u.down = p[k][j] === '1';
        u.ft = u.down ? 1 : 0;
      });
    });
  }
  // 들어 올린 함정 시간 복원(아이템전)
  if (f.lt) G.traps.forEach((t, k) => t.lifted = f.lt[k] || 0);
  // 바나나 주인은 프레임에 적힌 주자 번호로 다시 찾음
  G.bananas = f.ba.map(b => ({ ...b, owner: b.owner === undefined ? null : G.racers[b.owner] }));
  G.portals = f.po;
  G.bolts = f.bo;
  G.fx = f.fx;
  G.camX = f.camX;
  G.clock = f.clock;
  G.banner = f.bn;
  G.notes = f.nt || [];
}
// 리플레이 시작: 실제 경기 상태를 G.bk에 보관해 두고 처음부터 재생
export function startReplay() {
  // 순위 반짝임(그리기 전용)은 리플레이 처음부터 다시 셈
  G.rkPrev = {};
  G.rkFx = {};
  G.bk = {
    racers: G.racers,
    fin: G.fin,
    boxes: G.boxes,
    bananas: G.bananas,
    portals: G.portals,
    bolts: G.bolts,
    fx: G.fx,
    camX: G.camX,
    clock: G.clock,
    banner: G.banner,
    notes: G.notes
  };
  G.state = 'replay';
  G.rp = G.frames.length ? Math.min(0, G.frames[0].t) : 0;
  G.rk = 0;
  G.manual = false;
  push();
}
// keepRec: 저장 중 리플레이에서 시상식으로 넘어갈 때 녹화를 이어 감
export function endReplay(keepRec) {
  // 보관해 둔 실제 경기 상태(G.bk)를 되돌림
  ({
    racers: G.racers,
    fin: G.fin,
    boxes: G.boxes,
    bananas: G.bananas,
    portals: G.portals,
    bolts: G.bolts,
    fx: G.fx,
    camX: G.camX,
    clock: G.clock,
    banner: G.banner,
    notes: G.notes
  } = G.bk);
  G.state = 'podium';
  G.pt = 0;
  G.conf = [];
  if (!keepRec) {
    G.fullRec = false;
    G.recPod = false;
    if (G.rec && G.rec.state === 'recording') G.rec.stop();
  }
  push();
}
// 리플레이 켜기·끄기: 재생 중이면 끝내고, 시상식·완료 화면이면 시작
export function toggleReplay() {
  if (G.state === 'replay') endReplay();else if (G.state === 'podium' || G.state === 'done') startReplay();
  push();
}
