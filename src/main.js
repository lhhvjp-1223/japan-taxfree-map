// =============================================================================
//  日本退稅・優惠券地圖 — 主程式
// =============================================================================
import './style.css';
import { CONFIG, HAS_SUPABASE, HAS_PMTILES, CATEGORIES, CATEGORY_MAP, REFUND_PROVIDERS, REFUND_PROVIDER_MAP } from './config.js';
import { createMap, addStoreLayers, setSelected, storesToGeoJSON, cellsToGeoJSON, EMPTY } from './map.js';
import { searchStores, gridClusters, getFilterOptions, getStore } from './api.js';
import { openDrawer, closeDrawer, onDrawerClose, openTemplate, openReport } from './drawer.js';
import { renderAllAds, notifyAdMobStoreView } from './ads.js';
import {
  debounce, parseKeywords, escapeHtml as h, bboxContains, padBbox, jstNow, isOpenAt, googleMapsUrl, toast,
} from './utils.js';

const $ = (id) => document.getElementById(id);

// ---------------------------------------------------------------------------
//  狀態
// ---------------------------------------------------------------------------
const params = new URLSearchParams(location.search);
const state = {
  filters: {
    city: params.get('city') || '',
    area: params.get('area') || '',
    categories: (params.get('cat') || '').split(',').filter((c) => CATEGORY_MAP[c]),
    refundProviders: (params.get('provider') || '').split(',').filter((p) => REFUND_PROVIDER_MAP[p]),
    hours: /^(all|24h|\d{2}:\d{2})$/.test(params.get('hours') || '') ? params.get('hours') : 'all',
    couponOnly: params.get('coupon') === '1',
    keywords: parseKeywords(params.get('q') || ''),
  },
  autoGmaps: localStorage.getItem('autoGmaps') === '1',
  cities: [],
  storesById: new Map(),
  selectedId: null,
  mode: null,
  last: null, // { key, bbox, complete, mode, zoomBucket }
  abort: null,
  reqSeq: 0,
  geo: { stores: EMPTY, agg: EMPTY },
};

const filterKey = () => JSON.stringify(state.filters);

function syncUrl() {
  const p = new URLSearchParams();
  const f = state.filters;
  if (f.city) p.set('city', f.city);
  if (f.area) p.set('area', f.area);
  if (f.categories.length) p.set('cat', f.categories.join(','));
  if (f.refundProviders.length) p.set('provider', f.refundProviders.join(','));
  if (f.hours !== 'all') p.set('hours', f.hours);
  if (f.couponOnly) p.set('coupon', '1');
  if (f.keywords.length) p.set('q', f.keywords.join(' '));
  if (state.selectedId != null) p.set('store', state.selectedId);
  const qs = p.toString();
  history.replaceState(null, '', `${location.pathname}${qs ? `?${qs}` : ''}${location.hash}`);
}

// ---------------------------------------------------------------------------
//  地圖
// ---------------------------------------------------------------------------
const map = createMap('map');

map.on('style.load', () => {
  addStoreLayers(map, state.geo);
  setSelected(map, state.selectedId);
});

map.on('load', async () => {
  bindMapEvents();
  const storeId = params.get('store');
  if (storeId) {
    const s = await getStore(storeId);
    if (s) {
      map.jumpTo({ center: [s.lng, s.lat], zoom: Math.max(map.getZoom(), 16) });
      selectStore(s, { fly: false, fromLink: true });
    }
  }
  refresh(true);
});

const debouncedRefresh = debounce(() => refresh(false), CONFIG.moveDebounceMs);
map.on('moveend', debouncedRefresh);

function currentBbox() {
  const b = map.getBounds();
  return [b.getWest(), b.getSouth(), b.getEast(), b.getNorth()].map((v) => +v.toFixed(5));
}

function setStatus(text, loading = false) {
  $('statusText').innerHTML = text;
  document.querySelector('#statusPill .spinner').hidden = !loading;
}

