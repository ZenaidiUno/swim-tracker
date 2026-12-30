// Countdown (rest / hold) with sound and full-screen cue, plus screen wake lock.
import { mmss } from './util.js';
let ctx, current = null, ticker = null, lock = null, wantLock = false;

export function unlockAudio() {
  try {
    if (navigator.audioSession) navigator.audioSession.type = 'playback'; // play even with the silent switch on
    ctx ||= new (window.AudioContext || window.webkitAudioContext)();
    if (ctx.state !== 'running') ctx.resume();
  } catch { /* no audio */ }
}
function beep() {
  if (!ctx) return;
  for (let i = 0; i < 4; i++) {
    const o = ctx.createOscillator(), g = ctx.createGain(), t = ctx.currentTime + i * 0.35;
    o.type = 'square';
    o.frequency.value = i === 3 ? 1320 : 880;
    g.gain.setValueAtTime(0.5, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.3);
    o.connect(g).connect(ctx.destination);
    o.start(t);
    o.stop(t + 0.3);
  }
}
const box = () => document.getElementById('timer');

export function countdown(seconds, label) {
  if (!seconds) return;
  current = { end: Date.now() + seconds * 1000, label, done: false };
  save();
  run();
}
const save = () => { try { current ? localStorage.setItem('timer', JSON.stringify(current)) : localStorage.removeItem('timer'); } catch {} };
export function restoreTimer() {
  try { current = JSON.parse(localStorage.getItem('timer')); } catch {}
  if (current && current.end > Date.now()) run(); else stopCountdown();
}
function run() {
  clearInterval(ticker);
  const el = box();
  el.hidden = false;
  el.className = '';
  el.innerHTML = `<div class="tlabel"></div><div class="tnum" role="timer"></div>
    <button data-t="add">+15 ث</button><button data-t="close">إغلاق</button>`;
  el.querySelector('.tlabel').textContent = current.label;
  const paint = () => {
    const left = Math.ceil((current.end - Date.now()) / 1000);
    el.querySelector('.tnum').textContent = mmss(Math.max(0, left));
    if (left <= 0 && !current.done) {
      current.done = true;
      el.className = 'over';
      el.querySelector('.tlabel').textContent = 'انتهى! يلا';
      beep();
      clearInterval(ticker);
      save();
    }
  };
  el.onclick = e => {
    const a = e.target.dataset.t;
    if (a === 'close' || (current.done && !a)) stopCountdown();
    else if (a === 'add') {
      current.end = Math.max(current.end, Date.now()) + 15000;
      current.done = false;
      save();
      run();
    }
  };
  paint();
  if (!current.done) ticker = setInterval(paint, 200);
}
export function stopCountdown() {
  clearInterval(ticker);
  current = null;
  save();
  box().hidden = true;
}

export async function keepAwake(on) {
  wantLock = on;
  try {
    if (on && !lock && navigator.wakeLock && document.visibilityState === 'visible') {
      lock = await navigator.wakeLock.request('screen');
      lock.addEventListener('release', () => { lock = null; });
      if (!wantLock) await lock.release();
    } else if (!on && lock) await lock.release();
  } catch { lock = null; }
}
document.addEventListener('visibilitychange', () => { if (wantLock) keepAwake(true); });
