// =============================================================================
//  廣告版位：
//  1) Web 瀏覽器：Google AdSense（設定 VITE_ADSENSE_CLIENT + VITE_ADSENSE_SLOT_*）
//     未設定 AdSense 時顯示聯盟行銷贊助卡片（src/config.js 的 AFFILIATES）
//  2) 原生 App WebView（Capacitor / Flutter / RN）：AdMob Bridge（window.AdMobBridge）
// =============================================================================
import { CONFIG, AFFILIATES } from './config.js';
import { escapeHtml } from './utils.js';

let adsenseLoaded = false;
let storeViewCount = 0;

function loadAdsense() {
  if (adsenseLoaded || !CONFIG.adsenseClient) return;
  adsenseLoaded = true;
  const s = document.createElement('script');
  s.async = true;
  s.crossOrigin = 'anonymous';
  s.src = `https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=${encodeURIComponent(CONFIG.adsenseClient)}`;
  document.head.appendChild(s);
}

let rot = Math.floor(Math.random() * AFFILIATES.length);

function affiliateCard(dismissible = false) {
  const a = AFFILIATES[rot++ % AFFILIATES.length];
  return `
    <div class="aff-wrap">
      <a class="aff-card" href="${escapeHtml(a.url)}" target="_blank" rel="sponsored noopener">
        <span class="aff-tag">贊助・${escapeHtml(a.tag)}</span>
        <strong>${escapeHtml(a.title)}</strong>
        <span class="muted">${escapeHtml(a.desc)}</span>
        <span class="aff-cta">${escapeHtml(a.cta)} →</span>
      </a>
      ${dismissible ? '<button class="ad-close" type="button" aria-label="關閉廣告">✕</button>' : ''}
    </div>`;
}

/** 渲染單一版位；slot = sidebar | drawer | banner */
export function renderAd(el) {
  if (!el) return;
  const slot = el.dataset.ad;
  const adSlotId = CONFIG.adsenseSlots[slot];
  if (CONFIG.adsenseClient) loadAdsense();

  if (CONFIG.adsenseClient && adSlotId) {
    el.innerHTML = `<span class="ad-label">廣告</span>
      ${slot === 'banner' ? '<button class="ad-close" type="button" aria-label="關閉廣告">✕</button>' : ''}
      <ins class="adsbygoogle" style="display:block" data-ad-client="${escapeHtml(CONFIG.adsenseClient)}"
        data-ad-slot="${escapeHtml(adSlotId)}" data-ad-format="${slot === 'banner' ? 'horizontal' : 'auto'}"
        data-full-width-responsive="true"></ins>`;
    try { (window.adsbygoogle = window.adsbygoogle || []).push({}); } catch (e) { console.warn('[adsense]', e); }
  } else {
    el.innerHTML = affiliateCard(slot === 'banner');
  }

  const closeBtn = el.querySelector('.ad-close');
  if (closeBtn) {
    closeBtn.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      el.hidden = true;
    });
  }
}

export function renderAllAds(root = document) {
  root.querySelectorAll('.ad-slot[data-ad]').forEach(renderAd);
}

/**
 * 若將本 Web App 封裝為 iOS/Android App（Capacitor / WebView），
 * 可由原生層注入 window.AdMobBridge 來顯示 AdMob 橫幅與插頁廣告。
 */
export function notifyAdMobStoreView() {
  if (!CONFIG.admobInterstitialEvery) return;
  storeViewCount += 1;
  if (storeViewCount % CONFIG.admobInterstitialEvery !== 0) return;
  const bridge = window.AdMobBridge || window.Capacitor?.Plugins?.AdMob;
  if (typeof bridge?.showInterstitial === 'function') {
    try { bridge.showInterstitial(); } catch (e) { console.warn('[admob]', e); }
  }
}
