import { COLORS } from '../constants.js';
import { G } from '../state.js';
import { lerp } from '../util.js';
import { led } from './robot.js';
import { PART_STEP, RIG_ANCHOR, RIG_ART } from './rig-assets/data.js';

const SCALE = 1 / 6;
const TAU = 2 * Math.PI;
const SIDES = ['far', 'near'];
const ACC = RIG_ART.acc;
const HATS = { cap: 'cap', beanie: 'beanie', goggle: 'goggle_hat' };
const SHOES = { sneaker: 'sneakers', boot: 'rain_boots', toe: 'toe_foot' };
const CANES = { wood: 'wood_cane', umbrella: 'umbrella_cane', gold: 'gold_cane' };
const ANTENNAS = { spring: 'spring_antenna', dish: 'dish_antenna' };
const REVERSE_PARTS = ['socket', 'thigh', 'shin', 'ankle_link', 'foot', 'toe', 'ankle_cap', 'knee_cap', 'hip_cap'];
let atlas, tankCanvas;
const tinted = new Map();

export function rigReady() {
  if (!atlas && typeof window !== 'undefined' && window.Image) {
    atlas = new window.Image();
    atlas.src = new URL('./rig-assets/parts.png', import.meta.url).href;
  }
  return !!(atlas?.complete && atlas.naturalWidth);
}

const clamp = (x, lo, hi) => Math.max(lo, Math.min(x, hi));
const add = (a, b) => [a[0] + b[0], a[1] + b[1]];
const sub = (a, b) => [a[0] - b[0], a[1] - b[1]];
const angle = (a, b) => Math.atan2(b[1] - a[1], b[0] - a[0]);
const distance = (a, b) => Math.hypot(b[0] - a[0], b[1] - a[1]);
const vector = (a, length) => [Math.cos(a) * length, Math.sin(a) * length];
const fraction = phase => phase - Math.floor(phase);

// 같은 원화 좌표계에서 관절을 옮긴다. 장신구는 승인 착용본의 축을 새 몸의 축과 맞춘다.
function frame(from, to = from, a = 0, scale = 1) {
  const x = Math.cos(a) * scale, y = Math.sin(a) * scale;
  return [x, y, to[0] - from[0] * x + from[1] * y, to[1] - from[0] * y - from[1] * x];
}

function at([a, b, dx, dy], [x, y]) {
  return [a * x - b * y + dx, b * x + a * y + dy];
}

function moved(parent, pivot, a = 0) {
  return frame(pivot, at(parent, pivot), Math.atan2(parent[1], parent[0]) + a);
}

function equipped(name, target, a, scale = 1) {
  return frame(ACC.equipment[name].attachment_xy, target, a, scale);
}

function tileFor(rect, color, brightness) {
  const [x, y, w, h] = rect;
  const rgb = Array.isArray(color) ? color : color && /^#[0-9a-f]{6}$/i.test(color) ?
    [1, 3, 5].map(i => parseInt(color.slice(i, i + 2), 16)) : [255, 255, 255];
  const key = `${x},${y}/${rgb}/${brightness}`;
  if (tinted.has(key)) return tinted.get(key);
  const tile = document.createElement('canvas');
  tile.width = w;
  tile.height = h;
  const c = tile.getContext('2d', { willReadFrequently: true });
  c.drawImage(atlas, x, y, w, h, 0, 0, w, h);
  const image = c.getImageData(0, 0, w, h);
  for (let i = 0; i < image.data.length; i += 4) {
    for (let k = 0; k < 3; k++) image.data[i + k] *= brightness * rgb[k] / 255;
  }
  c.putImageData(image, 0, 0);
  if (tinted.size >= 768) tinted.delete(tinted.keys().next().value);
  tinted.set(key, tile);
  return tile;
}