/** 依視野＋篩選條件向 Supabase（或示範資料）撈取資料 */
async function refresh(force) {
  const zoom = map.getZoom();
  const mode = zoom < CONFIG.aggregateBelowZoom ? 'agg' : 'stores';
  const view = currentBbox();
  const key = filterKey();
  const zoomBucket = mode === 'agg' ? Math.floor(zoom) : null;
  const last = state.last;

  // 快取命中：視野仍在上次撈取（已擴張 25%）的範圍內，且結果未被 500 筆截斷 → 不重新查詢
  if (!force && last && last.key === key && last.mode === mode && last.complete
      && last.zoomBucket === zoomBucket && bboxContains(last.bbox, view)) {
    renderList();
    return;
  }

  state.abort?.abort();
  const ctrl = new AbortController();
  state.abort = ctrl;
  const seq = ++state.reqSeq;
  const fetchBbox = padBbox(view, 0.25);
  setStatus('更新中…', true);

  try {
    if (mode === 'agg') {
      const cells = await gridClusters(fetchBbox, Math.floor(zoom), state.filters, ctrl.signal);
      if (seq !== state.reqSeq) return;
      state.geo = { agg: cellsToGeoJSON(cells), stores: EMPTY };
      applyGeo();
      const total = cells.reduce((s, c) => s + Number(c.store_count), 0);
      state.last = { key, bbox: fetchBbox, complete: true, mode, zoomBucket };
      state.mode = mode;
      state.aggTotal = total;
      state.aggCells = cells;
      setStatus(total ? `此區域約 <b>${total.toLocaleString()}</b> 間店・放大查看店家` : '此區域沒有符合條件的店家');
    } else {
      const { stores, total } = await searchStores(fetchBbox, state.filters, ctrl.signal);
      if (seq !== state.reqSeq) return;
      state.storesById = new Map(stores.map((s) => [s.id, s]));
      if (state.selectedStore && !state.storesById.has(state.selectedStore.id)) {
        state.storesById.set(state.selectedStore.id, state.selectedStore);
      }
      state.geo = { stores: storesToGeoJSON([...state.storesById.values()]), agg: EMPTY };
      applyGeo();
      const complete = total <= stores.length;
      state.last = { key, bbox: fetchBbox, complete, mode, zoomBucket };
      state.mode = mode;
      state.total = total;
      setStatus(complete
        ? `找到 <b>${total.toLocaleString()}</b> 間店`
        : `共 <b>${total.toLocaleString()}</b> 間・顯示最近 ${stores.length} 間，放大看更多`);
    }
    renderList();
  } catch (err) {
    if (err.name === 'AbortError') return;
    console.error(err);
    setStatus('⚠️ 資料載入失敗，請稍後再試');
  }
}

function applyGeo() {
  map.getSource('stores')?.setData(state.geo.stores);
  map.getSource('agg')?.setData(state.geo.agg);
}

function bindMapEvents() {
  const pointer = (on) => () => { map.getCanvas().style.cursor = on ? 'pointer' : ''; };
  for (const l of ['store-point', 'clusters', 'agg-circle']) {
    map.on('mouseenter', l, pointer(true));
    map.on('mouseleave', l, pointer(false));
  }

  map.on('click', 'clusters', async (e) => {
    const f = e.features[0];
    const zoom = await map.getSource('stores').getClusterExpansionZoom(f.properties.cluster_id);
    map.easeTo({ center: f.geometry.coordinates, zoom: Math.min(zoom + 0.2, 18) });
  });

  map.on('click', 'agg-circle', (e) => {
    const f = e.features[0];
    const z = map.getZoom();
    map.flyTo({ center: f.geometry.coordinates, zoom: z < 8 ? Math.min(z + 3, 10.5) : CONFIG.aggregateBelowZoom + 1.2, speed: 1.6 });
  });

  map.on('click', 'store-point', (e) => {
    const f = e.features[0];
    const s = state.storesById.get(f.properties.id);
    if (s) selectStore(s, { fly: false });
  });
}

