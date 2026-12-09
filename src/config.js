// =============================================================================
//  全域設定 — 所有敏感值都從 Vite 環境變數（.env / Cloudflare Pages 環境變數）讀取
// =============================================================================
const env = import.meta.env;

export const CONFIG = {
  // ---- Supabase（未設定時自動使用示範資料）----
  supabaseUrl: (env.VITE_SUPABASE_URL || '').replace(/\/$/, ''),
  supabaseAnonKey: env.VITE_SUPABASE_ANON_KEY || '',

  // ---- 底圖 ----
  // 例：https://tiles.example.com/japan.pmtiles（Cloudflare R2 公開網址 / 自訂網域）
  pmtilesUrl: env.VITE_PMTILES_URL || '',
  mapLang: env.VITE_MAP_LANG || 'ja',
  mapFlavor: env.VITE_MAP_FLAVOR || 'light', // light | white | grayscale | dark | black
  fallbackStyleUrl: env.VITE_FALLBACK_STYLE_URL || 'https://tiles.openfreemap.org/styles/liberty',

  // ---- Google Form 預填回報 ----
  // 表單「取得預先填入的連結」後，把 entry.xxxxx 編號填入下列變數
  googleForm: {
    url: env.VITE_GOOGLE_FORM_URL || '', // https://docs.google.com/forms/d/e/XXXX/viewform
    entryStoreId: env.VITE_GF_ENTRY_STORE_ID || '',
    entryStoreName: env.VITE_GF_ENTRY_STORE_NAME || '',
    entryAddress: env.VITE_GF_ENTRY_ADDRESS || '',
    entryIssue: env.VITE_GF_ENTRY_ISSUE || '',
  },

  // ---- 廣告（Web：Google AdSense；App WebView 封裝：AdMob Bridge）----
  adsenseClient: env.VITE_ADSENSE_CLIENT || '', // ca-pub-XXXXXXXXXXXXXXXX
  adsenseSlots: {
    sidebar: env.VITE_ADSENSE_SLOT_SIDEBAR || '',
    drawer: env.VITE_ADSENSE_SLOT_DRAWER || '',
    banner: env.VITE_ADSENSE_SLOT_BANNER || '',
  },
  admobInterstitialEvery: Number(env.VITE_ADMOB_INTERSTITIAL_EVERY || 0), // 0 = 停用；例如設 5 代表每查看 5 間店觸發一次插頁廣告（僅在原生 App WebView 內生效）

  // ---- 效能參數 ----
  aggregateBelowZoom: 11, // zoom < 11 使用 ST_SnapToGrid 聚合統計
  maxStores: 500,
  moveDebounceMs: 300,
  keywordDebounceMs: 350,
};

export const HAS_SUPABASE = Boolean(CONFIG.supabaseUrl && CONFIG.supabaseAnonKey);
export const HAS_PMTILES = Boolean(CONFIG.pmtilesUrl);

// 分類：顏色同時用於 WebGL 圖層與 UI
export const CATEGORIES = [
  { id: 'drugstore', label: '藥妝', color: '#e11d48' },
  { id: 'electronics', label: '電器', color: '#2563eb' },
  { id: 'department', label: '百貨公司', color: '#9333ea' },
  { id: 'variety', label: '雜貨・折扣', color: '#f59e0b' },
  { id: 'fashion', label: '服飾', color: '#059669' },
  { id: 'character', label: '動漫・角色', color: '#ec4899' },
  { id: 'supermarket', label: '超市', color: '#65a30d' },
  { id: 'outlet', label: 'Outlet', color: '#0891b2' },
  { id: 'other', label: '其他', color: '#64748b' },
];
export const CATEGORY_MAP = Object.fromEntries(CATEGORIES.map((c) => [c.id, c]));

export const REFUND_METHODS = {
  register: '收銀台直接免稅',
  counter: '店內退稅櫃台',
  refund_agent: '委託退稅機構',
  airport: '出境時機場退稅',
};

export const REFUND_PROVIDERS = [
  { id: 'global_blue', label: 'Global Blue', color: '#0284c7' },
  { id: 'j_taxrefund', label: 'J-TaxRefund', color: '#7c3aed' },
  { id: 'jprefund', label: 'JPrefund', color: '#0d9488' },
  { id: 'pie_vat', label: 'PIE VAT', color: '#ea580c' },
  { id: 'other', label: '其他', color: '#64748b' },
];
export const REFUND_PROVIDER_MAP = Object.fromEntries(REFUND_PROVIDERS.map((p) => [p.id, p]));

export const FEE_TYPES = {
  free: { label: '免手續費', cls: 'ok' },
  fee: { label: '收手續費', cls: 'warn' },
  unknown: { label: '手續費未知', cls: 'muted' },
};

