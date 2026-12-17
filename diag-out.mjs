import { writeFileSync } from 'fs';
const BASE = 'http://localhost:4000/api/v1';
async function req(m, p, t, b) {
  const h = { 'Content-Type': 'application/json' };
  if (t) h.Authorization = 'Bearer ' + t;
  const r = await fetch(BASE + p, { method: m, headers: h, body: b ? JSON.stringify(b) : undefined });
  let j = null;
  try { j = await r.json(); } catch (_) {}
  return { status: r.status, j };
}
const arr = (j) => (j && Array.isArray(j.data) ? j.data : j && j.data && Array.isArray(j.data.items) ? j.data.items : Array.isArray(j) ? j : []);
(async () => {
  const out = [];
  try {
    const l = await req('POST', '/auth/login', null, { email: 'admin@aa-ams.test', password: 'AdminPass123!' });
    const t = l.j.data.accessToken;
    const ba = await req('GET', '/batches?limit=20', t);
    out.push('BATCHES:');
    for (const b of arr(ba.j).slice(0, 12)) {
      out.push('  ' + b.id + ' ' + b.batchCode + ' status=' + b.status + ' cap=' + b.capacity + ' price=' + b.price + ' start=' + b.startDate + ' enrollEnd=' + b.enrollmentEndDate);
    }
    const en = await req('GET', '/enrollments?limit=20', t);
    out.push('ENROLLMENTS (first 8):');
    for (const e of arr(en.j).slice(0, 8)) {
      out.push('  ' + e.id + ' final=' + e.finalPrice + ' status=' + e.status + ' batch=' + e.batchId + ' student=' + e.studentId);
    }
    const st = await req('GET', '/students?limit=20', t);
    out.push('STUDENTS count=' + arr(st.j).length);
  } catch (e) {
    out.push('ERROR ' + e.message);
  }
  writeFileSync('diag-out.txt', out.join('\n'));
  console.log('done');
})();