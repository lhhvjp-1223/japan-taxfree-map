// =============================================================================
//  商店詳情抽屜、QR Code 預覽、Modal、Google Form 預填回報
// =============================================================================
import QRCode from 'qrcode';
import { CONFIG, CATEGORY_MAP, REFUND_PROVIDER_MAP } from './config.js';
import {
  escapeHtml as h, isOpenAt, jstNow, googleMapsUrl, googleMapsDirectionsUrl, formatOpeningHours, copyText, toast,
} from './utils.js';
import { t, getLang, brandDisplayName, storeDisplayName, placeDisplayName } from './i18n.js';
import { renderAd } from './ads.js';

// ---------------------------------------------------------------------------
//  Modal
// ---------------------------------------------------------------------------
const modal = document.getElementById('modal');
const modalBody = document.getElementById('modalBody');

export function openModal(html, cls = '') {
  modalBody.innerHTML = html;
  modal.className = `modal open ${cls}`;
  modal.setAttribute('aria-hidden', 'false');
  modal.querySelector('.modal-close')?.focus();
}
export function openTemplate(id) {
  openModal(document.getElementById(id).innerHTML);
}
export function closeModal() {
  modal.className = 'modal';
  modal.setAttribute('aria-hidden', 'true');
}
modal.addEventListener('click', (e) => {
  if (e.target === modal || e.target.closest('[data-close]')) closeModal();
});

// ---------------------------------------------------------------------------
//  Google Form 預填
// ---------------------------------------------------------------------------
export function reportUrl(store, issue = '') {
  const gf = CONFIG.googleForm;
  if (!gf.url) return null;
  const u = new URL(gf.url);
  u.searchParams.set('usp', 'pp_url');
  if (store) {
    if (gf.entryStoreId) u.searchParams.set(gf.entryStoreId, String(store.external_id || store.id));
    if (gf.entryStoreName) u.searchParams.set(gf.entryStoreName, `${store.name}`);
    if (gf.entryAddress) u.searchParams.set(gf.entryAddress, store.address || '');
  }
  if (issue && gf.entryIssue) u.searchParams.set(gf.entryIssue, issue);
  return u.toString();
}

export function openReport(store, issue) {
  const url = reportUrl(store, issue);
  if (!url) {
    toast(t('formUnset'));
    return;
  }
  window.open(url, '_blank', 'noopener');
}

// ---------------------------------------------------------------------------
//  QR Code 預覽
// ---------------------------------------------------------------------------
export async function openQr({ title, subtitle, payload, note }) {
  openModal(`
    <div class="qr-modal">
      <h2>${h(title)}</h2>
      ${subtitle ? `<p class="muted">${h(subtitle)}</p>` : ''}
      <div class="qr-box"><canvas id="qrCanvas" aria-label="QR Code"></canvas></div>
      <code class="qr-payload">${h(payload)}</code>
      ${note ? `<p class="small muted">${h(note)}</p>` : ''}
      <div class="row-actions center">
        <button class="btn" id="qrCopy">${h(t('copy'))}</button>
        <button class="btn ghost" id="qrDownload">PNG</button>
      </div>
    </div>`, 'qr');
  const canvas = document.getElementById('qrCanvas');
  await QRCode.toCanvas(canvas, payload, { width: 260, margin: 1, errorCorrectionLevel: 'M' });
  document.getElementById('qrCopy').onclick = async () => toast((await copyText(payload)) ? t('copied') : t('copyFail'));
  document.getElementById('qrDownload').onclick = () => {
    const a = document.createElement('a');
    a.href = canvas.toDataURL('image/png');
    a.download = 'coupon-qr.png';
    a.click();
  };
}

// ---------------------------------------------------------------------------
//  商店詳情抽屜
// ---------------------------------------------------------------------------
const drawer = document.getElementById('drawer');
const drawerBody = document.getElementById('drawerBody');
let currentStore = null;
let onCloseCb = null;

export function onDrawerClose(cb) { onCloseCb = cb; }

export function closeDrawer() {
  drawer.classList.remove('open');
  drawer.setAttribute('aria-hidden', 'true');
  document.body.classList.remove('drawer-open');
  currentStore = null;
  onCloseCb?.();
}
document.getElementById('closeDrawer').addEventListener('click', closeDrawer);

export function shareUrl(store) {
  const u = new URL(window.location.href);
  u.search = '';
  u.searchParams.set('store', store.id);
  u.hash = `map=17/${store.lat.toFixed(5)}/${store.lng.toFixed(5)}`;
  return u.toString();
}

function hoursBadge(store) {
  const open = isOpenAt(store, jstNow().time);
  if (open === null) return `<span class="pill muted">${h(t('hoursUnknown'))}</span>`;
  return open ? `<span class="pill ok">● ${h(t('openNow'))}</span>` : `<span class="pill bad">● ${h(t('closedNow'))}</span>`;
}

function couponBlock(store) {
  const c = store.coupon;
  if (!c || !Object.keys(c).length) {
    return `<div class="coupon empty">${h(t('noCoupon'))}<a href="#" data-act="report-coupon">${h(t('provideCoupon'))}</a></div>`;
  }
  const expired = !store.has_coupon;
  return `
    <div class="coupon ${expired ? 'expired' : ''}">
      <div class="coupon-left">
        <div class="coupon-discount">${h(c.discount || '')}</div>
        <div class="coupon-title">${h(c.title || '')}</div>
        ${c.code ? `<div class="coupon-code"><code>${h(c.code)}</code><button class="mini" data-act="copy-code">${h(t('copy'))}</button></div>` : ''}
        <div class="coupon-meta">${c.expires ? h(t('couponValidTo', { d: c.expires })) : h(t('couponLongTerm'))}${expired ? h(t('couponExpired')) : ''}</div>
        ${c.conditions ? `<details><summary>${h(t('couponConditions'))}</summary><p>${h(c.conditions)}</p></details>` : ''}
      </div>
      <div class="coupon-right">
        ${(c.url || c.code) && !expired ? '<button class="btn small gold" data-act="qr">QR Code</button>' : ''}
        ${c.url ? `<a class="btn small ghost" href="${h(c.url)}" target="_blank" rel="noopener">${h(t('website'))}</a>` : ''}
      </div>
    </div>`;
}

