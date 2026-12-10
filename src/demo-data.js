// =============================================================================
//  示範資料（未設定 Supabase 時使用）— 依商圈中心點以固定亂數種子產生，
//  座標與地址皆為示意，並非真實店址。
// =============================================================================
import { CITIES } from './config.js';

export const DEMO_BRANDS = [
  { id: 1, name: '唐吉訶德', name_ja: 'ドン・キホーテ', name_en: 'Don Quijote', category: 'variety', refund_method: 'counter', refund_provider: 'global_blue', fee_type: 'fee', fee_note: '退稅金額約 1.55% 手續費', website: 'https://www.donki.com/', weight: 1.2, hours: [['24h'], ['09:00', '03:00'], ['10:00', '02:00']],
    coupon: { title: '滿 ¥10,000 現折 5%', discount: '5% OFF', code: 'DQTAXFREE5', url: 'https://www.donki.com/', expires: '2027-03-31', conditions: '免稅後金額滿 ¥10,000（未稅）適用，結帳前出示護照與本頁面。部分商品除外。' } },
  { id: 2, name: 'Bic Camera', name_ja: 'ビックカメラ', name_en: 'BicCamera', category: 'electronics', refund_method: 'register', refund_provider: 'j_taxrefund', fee_type: 'free', website: 'https://www.biccamera.com/', weight: 0.7, hours: [['10:00', '21:00'], ['10:00', '22:00']],
    coupon: { title: '免稅 10% + 最高 7% 折扣', discount: '最高 7% OFF', code: 'BIC7OFF', url: 'https://www.biccamera.com/', expires: '2027-06-30', conditions: '藥妝・美妝 5%、電器・相機 7%。不可與其他優惠併用。' } },
  { id: 3, name: 'Yodobashi', name_ja: 'ヨドバシカメラ', name_en: 'Yodobashi Camera', category: 'electronics', refund_method: 'counter', refund_provider: 'other', fee_type: 'free', website: 'https://www.yodobashi.com/', weight: 0.4, hours: [['09:30', '22:00']], coupon: null },
  { id: 4, name: '松本清', name_ja: 'マツモトキヨシ', name_en: 'Matsumoto Kiyoshi', category: 'drugstore', refund_method: 'register', refund_provider: 'jprefund', fee_type: 'fee', fee_note: '部分店舖收取 1.55%', website: 'https://www.matsukiyo.co.jp/', weight: 1.3, hours: [['10:00', '22:00'], ['09:00', '23:00']],
    coupon: { title: '滿 ¥10,000 折 5%、¥30,000 折 7%', discount: '最高 7% OFF', code: 'MK2026TW', url: 'https://www.matsukiyo.co.jp/', expires: '2027-01-31', conditions: '以免稅後金額計算，菸酒、處方藥除外。' } },
  { id: 5, name: '大國藥妝', name_ja: 'ダイコクドラッグ', name_en: 'Daikoku Drug', category: 'drugstore', refund_method: 'register', refund_provider: 'pie_vat', fee_type: 'free', website: 'https://www.daikokudrug.com/', weight: 1.0, hours: [['09:00', '23:00'], ['10:00', '00:00']],
    coupon: { title: '免稅再享 5% OFF', discount: '5% OFF', code: 'DAIKOKU5', url: 'https://www.daikokudrug.com/', expires: '2027-12-31', conditions: '單筆免稅金額 ¥5,000（未稅）以上。' } },
  { id: 6, name: 'Sundrug', name_ja: 'サンドラッグ', name_en: 'Sundrug', category: 'drugstore', refund_method: 'register', refund_provider: 'j_taxrefund', fee_type: 'free', website: 'https://www.sundrug.co.jp/', weight: 0.9, hours: [['10:00', '22:00']],
    coupon: { title: '滿 ¥10,000 折 6%', discount: '6% OFF', code: 'SUN6OFF', url: '', expires: '2026-10-31', conditions: '已過期示範：此券不會出現在「僅顯示優惠券」結果中。' } },
  { id: 7, name: 'Cocokara Fine', name_ja: 'ココカラファイン', name_en: 'Cocokara Fine', category: 'drugstore', refund_method: 'register', refund_provider: 'jprefund', fee_type: 'free', weight: 0.8, hours: [['10:00', '21:00'], ['09:00', '22:00']],
    coupon: { title: '最高 7% OFF', discount: '7% OFF', code: 'COCO7', url: 'https://www.cocokarafine.co.jp/', expires: '2027-05-31', conditions: '滿 ¥30,000 享 7%；¥10,000 享 5%。' } },
  { id: 8, name: 'UNIQLO', name_ja: 'ユニクロ', name_en: 'UNIQLO', category: 'fashion', refund_method: 'register', refund_provider: 'j_taxrefund', fee_type: 'free', website: 'https://www.uniqlo.com/jp/', weight: 0.7, hours: [['10:00', '21:00']], coupon: null },
  { id: 9, name: 'GU', name_ja: 'ジーユー', name_en: 'GU', category: 'fashion', refund_method: 'register', refund_provider: 'j_taxrefund', fee_type: 'free', weight: 0.5, hours: [['10:00', '21:00']], coupon: null },
  { id: 10, name: 'LOFT', name_ja: 'ロフト', name_en: 'LOFT', category: 'variety', refund_method: 'counter', refund_provider: 'pie_vat', fee_type: 'free', website: 'https://www.loft.co.jp/', weight: 0.4, hours: [['11:00', '21:00']],
    coupon: { title: '免稅再折 5%', discount: '5% OFF', code: 'LOFT5', url: 'https://www.loft.co.jp/', expires: '2027-04-30', conditions: '於免稅櫃台出示。' } },
  { id: 11, name: 'Hands', name_ja: 'ハンズ', name_en: 'Hands', category: 'variety', refund_method: 'counter', refund_provider: 'pie_vat', fee_type: 'fee', fee_note: '1.55% 手續費', weight: 0.3, hours: [['10:00', '21:00']], coupon: null },
  { id: 12, name: '三越', name_ja: '三越', name_en: 'Mitsukoshi', category: 'department', refund_method: 'counter', refund_provider: 'global_blue', fee_type: 'fee', fee_note: '退稅金額 1.55% 手續費', website: 'https://www.mistore.jp/', weight: 0.2, hours: [['10:00', '20:00']],
    coupon: { title: '外國旅客 5% 優待卡', discount: '5% OFF', code: '', url: 'https://www.mistore.jp/', expires: '', conditions: '於服務台出示護照領取優待卡，部分品牌除外。' } },
  { id: 13, name: '高島屋', name_ja: '高島屋', name_en: 'Takashimaya', category: 'department', refund_method: 'counter', refund_provider: 'global_blue', fee_type: 'fee', fee_note: '退稅金額 1.55% 手續費', weight: 0.2, hours: [['10:00', '20:00']],
    coupon: { title: '5% 旅客優惠券', discount: '5% OFF', code: 'TKS-GUEST', url: 'https://www.takashimaya-global.com/', expires: '2027-02-28', conditions: '單筆滿 ¥3,000（未稅）。' } },
  { id: 14, name: '大丸', name_ja: '大丸', name_en: 'Daimaru', category: 'department', refund_method: 'counter', refund_provider: 'global_blue', fee_type: 'fee', weight: 0.2, hours: [['10:00', '20:00']],
    coupon: { title: 'Guest Coupon 5%', discount: '5% OFF', code: 'DAIMARU5', url: '', expires: '2027-03-31', conditions: '化妝品、食品部分品牌除外。' } },
  { id: 15, name: 'AEON', name_ja: 'イオン', name_en: 'AEON', category: 'supermarket', refund_method: 'counter', refund_provider: 'jprefund', fee_type: 'free', weight: 0.4, hours: [['09:00', '22:00'], ['10:00', '21:00']],
    coupon: { title: '免稅後再折 5%', discount: '5% OFF', code: 'AEON5', url: '', expires: '2027-08-31', conditions: '食品除外。' } },
  { id: 16, name: 'Yamada Denki', name_ja: 'ヤマダデンキ', name_en: 'Yamada Denki', category: 'electronics', refund_method: 'register', refund_provider: 'j_taxrefund', fee_type: 'free', weight: 0.4, hours: [['10:00', '21:00']], coupon: null },
  { id: 17, name: '寶可夢中心', name_ja: 'ポケモンセンター', name_en: 'Pokémon Center', category: 'character', refund_method: 'register', refund_provider: 'other', fee_type: 'free', weight: 0.12, hours: [['10:00', '20:00']], coupon: null },
  { id: 18, name: '無印良品', name_ja: '無印良品', name_en: 'MUJI', category: 'variety', refund_method: 'register', refund_provider: 'j_taxrefund', fee_type: 'free', weight: 0.5, hours: [['10:00', '21:00']], coupon: null },
  { id: 19, name: 'Animate', name_ja: 'アニメイト', name_en: 'animate', category: 'character', refund_method: 'register', refund_provider: 'other', fee_type: 'unknown', weight: 0.25, hours: [['10:00', '21:00']], coupon: null },
  { id: 20, name: '三井 Outlet Park', name_ja: '三井アウトレットパーク', name_en: 'Mitsui Outlet Park', category: 'outlet', refund_method: 'counter', refund_provider: 'global_blue', fee_type: 'fee', weight: 0.05, hours: [['10:00', '20:00']],
    coupon: { title: '外國旅客 Coupon Book', discount: '最高 10% OFF', code: 'MOP-TOURIST', url: '', expires: '2027-12-31', conditions: '於服務中心出示護照領取。' } },
];