function layer(c, art, key, transform, color, dark = false) {
  const part = art.parts[key];
  if (!part) return;
  const [rect, , , tint] = part;
  const [x, y, w, h, left, top] = rect;
  const [a, b, dx, dy] = transform;
  c.save();
  c.transform(a, b, -b, a, dx, dy);
  if (tint || dark) {
    c.drawImage(tileFor(rect, tint && (color || art.swatches[tint]), dark ? .78 : 1),
      left, top, w * PART_STEP, h * PART_STEP);
  } else {
    c.drawImage(atlas, x, y, w, h, left, top, w * PART_STEP, h * PART_STEP);
  }
  c.restore();
}

function equipment(c, name, transform, color) {
  for (const key of ACC.equipment[name].layers) layer(c, ACC, key, transform, color);
}

// 허용 길이의 두 분절로 목표에 가장 가까운 위치를 구한다.
function joint(root, target, first, second, sign) {
  const d = clamp(distance(root, target), Math.abs(first - second) + .01, first + second - .01);
  const a = angle(root, target);
  const offset = Math.acos(clamp((first ** 2 + d ** 2 - second ** 2) / (2 * first * d), -1, 1));
  return [add(root, vector(a + sign * offset, first)), add(root, vector(a, d))];
}

function reverseJoint(hip, target, first, second) {
  const margin = 9;
  const behind = ([knee, ankle]) => knee[0] <= Math.min(hip[0], ankle[0]) - margin;
  const bend = joint(hip, target, first, second, 1);
  if (behind(bend)) return bend;
  // 발 높이를 우선하고, 양쪽 축보다 무릎이 뒤에 보이는 범위로 수평 보폭을 줄인다.
  const y = Math.min(target[1], hip[1] + Math.sqrt(first ** 2 - margin ** 2) +
    Math.sqrt(second ** 2 - margin ** 2) - .02);
  let lower = 0, upper = 1, result = joint(hip, [hip[0], y], first, second, 1);
  for (let i = 0; i < 8; i++) {
    const mid = (lower + upper) / 2;
    const candidate = joint(hip, [lerp(hip[0], target[0], mid), y], first, second, 1);
    if (behind(candidate)) {
      lower = mid;
      result = candidate;
    } else upper = mid;
  }
  return result;
}

function segment(art, name, start, end) {
  const [, a, b] = art.parts[name];
  return frame(art.joints[a], start, angle(start, end) - angle(art.joints[a], art.joints[b]));
}

function footSole(art, keys, pivot, pitch, rotation, sx, sy, size) {
  const c = Math.cos(rotation) * sy, s = Math.sin(rotation) * sx;
  const cos = Math.cos(pitch) * size, sin = Math.sin(pitch) * size;
  let bottom = -Infinity;
  for (const key of keys) {
    for (const [x, y] of art.parts[key][4]) {
      const dx = x - pivot[0], dy = y - pivot[1];
      bottom = Math.max(bottom, dx * (s * cos + c * sin) + dy * (c * cos - s * sin));
    }
  }
  return bottom;
}

function footArt(art, side, shoe, reverse, size) {
  const ankle = art.joints[`${side}_ankle`];
  if (reverse) {
    const prefix = `reverse_leg_${side}_`;
    return { art: ACC, keys: ['ankle_link', 'foot', 'toe'].map(k => prefix + k),
      pivot: ACC.joints[prefix + 'ankle'], size: 1 };
  }
  if (shoe) {
    const key = `${shoe}_${side}`;
    return { art: ACC, keys: [key], pivot: ACC.joints[`${key}_ankle`], size };
  }
  return { art, keys: [`${side}_foot`], pivot: ankle, size: 1 };
}

