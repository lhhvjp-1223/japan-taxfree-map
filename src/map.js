// =============================================================================
//  MapLibre GL JS + Protomaps PMTiles：底圖與 WebGL 店家圖層
// =============================================================================
import * as maplibregl from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import maplibreWorkerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url';
import { Protocol } from 'pmtiles';
import { layers, namedFlavor } from '@protomaps/basemaps';
import { CONFIG, HAS_PMTILES, CATEGORIES, DEFAULT_VIEW } from './config.js';
import { toast } from './utils.js';
import { t, storeDisplayName } from './i18n.js';

maplibregl.setWorkerUrl(maplibreWorkerUrl);

const FONT = ['Noto Sans Regular'];
const COUPON_GOLD = '#f5b301';
const EMPTY = { type: 'FeatureCollection', features: [] };

// 註冊 pmtiles:// 協定（只需一次）
const protocol = new Protocol();
maplibregl.addProtocol('pmtiles', protocol.tile);

function protomapsStyle() {
  return {
    version: 8,
    glyphs: 'https://protomaps.github.io/basemaps-assets/fonts/{fontstack}/{range}.pbf',
    sprite: `https://protomaps.github.io/basemaps-assets/sprites/v4/${CONFIG.mapFlavor}`,
    sources: {
      protomaps: {
        type: 'vector',
        url: `pmtiles://${CONFIG.pmtilesUrl}`,
        attribution: '<a href="https://protomaps.com" target="_blank">Protomaps</a> © <a href="https://openstreetmap.org/copyright" target="_blank">OpenStreetMap</a>',
      },
    },
    layers: layers('protomaps', namedFlavor(CONFIG.mapFlavor), { lang: CONFIG.mapLang }),
  };
}

// 分類 → 顏色（WebGL match 表達式）
const categoryColor = (prop) => [
  'match', ['get', prop],
  ...CATEGORIES.flatMap((c) => [c.id, c.color]),
  '#64748b',
];

export function createMap(container) {
  let usingFallback = !HAS_PMTILES;
  const map = new maplibregl.Map({
    container,
    style: HAS_PMTILES ? protomapsStyle() : CONFIG.fallbackStyleUrl,
    center: DEFAULT_VIEW.center,
    zoom: DEFAULT_VIEW.zoom,
    minZoom: 4,
    maxZoom: 19,
    hash: 'map',
    dragRotate: false,
    pitchWithRotate: false,
    renderWorldCopies: false,
    attributionControl: { compact: true },
    // CJK 字形在瀏覽器本地繪製，免下載大型字型檔
    localIdeographFontFamily: '"Noto Sans TC", "Noto Sans JP", "PingFang TC", "Hiragino Sans", "Microsoft JhengHei", sans-serif',
  });
  map.touchZoomRotate.disableRotation();

  map.addControl(new maplibregl.NavigationControl({ showCompass: false }), 'top-right');
  const geolocate = new maplibregl.GeolocateControl({
    positionOptions: { enableHighAccuracy: true },
    trackUserLocation: true,
  });
  geolocate.on('error', () => toast(t('geoError')));
  map.addControl(geolocate, 'top-right');
  map.addControl(new maplibregl.ScaleControl({ unit: 'metric' }), 'bottom-right');

  // R2 / PMTiles 無法讀取時（CORS、網址錯誤）自動退回公開樣式
  map.on('error', (e) => {
    const msg = String(e?.error?.message || '');
    if (!usingFallback && (e.sourceId === 'protomaps' || /pmtiles/i.test(msg))) {
      usingFallback = true;
      console.warn('[map] PMTiles 載入失敗，改用 OpenFreeMap：', msg);
      toast(t('tileFallback'));
      map.setStyle(CONFIG.fallbackStyleUrl);
    }
  });

  return map;
}

