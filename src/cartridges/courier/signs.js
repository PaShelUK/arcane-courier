import * as THREE from 'three';
import { NEON } from './palette.js';

const BLADES = ['HOTEL', 'NOODLE', 'CASINO', 'LIQUOR', 'TATTOO', 'EDEN', 'VICE', 'PAWN'];
const PANELS = ['LATE BAR', 'ALL NIGHT', 'OXYGEN', 'CLUB 9', 'NO REFUNDS', 'BODY MODS', 'SYNTH GIN', 'MEMBERS', 'DEBT? CALL', 'LUX',
  'martini', 'lips', 'dice', 'eye', 'heart', 'slice'];
const FONT = '"Tilt Neon", "Arial Narrow", sans-serif';

/** Simple one-line neon drawings, each about 100 units tall around the origin. */
const ICONS = {
  martini(g) { g.moveTo(-42, -40); g.lineTo(42, -40); g.lineTo(0, 6); g.closePath(); g.moveTo(0, 6); g.lineTo(0, 44); g.moveTo(-22, 44); g.lineTo(22, 44); g.moveTo(8, -18); g.lineTo(34, -56); },
  lips(g) { g.moveTo(-60, 0); g.quadraticCurveTo(-24, -44, 0, -22); g.quadraticCurveTo(24, -44, 60, 0); g.quadraticCurveTo(0, 62, -60, 0); g.quadraticCurveTo(0, 14, 60, 0); },
  dice(g) { g.roundRect(-58, -26, 52, 52, 8); g.roundRect(8, -34, 52, 52, 8); for (const [x, y] of [[-44, -12], [-20, 12], [22, -20], [46, 4], [34, -8]]) { g.moveTo(x + 4, y); g.arc(x, y, 4, 0, 7); } },
  eye(g) { g.moveTo(-62, 0); g.quadraticCurveTo(0, -60, 62, 0); g.quadraticCurveTo(0, 60, -62, 0); g.moveTo(20, 0); g.arc(0, 0, 20, 0, 7); g.moveTo(6, 0); g.arc(0, 0, 6, 0, 7); },
  heart(g) { g.moveTo(0, 42); g.bezierCurveTo(-76, -8, -36, -62, 0, -22); g.bezierCurveTo(36, -62, 76, -8, 0, 42); },
  slice(g) { g.moveTo(-44, -30); g.quadraticCurveTo(0, -56, 44, -30); g.lineTo(0, 50); g.closePath(); g.moveTo(-38, -18); g.quadraticCurveTo(0, -42, 38, -18); for (const [x, y] of [[-12, -10], [14, -6], [0, 18]]) { g.moveTo(x + 8, y); g.arc(x, y, 8, 0, 7); } },
};

/** Strokes the current drawing as a glowing tube: wide colour first, then a pale core. */
function tube(g, colour, width, stroke) {
  const core = `#${new THREE.Color(colour).lerp(new THREE.Color('#fff'), 0.45).getHexString()}`;
  g.lineJoin = g.lineCap = 'round';
  g.shadowColor = colour;
  for (const [w, style, blur] of [[width * 1.8, colour, width * 4], [width * 0.6, core, 0]]) {
    g.lineWidth = w; g.strokeStyle = style; g.shadowBlur = blur;
    stroke();
  }
  g.shadowBlur = 0;
}

function icon(g, name, x, y, scale, colour, width = 5) {
  g.save();
  g.translate(x, y); g.scale(scale, scale);
  g.beginPath(); ICONS[name](g);
  tube(g, colour, width, () => g.stroke());
  g.restore();
}

function words(g, text, x, y, size, colour, maxWidth) {
  g.font = `${size}px ${FONT}`;
  g.textAlign = 'center'; g.textBaseline = 'middle';
  tube(g, colour, size * 0.07, () => g.strokeText(text, x, y, maxWidth));
  g.fillStyle = `#${new THREE.Color(colour).lerp(new THREE.Color('#fff'), 0.55).getHexString()}`; g.fillText(text, x, y, maxWidth);
}

/** Canvas text needs its font, which may arrive after the first frame, so paint now and again once it has loaded. */
function painted(width, height, paint) {
  const c = Object.assign(document.createElement('canvas'), { width, height });
  const g = c.getContext('2d');
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  paint(g);
  document.fonts.load(`40px ${FONT}`).then(() => { g.clearRect(0, 0, width, height); paint(g); t.needsUpdate = true; }).catch(() => {});
  return t;
}

/** Invented brands, some of them from the radio story: words, a small line, colours and a picture. */
const POSTERS = [
  { text: ['HALCYON', 'GRID'], small: 'we own the dark', from: '#06122e', to: '#1d6fd1', ink: '#bfe6ff', icon: 'eye' },
  { text: ['VICE', 'FM'], small: 'still gorgeous', from: '#2a0636', to: '#e0267a', ink: '#ffd9ec', icon: 'lips' },
  { text: ['REGRET'], small: 'see you tomorrow', from: '#04262a', to: '#12a394', ink: '#d6fff4', icon: 'martini' },
  { text: ['FOREVER'], small: 'bike finance', from: '#3b0d02', to: '#ff8a1e', ink: '#fff0cf', icon: 'heart' },
  { text: ['LUCKY', 'NIGHT'], small: 'casino, floor 90', from: '#1b0a3d', to: '#7a3cff', ink: '#ffe14a', icon: 'dice' },
  { text: ['STILL', 'HOT'], small: 'pizza by air', from: '#3a0512', to: '#f2500e', ink: '#fff1c9', icon: 'slice' },
  { text: ['DREAM', 'RENTAL'], small: 'by the hour', from: '#071a3f', to: '#39a7ff', ink: '#ffffff', icon: 'eye' },
  { text: ['CLUB', 'EDEN'], small: 'members only', from: '#14052b', to: '#c01a8a', ink: '#9df3ff', icon: 'heart' },
];