function legPose(art, side, state, params) {
  const { body, rest, reverse, shoe, size, P, run, smoothRun, ph0, phi, gp, runFootX } = state;
  const j = art.joints;
  const index = SIDES.indexOf(side), lg = P.legs[index];
  const prefix = `reverse_leg_${side}_`;
  const a = reverse ? ACC.joints[prefix + 'hip'] : j[`${side}_hip`];
  const b = reverse ? ACC.joints[prefix + 'knee'] : j[`${side}_knee`];
  const d = reverse ? ACC.joints[prefix + 'ankle'] : j[`${side}_ankle`];
  const first = distance(a, b), second = distance(b, d);
  const hip = reverse ? add(at(body, j[`${side}_hip`]), sub(a, ACC.joints[prefix + 'mount'])) : at(body, a);
  const foot = footArt(art, side, shoe, reverse, size);
  let pitch = rest ? 0 : (lg.fa || 0) - P.rot;
  let knee, ankle;
  if (rest) {
    knee = add(hip, sub(b, a));
    ankle = add(hip, sub(d, a));
  } else if (smoothRun) {
    const step = fraction(ph0 / TAU + index / 2), contact = step < run.stance;
    const footStep = state.robot && !reverse ? fraction(phi / TAU + index / 2) : step;
    const onFloor = footStep < run.stance;
    const u = onFloor ? footStep / run.stance : (footStep - run.stance) / (1 - run.stance);
    const swing = contact ? 0 : Math.sin(Math.PI * (step - run.stance) / (1 - run.stance));
    const reach = Math.min(run.reach / SCALE * gp.stride, (first + second) * (reverse ? .32 : .56));
    let x = runFootX(reach, onFloor, u, u * u * (3 - 2 * u));
    if (params.blending !== null) {
      const prior = first * Math.sin(lg.t) + second * Math.sin(lg.t - lg.k);
      x = lerp(prior, x, params.blending);
    }
    if (reverse) pitch = contact ? -.16 * (1 - u) ** 2 + .28 * u ** 5 :
      lerp(.28, -.16, u * u * (3 - 2 * u)) - .13 * swing;
    const bottom = footSole(foot.art, foot.keys, foot.pivot, pitch, P.rot, P.sx, P.sy, foot.size);
    const tx = hip[0] + d[0] - a[0] + x;
    const height = RIG_ANCHOR[1] - (swing * run.swing / SCALE + bottom +
      (tx - RIG_ANCHOR[0]) * Math.sin(P.rot) * P.sx) / (Math.cos(P.rot) * P.sy);
    [knee, ankle] = reverse ? reverseJoint(hip, [tx, height], first, second) : joint(hip, [tx, height], first, second, -1);
  } else if (reverse) {
    const x = (d[0] - a[0]) + clamp(Math.sin(lg.t) * 18, -18, 18);
    const y = (d[1] - a[1]) - clamp(lg.k * 14, 0, 23);
    [knee, ankle] = reverseJoint(hip, add(hip, [x, y]), first, second);
  } else {
    knee = add(hip, vector(Math.PI / 2 - lg.t, first));
    ankle = add(knee, vector(Math.PI / 2 - lg.t + lg.k, second));
  }
  return { hip, knee, ankle, pitch, foot, prefix };
}

