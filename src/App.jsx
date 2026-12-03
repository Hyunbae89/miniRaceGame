import { useEffect, useRef, useState } from 'react';
import { baseName, createGame, paintChar, titleOpts } from './game/engine.js';
import { EV, eventPool, evCrowd, evLines } from './game/events.js';
import { COLORS } from './game/constants.js';
import { setSound, soundOn, unlock } from './game/sound.js';
import './App.css';

const TITLE = '미니 레이스 토너먼트';
const GENDERS = [['m', '남'], ['f', '여']];
const AGES = [['c', '어린이'], ['a', '성인'], ['e', '어르신'], ['r', '로봇']];
const AGE_NAME = Object.fromEntries(AGES);
// 꾸미기 창 짧은 설명(자세한 동작은 가이드 페이지에서). 사람은 종류별 능력이 다르고(sim/race.js), 로봇은 방식이 달라도 평균 순위가 비슷하게 맞춰져 있음(npm run check -- --balance)
const AGE_DESC = {
  c: '작고 재빠른 꼬마',
  a: '균형 잡힌 기본형',
  e: '느긋하지만 꿋꿋해요',
  r: '배터리로 달리는 기계',
};
// 설명 칸의 장점·패널티 요약(설계 페이지 기준). 모두 실제 경기 계산에 들어가 있음
const AGE_PROS = {
  c: ['잘 피하고 출발이 빨라요', '후반에 지쳐요'],
  a: ['질주를 오래 해요', '특별한 강점이 없어요'],
  e: ['잘 안 넘어져요', '가속이 느려요'],
  r: ['부스터, 밀치기에 강해요', '과열·방전되면 멈춰요'],
};
const MODES = [['normal', '일반'], ['item', '아이템전']];
// 레이스 배속 3단계(빠르게 = 예전 속도)
const RATES = [[.65, '느리게'], [.8, '보통'], [1, '빠르게']];
// 결과산출: [1등 | − N등 + | 꼴등]. N등을 누르면 2등부터, −는 2등에서 1등으로, +는 꼴등 바로 앞에서 꼴등으로 넘어감
function WantPick({ v, game }) {
  const g = game(), N = Math.min(v.wantN, v.n - 1);
  const pickNth = () => (v.n < 3 ? g.setWant('last') : (g.setWant('nth'), g.setWantN(2)));
  const down = () => (N <= 2 ? g.setWant('first') : g.setWantN(N - 1));
  const up = () => (N >= v.n - 1 ? g.setWant('last') : g.setWantN(N + 1));
  const btn = (k, t) => (
    <button type="button" role="radio" aria-checked={v.want === k} className={v.want === k ? 'on' : ''} onClick={() => g.setWant(k)}>{t}</button>
  );
  return (
    <div className="seg want-seg" role="radiogroup" aria-label="결과산출">
      {btn('first', '1등 원함')}
      {v.want === 'nth' ? (
        <span className="nth-on" role="radio" aria-checked="true">
          <button type="button" className="nth-step" aria-label="한 등수 위로" onClick={down}>−</button>
          <b aria-live="polite">{N}등 원함</b>
          <button type="button" className="nth-step" aria-label="한 등수 아래로" onClick={up}>+</button>
        </span>
      ) : (
        <button type="button" role="radio" aria-checked="false" onClick={pickNth}>N등 원함</button>
      )}
      {btn('last', '꼴등 원함')}
    </div>
  );
}
// 장신구 목록(꾸미기 창의 장비 칸).
// k 설정 키, opts 종류([값, 이름]), wear 값 자체가 색인 장신구의 기본색, ck 색 키, pal 색 목록,
// cWhen 색을 고를 수 있는 조건(기본: 값이 있을 때), ages 보이는 종류
const PALETTE = ['#e4572e', '#f2b705', '#2fb67c', '#2e86de', '#8e5ad6', '#ef6aa1', '#8e5b3a', '#2b2d42'];
const NEON = ['#5ff5c8', '#39e6ff', '#7dff4a', '#ffd166', '#ff4fd8', '#ff6a5a'];
const HUMAN_ROWS = [
  [{ t: '가방', k: 'bag', wear: '#8e5b3a' }, { t: '목도리', k: 'scarf', wear: '#e74c3c' }],
  [{ t: '모자', k: 'hat', opts: [['', '없음'], ['cap', '캡모자'], ['beanie', '비니'], ['goggle', '고글 모자']], ck: 'hatC' }],
  [{ t: '신발', k: 'shoe', opts: [['', '기본'], ['sneaker', '운동화'], ['boot', '장화']], ck: 'shoeC' },
   { t: '지팡이', k: 'cane', opts: [['wood', '나무'], ['umbrella', '우산'], ['gold', '황금']], ck: 'caneC', cWhen: (v) => v === 'umbrella', ages: ['e'] }],
];
const ROBOT_ROWS = [
  [{ t: '눈 빛', ck: 'eye', pal: NEON }, { t: '경고 띠', k: 'neck', opts: [['', '없음'], ['hazard', '두르기']], ck: 'neckC' },
   { t: '안테나', k: 'ant', opts: [['', '기본'], ['spring', '스프링'], ['dish', '접시']], ck: 'antC' }],
  [{ t: '등', k: 'back', opts: [['', '기본'], ['jet', '제트팩'], ['tank', '코어 탱크']] }],
  [{ t: '발', k: 'foot', opts: [['', '기본'], ['toe', '발가락'], ['rev', '역관절']] }],
];
// 장신구 값 읽기: accVal은 현재 값, accColorKey는 색을 저장하는 키, accColorOn은 지금 색을 고를 수 있는지
const accVal = (a, c) => (a.k ? c[a.k] : 'on');
const accColorKey = (a) => (a.wear ? a.k : a.ck);
const accColorOn = (a, c) => !!accColorKey(a) && (a.cWhen ? a.cWhen(accVal(a, c)) : !!accVal(a, c));
// 버튼 여러 개 중 하나를 고르는 선택 상자
function Seg({ label, value, options, onChange, disabled, small, className = '' }) {
  return (
    <div className={'seg' + (small ? ' small' : '') + (className ? ' ' + className : '')} role="radiogroup" aria-label={label}>
      {options.map(([k, t]) => (
        <button type="button" key={k} role="radio" aria-checked={value === k} className={value === k ? 'on' : ''}
          disabled={disabled} onClick={() => onChange(k)}>{t}</button>
      ))}
    </div>
  );
}

// 켬/끔 스위치(상태를 글자로도 보여 줌)
function Switch({ label, on, onText = '켜짐', offText = '꺼짐', onChange }) {
  return (
    <button type="button" className={'sw' + (on ? ' on' : '')} role="switch" aria-checked={on} aria-label={label} onClick={() => onChange(!on)}>
      <span className="sw-track" aria-hidden="true"><span className="sw-dot" /></span>{on ? onText : offText}
    </button>
  );
}
const PLACES = [['city', '🏙️ 서울 도심'], ['trad', '🏯 전통 마을'], ['busan', '🌊 부산 바다'], ['hangang', '🌉 한강 공원'], ['stone', '🦕 쥬라기섬']];

// 최종 순위 표의 한 줄(등수·색 점·이름·시간 차). onPick이 있으면 눌러서 시상식에서 그 사람을 보여 줌
function Row({ pos, color, name, right, gap, hl, onPick, onHover }) {
  return (
    <li className={hl} title={hl === 'hl-nth' ? '결과 산출로 고른 등수' : '누르면 시상식에서 이 사람을 보여 줘요'} onClick={onPick}
      onPointerEnter={onHover && ((e) => { if (e.pointerType === 'mouse') onHover(true); })} onPointerLeave={onHover && (() => onHover(false))} role={onPick ? 'button' : undefined} tabIndex={onPick ? 0 : undefined} onKeyDown={onPick ? (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onPick(); } } : undefined}>
      <span className="pos">{pos}</span>
      <span className="dot" style={{ background: color }} />
      <span>{name}</span>
      <span className="time"><span className="gap">{gap}</span>{right}</span>
    </li>
  );
}

