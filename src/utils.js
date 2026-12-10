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
  if (store?.google_maps_url) return store.google_maps_url;
  if (store?.google_place_id) {
    return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(store.name || '')}&query_place_id=${encodeURIComponent(store.google_place_id)}`;
  }
  return `https://www.google.com/maps/place/${store.lat},${store.lng}`;
}

const WEEKDAYS_BY_LANG = {
  'zh-Hant': ['星期一', '星期二', '星期三', '星期四', '星期五', '星期六', '星期日'],
  ja: ['月曜日', '火曜日', '水曜日', '木曜日', '金曜日', '土曜日', '日曜日'],
  en: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'],
};
const CLOSED_BY_LANG = { 'zh-Hant': '休息', ja: '休業', en: 'Closed' };
const OSM_DAYS = ['mo', 'tu', 'we', 'th', 'fr', 'sa', 'su'];

function padTime(t) {
  const m = String(t || '').trim().match(/^(\d{1,2}):(\d{2})/);
  return m ? `${m[1].padStart(2, '0')}:${m[2]}` : null;
}

function normalizeTimeRange(raw) {
  const s = String(raw || '').trim();
  if (!s) return null;
  if (/^(off|closed|休息|公休|休業|定休日)$/i.test(s)) return 'CLOSED';
  if (/^(24\/7|24\s*小時(?:營業)?|24時間(?:営業)?)$/i.test(s)) return '00:00 - 24:00';
  const parts = s.split(/\s*,\s*/).map((seg) => {
    const m = seg.match(/^(\d{1,2}:\d{2})\s*[-–~〜]\s*(\d{1,2}:\d{2})$/);
    if (!m) return null;
    const a = padTime(m[1]), b = padTime(m[2]);
    return a && b ? `${a} - ${b}` : null;
  });
  return parts.every(Boolean) ? parts.join(', ') : null;
}

function expandOsmDays(spec) {
  const out = new Set();
  for (const token of spec.toLowerCase().split(/\s*,\s*/)) {
    const range = token.match(/^(mo|tu|we|th|fr|sa|su)\s*-\s*(mo|tu|we|th|fr|sa|su)$/);
    if (range) {
      let i = OSM_DAYS.indexOf(range[1]);
      const end = OSM_DAYS.indexOf(range[2]);
      while (true) {
        out.add(i);
        if (i === end) break;
        i = (i + 1) % 7;
      }
    } else {
      const idx = OSM_DAYS.indexOf(token);
      if (idx !== -1) out.add(idx);
    }
  }
  return [...out];
}

function formatWeekSlots(slots, lang) {
  const key = WEEKDAYS_BY_LANG[lang] ? lang : 'zh-Hant';
  const labels = WEEKDAYS_BY_LANG[key];
  const closed = CLOSED_BY_LANG[key];
  const sep = key === 'en' ? ': ' : '：';
  return labels.map((day, i) => `${day}${sep}${slots[i] === 'CLOSED' ? closed : slots[i]}`).join('\n');
}

/**
 * 格式化營業時間為：
 * 星期一：xx:xx - xx:xx; 星期二：xx:xx - xx:xx; ...; 星期日：xx:xx - xx:xx
 */
export function formatOpeningHours(store, lang = 'zh-Hant') {
  const raw = String(store?.opening_hours || '').trim();

  if (raw) {
    if (/^(24\/7|24\s*小時(?:營業)?|24時間(?:営業)?)$/i.test(raw)) {
      return formatWeekSlots(Array(7).fill('00:00 - 24:00'), lang);
    }

    // 已格式化之「星期一：...; 星期二：...」字串
    const zhDays = WEEKDAYS_BY_LANG['zh-Hant'];
    if (raw.includes('星期')) {
      const slots = Array(7).fill(null);
      let matched = 0;
      for (const seg of raw.split(/\s*;\s*/)) {
        const m = seg.match(/^(星期[一二三四五六日])[：:]\s*(.+)$/);
        if (!m) continue;
        const idx = zhDays.indexOf(m[1]);
        if (idx === -1) continue;
        const norm = normalizeTimeRange(m[2]);
        slots[idx] = norm || m[2].trim();
        matched++;
      }
      if (matched > 0) {
        return formatWeekSlots(slots.map((v) => v || 'CLOSED'), lang);
      }
    }

    // 單純時間範圍（無星期前綴），例如 "10:00-22:00" 或 "10:00 - 22:00"
    const single = normalizeTimeRange(raw);
    if (single && single !== 'CLOSED') {
      return formatWeekSlots(Array(7).fill(single), lang);
    }

    // OSM opening_hours 格式，例如 "Mo-Fr 10:00-21:00; Sa 10:00-20:00; Su off"
    const slots = Array(7).fill(null);
    let parsedAny = false;
    for (const seg of raw.split(/\s*;\s*/)) {
      const s = seg.trim();
      if (!s || /^PH\b/i.test(s)) continue;
      const m = s.match(/^((?:mo|tu|we|th|fr|sa|su)(?:\s*[-,]\s*(?:mo|tu|we|th|fr|sa|su))*)\s+(.+)$/i);
      if (!m) continue;
      const days = expandOsmDays(m[1]);
      const val = normalizeTimeRange(m[2]);
      if (!days.length || !val) continue;
      for (const d of days) slots[d] = val;
      parsedAny = true;
    }
    if (parsedAny) {
      return formatWeekSlots(slots.map((v) => v || 'CLOSED'), lang);
    }
  }

  if (store?.is_24h) {
    return formatWeekSlots(Array(7).fill('00:00 - 24:00'), lang);
  }
  const o = padTime(store?.open_time), c = padTime(store?.close_time);
  if (o && c) {
    return formatWeekSlots(Array(7).fill(`${o} - ${c}`), lang);
  }
  return raw || '—';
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