function stickPose(rig, state, grip, shoulder, armLength, o, s, now) {
  const { P, rest, smoothRun, ph0, kind, run } = state;
  const j = rig.joints, isWaving = kind === 'win', name = CANES[state.cane] || 'wood_cane';
  const ref = ACC.joints, root = ref[`${name}_grip`], end = ref[`${name}_tip`];
  const length = distance(j.near_grip, j.cane_tip), artLength = distance(root, end);
  const baseAngle = angle(root, end);
  if (rest) {
    return { name, grip, native: name === 'wood_cane', frame: frame(root, grip,
      angle(j.near_grip, j.cane_tip) - baseAngle, length / artLength) };
  }
  if (!smoothRun || kind !== 'run') {
    const pitch = isWaving ? -2.72 + .18 * Math.sin(now * 7.5) : kind === 'jump' ? -.38 : -.16;
    return { name, grip, frame: frame(root, grip, pitch, length / artLength) };
  }
  // 먼 쪽(왼발) 착지에서 세계 좌표에 스틱을 짚고, 몸이 지나면 들어서 회수한다.
  const rate = o.wx && ph0 / o.wx, unit = SCALE * s * P.sx;
  const step = fraction(ph0 / TAU), stance = rate > 0 ? Math.min(run.stance * .62, 12 * rate / TAU) : run.stance * .62;
  const planted = step < stance, motion = (step - stance) / (1 - stance);
  const front = j.cane_tip[0] + 18, direction = o.flip ? -1 : 1;
  const back = front - direction * (rate > 0 ? TAU * stance / (rate * unit) : 60);
  const x = planted ? lerp(front, back, step / stance) : lerp(back, front, motion * motion * (3 - 2 * motion));
  const y = RIG_ANCHOR[1] - (planted ? 0 : 15 * Math.sin(Math.PI * motion)) / P.sy;
  const tip = [x, y];
  const d = distance(tip, shoulder), center = angle(tip, shoulder);
  const arc = Math.acos(clamp((d ** 2 + length ** 2 - armLength ** 2) / (2 * d * length), -1, 1));
  const directionToGrip = clamp(angle(tip, grip), center - arc, center + arc);
  const hand = add(tip, vector(directionToGrip, length));
  return { name, grip: hand, tip, artLength, baseAngle };
}

function armPose(art, side, state, o, scale, now) {
  const { body, lean, P, rest, smoothRun, robot } = state;
  const j = art.joints;
  const s = j[`${side}_shoulder`], e = j[`${side}_elbow`], w = j[`${side}_wrist`], g = j[`${side}_grip`];
  const shoulder = at(body, s), first = distance(s, e), second = distance(e, w);
  const arm = P.arms[SIDES.indexOf(side)];
  const upper = rest ? angle(s, e) + lean : Math.PI / 2 - arm.u + lean;
  let lower = rest ? angle(e, w) + lean : Math.PI / 2 - arm.u - arm.f + lean;
  if (smoothRun && !robot && state.age !== 'e' && state.kind === 'run') lower = upper - lerp(1.45, 1.64, (arm.f - .6) / .65);
  let elbow = add(shoulder, vector(upper, first)), wrist = add(elbow, vector(lower, second));
  let hand = frame(w, wrist, lower - angle(e, w)), stick;
  if (side === 'near' && state.cane) {
    const grip = at(hand, g), adjust = sub(grip, wrist);
    stick = stickPose(art, state, grip, add(shoulder, adjust), first + second - .01, o, scale, now);
    if (stick.tip) {
      // 스틱을 쥐는 손의 방향을 먼저 정하고 어깨에서 손목까지 두 마디를 푼다.
      [elbow, wrist] = joint(shoulder, sub(stick.grip, adjust), first, second, 1);
      hand = frame(w, wrist, lower - angle(e, w));
      const actualGrip = at(hand, g);
      stick.frame = frame(ACC.joints[`${stick.name}_grip`], actualGrip,
        angle(actualGrip, stick.tip) - stick.baseAngle, distance(actualGrip, stick.tip) / stick.artLength);
    }
  }
  return { shoulder, elbow, wrist, hand, stick };
}