// 왼쪽: 참가 인원
function CountPanel({ v, game }) {
  return (
    <section className="panel count-panel" aria-labelledby="count-h">
      <h2 id="count-h" className="eyebrow">참가 인원</h2>
      <div className="count-big" aria-live="polite"><strong>{v.n}</strong><span>명</span></div>
      <div className="count-btns">
        <button type="button" className="sq" aria-label="인원 줄이기" disabled={v.n <= 2} onClick={() => game().setN(v.n - 1)}>−</button>
        <button type="button" className="sq" aria-label="인원 늘리기" disabled={v.n >= 20} onClick={() => game().setN(v.n + 1)}>+</button>
      </div>
      <p className="note">2~20명</p>
      <div className="count-ev">
        <span className="label">랜덤 이벤트</span>
        <Switch label="랜덤 이벤트" on={v.events} onChange={(b) => game().setEvents(b)} />
      </div>
    </section>
  );
}

// 오른쪽: 경기 설정(모드·결과산출·맵) + 시작
function RulesPanel({ v, game }) {
  const [place, time] = v.map.split('-');
  return (
    <section className="panel rules-panel" aria-labelledby="rules-h">
      <h2 id="rules-h" className="eyebrow">경기 설정</h2>
      <div className="rules">
        <div className="field">
          <span className="label">모드</span>
          <Seg label="모드" value={v.mode} options={MODES} onChange={(m) => game().setMode(m)} />
        </div>
        {/* 휴대폰 세로: 참가 인원 칸 대신 모드 옆 빈자리에 작은 인원 조절, 결과산출 아래 랜덤 이벤트 */}
        <div className="field mob count-field">
          <span className="label">인원 <small>2~20명</small></span>
          <div className="count-mini">
            <button type="button" className="sq" aria-label="인원 줄이기" disabled={v.n <= 2} onClick={() => game().setN(v.n - 1)}>−</button>
            <b aria-live="polite">{v.n}명</b>
            <button type="button" className="sq" aria-label="인원 늘리기" disabled={v.n >= 20} onClick={() => game().setN(v.n + 1)}>+</button>
          </div>
        </div>
        <div className="field want-field">
          <span className="label">결과산출</span>
          <WantPick v={v} game={game} />
        </div>
        <div className="field mob ev-field">
          <span className="label">랜덤 이벤트</span>
          <Switch label="랜덤 이벤트" on={v.events} onChange={(b) => game().setEvents(b)} />
        </div>
        <div className="field map-field">
          <div className="map-head">
            <span className="label">맵</span>
            <div className="map-opts">
              {/* 장애물: 나중에 '커스텀'(직접 함정 놓기)이 세 번째 칸으로 들어올 자리 */}
              <div className="opt-grp"><span className="opt-l" aria-hidden="true">장애물</span>
                <Seg label="장애물" small value={v.obstacles ? 'on' : 'off'} options={[['on', '있음'], ['off', '없음']]} onChange={(x) => game().setObstacles(x === 'on')} />
                <button type="button" className="reroll" aria-label="장애물 다시 놓기" title="장애물을 새 자리에 다시 놓기" disabled={!v.obstacles && v.mode !== 'item'} onClick={() => game().reroll()}>🎲</button>
              </div>
              <Seg label="시간대" small value={time} options={[['day', '☀ 낮'], ['night', '☾ 밤']]} onChange={(t) => game().setMap(place + '-' + t)} />
            </div>
          </div>
          <Seg label="맵 장소" value={place} className="chips" options={PLACES} onChange={(p) => game().setMap(p + '-' + time)} />
        </div>
      </div>
    </section>
  );
}

// 이름 칸·꾸미기 창의 캐릭터 그림(게임 캐릭터 코드로 그림). 작은 그림끼리, 큰 그림끼리 동작 상태를 나눠 씀
const miniAnim = {}, bigAnim = {};
// 이름을 바꾼 시각(작은 그림이 깡충)
const reactAt = {};
const still = typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches;
// 동작 버튼이 없는 좁은 화면 꾸미기 창(CSS --auto-pose)에서 차례로 보여 줄 동작과 한 동작의 길이(초)
const AUTO_POSES = ['idle', 'run', 'cheer'], AUTO_SEC = 3.5;
// 캐릭터 그림을 매 프레임 그리는 캔버스(작은 그림·꾸미기 창의 큰 그림 공용)
function CharCanvas({ i, big, pose = 'idle', hover = false, ev = null }) {
  const ref = useRef(null);
  const live = useRef({});
  live.current = { pose, hover, ev };
  useEffect(() => {
    let id, auto = false, chk = 0;
    // 매 프레임 실행: 캔버스 크기를 화면 해상도에 맞춘 뒤 현재 동작으로 그림
    const tick = () => {
      const cv = ref.current;
      if (cv && cv.clientWidth) {
        const dpr = window.devicePixelRatio || 1, w = Math.round(cv.clientWidth * dpr), h = Math.round(cv.clientHeight * dpr);
        if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; }
        const now = performance.now();
        // 작은 그림: 평소 서 있다가 9초마다 번호별로 어긋나게 1.6초 달리기·점프·환호, 마우스를 올리면 달리기
        let st = big ? live.current.pose : (now / 1000 + i * 2.3) % 9 < 1.6 ? ['run', 'jump', 'cheer'][i % 3] : 'idle';
        if (!big && live.current.hover) st = 'run';
        if (!big && reactAt[i] && now - reactAt[i] < 1200) st = 'jump';
        // 큰 그림: 좁은 화면이면 서기·달리기·환호를 3.5초씩 반복(화면 회전에 맞춰 0.5초마다 다시 확인)
        if (big && now - chk > 500) { chk = now; auto = getComputedStyle(cv).getPropertyValue('--auto-pose').trim() === '1'; }
        if (big && auto) st = AUTO_POSES[Math.floor(now / 1000 / AUTO_SEC) % AUTO_POSES.length];
        // 이벤트 미리보기 중이면 진행도 q(0~1)를 구하고, 아니면 2(대기)로 둠
        const e = big && live.current.ev, q = e ? (now - e.t0) / 1000 / EV[e.id].dur : 2;
        paintChar(cv, i, still ? 'idle' : st, big ? bigAnim : miniAnim, big, q <= 1 ? { id: e.id, q } : null);
      }
      id = requestAnimationFrame(tick);
    };
    id = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(id);
  }, [i, big]);
  return <canvas ref={ref} className={big ? 'char-big' : 'char-mini'} aria-hidden="true" />;
}

// 이름 입력: 쓰는 동안은 쓴 그대로 보여 주고, 칸을 떠나면 실제 적용된 이름으로(겹쳐서 막힌 이름은 되돌아감)
function NameInput({ c, onSet, onEnter, onLeave, inputRef, label, hint }) {
  const [draft, setDraft] = useState(null);
  return (
    <input ref={inputRef} className="name-in" value={draft ?? baseName(c)} maxLength={6} aria-label={label} enterKeyHint={hint}
      onFocus={() => setDraft(baseName(c))}
      onChange={(e) => { setDraft(e.target.value); onSet(e.target.value); }}
      onBlur={() => { setDraft(null); onLeave?.(); }}
      onKeyDown={(e) => { if (e.key === 'Enter' && onEnter) { e.preventDefault(); onEnter(); } }} />
  );
}

