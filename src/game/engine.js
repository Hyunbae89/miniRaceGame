// 게임 엔진 진입점: createGame(canvas, { onChange })가 게임을 만들고 조작 API를 돌려준다.
// 상태 초기화, 메인 루프, 입력 처리, UI로 상태 전달(push)을 맡는다.
import { camDown, camMove, camUp, seek, updateCam } from "./camera.js";
import { ACC_KEYS, COLORS, HINT, MAXN, NAMES, TITLES } from "./constants.js";
import { exportGif, exportVideo, fileName, offer, saveReady, shareReady } from "./export.js";
import { EV } from "./events.js";
import { drawPerson } from "./render/character.js";
import { podiumStep, podiumEnd } from "./render/podium.js";
import { draw } from "./render/race.js";
import { reactLine, startReact } from "./render/reactions.js";
import { dogTap } from "./render/background.js";
import { applyFrame, endReplay, record, toggleReplay } from "./replay.js";
import { setup, update } from "./sim/race.js";
import { sfx } from "./sound.js";
import { G } from "./state.js";
import { R, hsh, shuffle } from "./util.js";
// 화면(UI)이 쓰는 상태 묶음을 만들어 onChange로 넘김
export function push() {
  G.ui.onChange({
    state: G.state,
    msg: G.msg,
    n: G.n,
    mode: G.mode,
    manual: G.manual,
    canReplay: G.frames.length >= 2 && (G.state === 'podium' || G.state === 'done' || G.state === 'replay'),
    replaying: G.state === 'replay',
    busy: !!(G.rec || G.exporting),
    file: G.ready ? G.ready.name : null,
    result: G.result,
    want: G.want,
    wantN: G.wantN,
    locked: G.state === 'count' || G.state === 'run',
    map: G.mapId,
    events: G.events,
    rate: G.rate,
    obstacles: G.obstacles,
    lanes: G.lanes.slice(),
    cfg: G.cfg.map(c => Object.assign({}, c))
  });
}
// requestAnimationFrame으로 매 프레임 호출됨: 시간 계산 → 상태별 진행(카운트다운·레이스·시상식·리플레이) → 카메라 → 그리기
export function loop(ts) {
  if (G.dead) return;
  // 프레임 시간(초). 탭 전환 등으로 길어져도 .05초까지만 진행
  const dt = Math.min(.05, (ts - G.last) / 1000 || 0);
  G.last = ts;
  // 일시정지(경기 중단 확인 창이 떠 있는 동안): 시뮬레이션은 멈추고 화면만 그림
  if (G.paused) {
    G.fdt = 0;
    draw();
    G.raf = requestAnimationFrame(loop);
    return;
  }
  let sc = 1;
  if (G.slowT > 0) {
    G.slowT -= dt;
    sc = .28;
  }
  // 순위 배너(1~3위 발표)의 남은 시간 감소
  if (G.banner) G.banner.t -= dt;
  // 번개·낙뢰 알림의 남은 시간 감소
  if (G.notes && G.notes.length) G.notes = G.notes.filter(n => (n.t -= dt) > 0);
  // 카운트다운 3초: 0이 되면 휘슬과 함께 레이스 시작
  if (G.state === 'count') {
    // 카운트다운 소리: 3·2·1마다 나무 '톡'(3은 start에서), 출발 순간 '딱!'
    const sec = Math.ceil(G.cd);
    G.cd -= dt;
    if (G.cd > 0 && Math.ceil(G.cd) < sec) sfx('tick');
    // 카운트다운도 리플레이·녹화에 들어가도록 음수 시간(-3초 → 0초)으로 기록
    G.rt = -Math.max(0, G.cd);
    record();
    if (G.cd <= 0) {
      sfx('go');
      G.state = 'run';
      G.clock = 0;
      G.rt = 0;
      G.msg = '경주 중…';
      push();
    }
  } else if (G.state === 'run') {
    G.rt += dt;
    // 배속(G.rate): 레이스 진행만 느리게. 기록 시각(rt)은 실제 시간이라 리플레이는 본 그대로 재생됨
    update(dt * sc * G.rate);
    if (G.state === 'run') record();
  } else if (G.state === 'podium') {
    // GIF를 만드는 동안에는 export.js가 시상식 시간을 직접 진행
    if (!G.exporting) {
      G.pt += dt;
      podiumStep(dt);
    }
    // MP4 녹화: 시상식 조명이 끝나고 2초 뒤에 멈춤
    if (G.recPod && G.pt >= podiumEnd()) {
      G.recPod = false;
      G.fullRec = false;
      if (G.rec && G.rec.state === 'recording') G.rec.stop();
    }
  } else if (G.state === 'replay') {
    if (!G.exporting) {
      G.rp += dt;
      while (G.rk < G.frames.length - 1 && G.frames[G.rk + 1].t <= G.rp) G.rk++;
      applyFrame(G.frames[G.rk]);
      if (G.rp > G.frames[G.frames.length - 1].t + .5) {
        // 저장 중이면 녹화를 멈추지 않고 시상식으로 이어 감
        if (G.fullRec) {
          endReplay(true);
          G.recPod = true;
        } else endReplay();
      }
    }
  }
  // 그리기 효과(화면 흔들림·흙먼지)가 쓰는 프레임 시간. 레이스 중이면 배속과 느린 연출을 반영
  G.fdt = dt * (G.state === 'run' ? sc * G.rate : 1);
  // 리플레이 중이 아니고 대기·시상식이 아니면(또는 수동 조작 중이면) 카메라를 갱신
  if (G.state !== 'replay' && (G.state !== 'idle' && G.state !== 'podium' || G.manual)) updateCam(dt);
  draw();
  G.raf = requestAnimationFrame(loop);
}
// 기본 참가자 20명: 성별에 맞는 이름을 겹치지 않게 무작위로, 옷 색은 기본 순서, 종류는 성인
export function makeRoster() {
  const pool = {
    m: shuffle(NAMES.m.slice()),
    f: shuffle(NAMES.f.slice())
  };
  return COLORS.map((c, i) => {
    const g = i % 2 ? 'f' : 'm';
    return {
      name: pool[g].pop(),
      color: c,
      gender: g,
      age: 'a',
      // 칭호(이름 앞에 붙는 말, '' 없음). name은 칭호까지 붙은 이름
      title: '',
      // 장신구 색(''이면 없음). 처음 값은 캐릭터 번호로 고정(약 40%씩)
      bag: hsh(i * 7 + 2) < .4 ? COLORS[(i * 7 + 5) % COLORS.length] : '',
      scarf: hsh(i * 7 + 1) < .4 ? COLORS[(i * 7 + 3) % COLORS.length] : '',
      // 모자·신발('' 없음), 어르신 지팡이, 로봇 부품('' 기본). 색은 켰을 때 쓰는 값
      hat: '',
      hatC: '#1f6fb2',
      shoe: '',
      shoeC: '#e4572e',
      cane: 'wood',
      caneC: '#c0392b',
      eye: '#5ff5c8',
      ant: '',
      antC: '#e4572e',
      neck: '',
      neckC: '#f2b705',
      back: '',
      foot: ''
    };
  });
}
// 완전 초기화: 참가자(이름 새로 뽑기·기본 색·성별·종류), 인원 4명, 모드·결과산출·맵·자리를 모두 처음 상태로
export function resetAll() {
  G.paused = false;
  G.cfg = makeRoster();
  G.mode = 'normal';
  G.events = true;
  G.obstacles = true;
  G.want = 'first';
  G.wantN = 4;
  G.mapId = 'city-day';
  G.lanes = [];
  setN(4);
}
// 인원 수 설정(2~MAXN명): 녹화를 멈추고, 자리와 트랙을 새로 만든 뒤 대기 상태로 돌림
export function setN(v) {
  if (G.rec && G.rec.state === 'recording') {
    G.rec.onstop = null;
    G.rec.stop();
  }
  G.rec = null;
  G.exporting = false;
  const nn = Math.max(2, Math.min(MAXN, v));
  if (nn !== G.n || G.lanes.length !== nn) G.lanes = Array.from({
    length: nn
  }, (_, k) => k);
  G.n = nn;
  G.state = 'idle';
  G.result = null;
  G.msg = G.mode === 'item' ? '아이템전: ?박스를 먹으면 탈것·방어·공격 아이템이 랜덤으로! 시작을 눌러주세요.' : HINT;
  setup();
  push();
}
// 경기 시작: 카운트다운(3초)을 걸고 시작 메시지를 띄움. 끝난 경기면 먼저 새로 준비
export function start() {
  if (G.state === 'run' || G.state === 'count') return;
  if (G.state === 'replay') endReplay();
  if (G.state === 'done' || G.state === 'podium') setup();
  G.result = null;
  G.state = 'count';
  // 준비 화면에서 지도로 둘러보던 카메라는 출발선 쪽 선두를 다시 따라감
  G.manual = false;
  G.cd = 3;
  sfx('tick');
  G.msg = '곧 출발합니다…';
  push();
}
// 화면(이름 칸·꾸미기 창)의 작은 캔버스에 i번 캐릭터를 그림. st: idle·run·jump·cheer.
// 게임 캔버스와 동작 상태(anim)를 나눠 쓰고, 그린 뒤 원래 캔버스로 되돌림. 경기 난수는 쓰지 않음
export function paintChar(cv, i, st, anim, big, ev) {
  const c = cv.getContext('2d'), w = cv.width, h = cv.height, t = performance.now() / 1000;
  const ctx0 = G.ctx, cv0 = G.cv, an0 = G.anim, el = G.cfg[i].age === 'e';
  G.ctx = c;
  G.cv = cv;
  G.anim = anim;
  c.setTransform(1, 0, 0, 1, 0, 0);
  c.clearRect(0, 0, w, h);
  // 큰 그림은 칸 가운데, 작은 그림은 칸 아래쪽에 발을 둠
  const u = big ? Math.min(h, w * 4 / 3) : h;
  c.translate(w / 2, big ? h / 2 + u * .4 : h * .93);
  c.scale(u / (big ? 95 : 62), u / (big ? 95 : 62));
  // 어르신 환호는 지팡이를 든 채 흔드는 동작(win)으로 그려 지팡이가 늘 보이게. ev: 랜덤 이벤트 미리보기 {id, q}
  const e = ev && EV[ev.id];
  try {
    drawPerson(0, 0, Object.assign({ i }, G.cfg[i]), {
      ev: e ? ev : null,
      flip: !!(e && e.flip && e.flip(ev.q)),
      ph: t * 9 + i * 1.3,
      run: e ? Math.abs(e.spd(ev.q)) > .05 : st === 'run',
      cheer: !e && st === 'cheer' && !el,
      win: !e && st === 'cheer' && el,
      h: !e && st === 'jump' ? Math.abs(Math.sin(t * 4 + i)) * (big ? 30 : 14) : 0,
      t: .3
    });
  } finally {
    G.ctx = ctx0;
    G.cv = cv0;
    G.anim = an0;
  }
}
// 칭호를 뺀 이름(이름 칸에 보이는 값)
export const baseName = (c) => (c.title && c.name.startsWith(c.title + ' ') ? c.name.slice(c.title.length + 1) : c.name);
// 그 종류가 고를 수 있는 칭호('' 포함)
export const titleOpts = (age) => ['', ...TITLES[age], ...TITLES.all];
// p.name은 칭호를 뺀 이름으로 받고, 저장할 때 칭호를 붙임
export function setCfg(i, p) {
  const c = G.cfg[i];
  let base = p.name !== undefined ? p.name : baseName(c), title = p.title !== undefined ? p.title : c.title || '';
  p = Object.assign({}, p);
  // 사용자가 이름 칸에 직접 쓴 적이 있으면 그 이름은 성별·종류를 바꿔도 그대로 둠
  if (p.name !== undefined) p.edited = true;
  // 이름을 고치지 않았으면: 성별을 바꿀 때 그 성별 이름 중 아직 안 쓴 것으로 새로 뽑음
  if (p.gender !== undefined && p.gender !== c.gender && !c.edited && p.name === undefined) {
    const used = new Set(G.cfg.map(baseName)),
      pool = NAMES[p.gender].filter((n) => !used.has(n));
    if (pool.length) base = pool[Math.floor(R(0, pool.length))];
  }
  if (p.age !== undefined && p.age !== c.age) {
    // 새 종류가 못 고르는 칭호면 기본값으로(로봇은 '메카', 사람은 없음)
    // 직접 쓴 칭호(어느 목록에도 없는 것)는 종류를 바꿔도 유지
    if (Object.values(TITLES).flat().includes(title) && !titleOpts(p.age).includes(title)) title = p.age === 'r' ? '메카' : '';
    else if (p.age === 'r' && !title) title = '메카';
    // 로봇에서 사람으로 돌아올 때(이름을 안 고쳤으면): 이름에 맞는 성별로
    if (c.age === 'r' && p.age !== 'r' && !c.edited) {
      const g = NAMES.f.includes(base) ? 'f' : NAMES.m.includes(base) ? 'm' : '';
      if (g) p.gender = g;
    }
  }
  p.title = title;
  p.name = (title ? title + ' ' : '') + base;
  Object.assign(G.cfg[i], p);
  const r = G.racers[i];
  if (r) {
    r.name = G.cfg[i].name;
    r.color = G.cfg[i].color;
    r.gender = G.cfg[i].gender;
    r.age = G.cfg[i].age;
    for (const k of ACC_KEYS) r[k] = G.cfg[i][k];
  }
  push();
}
// 게임 한 개 생성: 전역 상태 G를 초기화하고 캔버스 입력을 등록한 뒤 조작 API 객체를 돌려줌
export function createGame(cv, ui) {
  for (const k of Object.keys(G)) delete G[k];
  G.rigChars = true;
  G.cv = cv;
  G.ui = ui;
  G.ctx = G.cv.getContext('2d');
  G.W = window.innerWidth < 700 ? 560 : 960;
  // 트랙 깊이(GD)와 캔버스 높이(H)는 인원에 따라 setup()에서 정해짐: 8명까지는 기존 크기, 그 이상은 1명당 12px씩 넓어짐
  G.GD = 152;
  G.H = 420;
  G.raf = 0;
  G.dead = false;
  G.msg = '';
  G.result = null;
  G.ac = new AbortController();
  // 캔버스 이벤트 등록 도우미: destroy 때 AbortController로 한꺼번에 해제
  G.L = (t, f) => G.cv.addEventListener(t, f, {
    signal: G.ac.signal
  });
  G.muds = [];
  G.springs = [];
  G.hover = -1;
  G.mapId = 'city-day';
  G.n = 4;
  G.racers = [];
  G.fin = [];
  G.traps = [];
  G.fx = [];
  G.state = 'idle';
  G.clock = 0;
  G.camX = 0;
  G.cd = 0;
  G.endWait = 0;
  G.last = 0;
  G.boxes = [];
  G.bananas = [];
  G.portals = [];
  G.bolts = [];
  G.mode = 'normal';
  G.events = true;
  G.obstacles = true;
  // 레이스 배속: 느리게 .65 · 보통 .8(기본) · 빠르게 1(예전 속도)
  G.rate = .8;
  G.winLine = '';
  G.frames = [];
  G.bk = null;
  G.rp = 0;
  G.rk = 0;
  G.rec = null;
  G.exporting = false;
  G.ready = null;
  G.want = 'first';
  G.wantN = 4;
  G.betMsg = '';
  // 동작 표현용(시뮬레이션과 무관): 캐릭터별 애니메이션 상태, 개성, 흙먼지, 프레임 시간, 화면 흔들림
  G.anim = [];
  G.quirks = [];
  G.dust = [];
  G.fdt = 0;
  G.shake = 0;
  G.rt = 0;
  G.slowT = 0;
  G.banner = null;
  G.manual = false;
  G.mt = 0;
  G.pt = 0;
  G.conf = [];
  G.cfg = makeRoster();
  G.paused = false;
  G.lanes = [];
  G.pv = null;
  G.heli = {
    x: 0,
    y: 92
  };
  G.heliMX = null;
  G.heliPick = null;
  G.noHeli = false;
  G.sp = null;
  G.podBub = null;
  G.lastBub = null;
  G.nthBub = null;
  G.fb = null;
  G.drag = false;
  // 레이스 중(카운트다운·달리기) 캔버스 조작: 위쪽 지도는 비율 위치로, 나머지는 누른 지점으로. 떼면 자동 카메라
  const camOK = () => G.state === 'count' || G.state === 'run';
  G.L('pointerdown', e => {
    const b = G.cv.getBoundingClientRect(),
      y = (e.clientY - b.top) * G.cv.height / b.height;
    // 아래쪽 인도의 개 산책 행인·강아지를 누르면 숨은 장면(카메라 조작보다 먼저)
    if (dogTap((e.clientX - b.left) * G.W / b.width, y)) return;
    // 시상식 취재 카메라 렌즈를 누르면 지금 화면을 사진으로(보내기·저장 버튼으로 받음)
    const px = (e.clientX - b.left) * G.W / b.width;
    if (G.state === 'podium' && G.podCams && G.podCams.some(c => Math.hypot(c.x - px, c.y - y) < c.r + 8)) {
      G.cv.toBlob(bl => bl && offer(bl, fileName('png', 'race-photo')), 'image/png');
      G.snapT = .4;
      sfx('pop');
      return;
    }
    // 준비 화면에서는 위쪽 지도만 끌어서 트랙을 둘러봄(놓은 자리에 머물고, 시작하면 카메라가 출발선으로 돌아감)
    if (!camOK() && !(G.state === 'idle' && y <= 46)) return;
    G.drag = y <= 46 ? 'map' : 'view';
    G.cv.setPointerCapture?.(e.pointerId);
    if (G.drag === 'map') seek(e);else camDown(e);
  });
  // 준비 화면에서 포인터 x를 저장해 헬기가 따라가게 함
  G.L('pointermove', e => {
    if (G.drag === 'map') seek(e);else if (G.drag === 'view') camMove(e);
    if (G.state === 'idle') {
      const b = G.cv.getBoundingClientRect();
      G.heliMX = (e.clientX - b.left) * G.W / b.width;
    }
  });
  // 포인터를 떼면 드래그를 끝내고 자동 카메라로 돌아감
  const release = () => {
    if (!G.drag) return;
    G.drag = false;
    camUp();
  };
  G.L('pointerup', release);
  G.L('pointercancel', release);
  setN(4);
  G.raf = requestAnimationFrame(loop);
  return {
    // UI가 부르는 조작 API 묶음(버튼·입력칸에서 호출)
    setN: setN,
    start: start,
    // 장애물(허들·물웅덩이·진흙·스프링·새 함정, 아이템전은 상자도)을 새 무작위 위치로 다시 놓음(준비 화면에서만)
    reroll: () => {
      if (G.state !== 'idle') return;
      setup();
      push();
    },
    // 현재 인원으로 준비 화면을 다시 만듦
    reset: () => setN(G.n),
    setCfg: setCfg,
    toggleReplay: toggleReplay,
    // 경기 방식(normal·item) 전환: 인원은 그대로 두고 트랙을 방식에 맞게 다시 만듦
    setMode: m => {
      G.mode = m;
      setN(G.n);
    },
    // 출발 자리를 무작위로 섞음(준비 화면에서만 트랙을 다시 만듦)
    shuffleLanes: () => {
      if (G.state === 'count' || G.state === 'run') return;
      shuffle(G.lanes);
      if (G.state === 'idle') setup();
      G.msg = '출발 자리를 섞었습니다: ' + G.lanes.map((s, i) => [s, G.cfg[i].name]).sort((a, b) => a[0] - b[0]).map(x => x[1]).join(' · ');
      push();
    },
    // 출발 자리를 원래 순서로 되돌림
    resetLanes: () => {
      if (G.state === 'count' || G.state === 'run') return;
      G.lanes = G.lanes.map((_, k) => k);
      if (G.state === 'idle') setup();
      G.msg = '출발 자리를 원래대로 되돌렸습니다.';
      push();
    },
    // 결과 산출 방식(1등·N등·꼴등) 저장
    setWant: w => {
      G.want = w;
      push();
    },
    // 최종 순위에서 고른 사람을 시상식 화면에서 3초간 강조
    podiumFocus: rank => {
      if (G.state === 'podium') G.podFocus = { rank, t: G.pt };
    },
    // 최종 순위에서 가리키는 사람(0이면 없음): 시상식에서 외곽선·화살표로 표시
    podiumHover: rank => {
      G.podHover = rank;
    },
    // 최종 순위표가 캔버스 오른쪽을 덮고 있는지: 덮는 동안 시상식 그림을 왼쪽으로 옮김
    setPodiumPanel: on => {
      G.podPanel = on;
    },
    // 시상식의 결과산출 조명(동그란 강조)이 끝났는지
    podiumDone: () => G.state === 'podium' && G.pt >= podiumEnd() - 2,
    // N등 원함의 N을 2등~꼴찌 바로 앞 범위로 제한해 저장
    setWantN: k => {
      G.wantN = Math.max(2, Math.min(G.n - 1, k));
      push();
    },
    // 랜덤 이벤트 켜기/끄기, 장애물 있음/없음(장애물은 트랙을 다시 만듦)
    setEvents: b => {
      if (G.state === 'count' || G.state === 'run') return;
      G.events = !!b;
      push();
    },
    setObstacles: b => {
      if (G.state === 'count' || G.state === 'run') return;
      G.obstacles = !!b;
      setN(G.n);
    },
    // 맵 바꾸기(준비 화면에서만): 미리보기 캐시를 비우고 다시 그림
    setMap: m => {
      if (G.state === 'count' || G.state === 'run') return;
      G.mapId = m;
      G.pv = null;
      push();
    },
    // 일시정지 플래그 저장(경기 중단 확인 창이 떠 있을 때 쓰임)
    setPaused: b => {
      G.paused = !!b;
    },
    // 경기를 멈추고 준비 화면으로(참가자 정보는 그대로)
    stop: () => {
      G.paused = false;
      setN(G.n);
    },
    resetAll: resetAll,
    // 마우스가 올라간 캐릭터 번호 저장(강조용)
    setHover: i => {
      G.hover = i;
    },
    // 편집 반응: 준비 화면에서 i번 캐릭터가 한마디 하며 움직임(mood: mood·name·acc, force: 하던 반응을 끊고 새로)
    react: (i, mood, force) => {
      if (G.state !== 'idle') return;
      if (force && G.react) G.react[i] = null;
      startReact(i, mood);
    },
    // 꾸미기 창 말풍선에 쓸 한마디(출발선 캐릭터는 움직이지 않음)
    say: (i, mood) => reactLine(i, mood),
    // 레이스 배속 설정(느림 .65·보통 .8·빠름 1)
    setRate: r => {
      G.rate = r;
      push();
    },
    // 수동 카메라를 풀고 자동 추적으로 돌아감
    follow: () => {
      G.manual = false;
      push();
    },
    exportGif: exportGif,
    exportVideo: exportVideo,
    saveReady: saveReady,
    shareReady: shareReady,
    // 게임 종료: 루프·이벤트·녹화를 모두 정리
    destroy: () => {
      G.dead = true;
      cancelAnimationFrame(G.raf);
      G.ac.abort();
      if (G.rec && G.rec.state === 'recording') {
        G.rec.onstop = null;
        G.rec.stop();
      }
    }
  };
}