function drawLeg(c, art, side, leg, state, frames) {
  const { hip, knee, ankle, pitch, foot, prefix } = leg;
  const dark = side === 'far';
  if (state.reverse) {
    const ankleFrame = frame(foot.pivot, ankle, pitch);
    for (const part of REVERSE_PARTS) {
      const key = prefix + part;
      let f = ankleFrame;
      if (part === 'thigh') f = segment(ACC, key, hip, knee);
      if (part === 'shin') f = segment(ACC, key, knee, ankle);
      if (part === 'socket' || part === 'hip_cap') f = frame(ACC.joints[prefix + 'hip'], hip);
      if (part === 'knee_cap') f = frame(ACC.joints[prefix + 'knee'], knee);
      layer(c, ACC, key, f, null, dark);
    }
    return;
  }
  const key = `${side}_foot`, f = frame(foot.pivot, ankle, pitch, foot.size);
  layer(c, art, `${side}_thigh`, frames[`${side}_thigh`], null, dark);
  layer(c, art, `${side}_shin${state.shoe ? '_shoe' : ''}`, frames[`${side}_shin`], null, dark);
  layer(c, art, `${side}_knee_cap`, frame(art.joints[`${side}_knee`], knee), null, dark);
  if (state.shoe) {
    layer(c, ACC, `${state.shoe}_${side}`, f, state.shoeColor, dark);
    layer(c, ACC, `${state.shoe}_${side}_trim`, f, null, dark);
  } else layer(c, art, key, f, null, dark);
}

function drawTank(c, transform, phase) {
  const mask = 'core_tank_interior_mask';
  const [, , w, h, x, y] = ACC.parts[mask][0];
  if (!tankCanvas) {
    tankCanvas = document.createElement('canvas');
    tankCanvas.width = w;
    tankCanvas.height = h;
  }
  const scratch = tankCanvas.getContext('2d');
  scratch.clearRect(0, 0, w, h);
  scratch.save();
  scratch.imageSmoothingEnabled = false;
  scratch.scale(1 / PART_STEP, 1 / PART_STEP);
  scratch.translate(-x, -y);
  const surface = ACC.joints.core_tank_surface, sway = Math.sin(phase - .65);
  layer(scratch, ACC, 'core_tank_energy', frame(surface, add(surface, [0, sway * 2]), sway * .085));
  layer(scratch, ACC, 'core_tank_bubbles', frame(surface, add(surface, [sway, sway * 3])));
  scratch.globalCompositeOperation = 'destination-in';
  layer(scratch, ACC, mask, frame(surface));
  scratch.restore();
  layer(c, ACC, 'core_tank_mount', transform);
  layer(c, ACC, 'core_tank_glass', transform);
  const [a, b, dx, dy] = transform;
  c.save();
  c.transform(a, b, -b, a, dx, dy);
  c.drawImage(tankCanvas, x, y, w * PART_STEP, h * PART_STEP);
  c.restore();
  layer(c, ACC, 'core_tank_reflection', transform);
  layer(c, ACC, 'core_tank_housing', transform);
  c.save();
  c.globalAlpha *= .78 + .22 * Math.sin(phase * 2);
  layer(c, ACC, 'core_tank_light', transform);
  c.restore();
}

function drawHumanFace(c, art, expression, now) {
  const [eye, other, mouth] = art.face;
  c.fillStyle = '#252121';
  for (const point of [eye, other]) {
    if (!point) continue;
    const [x, y] = point;
    if (expression === 'x') {
      c.fillRect(x - 3.5, y - 3.5, 3, 3);
      c.fillRect(x + 1, y - 3.5, 3, 3);
      c.fillRect(x - 1.5, y - 1.5, 3, 3);
      c.fillRect(x - 3.5, y + 1, 3, 3);
      c.fillRect(x + 1, y + 1, 3, 3);
    } else if (expression === 'blink' || expression === 'cry') {
      c.fillRect(x - 4, y, 8, 2.5);
    } else if (expression === 'happy') {
      c.fillRect(x - 4, y, 2.5, 3);
      c.fillRect(x - 1.5, y - 2.5, 3, 2.5);
      c.fillRect(x + 1.5, y, 2.5, 3);
    } else c.fillRect(x - 3, y - 3, 6, expression === 'focus' ? 3 : 6);
  }
  const [x, y] = mouth;
  c.fillRect(x - 5, y - 2, 10, expression === 'x' || expression === 'happy' ? 7 : 3);
  if (expression === 'cry') {
    const drop = (now * 5 % 1) * 17;
    c.fillStyle = '#72c9fa';
    c.fillRect(eye[0] - 3, eye[1] + 5 + drop, 4, 6);
  }
}