// 같은 이름 막기: 다른 참가자가 쓰는 이름이면 적용하지 않고 안내 문구를 돌려줌
function useNameSetter(v, game) {
  return (i, val) => {
    const t = val.trim() || `${i + 1}번`;
    if (v.cfg.slice(0, v.n).some((o, k) => k !== i && baseName(o) === t)) return '다른 참가자가 쓰는 이름이에요';
    game().setCfg(i, { name: t });
    reactAt[i] = performance.now();
    return '';
  };
}

// 경기 설정 아래: 참가자 캐러셀. 카드는 레인 순서로 놓여 자리 섞기를 하면 새 자리로 미끄러져 섞임.
// 가운데(선택된 사람) 양옆 3명씩(휴대폰 세로는 2명), 끄는 동안엔 가운데에 올 사람을 미리 강조. 옆 사람을 누르면 넘기고,
// 선택된 사람을 누르면 꾸미기 창. 이름은 아래 입력칸 하나로 선택된 사람 것을 고침
function NamesPanel({ v, game, onDress }) {
  const [warn, setWarn] = useState({});
  const [cur, setCur] = useState(0);
  const [dx, setDx] = useState(0);
  const drag = useRef(null), dragEnd = useRef(0);
  const inRef = useRef(null);
  const setName = useNameSetter(v, game);
  const shuffled = v.lanes.some((s, k) => s !== k);
  // i: 선택된 사람, si: 그 사람의 자리(레인 순서). ord[자리] = 그 자리의 사람
  const i = Math.min(cur, v.n - 1), si = v.lanes[i];
  const ord = [];
  for (let k = 0; k < v.n; k++) ord[v.lanes[k]] = k;
  const clamp = (s) => Math.max(0, Math.min(v.n - 1, s));
  const goSlot = (s) => setCur(ord[clamp(s)]);
  // 끄는 중이면 놓았을 때 가운데에 올 자리(미리 강조)
  const pv = dx && drag.current ? clamp(si - Math.round(dx / drag.current.w)) : si;
  // 아래 입력칸도 끄는 동안엔 미리 강조된 사람 이름을 보여 줌(놓으면 그 사람이 선택됨)
  const pk = ord[pv];
  // 끌기: 6px 넘게 움직이면 끌기로 보고, 놓을 때 카드 폭만큼 움직인 수대로 넘김
  const down = (e) => { drag.current = { x: e.clientX, w: e.currentTarget.querySelector('.car-card').offsetWidth + 6, on: false }; };
  const move = (e) => {
    const d = drag.current;
    if (!d) return;
    const m = e.clientX - d.x;
    if (!d.on && Math.abs(m) > 6) { d.on = true; e.currentTarget.setPointerCapture(e.pointerId); }
    if (d.on) setDx(m);
  };
  const up = (e) => {
    const d = drag.current;
    if (!d || !d.on) { drag.current = null; return; }
    goSlot(si - Math.round((e.clientX - d.x) / d.w));
    drag.current = null;
    setDx(0);
    // 끌기가 끝난 직후의 click은 카드 누름으로 치지 않음
    dragEnd.current = performance.now();
  };
  const pick = (k) => { if (performance.now() - dragEnd.current < 250) return; if (k === i) onDress(k); else setCur(k); };
  return (
    <section className="panel names-panel" aria-labelledby="names-h">
      <div className="names-head">
        <h2 id="names-h" className="eyebrow">참가자 이름</h2>
        <div className="names-tools">
          {shuffled && <button type="button" className="ghost" onClick={() => game().resetLanes()}>원래 자리</button>}
          <button type="button" className="ghost" onClick={() => game().shuffleLanes()}>🔀 자리 섞기</button>
        </div>
      </div>
      <div className="car">
        <button type="button" className="car-arrow" aria-label="이전 사람" disabled={si === 0} onClick={() => goSlot(si - 1)}>‹</button>
        <div className="car-view" onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}>
          <div className={'car-track' + (dx ? ' drag' : '')} style={{ '--i': si, '--dx': dx + 'px' }}>
            {Array.from({ length: v.n }, (_, k) => {
              const o = v.cfg[k], s = v.lanes[k], dist = Math.abs(s - pv);
              return (
                <button type="button" key={k} className={'car-card' + (dist === 0 ? ' cur' : dist === 1 ? ' near' : dist === 3 ? ' d3' : dist > 3 ? ' far' : '') + (warn[k] ? ' dup' : '')}
                  style={{ '--k': k, '--s': s }} aria-label={k === i ? `${o.name} 꾸미기` : o.name} title={`${s + 1}레인`} onClick={() => pick(k)}>
                  <span className="num">{k + 1}</span>
                  <CharCanvas i={k} hover={false} />
                  <span className="cn">{o.name}</span>
                  <span className="age-chip">{AGE_NAME[o.age]}</span>
                </button>
              );
            })}
          </div>
        </div>
        <button type="button" className="car-arrow" aria-label="다음 사람" disabled={si === v.n - 1} onClick={() => goSlot(si + 1)}>›</button>
      </div>
      <p className="car-hint">선택된 캐릭터를 누르면 꾸미기 창이 열려요</p>
      <div className="car-name">
        <NameInput key={pk} c={v.cfg[pk]} label={`${pk + 1}번 이름`} hint={si < v.n - 1 ? 'next' : 'done'} inputRef={(el) => { inRef.current = el; }}
          onSet={(t) => setWarn((w) => ({ ...w, [i]: setName(i, t) }))}
          onLeave={() => setWarn((w) => ({ ...w, [i]: '' }))}
          onEnter={() => { if (si < v.n - 1) { goSlot(si + 1); setTimeout(() => { inRef.current?.focus(); inRef.current?.select(); }); } else inRef.current?.blur(); }} />
      </div>
      {warn[i] && <p className="dup-warn" role="alert">{warn[i]}</p>}
    </section>
  );
}

// 꾸미기 창의 장비 칸: 사람은 왼쪽 모자·목도리·가방, 오른쪽 신발·지팡이(어르신 전용). 로봇은 왼쪽 안테나·눈 빛·경고 띠, 오른쪽 등·발
const ACC_ALL = [...HUMAN_ROWS.flat(), ...ROBOT_ROWS.flat()];
// 장비 이름(t)으로 설정 항목을 찾음
const SLOT = (t) => ACC_ALL.find((a) => a.t === t);
// 꾸미기 창의 장비 칸 배치: h는 사람, r는 로봇. 줄마다 두 칸씩
const SLOTS = { h: [['모자', '목도리', '가방'], ['신발', '지팡이']], r: [['안테나', '눈 빛', '경고 띠'], ['등', '발']] };
const ICON = { 모자: '🧢', 목도리: '🧣', 가방: '🎒', 신발: '👟', 지팡이: '🦯', 안테나: '📡', '눈 빛': '👁', '경고 띠': '⚠', 등: '🚀', 발: '🦿' };
const POSES = [['idle', '서기'], ['run', '달리기'], ['jump', '점프'], ['cheer', '환호']];
// 장비 칸 아래 글자: 색 칸은 '색', 켜기·끄기 장비는 착용 여부, 옵션형은 고른 옵션 이름
const accLabel = (a, c) => (a.wear ? (c[a.k] ? '착용' : '없음') : a.opts ? (a.opts.find((o) => o[0] === c[a.k]) || a.opts[0])[1] : '색');

