// =============================================================================
//  資料存取層：Supabase PostgREST RPC ／ 示範資料（同一介面）
// =============================================================================
import { CONFIG, HAS_SUPABASE, CITIES } from './config.js';
import { getDemoStores, DEMO_BRANDS } from './demo-data.js';
import { jstNow, isOpenAt, closesAtOrAfter, hasValidCoupon } from './utils.js';

const headers = () => ({
  apikey: CONFIG.supabaseAnonKey,
  Authorization: `Bearer ${CONFIG.supabaseAnonKey}`,
  'Content-Type': 'application/json',
});

async function rpc(fn, body, signal) {
  const res = await fetch(`${CONFIG.supabaseUrl}/rest/v1/rpc/${fn}`, {
    method: 'POST', headers: headers(), body: JSON.stringify(body), signal,
  });
  if (!res.ok) throw new Error(`Supabase ${fn} ${res.status}: ${await res.text()}`);
  return res.json();
}

function rpcFilterParams(f) {
  return {
    p_city: f.city || null,
    p_area: f.area || null,
    p_categories: f.categories?.length ? f.categories : null,
    p_brand: f.brand || null,
    p_refund_providers: f.refundProviders?.length ? f.refundProviders : null,
    p_tax_free: f.taxFree || 'all',
    p_hours: f.hours || 'all',
    p_coupon_only: !!f.couponOnly,
    p_keywords: f.keywords?.length ? f.keywords : null,
    p_now: jstNow().time,
  };
}

// ---------------------------------------------------------------------------
//  示範資料：完整模擬 SQL 的篩選、排序與 ST_SnapToGrid 聚合
// ---------------------------------------------------------------------------
function flattenDemo(s, today) {
  const b = s.brand;
  const isTaxFree = Boolean(s.is_tax_free);
  return {
    id: s.id, external_id: s.external_id, name: s.name, city: s.city, area: s.area, address: s.address,
    opening_hours: s.opening_hours, open_time: s.open_time, close_time: s.close_time, is_24h: s.is_24h, phone: s.phone,
    lat: s.lat, lng: s.lng, is_tax_free: isTaxFree,
    google_maps_url: s.google_maps_url || null, google_place_id: s.google_place_id || null,
    brand_id: b.id, brand_name: b.name, brand_name_ja: b.name_ja, brand_name_en: b.name_en,
    category: b.category, refund_provider: isTaxFree ? (s.refund_provider || b.refund_provider || 'other') : null,
    fee_type: b.fee_type, fee_note: b.fee_note || null,
    website: b.website || null, logo_url: null, coupon: b.coupon, has_coupon: hasValidCoupon(b.coupon, today),
  };
}

