// =============================================================================
//  共用工具
// =============================================================================

/** 目前日本時間（JST） */
export function jstNow() {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Tokyo', year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23',
  }).formatToParts(new Date());
  const p = Object.fromEntries(parts.map((x) => [x.type, x.value]));
  return { date: `${p.year}-${p.month}-${p.day}`, time: `${p.hour}:${p.minute}:${p.second}` };
}

const toMin = (t) => {
  if (!t) return null;
  const [h, m] = String(t).split(':').map(Number);
  return h * 60 + (m || 0);
};

/** 依開/關店時間判斷是否營業中（支援跨夜） */
export function isOpenAt(store, time) {
  if (store.is_24h) return true;
  const o = toMin(store.open_time), c = toMin(store.close_time), n = toMin(time);
  if (o == null || c == null) return null;
  return o <= c ? n >= o && n < c : n >= o || n < c;
}

export function isLateNight(store) {
  if (store.is_24h) return true;
  const o = toMin(store.open_time), c = toMin(store.close_time);
  if (o == null || c == null) return false;
  return c >= 22 * 60 || c < o;
}

/** 判斷店家是否營業至指定時間（HH:MM）或更晚（支援跨夜至 05:59） */
export function closesAtOrAfter(store, hhmm) {
  if (store.is_24h) return true;
  const c = toMin(store.close_time);
  const target = toMin(hhmm);
  if (c == null || target == null) return false;
  const o = toMin(store.open_time);
  const effClose = (o != null && c < o) || c < 6 * 60 ? c + 1440 : c;
  const effTarget = target < 6 * 60 ? target + 1440 : target;
  return effClose >= effTarget;
}

export function hasValidCoupon(coupon, today) {
  if (!coupon || typeof coupon !== 'object' || Object.keys(coupon).length === 0) return false;
  return !coupon.expires || coupon.expires >= today;
}

export function debounce(fn, ms) {
  let t;
  const d = (...args) => { clearTimeout(t); t = setTimeout(() => fn(...args), ms); };
  d.cancel = () => clearTimeout(t);
  return d;
}

/** 多關鍵字：以空白、逗號、頓號分隔 */
export function parseKeywords(q) {
  return String(q || '').split(/[\s,，、]+/).map((s) => s.trim()).filter(Boolean).slice(0, 8);
}

export function escapeHtml(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

export function googleMapsUrl(store) {
  const q = encodeURIComponent(`${store.brand_name_ja || store.brand_name || ''} ${store.name} ${store.address || ''}`.trim());
  return `https://www.google.com/maps/search/?api=1&query=${q}&query_place_id=&center=${store.lat},${store.lng}`;
}

export function googleMapsDirectionsUrl(store) {
  return `https://www.google.com/maps/dir/?api=1&destination=${store.lat},${store.lng}&travelmode=walking`;
}

export function bboxContains(outer, inner) {
  return inner[0] >= outer[0] && inner[1] >= outer[1] && inner[2] <= outer[2] && inner[3] <= outer[3];
}

export function padBbox(b, ratio) {
  const dx = (b[2] - b[0]) * ratio, dy = (b[3] - b[1]) * ratio;
  return [b[0] - dx, b[1] - dy, b[2] + dx, b[3] + dy];
}

export function toast(msg, ms = 2200) {
  let el = document.getElementById('toast');
  if (!el) { el = document.createElement('div'); el.id = 'toast'; document.body.appendChild(el); }
  el.textContent = msg;
  el.classList.add('show');
  clearTimeout(el._t);
  el._t = setTimeout(() => el.classList.remove('show'), ms);
}

export async function copyText(text) {
  try { await navigator.clipboard.writeText(text); return true; } catch {
    const ta = document.createElement('textarea');
    ta.value = text; document.body.appendChild(ta); ta.select();
    const ok = document.execCommand('copy'); ta.remove(); return ok;
  }
}