// 랜덤 이벤트 미리보기 설명: 좋은 일/나쁜 일과 속도 변화, 대사(관중 응원 포함)
function EvLine({ e, r }) {
  const sp = [.1, .5, .9].map(e.spd), lo = Math.min(...sp), hi = Math.max(...sp);
  const eff = lo < 0 ? '잠깐 거꾸로 달려요' : lo <= .15 ? '잠깐 멈춰요' : e.good ? (hi >= 1.5 ? '아주 빨라져요' : '빨라져요') : '느려져요';
  const crowd = evCrowd(e, r);
  return (
    <p className="kline evline">
      <b className={e.good ? 'pro' : 'con'}>{e.good ? '좋은 일' : '나쁜 일'} · {eff}</b><span className="vbar" aria-hidden="true" />
      <span className="kp"><span>{evLines(e, r).map((l) => '“' + l[1] + '”').join(' → ')}{crowd ? ` (관중: “${crowd}”)` : ''}</span></span>
    </p>
  );
}

// 캐릭터 꾸미기 창: 한 화면에서 종류·이름·성별·칭호·옷 색·장신구. 닫기(✕)·꾸미기 완료·Esc로만 닫힘
function DressModal({ v, game, i, setI, onClose }) {
  const c = v.cfg[i], robot = c.age === 'r';
  const [slotT, setSlotT] = useState(null);
  const [pose, setPose] = useState('idle');
  const [warn, setWarn] = useState('');
  // 칭호 목록 펼침, 직접 쓰기 입력 중
  const [tOpen, setTOpen] = useState(false);
  const [tEdit, setTEdit] = useState(false);
  // 칭호 기본값(로봇은 메카)과 고를 수 있는 목록(기본값 제외)
  const tDef = robot ? '메카' : '', tList = titleOpts(c.age).filter((t) => t && t !== tDef);
  // 말풍선(이 창의 캐릭터 위에만). 떠 있는 동안 새 말은 force일 때만
  const [bubble, setBubble] = useState(null);
  const say = (mood, force) => setBubble((b) => (b && !force && performance.now() - b.t < 2800 ? b : { text: game().say(i, mood), t: performance.now() }));
  useEffect(() => { if (!bubble) return; const t = setTimeout(() => setBubble(null), 2800); return () => clearTimeout(t); }, [bubble]);
  // 랜덤 이벤트 미리보기: 누를 때마다 이 종류에 생길 수 있는 이벤트를 차례로
  const [evp, setEvp] = useState(null);
  const evList = [...eventPool(c.age, 0), ...eventPool(c.age, 1)];
  // 누를 때마다 다른 이벤트: 시작 위치는 여는 시각으로, 이후 7칸씩 건너뛰며 목록을 다 돎(목록 15개와 서로소)
  const evK = useRef(Math.floor(performance.now()) % 15);
  useEffect(() => { if (!evp) return; const t = setTimeout(() => setEvp(null), EV[evp.id].dur * 1000 + 1600); return () => clearTimeout(t); }, [evp]);
  // 이 창에서 무언가 바꾼 참가자(꾸미기 완료 때 출발선에서 한마디)
  const changed = useRef(new Set());
  const setName = useNameSetter(v, game);
  const nameRef = useRef(null);
  useEffect(() => { nameRef.current?.focus(); }, []);
  // 다른 사람으로 넘기면 이벤트 미리보기를 끄고 그 사람이 한마디 함
  useEffect(() => { setEvp(null); say('mood', true); }, [i]); // eslint-disable-line react-hooks/exhaustive-deps
  // Esc를 누르면 꾸미기 창을 닫음
  useEffect(() => {
    const k = (e) => { if (e.key === 'Escape') onClose(changed.current, false); };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [onClose]);
  // 설정을 바꾸고 바꾼 사람 목록에 넣음(mood가 있으면 말 한마디)
  const set = (p, mood) => { game().setCfg(i, p); changed.current.add(i); if (mood) say(mood, true); };
  // 사람·로봇에 맞는 장비 칸 배치를 고름
  const L = SLOTS[robot ? 'r' : 'h'];
  const lockedT = (t) => { const a = SLOT(t); return !!a.ages && !a.ages.includes(c.age); };
  // 고른 칸이 잠겼거나 없으면 첫 칸을 선택
  const sel = SLOT(L.flat().includes(slotT) && !lockedT(slotT) ? slotT : L[0][0]);
  // 다른 참가자가 쓰는 옷 색(같은 색 중복 선택을 막는 데 씀)
  const used = v.cfg.slice(0, v.n).filter((_, k) => k !== i).map((o) => o.color.toLowerCase());
  // 장비 칸 버튼 하나(잠금·착용 표시와 색 미리보기 포함)
  const slot = (t) => {
    const a = SLOT(t), lock = lockedT(t), on = !lock && (a.wear ? !!c[a.k] : !a.opts || c[a.k] !== a.opts[0][0] || t === '지팡이');
    return (
      <button type="button" key={t} className={'slot' + (lock ? ' lock' : '') + (on ? ' has' : '') + (a === sel ? ' sel' : '')} disabled={lock}
        title={lock ? '어르신 전용' : undefined} aria-pressed={a === sel} onClick={() => setSlotT(t)}
        style={on && accColorOn(a, c) ? { '--slot-c': c[accColorKey(a)] } : undefined}>
        <b aria-hidden="true">{lock ? '🔒' : ICON[t]}</b>{t}<small>{lock ? '어르신 전용' : accLabel(a, c)}</small>
      </button>
    );
  };
  // 선택한 장비의 현재 값, 선택지, 색 키·색 목록을 구함
  const cur = sel.wear ? (c[sel.k] ? 'on' : '') : accVal(sel, c),
    opts = sel.wear ? [['', '없음'], ['on', '착용']] : sel.opts,
    ck = accColorKey(sel), con = accColorOn(sel, c), pal = sel.pal || PALETTE;
  // 이전·다음 사람으로 이동하면서 경고 문구와 선택을 초기화
  const go = (d) => { setWarn(''); setSlotT(null); setTOpen(false); setTEdit(false); setI(i + d); };
  // 꾸미기 창 본문: 왼쪽 장비와 캐릭터, 오른쪽 이름·칭호·옷 색·장신구, 아래 이동 버튼
  return (
    <div className="dress-bg">
      <section className="dress" role="dialog" aria-modal="true" aria-labelledby="dress-h">
        <div className="dress-head">
          <h2 id="dress-h">캐릭터 꾸미기</h2>
          <span className="who">{i + 1} / {v.n} · <b>{c.name}</b></span>
          <button type="button" className="x" aria-label="닫기" onClick={() => onClose(changed.current, false)}>✕</button>
        </div>
        <div className="dress-body">
          {/* 왼쪽: 장비 칸과 캐릭터 미리보기 */}
          <div className="inv">
            <div className="slots">{L[0].map(slot)}</div>
            <div className="stagebox">
              <Seg small className="kinds" label={`${i + 1}번 종류`} value={c.age} options={AGES} onChange={(a) => { set({ age: a }, 'mood'); setEvp(null); }} />
              <div className="bigwrap" onClick={() => say('mood', true)}>
                <CharCanvas i={i} big pose={pose} ev={evp} />
                {bubble && <p className="say" key={bubble.t}>{bubble.text}</p>}
              </div>
              <Seg small label="미리보기 동작" value={pose} options={POSES} onChange={(p) => { setPose(p); setEvp(null); }} />
              <button type="button" className="ev-btn" onClick={() => { evK.current += 7; const e = evList[evK.current % evList.length]; setBubble(null); setEvp({ id: e.id, t0: performance.now() }); }}>🎲 랜덤 이벤트 보기</button>
            </div>
            <div className="slots">{L[1].map(slot)}</div>
            <dl className="kdesc"><div className="kd-run"><dd className="t">{AGE_DESC[c.age]}</dd><dt className="pro">장점</dt><dd>{AGE_PROS[c.age][0]}</dd><dt className="con">패널티</dt><dd>{AGE_PROS[c.age][1]}</dd></div></dl>
          </div>
          {/* 오른쪽: 이름·칭호·옷 색·장신구 */}
          <div className="info">
            <label className="label" htmlFor="dress-name">이름{robot ? '' : ' · 성별'}</label>
            <div className="namerow">
              <NameInput c={c} label={`${i + 1}번 이름`} inputRef={(el) => { nameRef.current = el; if (el) el.id = 'dress-name'; }}
                onSet={(t) => { const w = setName(i, t); setWarn(w); if (!w) { changed.current.add(i); say('name'); } }} onLeave={() => setWarn('')} />
              {!robot && <Seg small label={`${i + 1}번 성별`} value={c.gender} options={GENDERS} onChange={(g) => set({ gender: g }, 'name')} />}
            </div>
            {warn && <p className="dup-warn" role="alert">{warn}</p>}
            <span className="label">칭호 <small>이름 앞에 붙어요</small></span>
            {/* 칭호: 기본값(사람 없음·로봇 메카)이면 [+ 칭호 추가]/[메카 ▾](누르면 아래에 두 줄 목록, 마지막 칸은 직접 쓰기),
                다른 칭호면 [칭호 ✕](누르면 기본값으로) */}
            <div className="tpick">
              {c.title && c.title !== tDef ? (
                <button type="button" className="tile on ttl-cur" aria-label={`칭호 ${c.title} 지우기`} onClick={() => set({ title: tDef }, 'name')}>{c.title}<b className="ttl-x" aria-hidden="true">✕</b></button>
              ) : (
                <button type="button" className="tile ttl-add" aria-expanded={tOpen} onClick={() => { setTOpen(!tOpen); setTEdit(false); }}>{tDef ? `${tDef} ▾` : '＋ 칭호 추가'}</button>
              )}
              {!(c.title && c.title !== tDef) && tOpen && (
                <div className="tiles ttls" style={{ '--cols': Math.ceil((tList.length + 1) / 2) }}>
                  {tList.map((t) => (
                    <button type="button" key={t} className="tile" onClick={() => { set({ title: t }, 'name'); setTOpen(false); }}>{t}</button>
                  ))}
                  {tEdit ? (
                    <input className="tile ttl-in" maxLength={5} autoFocus aria-label={`${i + 1}번 칭호 직접 쓰기(5자까지)`} placeholder="5자까지" enterKeyHint="done"
                      onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); }}
                      onBlur={(e) => { const t = e.target.value.trim(); setTEdit(false); if (t) { set({ title: t }, 'name'); setTOpen(false); } }} />
                  ) : (
                    <button type="button" className="tile" onClick={() => setTEdit(true)}>✎ 직접 쓰기</button>
                  )}
                  {tEdit && <small className="ttl-hint">5자까지 쓰고 Enter를 누르거나 다른 곳을 누르면 등록돼요</small>}
                </div>
              )}
            </div>
            <span className="label">옷 색</span>
            <div className="dots" role="radiogroup" aria-label={`${i + 1}번 옷 색`}>
              {COLORS.map((col) => (
                <button type="button" key={col} role="radio" aria-checked={c.color === col} aria-label={col} className={c.color === col ? 'on' : ''} style={{ background: col }}
                  disabled={used.includes(col.toLowerCase())} title={used.includes(col.toLowerCase()) ? '다른 참가자가 쓰는 색' : undefined} onClick={() => set({ color: col }, 'acc')} />
              ))}
            </div>
            {used.length > 0 && <p className="dress-legend">흐린 색은 다른 참가자가 쓰는 색이에요.</p>}
            <hr className="sep" />
            <div className="acc">
              <span className="label">장신구 · {ICON[sel.t]} {sel.t}</span>
              <span className="hint">왼쪽·오른쪽 칸을 눌러 바꿀 장신구를 골라요</span>
              {opts && (
                <div className="tiles" role="radiogroup" aria-label={`${i + 1}번 ${sel.t}`}>
                  {opts.map(([o, l]) => (
                    <button type="button" key={o} role="radio" aria-checked={cur === o} className={'tile' + (cur === o ? ' on' : '')}
                      onClick={() => { if (cur !== o) set({ [sel.k]: sel.wear ? (o ? sel.wear : '') : o }, 'acc'); }}>{l}</button>
                  ))}
                </div>
              )}
              {ck && (
                <div className={'dots' + (con ? '' : ' off')} role="radiogroup" aria-label={`${i + 1}번 ${sel.t} 색`}>
                  {pal.map((col) => (
                    <button type="button" key={col} role="radio" aria-checked={con && c[ck] === col} aria-label={col} disabled={!con} className={con && c[ck] === col ? 'on' : ''} style={{ background: col }} onClick={() => set({ [ck]: col }, 'acc')} />
                  ))}
                </div>
              )}
              {ck && !con && <p className="dress-legend">착용하면 색을 고를 수 있어요.</p>}
            </div>
          </div>
          {/* 맨 아래: 이벤트 미리보기가 있으면 그 설명, 없으면 종류 설명 */}
          {evp ? <EvLine e={EV[evp.id]} r={c} /> : <p className="kline"><b>{AGE_DESC[c.age]}</b><span className="vbar" aria-hidden="true" /><span className="kp"><span><span className="pro">장점</span> {AGE_PROS[c.age][0]}</span><span><span className="con">패널티</span> {AGE_PROS[c.age][1]}</span></span></p>}
        </div>
        {/* 아래 줄: 이전 사람 · 꾸미기 완료 · 다음 사람 */}
        <div className="dress-foot">
          <button type="button" className="ghost" disabled={i === 0} onClick={() => go(-1)}>◀ 이전 사람</button>
          <button type="button" className="done" onClick={() => onClose(changed.current, true)}>꾸미기 완료</button>
          <button type="button" className="ghost" disabled={i === v.n - 1} onClick={() => go(1)}>다음 사람 ▶</button>
        </div>
      </section>
    </div>
  );
}

