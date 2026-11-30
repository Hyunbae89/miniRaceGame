import { say } from "./race.js";
import { G } from "../state.js";
// 배터리는 달리는 동안 닳고, 가득 차면 부스터가 자동 발동(배터리 35 소모). 부스터는 열을 올리고 열이 100이면 과열(2초 반속).
// 배터리 0이면 급정지 후 2.2초 수동 충전. 배터리가 있는 동안은 랜덤 배율 대신 일정 속도(크루즈)를 유지.
// 크루즈 배율은 모드별로 시뮬레이션 평균 순위가 사람과 비슷해지도록 맞춘 값(아이템전은 충전 아이템이 있어 낮춤).
export function robotStep(r, dt, gap) {
  // 충전 중: 배터리를 초당 28씩 채우고 속도는 0
  if (r.chg > 0) {
    r.chg -= dt;
    r.bat = Math.min(100, r.bat + 28 * dt);
    r.mult = .5;
    if (r.chg <= 0) say(r, '충전 완료');
    return 0;
  }
  // 배터리가 0이면 급정지하고 2.2초 수동 충전을 시작
  if (r.bat <= 0) {
    r.bat = 0;
    r.chg = 2.2;
    r.speed *= .3;
    r.boost = 0;
    say(r, '배터리 방전!');
    return 0;
  }
  // 크루즈 목표 배율: 아이템전 1.06, 일반 1.16에 앞과의 거리 보정(최대 +.28, 거의 붙으면 -.08)
  let m = (G.mode === 'item' ? 1.06 : 1.16) + Math.min(gap / 450, 1) * .28 - (gap < 1 ? .08 : 0);
  // 부스터: 배터리 100이면 1.3초 자동 발동(35 소모). 발동 중에는 배율 1.75이고 열이 쌓임
  if (r.boost > 0) {
    r.boost -= dt;
    m = 1.75;
    r.heat += dt * 35;
  } else if (r.bat >= 100 && r.ovh <= 0) {
    r.boost = 1.3;
    r.bat -= 35;
    say(r, '부스터!');
  }
  // 과열 중에는 배율을 절반으로 줄이고, 아니면 열을 식히다가 100이 되면 2초 과열
  if (r.ovh > 0) {
    r.ovh -= dt;
    m *= .5;
  } else {
    if (r.boost <= 0) r.heat = Math.max(0, r.heat - dt * 14);
    if (r.heat >= 100) {
      r.ovh = 2;
      r.heat = 40;
      r.boost = 0;
      say(r, '과열!');
    }
  }
  // 달리는 동안 배터리가 초당 3.2씩 닳음(부스터 중에는 닳지 않음)
  if (r.boost <= 0) r.bat -= dt * 3.2;
  // 그림용 배율(질주 표현): 부스터 1.6, 과열 .6, 평소 1
  r.mult = r.boost > 0 ? 1.6 : r.ovh > 0 ? .6 : 1;
  return m;
}