function selectStore(store, { fly = true, fromLink = false } = {}) {
  state.selectedId = store.id;
  state.selectedStore = store;
  setSelected(map, store.id);
  openDrawer(store);
  notifyAdMobStoreView();
  syncUrl();
  if (fly) map.easeTo({ center: [store.lng, store.lat], zoom: Math.max(map.getZoom(), 15.5), duration: 600 });
  if (state.autoGmaps && !fromLink) window.open(googleMapsUrl(store), '_blank', 'noopener');
  if (window.matchMedia('(max-width: 820px)').matches) document.body.classList.remove('sidebar-open');
}

onDrawerClose(() => {
  state.selectedId = null;
  state.selectedStore = null;
  setSelected(map, null);
  syncUrl();
});

// ---------------------------------------------------------------------------
//  左側列表
// ---------------------------------------------------------------------------
function renderList() {
  const ul = $('storeList');
  const countEl = $('resultCount');
  if (state.mode === 'agg') {
    const byCity = {};
    for (const c of state.aggCells || []) if (c.city) byCity[c.city] = (byCity[c.city] || 0) + Number(c.store_count);
    const top = Object.entries(byCity).sort((a, b) => b[1] - a[1]).slice(0, 12);
    countEl.textContent = state.aggTotal ? `約 ${state.aggTotal.toLocaleString()} 間` : '0 間';
    ul.innerHTML = `<li class="hint">放大地圖（縮放 ≥ ${CONFIG.aggregateBelowZoom}）即可看到店家列表，或點選城市：</li>`
      + top.map(([city, n]) => `<li class="city-row" data-city="${h(city)}"><span>📍 ${h(city)}</span><span class="muted">${n.toLocaleString()} 間</span></li>`).join('');
    return;
  }

  const [w, s, e, n] = currentBbox();
  const c = map.getCenter();
  const visible = [];
  for (const st of state.storesById.values()) {
    if (st.lng >= w && st.lng <= e && st.lat >= s && st.lat <= n) visible.push(st);
  }
  visible.sort((a, b) => (b.has_coupon - a.has_coupon)
    || (((a.lng - c.lng) ** 2 + (a.lat - c.lat) ** 2) - ((b.lng - c.lng) ** 2 + (b.lat - c.lat) ** 2)));
  countEl.textContent = `${visible.length.toLocaleString()} 間${state.last && !state.last.complete ? '+' : ''}`;
  if (!visible.length) {
    ul.innerHTML = '<li class="hint">此視野內沒有符合條件的店家，試著移動地圖或放寬篩選。</li>';
    return;
  }
  const now = jstNow().time;
  ul.innerHTML = visible.slice(0, 80).map((st) => {
    const cat = CATEGORY_MAP[st.category] || CATEGORY_MAP.other;
    const open = isOpenAt(st, now);
    return `<li class="store-row${st.id === state.selectedId ? ' active' : ''}" data-id="${st.id}">
      <i class="dot" style="background:${cat.color}"></i>
      <div class="sr-main">
        <div class="sr-name">${h(st.name)}</div>
        <div class="sr-meta">${h(cat.label)} · ${h(st.area || st.city || '')}${open === true ? ' · <span class="ok-t">營業中</span>' : open === false ? ' · <span class="bad-t">已打烊</span>' : ''}</div>
      </div>
      ${st.has_coupon ? `<span class="pill gold sm">${h(st.coupon?.discount || '優惠')}</span>` : ''}
    </li>`;
  }).join('') + (visible.length > 80 ? `<li class="hint">還有 ${visible.length - 80} 間，請放大地圖或加入篩選條件</li>` : '');
}

$('storeList').addEventListener('click', (e) => {
  const row = e.target.closest('.store-row');
  if (row) {
    const s = state.storesById.get(Number(row.dataset.id)) || state.storesById.get(row.dataset.id);
    if (s) selectStore(s);
    return;
  }
  const cityRow = e.target.closest('.city-row');
  if (cityRow) { $('citySelect').value = cityRow.dataset.city; onCityChange(); }
});