// 레이스 중·후 조작
function RaceBar({ v, game, onStop, onNew }) {
  const done = v.canReplay;
  // 보내기: 리플레이 중에 GIF(가벼움) 또는 영상(선명)을 만든 뒤, 준비되면 보내기·저장
  const [pick, setPick] = useState(false);
  // 보내기 형식(GIF 또는 영상)을 고른 뒤 만들기를 시작하고 선택창을 닫음
  const make = (gif) => { setPick(false); gif ? game().exportGif() : game().exportVideo(); };
  return (
    <div className="race-bar">
      <span className="hint">{v.msg}</span>
      {v.locked && <button type="button" className="stop" onClick={onStop}>■ 경기 중단</button>}
      {v.locked && <Seg small label="배속" value={v.rate} options={RATES} onChange={(r) => game().setRate(r)} />}
      {v.locked && <span className="tip">화면을 누른 채 끌면 원하는 곳을 보고, 놓으면 다시 1위를 따라가요</span>}
      {!v.locked && <button type="button" onClick={() => game().start()}>다시 시작</button>}
      {!v.locked && <button type="button" className="ghost" onClick={onNew}>새로 하기</button>}
      {done && !v.busy && <button type="button" className="ghost" onClick={() => game().toggleReplay()}>{v.replaying ? '■ 리플레이 종료' : '▶ 리플레이'}</button>}
      {v.replaying && !v.busy && !pick && <button type="button" onClick={() => setPick(true)}>📤 다른 사람에게 보내기</button>}
      {v.replaying && !v.busy && pick && (
        <span className="share-pick">
          <button type="button" onClick={() => make(true)}>움짤(GIF)</button>
          <button type="button" onClick={() => make(false)}>영상(MP4)</button>
          <button type="button" className="ghost" onClick={() => setPick(false)}>취소</button>
        </span>
      )}
      {v.file && !v.busy && <button type="button" onClick={() => game().shareReady()}>📤 보내기</button>}
      {v.file && !v.busy && <button type="button" className="ghost" onClick={() => game().saveReady()}>⬇ 저장</button>}
    </div>
  );
}

