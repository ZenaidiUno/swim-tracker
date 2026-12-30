import * as db from './db.js';
import { localToday } from './plan.js';
const FORMAT = 'swim-tracker-backup';

export async function exportData() {
  const body = JSON.stringify({ format: FORMAT, version: 1, exportedAt: new Date().toISOString(), records: [...db.cache] });
  const file = new File([body], `swim-backup-${localToday()}.json`, { type: 'application/json' });
  if (navigator.canShare?.({ files: [file] })) {
    try { await navigator.share({ files: [file] }); } catch (e) { if (e.name === 'AbortError') return false; throw e; }
  } else {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(file);
    a.download = file.name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  }
  localStorage.setItem('exported', localToday());
  return true;
}

const isProgram = p => p && p.schema_version === 2 && Array.isArray(p.weeks) && Array.isArray(p.exercises) && p.race_day && p.program;

// Accepts either the program file (first run / program update) or a full backup.
export async function importFile(file) {
  let data;
  try { data = JSON.parse(await file.text()); } catch { throw new Error('الملف مو JSON صحيح'); }
  if (isProgram(data)) { await db.put('program', data); return 'program'; }
  if (data?.format !== FORMAT || data.version !== 1 || !Array.isArray(data.records)) throw new Error('هذا مو ملف البرنامج ولا نسخة احتياطية');
  const prog = data.records.find(r => r[0] === 'program')?.[1];
  if (!isProgram(prog) || !data.records.every(r => Array.isArray(r) && typeof r[0] === 'string' && r[1] !== undefined)) throw new Error('النسخة الاحتياطية تالفة');
  const hasData = [...db.cache.keys()].some(k => k !== 'program');
  if (hasData && !confirm('الاستيراد يستبدل كل بياناتك الحالية. متأكد؟')) return null;
  await db.replaceAll(data.records);
  return 'backup';
}