/** 在樣式載入後加入店家圖層（setStyle 後會重新呼叫） */
export function addStoreLayers(map, data = {}) {
  if (map.getSource('stores')) return;

  // ---------- 低縮放：ST_SnapToGrid 聚合 ----------
  map.addSource('agg', { type: 'geojson', data: data.agg || EMPTY });
  map.addLayer({
    id: 'agg-circle', type: 'circle', source: 'agg',
    paint: {
      'circle-color': categoryColor('top_category'),
      'circle-opacity': 0.82,
      'circle-radius': ['interpolate', ['linear'], ['sqrt', ['get', 'store_count']], 1, 11, 10, 18, 30, 28, 80, 40],
      // 金色外框 = 此區有可用優惠券
      'circle-stroke-width': ['case', ['>', ['get', 'coupon_count'], 0], 3.5, 2.5],
      'circle-stroke-color': ['case', ['>', ['get', 'coupon_count'], 0], COUPON_GOLD, '#ffffff'],
    },
  });
  map.addLayer({
    id: 'agg-label', type: 'symbol', source: 'agg',
    layout: {
      'text-field': ['get', 'label'], 'text-font': FONT,
      'text-size': ['interpolate', ['linear'], ['sqrt', ['get', 'store_count']], 1, 11, 30, 14, 80, 16],
      'text-allow-overlap': true, 'text-ignore-placement': true,
    },
    paint: { 'text-color': '#fff', 'text-halo-color': 'rgba(0,0,0,.25)', 'text-halo-width': 1 },
  });

  // ---------- 高縮放：GeoJSON cluster ----------
  map.addSource('stores', {
    type: 'geojson',
    data: data.stores || EMPTY,
    cluster: true,
    clusterMaxZoom: 15,
    clusterRadius: 46,
    clusterProperties: { coupons: ['+', ['case', ['get', 'has_coupon'], 1, 0]] },
    promoteId: 'id',
  });
  map.addLayer({
    id: 'clusters', type: 'circle', source: 'stores', filter: ['has', 'point_count'],
    paint: {
      'circle-color': ['step', ['get', 'point_count'], '#fb7185', 10, '#f43f5e', 50, '#e11d48', 150, '#9f1239'],
      'circle-radius': ['step', ['get', 'point_count'], 15, 10, 19, 50, 24, 150, 30],
      'circle-stroke-width': 3.5,
      'circle-stroke-color': ['case', ['>', ['get', 'coupons'], 0], COUPON_GOLD, 'rgba(255,255,255,.9)'],
    },
  });
  map.addLayer({
    id: 'cluster-count', type: 'symbol', source: 'stores', filter: ['has', 'point_count'],
    layout: {
      'text-field': ['get', 'point_count_abbreviated'], 'text-font': FONT, 'text-size': 13,
      'text-allow-overlap': true, 'text-ignore-placement': true,
    },
    paint: { 'text-color': '#fff' },
  });
  map.addLayer({
    id: 'store-coupon-halo', type: 'circle', source: 'stores',
    filter: ['all', ['!', ['has', 'point_count']], ['get', 'has_coupon']],
    paint: {
      'circle-color': 'rgba(245,179,1,.18)', 'circle-stroke-color': COUPON_GOLD, 'circle-stroke-width': 2,
      'circle-radius': ['interpolate', ['linear'], ['zoom'], 11, 9, 16, 14],
    },
  });
  map.addLayer({
    id: 'store-point', type: 'circle', source: 'stores', filter: ['!', ['has', 'point_count']],
    paint: {
      'circle-color': ['case', ['==', ['get', 'is_tax_free'], false], '#111827', categoryColor('category')],
      'circle-radius': ['interpolate', ['linear'], ['zoom'], 11, 5, 16, 8.5],
      'circle-stroke-width': 2,
      'circle-stroke-color': '#ffffff',
    },
  });
  map.addLayer({
    id: 'store-coupon-dot', type: 'circle', source: 'stores',
    filter: ['all', ['!', ['has', 'point_count']], ['get', 'has_coupon']],
    paint: {
      'circle-color': COUPON_GOLD, 'circle-radius': ['interpolate', ['linear'], ['zoom'], 11, 2.5, 16, 4],
      'circle-stroke-width': 1.2, 'circle-stroke-color': '#fff',
      'circle-translate': ['interpolate', ['linear'], ['zoom'], 11, ['literal', [4, -4]], 16, ['literal', [7, -7]]],
    },
  });
  map.addLayer({
    id: 'store-selected', type: 'circle', source: 'stores',
    filter: ['==', ['get', 'id'], -1],
    paint: {
      'circle-color': 'rgba(0,0,0,0)', 'circle-radius': ['interpolate', ['linear'], ['zoom'], 11, 11, 16, 16],
      'circle-stroke-width': 3, 'circle-stroke-color': '#111827',
    },
  });
  map.addLayer({
    id: 'store-label', type: 'symbol', source: 'stores', minzoom: 15,
    filter: ['!', ['has', 'point_count']],
    layout: {
      'text-field': ['get', 'name'], 'text-font': FONT, 'text-size': 11.5,
      'text-offset': [0, 1.25], 'text-anchor': 'top', 'text-optional': true, 'text-max-width': 9,
    },
    paint: { 'text-color': '#1f2937', 'text-halo-color': '#fff', 'text-halo-width': 1.6 },
  });
}

export function setSelected(map, id) {
  if (map.getLayer('store-selected')) map.setFilter('store-selected', ['==', ['get', 'id'], id ?? -1]);
}

export function storesToGeoJSON(stores) {
  return {
    type: 'FeatureCollection',
    features: stores.map((s) => ({
      type: 'Feature',
      geometry: { type: 'Point', coordinates: [s.lng, s.lat] },
      properties: { id: s.id, name: storeDisplayName(s), category: s.category || 'other', has_coupon: !!s.has_coupon, is_tax_free: !!s.is_tax_free },
    })),
  };
}

const abbreviate = (n) => (n >= 10000 ? `${Math.round(n / 1000)}k` : n >= 1000 ? `${(n / 1000).toFixed(1)}k` : String(n));

export function cellsToGeoJSON(cells) {
  return {
    type: 'FeatureCollection',
    features: cells.map((c) => ({
      type: 'Feature',
      geometry: { type: 'Point', coordinates: [Number(c.lng), Number(c.lat)] },
      properties: {
        cell_id: c.cell_id, store_count: Number(c.store_count), coupon_count: Number(c.coupon_count),
        top_category: c.top_category || 'other', city: c.city, label: abbreviate(Number(c.store_count)),
      },
    })),
  };
}

export { EMPTY };