// 최종 순위 표: 1위와의 시간 차, 결과 복사, 강조 줄 계산
function Result({ r, onPick, onHover, ov, onClose }) {
  const best = parseFloat(r.rank[0].right);
  const [copy, setCopy] = useState(null);
  useEffect(() => { if (!copy) return; const t = setTimeout(() => setCopy(null), 2000); return () => clearTimeout(t); }, [copy]);
  // 1위와의 시간 차를 +0.00초 꼴로 만듦(1위 자신이나 계산 불가는 빈칸)
  const gapOf = (x, i) => { const d = parseFloat(x.right) - best; return i === 0 || Number.isNaN(d) ? '' : '+' + d.toFixed(2) + '초'; };
  // 결과를 줄글로 만들어 클립보드에 복사하고 버튼 문구로 성공·실패를 알림
  const copyResult = () => {
    const lines = ['미니 레이스 토너먼트 결과', ...r.rank.map((x, i) => `${x.pos} ${x.name} ${x.right}` + (gapOf(x, i) ? ` (${gapOf(x, i)})` : ''))];
    if (r.bet) lines.push(r.bet);
    // Promise로 감싸 clipboard가 없는 환경의 동기 오류도 "복사 실패"로 처리
    Promise.resolve().then(() => navigator.clipboard.writeText(lines.join('\n'))).then(() => setCopy('ok'), () => setCopy('fail'));
  };
  // 결과 화면: 머리(복사 버튼), 베팅 문구, 순위 목록
  return (
    <section id="result" className={ov ? 'ov ' + ov : undefined} aria-live="polite" onClick={onClose}>
      <div className="result-head">
        <h2>최종 순위</h2>
        <button type="button" className="copy-btn" onClick={copyResult}>
          {copy === 'ok' ? '✓ 복사됨' : copy === 'fail' ? '복사 실패' : '📋 결과 복사'}
        </button>
      </div>
      {r.bet && <p className="sub">{r.bet}</p>}
      <ol>
        {/* 순위 줄마다 강조 종류(1·2·3위, N등, 꼴등)를 정해 Row로 그림 */}
        {r.rank.map((x, i) => {
          const gap = gapOf(x, i);
          // 1등 원함: 1·2·3위 하이라이트, 꼴등 원함: 꼴찌만, N등 원함: 그 등수만
          const hl = r.want === 'last'
            ? (i === r.rank.length - 1 ? 'hl-last' : undefined)
            : r.want === 'nth'
              ? (i === r.wantN - 1 ? 'hl-nth' : undefined)
              : (i < 3 ? `hl-${i + 1}` : undefined);
          return <Row key={i} {...x} gap={gap} hl={hl} onPick={onPick && (() => onPick(i + 1))} onHover={onHover && ((on) => onHover(on ? i + 1 : 0))} />;
        })}
      </ol>
    </section>
  );
}

