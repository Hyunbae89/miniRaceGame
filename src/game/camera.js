import { OFF, TRACK } from "./constants.js";
import { push } from "./engine.js";
import { G } from "./state.js";
// 카메라·헬기가 따라가는 캐릭터: 아직 도착하지 않은 선두. 모두 도착했으면 마지막 도착자.
// 단, 1등이 들어와 한마디 하는 동안(말풍선 3.5초)은 1등을 비춤
export function focusR() {
  const tn = G.state === 'replay' ? G.rp : G.rt,
    w = G.winLine && G.racers.find((r) => r.fin && r.rank === 1);
  if (w && tn - w.time < 3.5) return w;
  let f = null;
  for (const r of G.racers) if (!r.fin && (!f || r.x > f.x)) f = r;
  return f || G.fin[G.fin.length - 1] || null;
}
// 매 프레임 카메라를 목표 위치 쪽으로 조금씩 옮김(수동 조작 중이면 드래그 목표로)
export function updateCam(dt) {
  // 드래그로 조작 중이면 자동 추적 대신 드래그 목표로 옮김
  if (G.manual) {
    G.camX += (G.mt - G.camX) * Math.min(1, dt * 10);
    return;
  }
  // 따라갈 캐릭터의 x좌표(트랙 끝을 넘지 않게 자름)
  const f = focusR(),
    lead = f ? Math.min(f.x, TRACK) : 0;
  // 선두가 화면의 58% 지점에 오도록 목표 위치 계산, 트랙 양끝을 넘지 않게 자름
  const t = Math.max(0, Math.min(lead - G.W * .58, TRACK - G.W * .75));
  G.camX += (t - G.camX) * Math.min(1, dt * 6);
}
// 지도(화면 위쪽 막대)를 누르거나 끌면 그 비율 위치로 이동
export function seek(e) {
  const b = G.cv.getBoundingClientRect(),
    x = (e.clientX - b.left) * G.W / b.width;
  const f = Math.max(0, Math.min(1, (x - 70) / (G.W - 130)));
  G.mt = Math.max(0, Math.min(TRACK - G.W * .75, f * TRACK - G.W / 2 + OFF));
  G.manual = true;
  push();
}
// 레이스 중 캔버스 직접 조작: 누르면 그 지점을 화면 가운데로, 누른 채 끌면 잡아끌듯 이동, 떼면 자동 카메라로 복귀
// 카메라가 갈 수 있는 가장 오른쪽 위치(트랙 끝 - 화면 75%)
const camMax = () => TRACK - G.W * .75;
// 화면 좌표(clientX)를 캔버스 내부 좌표로 바꿈
const toCanvasX = (e) => { const b = G.cv.getBoundingClientRect(); return (e.clientX - b.left) * G.W / b.width; };
export function camDown(e) {
  // 누르면 그 지점이 화면 가운데 오도록 목표를 잡고 드래그 시작
  const x = toCanvasX(e),
    wx = G.camX + x - OFF;
  G.mt = Math.max(0, Math.min(camMax(), wx + OFF - G.W / 2));
  G.grabX = x;
  G.manual = true;
  push();
}
// 끄는 동안 마우스가 움직인 만큼 목표 카메라를 반대로 옮김
export function camMove(e) {
  const x = toCanvasX(e);
  G.mt = Math.max(0, Math.min(camMax(), G.mt - (x - G.grabX)));
  G.grabX = x;
}
// 손을 떼면 수동 조작을 끝내고 자동 카메라로 돌아감
// 준비 화면에서는 떼도 끌어 놓은 자리로 가서 머묾(시작하면 start에서 자동 카메라로)
export function camUp() {
  if (!G.manual || G.state === 'idle') return;
  G.manual = false;
  push();
}