// ---------------------------------------------------------------------------
//  Filter 面板
// ---------------------------------------------------------------------------
function onFiltersChanged() {
  syncUrl();
  debouncedRefresh.cancel();
  refresh(true);
  updateResetVisibility();
}

function updateResetVisibility() {
  const f = state.filters;
  const active = f.city || f.area || f.categories.length || f.refundProviders.length || f.hours !== 'all' || f.couponOnly || f.keywords.length;
  $('resetFilters').classList.toggle('attn', Boolean(active));
}

function fillCities() {
  const sel = $('citySelect');
  sel.innerHTML = '<option value="">全部城市</option>'
    + state.cities.map((c) => `<option value="${h(c.name)}">${h(c.name)}${c.count ? `（${c.count}）` : ''}</option>`).join('');
  sel.value = state.filters.city;
  fillAreas();
}

function fillAreas() {
  const sel = $('areaSelect');
  const city = state.cities.find((c) => c.name === state.filters.city);
  sel.disabled = !city;
  sel.innerHTML = '<option value="">全部商圈</option>'
    + (city?.areas || []).map((a) => `<option value="${h(a.name)}">${h(a.name)}${a.count ? `（${a.count}）` : ''}</option>`).join('');
  sel.value = state.filters.area;
}

function onCityChange() {
  state.filters.city = $('citySelect').value;
  state.filters.area = '';
  fillAreas();
  const city = state.cities.find((c) => c.name === state.filters.city);
  if (city) map.flyTo({ center: city.center, zoom: city.zoom || 12, speed: 1.6 });
  onFiltersChanged();
}

$('citySelect').addEventListener('change', onCityChange);
$('areaSelect').addEventListener('change', () => {
  state.filters.area = $('areaSelect').value;
  const city = state.cities.find((c) => c.name === state.filters.city);
  const area = city?.areas.find((a) => a.name === state.filters.area);
  if (area) map.flyTo({ center: area.center, zoom: 15, speed: 1.6 });
  else if (city) map.flyTo({ center: city.center, zoom: city.zoom || 12 });
  onFiltersChanged();
});

function fillClosingHours() {
  const sel = $('hoursSelect');
  const opts = ['<option value="all">不限</option>', '<option value="24h">24 小時營業</option>'];
  // 17:00 ~ 03:00，每半小時一格
  for (let m = 17 * 60; m <= 27 * 60; m += 30) {
    const h24 = Math.floor(m / 60) % 24;
    const min = m % 60;
    const v = `${String(h24).padStart(2, '0')}:${String(min).padStart(2, '0')}`;
    opts.push(`<option value="${v}">${v}${m >= 24 * 60 ? '（跨夜）' : ''}</option>`);
  }
  sel.innerHTML = opts.join('');
}

$('hoursSelect').addEventListener('change', (e) => { state.filters.hours = e.target.value; onFiltersChanged(); });

function renderChips() {
  $('categoryChips').innerHTML = CATEGORIES.map((c) => `
    <button class="chip${state.filters.categories.includes(c.id) ? ' on' : ''}" data-cat="${c.id}" style="--c:${c.color}">
      <i></i>${h(c.label)}
    </button>`).join('');
  $('providerChips').innerHTML = REFUND_PROVIDERS.map((p) => `
    <button class="chip${state.filters.refundProviders.includes(p.id) ? ' on' : ''}" data-provider="${p.id}" style="--c:${p.color}">
      <i></i>${h(p.label)}
    </button>`).join('');
}
$('providerChips').addEventListener('click', (e) => {
  const b = e.target.closest('.chip');
  if (!b) return;
  const id = b.dataset.provider;
  const set = new Set(state.filters.refundProviders);
  set.has(id) ? set.delete(id) : set.add(id);
  state.filters.refundProviders = [...set];
  b.classList.toggle('on');
  onFiltersChanged();
});
$('categoryChips').addEventListener('click', (e) => {
  const b = e.target.closest('.chip');
  if (!b) return;
  const id = b.dataset.cat;
  const set = new Set(state.filters.categories);
  set.has(id) ? set.delete(id) : set.add(id);
  state.filters.categories = [...set];
  b.classList.toggle('on');
  onFiltersChanged();
});