// 경기 중단 확인 창: 참가자 수정으로 돌아가기 / 완전 초기화 / 취소(경기 계속)
function StopDialog({ onBack, onReset, onCancel }) {
  const cancelRef = useRef(null);
  useEffect(() => {
    cancelRef.current?.focus();
    const k = (e) => { if (e.key === 'Escape') onCancel(); };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [onCancel]);
  return (
    <div className="modal-back" onClick={onCancel}>
      <div className="modal stop-modal" role="alertdialog" aria-modal="true" aria-labelledby="stop-h" aria-describedby="stop-p" onClick={(e) => e.stopPropagation()}>
        <h2 id="stop-h">경기를 중단할까요?</h2>
        <p id="stop-p">경기는 잠시 멈춰 있어요. 중단하면 지금 경기 기록은 사라집니다.</p>
        <div className="stop-opts">
          <button type="button" className="opt" onClick={onBack}>
            <strong>참가자 수정으로 돌아가기</strong>
            <span>인원과 참가자 정보는 그대로 두고, 준비 화면으로 돌아갑니다.</span>
          </button>
          <button type="button" className="opt danger" onClick={onReset}>
            <strong>완전 초기화</strong>
            <span>인원 4명, 이름 새로 뽑기, 모드·결과산출·맵·자리까지 처음 상태로 되돌립니다.</span>
          </button>
        </div>
        <div className="modal-btns">
          <button type="button" ref={cancelRef} className="ghost" onClick={onCancel}>취소하고 경기 계속</button>
        </div>
      </div>
    </div>
  );
}

// 가이드: 실제 화면 캡처(public/guide)와 설명을 한 장씩. 첫 화면의 각 부분 → 레이스 → 시상식 → 리플레이
const GUIDE = [
  ['01-count', '참가 인원', ['− / + 버튼으로 2~20명을 고릅니다.', '인원을 늘리면 아래 참가자 캐러셀에 바로 들어와요.', '아래 스위치로 랜덤 이벤트를 켜고 끌 수 있어요.', '휴대폰 세로에선 경기 설정 첫 줄(모드 왼쪽)에 작게 있고, 랜덤 이벤트는 그 아래에 있어요.']],
  ['02-rules', '경기 설정', ['모드: 일반 / 아이템전(?박스에서 탈것·공격·이동 아이템을 얻음)', '결과산출: 시상식 조명을 1등·N등(−/+로 등수 고르기)·꼴등 중 누구에게 줄지', '맵: 서울 도심 / 전통 마을 / 부산 바다 / 한강 공원 / 쥬라기섬 × 낮 / 밤', '장애물(맵 제목 줄): 허들·물웅덩이·진흙·스프링과 새 함정 4종(고깔·선풍기·쓰레기 더미·컨베이어)을 놓을지, 🎲로 자리를 다시 뽑기']],
  ['03-names', '참가자 이름', ['참가자는 캐러셀로 보여요. 가운데가 선택된 사람이고, 끌거나 양옆 카드·‹ ›로 넘겨요.', '아래 입력칸에서 선택된 사람 이름을 고쳐요. Enter를 누르면 다음 사람으로 넘어가요.', '같은 이름은 쓸 수 없어요(입력칸 아래에 안내).', '🔀 자리 섞기: 출발 레인 순서를 섞어요. 카드도 레인 순서로 섞이고, [원래 자리]로 되돌려요.']],
  ['04-dress', '캐릭터 꾸미기', ['캐러셀에서 선택된 캐릭터를 누르면 열려요. 종류·이름·성별·칭호·옷 색·장신구를 한 화면에서 정해요.', '장비 칸을 누르고 장신구 종류와 색을 골라요. 장신구는 레이스 결과에 영향이 없어요.', '칭호: [＋ 칭호 추가]를 누르면 목록이 펼쳐지고, ✎ 직접 쓰기로 5자까지 지을 수도 있어요(로봇은 "메카"가 기본).', 'PC는 🎲 랜덤 이벤트 보기로 경기 중 생길 수 있는 일을 미리 봐요. 휴대폰·태블릿에선 한 화면에 다 보이고, 캐릭터가 서기·달리기·환호를 저절로 보여 줘요.']],
  ['05-start', '시작', ['[▶ 그냥 출전]이나 캔버스의 ▶ 시작을 누르면 3초 카운트다운 뒤 출발해요.', '꾸미기를 마치면 바꾼 사람이 출발선에서 "새롭게 태어났다!" 하고 한마디 해요.']],
  ['06-race', '레이스', ['위쪽 지도와 오른쪽 실시간 순위로 전체 흐름을 봐요. 지도를 누르면 그 위치로 이동해요.', '화면을 누른 채 끌면 원하는 곳을 보고, 놓으면 다시 1위를 따라가요.', '배속: 느리게 · 보통 · 빠르게', '말풍선은 랜덤 이벤트예요. 빨라지기도, 멈추거나 거꾸로 뛰기도 해요. 지친 사람은 땀방울이 맺혀요.', '점프는 허들에서만. 물웅덩이·진흙·새 함정은 달려서 지나가며 잠깐 느려지거나 밀려나요.', '아이템전: ?상자를 먹으면 아이템이 자동으로 쓰여요. 꼴찌는 역전 택시를 받을 수도 있어요.', '경기 중단으로 참가자 수정이나 완전 초기화를 할 수 있어요.']],
  ['07-podium', '시상식', ['1~3위가 시상대에 오르고, 결과산출 대상에게 컬러 조명이 켜져요.', 'N등 원함이면 4등부터는 오른쪽에서 걸어 들어와요.', '1위는 종류에 맞는 동작으로 기뻐하고, 꼴찌는 "꼴등" 표지판 옆에서 울어요.', '아래 순위 표: 1위와의 시간 차를 보고, 줄을 누르면 강조해요. 📋 결과 복사도 돼요.', '다시 시작: 같은 설정으로 한 번 더 · 새로 하기: 같은 참가자로 준비 화면']],
  ['08-replay', '리플레이와 보내기', ['▶ 리플레이로 카운트다운부터 다시 봐요.', '리플레이 중 📤 다른 사람에게 보내기 → 움짤(GIF) 또는 영상(MP4)', '다 만들어지면 📤 보내기(메신저 공유 창) 또는 ⬇ 저장']],
];
// 효과음 켜기/끄기(선택 기억). 다크 모드 버튼 왼쪽
function SoundBtn({ on, setOn }) {
  return (
    <button type="button" className="theme-btn" role="switch" aria-checked={on} aria-label="효과음" title={on ? '효과음 끄기' : '효과음 켜기'} onClick={() => { setSound(!on); setOn(!on); }}>
      <span className="theme-knob" aria-hidden="true">{on ? '🔊' : '🔇'}</span><span className="tb-l">{on ? '소리' : '꺼짐'}</span>
    </button>
  );
}
// 다크/라이트 모드 전환 버튼. 누르면 선택을 localStorage에 기억함
// 처음엔 시스템 설정을 따르고, 누르면 그 선택을 기억(index.html이 다음 방문 때 먼저 적용)
function ThemeBtn() {
  const root = document.documentElement;
  const [dark, setDark] = useState(() => (root.dataset.theme ? root.dataset.theme === 'dark' : matchMedia('(prefers-color-scheme: dark)').matches));
  // 현재 모드를 반대로 바꾸고 html 태그에 기록해 기억함
  const flip = () => {
    const t = dark ? 'light' : 'dark';
    root.dataset.theme = t;
    try { localStorage.setItem('theme', t); } catch {}
    setDark(!dark);
  };
  return (
    <button type="button" className="theme-btn" role="switch" aria-checked={dark} aria-label="다크 모드" onClick={flip}>
      <span className="theme-knob" aria-hidden="true">{dark ? '☾' : '☀'}</span><span className="tb-l">{dark ? '다크' : '라이트'}</span>
    </button>
  );
}
// 가이드를 다시 뜨지 않게 했는지(처음 접속하면 가이드가 먼저 열림)
const guideOff = () => { try { return localStorage.getItem('guideOff') === '1'; } catch { return false; } };
// 가이드 창: GUIDE 목록을 한 장씩 넘겨 보여 줌(←/→로 넘기고 Esc로 닫음)
function Guide({ onClose: close }) {
  const [k, setK] = useState(0);
  // 다시 뜨지 않음: 체크한 채 닫으면 다음 방문부터 처음에 열지 않음(풀고 닫으면 다시 열림)
  const [off, setOff] = useState(guideOff);
  const onClose = () => { try { localStorage.setItem('guideOff', off ? '1' : ''); } catch {} close(); };
  const nextRef = useRef(null);
  const last = k === GUIDE.length - 1;
  useEffect(() => {
    nextRef.current?.focus();
    const key = (e) => {
      if (e.key === 'Escape') onClose();
      else if (e.key === 'ArrowRight') setK((x) => Math.min(GUIDE.length - 1, x + 1));
      else if (e.key === 'ArrowLeft') setK((x) => Math.max(0, x - 1));
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [off]); // eslint-disable-line react-hooks/exhaustive-deps
  // 지금 보여 줄 페이지의 그림 이름·제목·설명 목록
  const [img, title, items] = GUIDE[k];
  // 가이드 창 본문: 단계 표시, 그림, 설명, 이전·다음 버튼
  return (
    <div className="modal-back" onClick={onClose}>
      <div className="modal guide" role="dialog" aria-modal="true" aria-labelledby="guide-h" onClick={(e) => e.stopPropagation()}>
        <div className="guide-top">
          <span className="guide-step">{k + 1} / {GUIDE.length}</span>
          <h2 id="guide-h">{title}</h2>
          <button type="button" className="ghost guide-x" aria-label="가이드 닫기" onClick={onClose}>✕</button>
        </div>
        <div className="guide-shot"><img src={`${import.meta.env.BASE_URL}guide/${img}.webp`} alt={`${title} 화면`} /></div>
        <ul className="guide-list">{items.map((t) => <li key={t}>{t}</li>)}</ul>
        <div className="guide-foot">
          <button type="button" className="ghost" disabled={k === 0} onClick={() => setK(k - 1)}>◀ 이전</button>
          <div className="guide-dots" role="tablist" aria-label="가이드 페이지">
            {GUIDE.map(([, t], i) => <button type="button" key={t} role="tab" aria-selected={i === k} aria-label={t} className={i === k ? 'on' : ''} onClick={() => setK(i)} />)}
          </div>
          <button type="button" ref={nextRef} onClick={() => (last ? onClose() : setK(k + 1))}>{last ? '시작하기' : '다음 ▶'}</button>
        </div>
        <label className="guide-off"><input type="checkbox" checked={off} onChange={(e) => setOff(e.target.checked)} /> 다시 뜨지 않음</label>
      </div>
    </div>
  );
}

// 앱 최상위 컴포넌트: 게임 엔진을 연결하고 상태(v)에 따라 준비 화면·경기 조작·결과를 나눠 그림
export default function App() {
  const canvasRef = useRef(null);
  const gameRef = useRef(null);
  const [v, setV] = useState(null);
  // 꾸미기 창에서 편집 중인 참가자 번호(-1이면 닫힘)
  const [dressing, setDressing] = useState(-1);
  const [guide, setGuide] = useState(() => !guideOff());
  // 효과음 켜짐 여부(켜져 있으면 준비 화면에 소리 주의 안내)
  const [snd, setSnd] = useState(soundOn);
  const [stopping, setStopping] = useState(false);
  // 시상식 순위표를 캔버스 위에 겹칠 수 있는 넓은 화면인지, 겹친 순위표가 펼쳐져 있는지(캔버스를 누르면 접힘)
  const [wide, setWide] = useState(() => matchMedia('(min-width:721px)').matches);
  const [panel, setPanel] = useState(true);
  useEffect(() => { const m = matchMedia('(min-width:721px)'), f = () => setWide(m.matches); m.addEventListener('change', f); return () => m.removeEventListener('change', f); }, []);
  const game = () => gameRef.current;
  // 시작 전(idle)에는 설정 + 미리보기 캔버스, 시작하면 캔버스와 레이스 조작만
  const setup = !v || v.state === 'idle';

  // 시상식: 넓은 화면은 최종 순위를 캔버스 오른쪽에 겹치고(그동안 시상식 그림은 왼쪽으로),
  // 휴대폰은 결과산출 조명이 끝나면 캔버스 가운데에 겹침
  const pod = !!v && v.state === 'podium', ov = pod && wide;
  const [spotDone, setSpotDone] = useState(false);
  useEffect(() => {
    setSpotDone(false);
    if (!pod || wide) return;
    const t = setInterval(() => { if (game()?.podiumDone()) { setSpotDone(true); clearInterval(t); } }, 300);
    return () => clearInterval(t);
  }, [pod, wide]);
  useEffect(() => { game()?.setPodiumPanel(ov && panel); }, [ov, panel]);
  // 새 결과가 나오면 순위표를 다시 펼침
  useEffect(() => { setPanel(true); }, [v?.result]);
  // 처음 붙을 때 게임 엔진을 만들고, 떨어질 때 정리함
  // 첫 누름 때 소리를 미리 켜 두어 첫 카운트다운부터 소리가 나게
  useEffect(() => { window.addEventListener('pointerdown', unlock, { once: true }); }, []);
  useEffect(() => {
    const g = createGame(canvasRef.current, { onChange: setV });
    gameRef.current = g;
    return () => { g.destroy(); gameRef.current = null; };
  }, []);
  // 꾸미기 창이 떠 있는 동안 그 캐릭터를 출발선에서 강조. 인원이 줄어 그 사람이 없어지면 닫음
  const dressOpen = !!v && setup && dressing >= 0 && dressing < v.n;
  useEffect(() => { game()?.setHover(dressOpen ? dressing : -1); }, [dressOpen, dressing]);

  // 꾸미기 완료: 바꾼 사람만 출발선에서 "새롭게 태어났다", 모두 바꿨으면 다 같이 점프하며 한마디
  const onDressClose = (changed, done) => {
    setDressing(-1);
    // 인원이 많아 캔버스가 화면 밖에 있으면 캔버스로 내려가 출발선 반응이 보이게
    setTimeout(() => {
      const r = canvasRef.current?.getBoundingClientRect();
      if (r && (r.top < 0 || r.bottom > window.innerHeight)) canvasRef.current.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }, 60);
    if (!done || !changed.size) return;
    const all = changed.size >= v.n;
    for (const k of changed) if (k < v.n) game().react(k, all ? 'rebornAll' : 'reborn', true);
  };

  // 시작 버튼: 효과음 잠금을 풀고 꾸미기 창을 닫은 뒤 경기 시작
  const onStart = () => {
    unlock();
    setDressing(-1);
    game().setHover(-1);
    game().start();
    // 화면이 낮으면(휴대폰 가로 등) 캔버스가 다 보이도록 스크롤
    // 시작하면 설정 화면이 사라져 배치가 바뀌므로 다음 화면에서 잼
    setTimeout(() => {
      const r = canvasRef.current?.getBoundingClientRect();
      if (r && (r.top < 0 || r.bottom > window.innerHeight)) canvasRef.current.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }, 60);
  };
  // 중단 버튼: 경기를 멈추고 확인 창을 띄움
  const openStop = () => { game().setPaused(true); setStopping(true); };
  // 확인 창에서 취소하면 경기를 이어서 함
  const cancelStop = () => { game().setPaused(false); setStopping(false); };
  // 준비 화면으로 돌아가며 맨 위로 스크롤
  const toSetup = () => {
    setStopping(false);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };
  // 참가자 수정으로 돌아가기: 경기 기록을 지우고 준비 화면으로
  const stopBack = () => { game().stop(); toSetup(); };
  // 시상식 뒤 새로 하기: 같은 참가자로 준비 화면에
  const newRound = () => { game().reset(); toSetup(); };
  // 완전 초기화: 인원·이름·설정까지 처음 상태로 되돌리고 준비 화면으로
  const stopReset = () => { game().resetAll(); toSetup(); };

  // 화면 구조: 머리글 → 준비 화면 또는 경기 조작 → 캔버스 → 결과 → 떠 있는 창들 → 저작권
  return (
    <div className="wrap">
      {/* 제목·가이드 버튼, 안내 문구, 효과음·다크 모드 버튼 */}
      <header className="top">
        <h1>{TITLE} <button type="button" className="guide-btn" aria-label="가이드 보기" title="가이드" onClick={() => setGuide(true)}>?</button></h1>
        <p className="tagline">참가자를 정하고 출발! 1등과 꼴등은 누가 될까요?</p>
        <div className="top-tools"><SoundBtn on={snd} setOn={setSnd} /><ThemeBtn /></div>
      </header>
      {/* 준비 화면: 소리 주의 안내, 인원·경기 설정, 참가자 이름 */}
      {v && setup && (
        <>
          {snd && <p className="sound-note" role="note">🔊 효과음이 켜져 있어요. 출발·시상식 때 소리가 나니 주변에 주의해 주세요. (오른쪽 위에서 끌 수 있어요)</p>}
          <div className="setup">
            <CountPanel v={v} game={game} />
            <RulesPanel v={v} game={game} />
          </div>
          <NamesPanel v={v} game={game} onDress={setDressing} />
          {/* 출전: 이름 영역과 캔버스 사이 가운데 */}
          <div className="go-row"><button type="button" className="go" onClick={onStart}>▶ 그냥 출전</button></div>
        </>
      )}
      {/* 경기 중·후: 조작 막대 */}
      {v && !setup && <RaceBar v={v} game={game} onStop={openStop} onNew={newRound} />}
      {/* 캔버스 영역: 준비 때는 시작 버튼을 겹쳐 보여 줌 */}
      <div className={'stage' + (v && v.locked ? ' racing' : '') + (v && v.manual ? ' grabbing' : '')}>
        <canvas ref={canvasRef} id="cv" width="960" height="420" aria-label="레이스 화면" onClick={() => { if (ov) setPanel(false); else if (pod && spotDone) setPanel((p) => !p); }} />
        {v && setup && <button type="button" className="stage-start" onClick={onStart}>▶ 시작</button>}
        {/* 결과 표: 시상식에선 캔버스 위에 겹침(넓은 화면 오른쪽, 휴대폰은 조명이 끝난 뒤 가운데. 휴대폰은 표를 누르면 접힘).
            줄을 가리키면 시상식에서 그 사람에게 외곽선, 누르면 3초 강조. 리플레이 중엔 캔버스 아래 */}
        {v && v.result && (!pod || panel && (wide || spotDone)) && <Result r={v.result} ov={pod ? (wide ? 'side' : 'mid') : ''}
          onClose={pod && !wide ? () => setPanel(false) : undefined}
          onHover={ov ? (k) => game().podiumHover(k) : undefined}
          onPick={(k) => { game().podiumFocus(k); if (!ov) canvasRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' }); }} />}
        {pod && !panel && (wide || spotDone) && <button type="button" className="res-open" onClick={() => setPanel(true)}>🏆 순위</button>}
      </div>
      {/* 떠 있는 창들: 가이드, 꾸미기, 경기 중단 확인 */}
      {guide && <Guide onClose={() => setGuide(false)} />}
      {dressOpen && <DressModal v={v} game={game} i={dressing} setI={setDressing} onClose={onDressClose} />}
      {stopping && <StopDialog onBack={stopBack} onReset={stopReset} onCancel={cancelStop} />}
      {/* 저작권 표기 */}
      <footer className="credit">
        © 2026 Hyunbae Jeon · <a href="https://github.com/Hyunbae89/miniRaceGame" target="_blank" rel="noreferrer">github.com/Hyunbae89/miniRaceGame</a>
      </footer>
    </div>
  );
}