export function openDrawer(store) {
  currentStore = store;
  const cat = CATEGORY_MAP[store.category] || CATEGORY_MAP.other;
  const catLabel = t(`cat_${cat.id}`);
  const showTaxFree = Boolean(store.is_tax_free && store.refund_provider);
  const provLabel = showTaxFree
    ? (REFUND_PROVIDER_MAP[store.refund_provider] ? t(`prov_${store.refund_provider}`) : store.refund_provider)
    : '';
  const bName = brandDisplayName(store);

  drawerBody.innerHTML = `
    <div class="d-head" style="--cat:${cat.color}">
      <span class="cat-tag"><i style="background:${cat.color}"></i>${h(catLabel)}</span>
      ${store.has_coupon ? `<span class="pill gold">${h(t('hasCouponBadge'))}</span>` : ''}
      <h2>${h(storeDisplayName(store))}</h2>
      <p class="muted">${h(bName)}${store.brand_name_ja && store.brand_name_ja !== bName ? `｜${h(store.brand_name_ja)}` : ''}</p>
    </div>

    <div class="d-actions">
      <a class="btn primary" href="${googleMapsDirectionsUrl(store)}" target="_blank" rel="noopener">${h(t('directions'))}</a>
      <a class="btn" href="${googleMapsUrl(store)}" target="_blank" rel="noopener">Google Maps</a>
      <button class="btn ghost" data-act="share">${h(t('share'))}</button>
    </div>

    <h3 class="d-sec">${h(t('couponSec'))}</h3>
    ${couponBlock(store)}

    ${showTaxFree ? `
    <h3 class="d-sec">${h(t('taxFreeSec'))}</h3>
    <dl class="d-grid">
      <dt>${h(t('refundProvider'))}</dt><dd><span class="pill ok">${h(provLabel)}</span></dd>
    </dl>
    ` : ''}

    <h3 class="d-sec">${h(t('storeInfoSec'))}</h3>
    <dl class="d-grid">
      <dt>${h(t('openingHours'))}</dt><dd>${h(formatOpeningHours(store, getLang()))} ${hoursBadge(store)}</dd>
      <dt>${h(t('address'))}</dt><dd>${h(store.address || '—')} <button class="mini" data-act="copy-addr">${h(t('copy'))}</button></dd>
      <dt>${h(t('region'))}</dt><dd>${h(placeDisplayName(store.city || ''))}${store.area ? ` · ${h(placeDisplayName(store.area))}` : ''}</dd>
      ${store.phone ? `<dt>${h(t('phone'))}</dt><dd><a href="tel:${h(store.phone)}">${h(store.phone)}</a></dd>` : ''}
      ${store.website ? `<dt>${h(t('website'))}</dt><dd><a href="${h(store.website)}" target="_blank" rel="noopener">${h(store.website.replace(/^https?:\/\//, '').replace(/\/$/, ''))}</a></dd>` : ''}
    </dl>

    <div class="d-report">
      <span class="muted small">${h(t('reportPrompt'))}</span>
      <button class="btn small ghost" data-act="report">${h(t('reportError'))}</button>
      <button class="btn small ghost" data-act="share-qr">${h(t('storeQr'))}</button>
    </div>

    <div class="ad-slot" data-ad="drawer"></div>
  `;
  renderAd(drawerBody.querySelector('.ad-slot'));
  drawer.classList.add('open');
  drawer.setAttribute('aria-hidden', 'false');
  document.body.classList.add('drawer-open');
  drawerBody.scrollTop = 0;
}

export function refreshDrawerIfOpen() {
  if (currentStore && drawer.classList.contains('open')) openDrawer(currentStore);
}

drawerBody.addEventListener('click', async (e) => {
  const act = e.target.closest('[data-act]')?.dataset.act;
  if (!act || !currentStore) return;
  e.preventDefault();
  const s = currentStore;
  switch (act) {
    case 'copy-code': toast((await copyText(s.coupon.code)) ? `${t('copied')} ${s.coupon.code}` : t('copyFail')); break;
    case 'copy-addr': toast((await copyText(s.address || '')) ? t('copied') : t('copyFail')); break;
    case 'qr':
      openQr({
        title: s.coupon.title || 'Coupon',
        subtitle: `${brandDisplayName(s)}｜${s.coupon.discount || ''}`,
        payload: s.coupon.url || s.coupon.code,
      });
      break;
    case 'share-qr':
      openQr({ title: s.name, subtitle: t('storeQr'), payload: shareUrl(s) });
      break;
    case 'share': {
      const url = shareUrl(s);
      if (navigator.share) {
        try { await navigator.share({ title: s.name, text: `${s.name}｜${t('title')}`, url }); } catch { /* cancelled */ }
      } else toast((await copyText(url)) ? t('copied') : t('copyFail'));
      break;
    }
    case 'report': openReport(s, '資訊錯誤'); break;
    case 'report-coupon': openReport(s, '提供優惠券'); break;
  }
});

document.addEventListener('keydown', (e) => {
  if (e.key !== 'Escape') return;
  if (modal.classList.contains('open')) closeModal();
  else if (drawer.classList.contains('open')) closeDrawer();
});
