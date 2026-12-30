import * as db from './db.js';
import { eventFor } from './state.js';
import { playerView, checklistView, bindSession, resetPlayerUi } from './views-session.js';
import * as V from './views.js';
import { exportData, importFile } from './backup.js';
import { restoreTimer, keepAwake } from './timers.js';

const main = document.getElementById('main');
const nav = document.getElementById('nav');
let lastRoute = null;

function setup() {
  nav.hidden = true;
  const standalone = navigator.standalone || matchMedia('(display-mode: standalone)').matches;
  main.innerHTML = `<header><h1>متتبع السباحة</h1></header>
    ${standalone ? '' : '<div class="alert soft"><b>أولاً:</b> في Safari اضغط زر المشاركة ← «إضافة إلى الشاشة الرئيسية»، وافتح التطبيق من الأيقونة <b>ثم</b> استورد الملف. بيانات Safari منفصلة عن بيانات الأيقونة.</div>'}
    <div class="card"><p>اختر ملف البرنامج <bdi dir="ltr">swim_program.json</bdi> من تطبيق «الملفات»، أو ملف نسخة احتياطية. يبقى على جوالك بس.</p>
    <label class="btn primary wide">اختر الملف<input type="file" id="import" accept=".json,application/json" hidden></label></div>`;
}

export function render() {
  if (!db.get('program')) return setup();
  nav.hidden = false;
  const route = location.hash || '#/';
  const [, page = '', a, b] = route.split('/');
  const moved = route !== lastRoute;
  if (moved) resetPlayerUi();
  lastRoute = route;
  const y = scrollY;
  main.onclick = main.onchange = main.oninput = main.onsubmit = null;
  let view, inSession = false;
  if (page === 's') {
    const ev = eventFor(a, b);
    if (ev) {
      inSession = true;
      view = { html: (b === 'core' || b === 'strength' ? checklistView : playerView)(ev), bind: root => bindSession(root, a, b, render) };
    }
  }
  view ||= ({ day: () => V.dayView(a), gates: V.gatesView, body: () => V.bodyView(a), progress: V.progressView, race: V.raceView, info: V.infoView }[page] || V.todayView)();
  main.innerHTML = view.html;
  view.bind?.(main, render);
  if (page === 'info') main.onclick = async e => {
    if (e.target.dataset.act !== 'export') return;
    try { if (await exportData()) render(); } catch (err) { alert('فشل التصدير: ' + err.message); }
  };
  nav.querySelectorAll('a').forEach(l => l.classList.toggle('on', l.getAttribute('href') === '#/' + page));
  keepAwake(inSession);
  scrollTo(0, moved ? 0 : y);
}

document.addEventListener('change', async e => {
  if (e.target.id !== 'import' || !e.target.files[0]) return;
  try {
    const kind = await importFile(e.target.files[0]);
    if (kind) { alert(kind === 'backup' ? 'تم استرجاع بياناتك ✓' : 'تم تحميل البرنامج ✓'); location.hash = '#/'; render(); }
  } catch (err) { alert(err.message); }
  e.target.value = '';
});

window.addEventListener('hashchange', render);
let shownDay = new Date().toDateString();
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible' && new Date().toDateString() !== shownDay) { shownDay = new Date().toDateString(); render(); }
});

if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js');
db.init().then(() => {
  navigator.storage?.persist?.();
  restoreTimer();
  render();
}).catch(e => { main.textContent = 'تعذر فتح قاعدة البيانات: ' + e.message; });