function drawHead(c, art, head, r, o, f, hair, now, phase) {
  const robot = r.age === 'r';
  const [a, b, dx, dy] = head;
  const expr = !robot && (f !== 'n' ? f : (now + r.i * .17) % 3.7 < .09 ? 'blink' : 'n');
  if (robot) {
    const cap = ANTENNAS[r.ant];
    if (cap) {
      const base = equipped(cap, at(head, art.joints.antenna_root), Math.atan2(b, a));
      const sway = Math.sin(phase - .45) * (o.run ? .16 : .045);
      if (cap === 'spring_antenna') {
        const root = ACC.joints.spring_antenna_root, tip = ACC.joints.spring_antenna_ball_joint;
        const spring = moved(base, root, sway);
        const ball = frame(tip, at(spring, tip), Math.atan2(spring[1], spring[0]) + sway * .4);
        layer(c, ACC, 'spring_antenna_spring', spring);
        layer(c, ACC, 'spring_antenna_base', base);
        layer(c, ACC, 'spring_antenna_ball', ball, r.antC);
        layer(c, ACC, 'spring_antenna_ball_trim', ball);
      } else {
        const dish = moved(base, ACC.joints.dish_antenna_hinge, sway * .65);
        layer(c, ACC, 'dish_antenna_mount', base);
        layer(c, ACC, 'dish_antenna_dish', dish);
        layer(c, ACC, 'dish_antenna_light', dish, r.antC);
      }
    } else {
      layer(c, art, 'antenna_stem', head);
      layer(c, art, 'antenna_light', head);
    }
  }
  layer(c, art, expr && expr !== 'n' ? 'head_plain' : 'head', head);
  layer(c, art, 'hair', head, hair);
  layer(c, art, 'hair_clip', head);
  if (robot || expr !== 'n') {
    c.save();
    c.transform(a, b, -b, a, dx, dy);
    if (robot) {
      c.translate(163, 269);
      c.scale(3.25, 3.62);
      led(f, now, o, r.eye);
    } else drawHumanFace(c, art, expr, now);
    c.restore();
  }
  const hat = !robot && HATS[r.hat];
  if (hat) {
    const base = equipped(hat, at(head, art.joints.crown), Math.atan2(b, a), r.age === 'c' ? .86 : 1);
    if (hat === 'beanie') {
      const hinge = ACC.joints.beanie_bobble_hinge;
      const bobble = frame(hinge, at(base, hinge), Math.atan2(b, a) + Math.sin(phase - .7) * (o.run ? .22 : .055),
        Math.hypot(base[0], base[1]));
      layer(c, ACC, 'beanie_bobble', bobble);
      layer(c, ACC, 'beanie_fabric', base, r.hatC);
      layer(c, ACC, 'beanie_fabric_trim', base);
    } else equipment(c, hat, base, r.hatC);
  }
}