function demoFilter(bbox, f) {
  const { date, time } = jstNow();
  const kws = (f.keywords || []).map((k) => k.toLowerCase());
  const [w, s, e, n] = bbox;
  const out = [];
  for (const raw of getDemoStores()) {
    if (raw.lng < w || raw.lng > e || raw.lat < s || raw.lat > n) continue;
    if (f.city && raw.city !== f.city) continue;
    if (f.area && raw.area !== f.area) continue;
    const b = raw.brand;
    if (f.categories?.length && !f.categories.includes(b.category)) continue;
    if (f.brand && b.name !== f.brand) continue;
    const effProvider = raw.is_tax_free ? (raw.refund_provider || b.refund_provider || 'other') : null;
    if (f.refundProviders?.length && (!raw.is_tax_free || !f.refundProviders.includes(effProvider))) continue;
    if (f.taxFree === 'yes' && !raw.is_tax_free) continue;
    if (f.taxFree === 'no' && raw.is_tax_free) continue;
    if (f.hours === '24h' && !raw.is_24h) continue;
    if (/^\d{2}:\d{2}$/.test(f.hours) && !closesAtOrAfter(raw, f.hours)) continue;
    if (f.couponOnly && !hasValidCoupon(b.coupon, date)) continue;
    if (kws.length) {
      const hay = `${raw.name} ${raw.city} ${raw.area} ${raw.address} ${b.name} ${b.name_ja} ${b.name_en}`.toLowerCase();
      if (!kws.every((k) => hay.includes(k))) continue;
    }
    out.push(flattenDemo(raw, date));
  }
  return out;
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// ---------------------------------------------------------------------------
//  公開 API
// ---------------------------------------------------------------------------

/** 視野內店家（最多 500 筆，依距畫面中心排序） */
export async function searchStores(bbox, filters, signal) {
  if (HAS_SUPABASE) {
    const rows = await rpc('search_stores_in_bbox', {
      min_lng: bbox[0], min_lat: bbox[1], max_lng: bbox[2], max_lat: bbox[3],
      ...rpcFilterParams(filters), p_limit: CONFIG.maxStores,
    }, signal);
    return { stores: rows, total: rows.length ? Number(rows[0].total_count) : 0 };
  }
  await sleep(60);
  const all = demoFilter(bbox, filters);
  const cx = (bbox[0] + bbox[2]) / 2, cy = (bbox[1] + bbox[3]) / 2;
  all.sort((a, b) => ((a.lng - cx) ** 2 + (a.lat - cy) ** 2) - ((b.lng - cx) ** 2 + (b.lat - cy) ** 2));
  return { stores: all.slice(0, CONFIG.maxStores), total: all.length };
}

/** zoom < 11：網格聚合統計 */
export async function gridClusters(bbox, zoom, filters, signal) {
  if (HAS_SUPABASE) {
    return rpc('store_grid_clusters', {
      min_lng: bbox[0], min_lat: bbox[1], max_lng: bbox[2], max_lat: bbox[3], p_zoom: zoom,
      ...rpcFilterParams(filters),
    }, signal);
  }
  await sleep(40);
  const g = Math.max(40 / 2 ** Math.max(zoom, 0), 0.005);
  const cells = new Map();
  for (const st of demoFilter(bbox, filters)) {
    const kx = Math.round(st.lng / g), ky = Math.round(st.lat / g);
    const key = `${kx},${ky}`;
    let c = cells.get(key);
    if (!c) { c = { cell_id: key, sx: 0, sy: 0, store_count: 0, coupon_count: 0, cats: {}, cities: {} }; cells.set(key, c); }
    c.sx += st.lng; c.sy += st.lat; c.store_count++;
    if (st.has_coupon) c.coupon_count++;
    c.cats[st.category] = (c.cats[st.category] || 0) + 1;
    c.cities[st.city] = (c.cities[st.city] || 0) + 1;
  }
  const top = (o) => Object.entries(o).sort((a, b) => b[1] - a[1])[0]?.[0];
  return [...cells.values()].map((c) => ({
    cell_id: c.cell_id, lng: c.sx / c.store_count, lat: c.sy / c.store_count,
    store_count: c.store_count, coupon_count: c.coupon_count, top_category: top(c.cats), city: top(c.cities),
  }));
}

/** 城市／商圈選單（Supabase 有資料時以實際資料為準，並保留預設城市的中心點） */
export async function getFilterOptions() {
  const base = CITIES.map((c) => ({ ...c, areas: c.areas.map((a) => ({ ...a })) }));
  if (!HAS_SUPABASE) return base;
  try {
    const rows = await rpc('get_filter_options', {});
    if (!rows.length) return base;
    const byCity = new Map();
    for (const r of rows) {
      if (!byCity.has(r.city)) byCity.set(r.city, { areas: [], count: 0, sx: 0, sy: 0 });
      const c = byCity.get(r.city);
      c.count += Number(r.store_count); c.sx += r.lng * r.store_count; c.sy += r.lat * r.store_count;
      if (r.area) c.areas.push({ name: r.area, center: [r.lng, r.lat], count: Number(r.store_count) });
    }
    const result = [];
    for (const [name, c] of byCity) {
      const preset = base.find((b) => b.name === name);
      result.push({
        name,
        center: preset?.center || [c.sx / c.count, c.sy / c.count],
        zoom: preset?.zoom || 12,
        count: c.count,
        areas: c.areas.map((a) => ({ ...a, center: preset?.areas.find((p) => p.name === a.name)?.center || a.center })),
      });
    }
    return result.sort((a, b) => b.count - a.count);
  } catch (err) {
    console.warn('[filter options] fallback to presets', err);
    return base;
  }
}

/** 品牌選單（含店數與多語系名稱） */
export async function getBrandOptions() {
  const fallback = () => DEMO_BRANDS.map((b) => ({ name: b.name, name_ja: b.name_ja, name_en: b.name_en, category: b.category }));
  if (!HAS_SUPABASE) return fallback();
  try {
    const rows = await rpc('get_brands', {});
    return rows.length ? rows : fallback();
  } catch (err) {
    console.warn('[brand options] fallback to presets', err);
    return fallback();
  }
}

/** 單一店家（分享連結 ?store=ID 使用） */
export async function getStore(id) {
  if (HAS_SUPABASE) {
    const sel = 'id,external_id,name,city,area,address,opening_hours,open_time,close_time,is_24h,is_tax_free,refund_provider,google_maps_url,google_place_id,phone,lat,lng,brand:brands(*)';
    const res = await fetch(`${CONFIG.supabaseUrl}/rest/v1/stores?id=eq.${encodeURIComponent(id)}&select=${sel}`, { headers: headers() });
    if (!res.ok) return null;
    const [s] = await res.json();
    if (!s) return null;
    const b = s.brand || {};
    const { date } = jstNow();
    const isTaxFree = Boolean(s.is_tax_free);
    return {
      ...s, brand: undefined, is_tax_free: isTaxFree,
      brand_id: b.id, brand_name: b.name, brand_name_ja: b.name_ja, brand_name_en: b.name_en,
      category: b.category, refund_provider: isTaxFree ? (s.refund_provider || b.refund_provider || null) : null,
      fee_type: b.fee_type, fee_note: b.fee_note,
      website: b.website, logo_url: b.logo_url, coupon: b.coupon, has_coupon: hasValidCoupon(b.coupon, date),
    };
  }
  const raw = getDemoStores().find((s) => String(s.id) === String(id));
  return raw ? flattenDemo(raw, jstNow().date) : null;
}
