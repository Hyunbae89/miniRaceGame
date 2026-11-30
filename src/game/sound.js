// 효과음: 출발 호루라기·스프링·시상식 박수(public/sounds, 모두 CC0).
// 브라우저는 사용자가 누른 뒤에만 소리를 낼 수 있어 시작 버튼에서 unlock()으로 켬. 소리는 난수를 쓰지 않아 경기 결과와 무관
// (자동 점검처럼 AudioContext가 없는 곳에서는 아무것도 하지 않음)
const FILES = { whistle: 'sounds/whistle.wav', boing: 'sounds/boing.wav', clap: 'sounds/clap.wav' };
const VOL = { whistle: .55, boing: .5, clap: .6 };
const buf = {};
let ac = null,
  on = true;
try { on = localStorage.getItem('mrg-sound') !== 'off'; } catch { /* 저장소를 못 쓰면 켬 */ }
export const soundOn = () => on;
export function setSound(v) {
  on = v;
  try { localStorage.setItem('mrg-sound', v ? 'on' : 'off'); } catch { /* 기억만 못 함 */ }
}
export function unlock() {
  if (typeof AudioContext === 'undefined') return;
  if (!ac) {
    ac = new AudioContext();
    for (const [k, f] of Object.entries(FILES)) fetch(f).then((r) => r.arrayBuffer()).then((a) => ac.decodeAudioData(a)).then((b) => { buf[k] = b; }).catch(() => {});
  }
  if (ac.state === 'suspended') ac.resume();
}
export function sfx(k) {
  if (!on || !ac || !buf[k]) return;
  const s = ac.createBufferSource(),
    g = ac.createGain();
  g.gain.value = VOL[k];
  s.buffer = buf[k];
  s.connect(g).connect(ac.destination);
  s.start();
}
