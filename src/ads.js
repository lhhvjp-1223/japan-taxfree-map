// =============================================================================
//  廣告版位：
//  1) Web 瀏覽器：Google AdSense（設定 VITE_ADSENSE_CLIENT + VITE_ADSENSE_SLOT_*）
//     未設定時隱藏版位，不顯示任何假贊助卡片
//  2) 原生 App WebView（@capacitor-community/admob / window.AdMobBridge）：
//     設定 VITE_ADMOB_APP_ID / VITE_ADMOB_BANNER_ID / VITE_ADMOB_INTERSTITIAL_ID / VITE_ADMOB_INTERSTITIAL_EVERY
// =============================================================================
import { CONFIG } from './config.js';
import { escapeHtml } from './utils.js';

let adsenseLoaded = false;
let adsenseLayoutGuarded = false;
let admobInitialized = false;
let admobBannerShown = false;
let storeViewCount = 0;

function guardAdsenseLayout() {
  if (adsenseLayoutGuarded) return;
  adsenseLayoutGuarded = true;
  const targets = ['#app', '#sidebar', '.panel-scroll']
    .map((sel) => document.querySelector(sel))
    .filter(Boolean);
  const strip = (node) => {
    if (node.style.height) node.style.removeProperty('height');
    if (node.style.minHeight) node.style.removeProperty('min-height');
  };
  targets.forEach((node) => {
    strip(node);
    new MutationObserver(() => strip(node)).observe(node, {
      attributes: true,
      attributeFilter: ['style'],
    });
  });
}

function getAdMobBridge() {
  return window.AdMobBridge || window.Capacitor?.Plugins?.AdMob || null;
}

function loadAdsense() {
  if (adsenseLoaded || !CONFIG.adsenseClient) return;
  adsenseLoaded = true;
  if (document.querySelector('script[src*="adsbygoogle.js"]')) return;
  const s = document.createElement('script');
  s.async = true;
  s.crossOrigin = 'anonymous';
  s.src = `https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=${encodeURIComponent(CONFIG.adsenseClient)}`;
  document.head.appendChild(s);
}

export async function initAdMob() {
  if (admobInitialized) return;
  const bridge = getAdMobBridge();
  const { appId, bannerId, interstitialId } = CONFIG.admob;
  if (!bridge || (!appId && !bannerId && !interstitialId)) return;
  admobInitialized = true;

  try {
    if (typeof bridge.initialize === 'function') {
      await bridge.initialize(appId ? { appId } : {});
    }
    if (bannerId && typeof bridge.showBanner === 'function' && !admobBannerShown) {
      admobBannerShown = true;
      await bridge.showBanner({ adId: bannerId, position: 'BOTTOM_CENTER' });
    }
    if (interstitialId && typeof bridge.prepareInterstitial === 'function') {
      await bridge.prepareInterstitial({ adId: interstitialId });
    }
  } catch (e) {
    console.warn('[admob init]', e);
  }
}

/** 渲染單一版位；slot = sidebar | drawer | banner */
export function renderAd(el) {
  if (!el) return;
  const slot = el.dataset.ad;
  const bridge = getAdMobBridge();

  // 原生 WebView 內若有 AdMob Banner，交由原生層顯示並隱藏 Web banner 版位避免重疊
  if (bridge && slot === 'banner' && CONFIG.admob.bannerId) {
    initAdMob();
    el.innerHTML = '';
    el.hidden = true;
    return;
  }

  const adSlotId = CONFIG.adsenseSlots[slot];
  if (CONFIG.adsenseClient) loadAdsense();

  if (CONFIG.adsenseClient && adSlotId) {
    el.hidden = false;
    // 隱藏中的版位（例如桌面版下的 .only-mobile banner）不呼叫 push，避免 availableWidth=0 錯誤
    if (getComputedStyle(el).display === 'none' || el.getBoundingClientRect().width === 0) {
      el.innerHTML = '';
      el.hidden = true;
      return;
    }
    guardAdsenseLayout();
    const isBanner = slot === 'banner';
    const insStyle = isBanner
      ? 'display:inline-block;width:320px;max-width:100%;height:50px'
      : 'display:block;max-width:100%';
    el.innerHTML = `<span class="ad-label">Ad</span>
      ${isBanner ? '<button class="ad-close" type="button" aria-label="關閉廣告">✕</button>' : ''}
      <ins class="adsbygoogle" style="${insStyle}" data-ad-client="${escapeHtml(CONFIG.adsenseClient)}"
        data-ad-slot="${escapeHtml(adSlotId)}" data-ad-format="${isBanner ? 'horizontal' : 'auto'}"
        data-full-width-responsive="false"></ins>`;
    const ins = el.querySelector('ins.adsbygoogle');
    const obs = new MutationObserver(() => {
      if (ins?.getAttribute('data-ad-status') === 'unfilled') {
        el.hidden = true;
      }
      if (isBanner && el.style.maxHeight) {
        el.style.removeProperty('height');
        el.style.removeProperty('max-height');
      }
    });
    if (ins) obs.observe(ins, { attributes: true, attributeFilter: ['data-ad-status'] });
    if (isBanner) obs.observe(el, { attributes: true, attributeFilter: ['style'] });
    try { (window.adsbygoogle = window.adsbygoogle || []).push({}); } catch (e) { console.warn('[adsense]', e); }
    el.querySelector('.ad-close')?.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      el.hidden = true;
    });
  } else {
    el.innerHTML = '';
    el.hidden = true;
  }
}

export function renderAllAds(root = document) {
  initAdMob();
  root.querySelectorAll('.ad-slot[data-ad]').forEach(renderAd);
}

/**
 * 若將本 Web App 封裝為 iOS/Android App（Capacitor / WebView），
 * 可由原生層注入 @capacitor-community/admob 或 window.AdMobBridge 顯示插頁廣告。
 */
export async function notifyAdMobStoreView() {
  const { interstitialEvery, interstitialId } = CONFIG.admob;
  if (!interstitialEvery) return;
  storeViewCount += 1;
  if (storeViewCount % interstitialEvery !== 0) return;
  const bridge = getAdMobBridge();
  if (typeof bridge?.showInterstitial !== 'function') return;

  try {
    await initAdMob();
    await bridge.showInterstitial(interstitialId ? { adId: interstitialId } : undefined);
    if (interstitialId && typeof bridge.prepareInterstitial === 'function') {
      await bridge.prepareInterstitial({ adId: interstitialId });
    }
  } catch (e) {
    console.warn('[admob interstitial]', e);
  }
}