const SUFFIXES = ['', '駅前', '東口', '西口', '南口', '北口', '本館', '2號', '中央', '通り', 'Annex', '新館'];
const PREF = { 東京: '東京都', 大阪: '大阪府', 京都: '京都府', 橫濱: '神奈川縣橫濱市', 名古屋: '愛知縣名古屋市', 福岡: '福岡縣福岡市', 札幌: '北海道札幌市', 神戶: '兵庫縣神戶市', 沖繩: '沖繩縣', 仙台: '宮城縣仙台市', 廣島: '廣島縣廣島市', 金澤: '石川縣金澤市', 鹿兒島: '鹿兒島縣鹿兒島市' };

// mulberry32：固定種子，確保每次載入示範資料一致
function rng(seed) {
  return function () {
    seed |= 0; seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function gauss(r) {
  return Math.sqrt(-2 * Math.log(r() || 1e-9)) * Math.cos(2 * Math.PI * r());
}

function pickWeighted(r, list) {
  const total = list.reduce((s, b) => s + b.weight, 0);
  let x = r() * total;
  for (const b of list) { if ((x -= b.weight) <= 0) return b; }
  return list[list.length - 1];
}

let cache = null;

export function getDemoStores() {
  if (cache) return cache;
  const r = rng(20261101);
  const stores = [];
  let id = 1;
  const bigCities = { 東京: 900, 大阪: 650 };
  for (const city of CITIES) {
    for (const area of city.areas) {
      const n = bigCities[city.name] ? Math.round(bigCities[city.name] / city.areas.length * 1.6) : 260;
      for (let i = 0; i < n; i++) {
        // 商圈核心密集 + 外圍稀疏，模擬真實分佈
        const spread = i % 5 === 0 ? 0.03 : 0.006;
        const lng = area.center[0] + gauss(r) * spread * 1.2;
        const lat = area.center[1] + gauss(r) * spread;
        const brand = pickWeighted(r, DEMO_BRANDS);
        const h = brand.hours[Math.floor(r() * brand.hours.length)];
        const is24 = h[0] === '24h';
        stores.push({
          id,
          external_id: `demo-${id}`,
          name: `${brand.name} ${area.name}${SUFFIXES[Math.floor(r() * SUFFIXES.length)]}店`,
          city: city.name,
          area: area.name,
          address: `${PREF[city.name] || ''} ${area.name}附近 ${Math.ceil(r() * 5)}-${Math.ceil(r() * 30)}-${Math.ceil(r() * 20)}（示範地址）`,
          opening_hours: is24 ? '24 小時營業' : `${h[0]} - ${h[1]}`,
          open_time: is24 ? null : h[0],
          close_time: is24 ? null : h[1],
          is_24h: is24,
          is_tax_free: true,
          refund_provider: brand.refund_provider,
          google_maps_url: null,
          google_place_id: null,
          phone: null,
          lat: +lat.toFixed(6),
          lng: +lng.toFixed(6),
          brand,
        });
        id++;
      }
    }
  }
  cache = stores;
  return stores;
}

export function getDemoBrand(id) {
  return DEMO_BRANDS.find((b) => b.id === id);
}