/** One texture for every sign: tall blades and wide panels on the left half, posters on the right. */
export const signAtlas = () => painted(2048, 1024, (g) => {
  const board = (x, y, w, h, colour) => {
    g.fillStyle = '#0b0812'; g.fillRect(x, y, w, h);
    g.beginPath(); g.roundRect(x + 9, y + 9, w - 18, h - 18, 10);
    tube(g, colour, 3, () => g.stroke());
  };
  BLADES.forEach((word, i) => {
    const x = i * 128, colour = NEON[i % NEON.length];
    board(x, 0, 128, 512, colour);
    const step = 450 / word.length;
    [...word].forEach((letter, k) => words(g, letter, x + 64, 31 + step * (k + 0.5), Math.min(92, step * 0.98), colour));
  });
  PANELS.forEach((name, i) => {
    const x = (i % 4) * 256, y = 512 + (i >> 2) * 128, colour = NEON[(i * 3 + 1) % NEON.length];
    board(x, y, 256, 128, colour);
    if (ICONS[name]) icon(g, name, x + 128, y + 64, 0.85, colour);
    else words(g, name, x + 128, y + 66, 62, colour, 214);
  });
  POSTERS.forEach(({ text, small, from, to, ink, icon: picture }, i) => {
    const x = 1024 + (i % 4) * 256, y = (i >> 2) * 512;
    const back = g.createLinearGradient(x, y, x + 90, y + 512);
    back.addColorStop(0, from); back.addColorStop(1, to);
    g.fillStyle = back; g.fillRect(x, y, 256, 512);
    icon(g, picture, x + 128, y + 130, 1.55, ink, 3);
    g.fillStyle = ink; g.textAlign = 'center'; g.textBaseline = 'middle';
    text.forEach((line, k) => { g.font = `80px ${FONT}`; g.fillText(line, x + 128, y + 310 + (k - (text.length - 1) / 2) * 82, 226); });
    g.font = `34px ${FONT}`; g.fillText(small, x + 128, y + 448, 220);
    g.fillStyle = 'rgb(0 0 0 / .22)'; // LED rows
    for (let r = 0; r < 512; r += 5) g.fillRect(x, y + r, 256, 1.6);
  });
});

/** Where sign i of each kind sits in the atlas as [u, v, width, height]. */
export const bladeCell = (i) => [(i % 8) / 16, 0.5, 1 / 16, 0.5];
export const panelCell = (i) => [(i % 4) / 8, (3 - ((i >> 2) % 4)) / 8, 1 / 8, 1 / 8];
export const posterCell = (i) => [0.5 + (i % 4) / 8, i % 8 < 4 ? 0.5 : 0, 1 / 8, 0.5];
export const signColour = (blade, i) => NEON[(blade ? i % 8 : (i % 16) * 3 + 1) % NEON.length];
export const posterColour = (i) => POSTERS[i % 8].to;

/** The two tower-sized adverts. */
export const advert = (pizza) => painted(512, 896, (g) => {
  const back = g.createLinearGradient(0, 0, 0, 896);
  for (const [at, c] of pizza ? [[0, '#3a0512'], [0.55, '#c2310c'], [1, '#ff9a2e']] : [[0, '#0a0638'], [0.6, '#5a0f6e'], [1, '#e01d6c']]) back.addColorStop(at, c);
  g.fillStyle = back; g.fillRect(0, 0, 512, 896);
  if (pizza) {
    icon(g, 'slice', 256, 330, 4.1, '#ffc23d', 4);
    words(g, 'STILL', 256, 620, 170, '#ff3b1f', 440);
    words(g, 'HOT', 256, 776, 190, '#ff3b1f', 440);
  } else {
    icon(g, 'lips', 256, 250, 3.4, '#ff2d78', 4);
    icon(g, 'martini', 256, 520, 2.1, '#2de2ff', 4);
    words(g, 'EDEN', 256, 760, 190, '#ff2d78', 440);
  }
  g.fillStyle = 'rgb(0 0 0 / .28)'; // LED rows
  for (let y = 0; y < 896; y += 6) g.fillRect(0, y, 512, 2);
});

/** The back of the hot box: a slice, lit from inside. */
export const boxPanel = () => painted(256, 192, (g) => {
  const heat = g.createRadialGradient(128, 110, 10, 128, 100, 150);
  heat.addColorStop(0, '#ff7a18'); heat.addColorStop(0.6, '#d83c08'); heat.addColorStop(1, '#701503');
  g.fillStyle = heat; g.fillRect(0, 0, 256, 192);
  g.save();
  g.translate(128, 98); g.scale(1.45, 1.45);
  g.beginPath(); g.moveTo(-44, -30); g.quadraticCurveTo(0, -56, 44, -30); g.lineTo(0, 50); g.closePath();
  g.fillStyle = '#fff1c9'; g.fill();
  g.fillStyle = '#c22a08';
  for (const [x, y] of [[-15, -14], [15, -10], [0, 14]]) { g.beginPath(); g.arc(x, y, 8, 0, 7); g.fill(); }
  g.lineWidth = 9; g.lineCap = 'round'; g.strokeStyle = '#7a2a08';
  g.beginPath(); g.moveTo(-44, -32); g.quadraticCurveTo(0, -58, 44, -32); g.stroke();
  g.restore();
});