export function drawRig(P, r, o, params) {
  const { kind, grounded, ph0, phi, gp, run, runFootX, now, f, hair, scale } = params;
  const smoothRun = params.smoothRun && Math.abs(P.rot) < .25;
  const c = G.ctx, robot = r.age === 'r', reverse = robot && r.foot === 'rev';
  const age = r.age === 'e' ? 'elder' : r.age === 'c' ? 'child' : 'adult';
  const art = RIG_ART[robot ? 'robot' : `${age}_${r.gender === 'f' ? 'f' : 'm'}`], j = art.joints;
  const rest = kind === 'stand' && params.blending === null && !o.swagger && !o.chg && !o.spr && !o.ev && !o.rx?.mv;
  const lean = rest ? 0 : P.lean * (reverse ? .12 : r.age === 'e' ? .28 : robot ? .35 : .55);
  const shoe = SHOES[robot ? r.foot : r.shoe];
  const baseY = reverse ? ACC.equipment.reverse_leg.body_offset[1] : 0;
  const body = frame(j.pelvis, add(j.pelvis, [0, baseY - (rest || grounded && !smoothRun ? 0 : P.lift / SCALE)]), lean);
  const state = { P, kind, body, lean, rest, reverse, robot, age: r.age, shoe, shoeColor: r.shoeC,
    size: r.age === 'c' ? .83 : 1, cane: params.cane, run, smoothRun, ph0, phi, gp, runFootX };
  const legs = SIDES.map(side => legPose(art, side, state, params));
  const arms = SIDES.map(side => armPose(art, side, state, o, scale, now));
  const phase = o.run ? ph0 : now * 4;
  const neck = at(body, j.head_pivot);
  neck[1] += (P.headDrop || 0) / SCALE;
  const spin = robot && (o.cheer || o.win || o.swagger) ? now * 6 % TAU : 0;
  let head = frame(j.head_pivot, neck, lean + P.head);
  if (spin) {
    // 로봇 환호 회전은 목이 아니라 머리 그림의 중심을 축으로 돈다
    const [, , w, h, left, top] = art.parts.head[0];
    const mid = [left + w * PART_STEP / 2, top + h * PART_STEP / 2];
    head = frame(mid, at(head, mid), lean + P.head + spin);
  }
  const frames = {};
  for (const [i, side] of SIDES.entries()) {
    const { hip, knee, ankle } = legs[i], { shoulder, elbow, wrist, hand } = arms[i];
    frames[`${side}_thigh`] = segment(art, `${side}_thigh`, hip, knee);
    frames[`${side}_shin`] = segment(art, `${side}_shin`, knee, ankle);
    frames[`${side}_upper_arm`] = segment(art, `${side}_upper_arm`, shoulder, elbow);
    frames[`${side}_sleeve`] = frames[`${side}_upper_arm`];
    frames[`${side}_forearm`] = segment(art, `${side}_forearm`, elbow, wrist);
    frames[`${side}_hand`] = hand;
    frames[`${side}_shoulder_cap`] = frame(j[`${side}_shoulder`], shoulder, lean);
    frames[`${side}_elbow_cap`] = frame(j[`${side}_elbow`], elbow, lean);
  }
  let groundShift = 0;
  if (!smoothRun && (grounded || rest)) {
    const lowest = Math.max(...legs.map(({ ankle, pitch, foot }) =>
      Math.sin(P.rot) * (ankle[0] - RIG_ANCHOR[0]) * P.sx + Math.cos(P.rot) * (ankle[1] - RIG_ANCHOR[1]) * P.sy +
        footSole(foot.art, foot.keys, foot.pivot, pitch, P.rot, P.sx, P.sy, foot.size)));
    const hop = kind === 'win' ? 8 * Math.max(0, Math.sin(now * 6.5)) : 0;
    groundShift = -lowest - hop;
  }
  c.save();
  c.imageSmoothingEnabled = false;
  c.translate(0, groundShift * SCALE);
  c.rotate(P.rot);
  c.scale(P.sx * SCALE, P.sy * SCALE);
  c.translate(-RIG_ANCHOR[0], -RIG_ANCHOR[1]);
  const spine = at(body, j.spine), small = r.age === 'c' ? .82 : 1;
  const bag = r.bag && !robot && equipped('backpack', spine, lean, small);
  if (bag) {
    layer(c, ACC, 'backpack_bag', bag);
    layer(c, ACC, 'backpack_bag_color', bag, r.bag);
  }
  if (robot && r.back === 'tank') drawTank(c, equipped('core_tank', spine, lean), phase);
  if (robot && r.back === 'jet') {
    const jet = equipped('jetpack', spine, lean);
    if (o.run || o.boost > 0) {
      const outlet = ACC.joints.jetpack_outlet;
      c.save();
      c.globalAlpha *= .72 + .26 * Math.sin(now * 42);
      layer(c, ACC, 'jetpack_flame', frame(outlet, at(jet, outlet), lean + .06 * Math.sin(now * 38),
        .84 + .16 * Math.sin(now * 47)));
      c.restore();
    }
    equipment(c, 'jetpack', jet);
  }
  if (robot && r.back !== 'jet' && o.boost > 0) {
    const outlet = ACC.joints.jetpack_outlet;
    const attach = at(body, [121, 227]);
    layer(c, ACC, 'jetpack_flame', frame(outlet, attach, lean + .9, .84 + .16 * Math.sin(now * 47)));
  }
  const scarf = r.scarf && !robot && equipped('scarf', at(body, j.neck_base), lean, small);
  if (scarf) {
    const knot = ACC.joints.scarf_knot, tail = frame(knot, at(scarf, knot),
      lean + Math.sin(phase - .9) * (o.run ? .18 : .055), small);
    layer(c, ACC, 'scarf_tail', tail);
    layer(c, ACC, 'scarf_tail_color', tail, r.scarf);
  }
  const stick = arms[1].stick;
  for (const key of art.order) {
    if (key === 'far_thigh' || key === 'near_thigh') {
      const i = key === 'far_thigh' ? 0 : 1;
      drawLeg(c, art, SIDES[i], legs[i], state, frames);
    } else if (key === 'head') drawHead(c, art, head, r, o, f, hair, now, phase);
    else if (key === 'wood_cane') {
      if (stick?.native) layer(c, art, key, body);
      else if (stick) equipment(c, stick.name, stick.frame, r.caneC);
    } else if (key === 'near_fingers') {
      layer(c, art, key, arms[1].hand);
    } else if (!/(_shin|_foot|_knee_cap|^hair|^antenna_)/.test(key)) {
      layer(c, art, key, frames[key] || body, art.parts[key][3] === 'cloth' ? r.color : null, key.startsWith('far_'));
    }
    if (key === 'torso') {
      if (robot) {
        layer(c, art, 'torso_panel', body, r.color);
        const heat = clamp((o.heat || 0) / 100, 0, 1);
        if (o.ovh > 0 || heat > .25) {
          const [x, y] = at(body, [163, 196]);
          c.fillStyle = `rgba(255, ${Math.round(180 * (1 - heat))}, 45, ${o.ovh > 0 ? .6 + .25 * Math.sin(now * 14) : .7})`;
          c.fillRect(x - 4, y - 5, 8, 10);
        }
        if (r.neck) equipment(c, 'warning_band', equipped('warning_band', spine, lean), r.neckC);
      }
      if (bag) {
        layer(c, ACC, 'backpack_strap', bag);
        layer(c, ACC, 'backpack_strap_color', bag, r.bag);
      }
    }
    if (scarf && key === 'near_sleeve') {
      for (const key of ['scarf_collar', 'scarf_knot']) {
        layer(c, ACC, key, scarf);
        layer(c, ACC, `${key}_color`, scarf, r.scarf);
      }
    }
  }
  if (robot && o.cheer) {
    const [x, y] = at(body, [152, 206]);
    c.save();
    const alpha = c.globalAlpha;
    for (let i = 0; i < 8; i++) {
      const u = (now * 1.4 + i % 2 * .5) % 1;
      const [dx, dy] = vector(i * Math.PI / 4 + i % 2 * .4, 18 + u * 108);
      c.globalAlpha = alpha * (1 - u);
      c.fillStyle = COLORS[i];
      c.fillRect(x + dx - 4, y + dy - 4, 8, 8);
    }
    c.restore();
  }
  c.restore();
  const rot = frame([0, 0], [0, 0], P.rot);
  return legs.map(({ ankle }) => {
    const [x, y] = at(rot, [(ankle[0] - RIG_ANCHOR[0]) * P.sx * SCALE,
      (ankle[1] - RIG_ANCHOR[1]) * P.sy * SCALE]);
    return [x, y + groundShift * SCALE];
  });
}
