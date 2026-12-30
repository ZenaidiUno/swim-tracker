export const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const ltr = s => `<bdi dir="ltr">${esc(s)}</bdi>`;
const df = new Intl.DateTimeFormat('ar-u-nu-latn-ca-gregory', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' });
export const fmtDate = iso => df.format(new Date(iso + 'T00:00:00Z'));
export const mmss = s => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
export const parseMmss = str => {
  const t = String(str).trim().replace(/[٠-٩]/g, d => '٠١٢٣٤٥٦٧٨٩'.indexOf(d));
  const m = t.match(/^(\d{1,2}):([0-5]\d)$/);
  return m ? +m[1] * 60 + +m[2] : null;
};
export const num = v => {
  const t = String(v).trim().replace(/[٠-٩]/g, d => '٠١٢٣٤٥٦٧٨٩'.indexOf(d)).replace(/[٫,]/g, '.');
  return t === '' || isNaN(+t) ? null : +t;
};
export const list = (arr, tag = 'ul') => `<${tag}>${arr.map(x => `<li>${esc(x)}</li>`).join('')}</${tag}>`;