$('couponOnly').addEventListener('change', (e) => { state.filters.couponOnly = e.target.checked; onFiltersChanged(); });
$('autoGmaps').addEventListener('change', (e) => {
  state.autoGmaps = e.target.checked;
  localStorage.setItem('autoGmaps', state.autoGmaps ? '1' : '0');
  toast(state.autoGmaps ? '點擊店家時將同時開啟 Google Maps' : '已關閉自動開啟 Google Maps');
});

const onKeyword = debounce(() => {
  const kws = parseKeywords($('keyword').value);
  if (JSON.stringify(kws) === JSON.stringify(state.filters.keywords)) return;
  state.filters.keywords = kws;
  onFiltersChanged();
}, CONFIG.keywordDebounceMs);
$('keyword').addEventListener('input', onKeyword);
$('keyword').addEventListener('keydown', (e) => { if (e.key === 'Enter') { onKeyword.cancel(); onKeyword(); } });
$('clearKeyword').addEventListener('click', () => { $('keyword').value = ''; onKeyword(); $('keyword').focus(); });

$('resetFilters').addEventListener('click', () => {
  Object.assign(state.filters, { city: '', area: '', categories: [], refundProviders: [], hours: 'all', couponOnly: false, keywords: [] });
  syncControls();
  onFiltersChanged();
});

function syncControls() {
  const f = state.filters;
  $('keyword').value = f.keywords.join(' ');
  $('hoursSelect').value = f.hours;
  $('couponOnly').checked = f.couponOnly;
  $('autoGmaps').checked = state.autoGmaps;
  renderChips();
  fillCities();
  updateResetVisibility();
}

// ---------------------------------------------------------------------------
//  其他 UI
// ---------------------------------------------------------------------------
function renderLegend() {
  $('legendBody').innerHTML = CATEGORIES.map((c) => `<div><i style="background:${c.color}"></i>${h(c.label)}</div>`).join('')
    + '<div class="lg-coupon"><i class="ring"></i>金框／金點＝有優惠券</div>';
}
$('legendToggle').addEventListener('click', () => {
  const el = $('legend');
  el.classList.toggle('collapsed');
  $('legendToggle').setAttribute('aria-expanded', String(!el.classList.contains('collapsed')));
});

function tickClock() {
  $('jstClock').textContent = `日本時間 ${jstNow().time.slice(0, 5)}`;
}

$('openAbout').addEventListener('click', (e) => { e.preventDefault(); openTemplate('tpl-about'); });
$('reportNew').addEventListener('click', () => openReport(null, '新增店家'));
$('openSidebar').addEventListener('click', () => document.body.classList.add('sidebar-open'));
$('closeSidebar').addEventListener('click', () => document.body.classList.remove('sidebar-open'));

// ---------------------------------------------------------------------------
//  啟動
// ---------------------------------------------------------------------------
(async function init() {
  $('dataMode').innerHTML = HAS_SUPABASE ? '<span class="ok-t">● 即時資料</span>' : '<span class="warn-t">● 示範資料模式</span>';
  if (!HAS_SUPABASE) console.info('[config] 未設定 VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY，使用示範資料');
  if (!HAS_PMTILES) console.info('[config] 未設定 VITE_PMTILES_URL，使用 OpenFreeMap 公開樣式');
  if (window.matchMedia('(max-width: 820px)').matches) {
    $('legend').classList.add('collapsed');
    $('legendToggle').setAttribute('aria-expanded', 'false');
  }
  renderLegend();
  fillClosingHours();
  renderAllAds();
  tickClock();
  setInterval(tickClock, 30_000);
  state.cities = await getFilterOptions();
  syncControls();
  if (!location.hash.includes('map=') && !params.get('store')) {
    const city = state.cities.find((c) => c.name === state.filters.city);
    if (city) map.jumpTo({ center: city.center, zoom: city.zoom || 12 });
  }
})();
