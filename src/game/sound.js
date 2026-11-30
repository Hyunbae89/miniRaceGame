// 효과음: 카운트다운 나무 톡·출발 딱·스프링·시상식 박수·아이템 획득 팝·허들 넘어짐 나무 쿵(public/sounds, 모두 CC0).
// 브라우저는 사용자가 누른 뒤에만 소리를 낼 수 있어 첫 누름(App)과 시작 버튼에서 unlock()으로 켬. 소리는 난수를 쓰지 않아 경기 결과와 무관
// (자동 점검처럼 AudioContext가 없는 곳에서는 아무것도 하지 않음)
const FILES = { tick: 'sounds/tick.wav', go: 'sounds/go.wav', boing: 'sounds/boing.wav', clap: 'sounds/clap.wav', pop: 'sounds/pop.wav', thud: 'sounds/thud.wav' };
const VOL = { tick: .5, go: .6, boing: .5, clap: .6, pop: .45, thud: .5 };
// 같은 소리가 한꺼번에 겹치면(여럿이 동시에 상자를 먹거나 넘어짐) 0.08초 안에는 한 번만
const last = {};
const buf = {};
let ac = null,
  on = true;
try { on = localStorage.getItem('mrg-sound') !== 'off'; } catch { /* 저장소를 못 쓰면 켬 */ }
// 효과음이 켜져 있는지 돌려줌
export const soundOn = () => on;
// 효과음 on/off를 바꾸고 다음 방문을 위해 localStorage에 기억함
export function setSound(v) {
  on = v;
  try { localStorage.setItem('mrg-sound', v ? 'on' : 'off'); } catch { /* 기억만 못 함 */ }
}
// 사용자 클릭 뒤 AudioContext를 만들고 효과음 파일을 미리 받아 둠
export function unlock() {
  if (typeof AudioContext === 'undefined') return;
  if (!ac) {
    ac = new AudioContext();
    // 세 파일을 받아 디코딩해 buf에 넣음(실패하면 그 소리만 없음)
    for (const [k, f] of Object.entries(FILES)) fetch(f).then((r) => r.arrayBuffer()).then((a) => ac.decodeAudioData(a)).then((b) => { buf[k] = b; }).catch(() => {});
  }
  // 브라우저가 일시 정지 상태면 다시 재생 가능하게 켬
  if (ac.state === 'suspended') ac.resume();
}
// 효과음 k를 한 번 재생(볼륨은 VOL 표). 꺼졌거나 아직 준비 안 됐으면 무시
export function sfx(k) {
  if (!on || !ac || !buf[k]) return;
  if (ac.currentTime - (last[k] ?? -1) < .08) return;
  last[k] = ac.currentTime;
  // 소리마다 소스 노드와 볼륨 노드를 새로 만들어 씀
  const s = ac.createBufferSource(),
    g = ac.createGain();
  g.gain.value = VOL[k];
  s.buffer = buf[k];
  // 소스 → 볼륨 → 출력 순으로 연결해 재생
  s.connect(g).connect(ac.destination);
  s.start();
}