// 城市與商圈（下拉連動、快速移動用）。連上 Supabase 後會以 get_filter_options 的實際資料補齊。
export const CITIES = [
  { name: '東京', center: [139.7454, 35.6812], zoom: 11.5, areas: [
    { name: '新宿', center: [139.7003, 35.6909] }, { name: '澀谷', center: [139.7005, 35.6595] },
    { name: '銀座', center: [139.765, 35.6717] }, { name: '池袋', center: [139.7109, 35.7295] },
    { name: '秋葉原', center: [139.7731, 35.6984] }, { name: '上野', center: [139.7745, 35.7101] },
    { name: '淺草', center: [139.7967, 35.7119] }, { name: '原宿・表參道', center: [139.7027, 35.6702] },
    { name: '東京車站', center: [139.7671, 35.6812] }, { name: '台場', center: [139.7759, 35.6262] },
  ] },
  { name: '大阪', center: [135.5023, 34.6837], zoom: 12, areas: [
    { name: '心齋橋', center: [135.5011, 34.6745] }, { name: '難波', center: [135.5012, 34.6655] },
    { name: '梅田', center: [135.4959, 34.7025] }, { name: '天王寺', center: [135.5133, 34.6466] },
    { name: '日本橋', center: [135.506, 34.6618] },
  ] },
  { name: '京都', center: [135.7681, 35.0116], zoom: 12.5, areas: [
    { name: '河原町・四條', center: [135.769, 35.0037] }, { name: '京都車站', center: [135.7588, 34.9858] },
    { name: '祇園', center: [135.7752, 35.0037] },
  ] },
  { name: '橫濱', center: [139.63, 35.4606], zoom: 12.5, areas: [
    { name: '橫濱車站', center: [139.622, 35.466] }, { name: '港未來', center: [139.632, 35.457] },
  ] },
  { name: '名古屋', center: [136.8966, 35.1709], zoom: 12.5, areas: [
    { name: '名古屋車站', center: [136.8815, 35.1709] }, { name: '榮', center: [136.9089, 35.1681] },
  ] },
  { name: '福岡', center: [130.4017, 33.5902], zoom: 12.5, areas: [
    { name: '天神', center: [130.3989, 33.5911] }, { name: '博多', center: [130.4207, 33.5902] },
    { name: '中洲', center: [130.4045, 33.5937] },
  ] },
  { name: '札幌', center: [141.3545, 43.0621], zoom: 12.5, areas: [
    { name: '札幌車站', center: [141.3508, 43.0687] }, { name: '大通', center: [141.3548, 43.0607] },
    { name: '薄野', center: [141.353, 43.0553] },
  ] },
  { name: '神戶', center: [135.195, 34.695], zoom: 13, areas: [{ name: '三宮', center: [135.195, 34.695] }] },
  { name: '沖繩', center: [127.72, 26.26], zoom: 11, areas: [
    { name: '國際通', center: [127.687, 26.215] }, { name: '美國村', center: [127.757, 26.316] },
  ] },
  { name: '仙台', center: [140.8824, 38.2602], zoom: 13, areas: [{ name: '仙台車站', center: [140.8824, 38.2602] }] },
  { name: '廣島', center: [132.4596, 34.3963], zoom: 13, areas: [{ name: '紙屋町・八丁堀', center: [132.4596, 34.3963] }] },
  { name: '金澤', center: [136.648, 36.578], zoom: 13, areas: [{ name: '香林坊', center: [136.648, 36.578] }] },
  { name: '鹿兒島', center: [130.542, 31.585], zoom: 13, areas: [{ name: '天文館', center: [130.542, 31.585] }] },
];

export const JAPAN_BOUNDS = [[122.5, 23.8], [146.5, 46.0]];
export const DEFAULT_VIEW = { center: [137.5, 36.4], zoom: 4.8 };

// 聯盟行銷（未設定 AdSense 時顯示；請替換成你的推廣連結）
export const AFFILIATES = [
  { title: '日本 eSIM 上網卡', desc: '落地即用，免換卡・吃到飽方案', cta: '查看方案', url: 'https://www.klook.com/', tag: 'Klook' },
  { title: 'JR Pass／地區周遊券', desc: '新幹線・特急無限搭乘', cta: '立即預訂', url: 'https://www.kkday.com/', tag: 'KKday' },
  { title: '海外刷卡回饋信用卡', desc: '日本消費最高 5% 回饋', cta: '了解更多', url: '#', tag: '推薦' },
  { title: '日本飯店早鳥優惠', desc: '熱門商圈步行可達住宿', cta: '找飯店', url: 'https://www.agoda.com/', tag: 'Agoda' },
];
