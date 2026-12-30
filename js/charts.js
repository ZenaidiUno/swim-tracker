// Small SVG charts. One axis each; time runs left to right.
import { esc, ltr, fmtDate } from './util.js';
const W = 340, H = 180, L = 46, R = 10, T = 14, B = 24;
const day = d => Date.parse(d + 'T00:00:00Z') / 864e5;
const short = d => `${+d.slice(8)}/${+d.slice(5, 7)}`;
const fmt = v => Math.round(v * 10) / 10;

export function lineChart(pts, { second = null, names = null, domain = null } = {}) {
  if (!pts.length) return '<p class="empty">ما فيه بيانات بعد</p>';
  const all = [...pts, ...(second || [])].map(p => p.value);
  let lo = Math.min(...all), hi = Math.max(...all);
  const pad = (hi - lo) * 0.15 || 1;
  lo -= pad; hi += pad;
  if (domain) [lo, hi] = domain;
  const x0 = day(pts[0].date), x1 = day(pts.at(-1).date);
  const x = d => x1 === x0 ? (L + W - R) / 2 : L + (day(d) - x0) / (x1 - x0) * (W - L - R);
  const y = v => T + (hi - v) / (hi - lo) * (H - T - B);
  const series = (s, cls) => `<polyline class="${cls}" points="${s.map(p => `${x(p.date)},${y(p.value)}`).join(' ')}"/>` +
    s.map(p => `<circle class="${cls}" cx="${x(p.date)}" cy="${y(p.value)}" r="4"/>`).join('');
  const hits = pts.map((p, i) => {
    const tip = `${fmtDate(p.date)}: ${names ? `${names[0]} ${p.value} · ${names[1]} ${second[i].value}` : p.value}`;
    return `<circle class="hit" cx="${x(p.date)}" cy="${y(p.value)}" r="14" data-tip="${esc(tip)}"/>`;
  }).join('');
  return `${names ? `<p class="legend"><span class="key s1"></span>${names[0]} <span class="key s2"></span>${names[1]}</p>` : ''}
  <svg viewBox="0 0 ${W} ${H}" role="img" dir="ltr">
    ${[0, .5, 1].map(f => { const v = lo + (hi - lo) * f; return `<line class="grid" x1="${L}" x2="${W - R}" y1="${y(v)}" y2="${y(v)}"/><text x="${L - 6}" y="${y(v) + 4}" text-anchor="end">${fmt(v)}</text>`; }).join('')}
    <text x="${L}" y="${H - 6}">${short(pts[0].date)}</text>${x1 !== x0 ? `<text x="${W - R}" y="${H - 6}" text-anchor="end">${short(pts.at(-1).date)}</text>` : ''}
    ${second ? series(second, 's2') : ''}${series(pts, 's1')}${hits}
  </svg><p class="tip" aria-live="polite">آخر قيمة: ${ltr(pts.at(-1).value)}</p>`;
}

export function barPairs(rows, na, nb, label) {
  const max = Math.max(...rows.map(r => Math.max(r.a, r.b)), 1);
  const top = Math.ceil(max / 1000) * 1000;
  const y = v => T + (1 - v / top) * (H - T - B);
  const step = (W - L - R) / rows.length;
  const bar = (i, v, k, cls) => {
    if (!v) return '';
    const bx = L + i * step + 2 + k * (step / 2 - 1), bw = step / 2 - 3, h = H - B - y(v), r = Math.min(3, h);
    return `<path class="${cls}" d="M${bx},${H - B}v${-(h - r)}q0,${-r} ${r},${-r}h${bw - 2 * r}q${r},0 ${r},${r}v${h - r}z"/>`;
  };
  return `<p class="legend"><span class="key s1"></span>${na} <span class="key s2"></span>${nb}</p>
  <svg viewBox="0 0 ${W} ${H}" role="img" dir="ltr">
    ${[0, top / 2, top].map(v => `<line class="grid" x1="${L}" x2="${W - R}" y1="${y(v)}" y2="${y(v)}"/><text x="${L - 6}" y="${y(v) + 4}" text-anchor="end">${v}</text>`).join('')}
    ${rows.map((r, i) => `${bar(i, r.a, 0, 's1')}${bar(i, r.b, 1, 's2')}<text x="${L + i * step + step / 2}" y="${H - 6}" text-anchor="middle">${r.label}</text>
      <rect class="hit" x="${L + i * step}" y="${T}" width="${step}" height="${H - T - B}" data-tip="${esc(`${label} ${r.label}: ${na} ${r.a} م · ${nb} ${r.b} م`)}"/>`).join('')}
  </svg><p class="tip" aria-live="polite">المس عمود لتشوف الأرقام</p>
  <details><summary>جدول</summary><table><tr><th>${label}</th><th>${na}</th><th>${nb}</th></tr>${rows.map(r => `<tr><th>${r.label}</th><td>${r.a}</td><td>${r.b}</td></tr>`).join('')}</table></details>`;
}
document.addEventListener('click', e => {
  const tip = e.target.dataset?.tip;
  if (tip) e.target.closest('.card').querySelector('.tip').textContent = tip;
});
