// =============================================================================
//  商店詳情抽屜、QR Code 預覽、Modal、Google Form 預填回報
// =============================================================================
import QRCode from 'qrcode';
import { CONFIG, CATEGORY_MAP, REFUND_METHODS, REFUND_PROVIDER_MAP } from './config.js';
import {
  escapeHtml as h, isOpenAt, jstNow, googleMapsUrl, googleMapsDirectionsUrl, copyText, toast,
} from './utils.js';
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
    toast('回報表單尚未設定（VITE_GOOGLE_FORM_URL）');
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
        <button class="btn" id="qrCopy">複製內容</button>
        <button class="btn ghost" id="qrDownload">下載 PNG</button>
      </div>
    </div>`, 'qr');
  const canvas = document.getElementById('qrCanvas');
  await QRCode.toCanvas(canvas, payload, { width: 260, margin: 1, errorCorrectionLevel: 'M' });
  document.getElementById('qrCopy').onclick = async () => toast((await copyText(payload)) ? '已複製' : '複製失敗');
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
  if (open === null) return '<span class="pill muted">營業時間未提供</span>';
  return open ? '<span class="pill ok">● 營業中</span>' : '<span class="pill bad">● 已打烊</span>';
}

function couponBlock(store) {
  const c = store.coupon;
  if (!c || !Object.keys(c).length) {
    return `<div class="coupon empty">目前沒有收錄此品牌的優惠券。<a href="#" data-act="report-coupon">提供優惠資訊</a></div>`;
  }
  const expired = !store.has_coupon;
  return `
    <div class="coupon ${expired ? 'expired' : ''}">
      <div class="coupon-left">
        <div class="coupon-discount">${h(c.discount || '優惠')}</div>
        <div class="coupon-title">${h(c.title || '')}</div>
        ${c.code ? `<div class="coupon-code"><code>${h(c.code)}</code><button class="mini" data-act="copy-code">複製</button></div>` : ''}
        <div class="coupon-meta">${c.expires ? `有效期限至 ${h(c.expires)}` : '長期有效'}${expired ? '（已過期）' : ''}</div>
        ${c.conditions ? `<details><summary>使用條件</summary><p>${h(c.conditions)}</p></details>` : ''}
      </div>
      <div class="coupon-right">
        ${(c.url || c.code) && !expired ? '<button class="btn small gold" data-act="qr">QR Code</button>' : ''}
        ${c.url ? `<a class="btn small ghost" href="${h(c.url)}" target="_blank" rel="noopener">官方頁面</a>` : ''}
      </div>
    </div>`;
}

export function openDrawer(store) {
  currentStore = store;
  const cat = CATEGORY_MAP[store.category] || CATEGORY_MAP.other;
  drawerBody.innerHTML = `
    <div class="d-head" style="--cat:${cat.color}">
      <span class="cat-tag"><i style="background:${cat.color}"></i>${h(cat.label)}</span>
      ${store.has_coupon ? '<span class="pill gold">🎟️ 有優惠券</span>' : ''}
      <h2>${h(store.name)}</h2>
      <p class="muted">${h(store.brand_name || '')}${store.brand_name_ja ? `｜${h(store.brand_name_ja)}` : ''}</p>
    </div>

    <div class="d-actions">
      <a class="btn primary" href="${googleMapsDirectionsUrl(store)}" target="_blank" rel="noopener">🧭 導航</a>
      <a class="btn" href="${googleMapsUrl(store)}" target="_blank" rel="noopener">Google Maps</a>
      <button class="btn ghost" data-act="share">分享</button>
    </div>

    <h3 class="d-sec">優惠券</h3>
    ${couponBlock(store)}

    <h3 class="d-sec">退稅資訊</h3>
    <dl class="d-grid">
      <dt>退稅平台</dt><dd>${h(REFUND_PROVIDER_MAP[store.refund_provider]?.label || store.refund_provider || '—')}</dd>
      <dt>退稅方式</dt><dd>${h(REFUND_METHODS[store.refund_method] || store.refund_method || '—')}</dd>
      <dt>門檻</dt><dd>同店同日合計 ¥5,000（未稅）以上</dd>
    </dl>

    <h3 class="d-sec">店家資訊</h3>
    <dl class="d-grid">
      <dt>營業時間</dt><dd>${h(store.opening_hours || '—')} ${hoursBadge(store)}</dd>
      <dt>地址</dt><dd>${h(store.address || '—')} <button class="mini" data-act="copy-addr">複製</button></dd>
      <dt>地區</dt><dd>${h(store.city || '')}${store.area ? ` · ${h(store.area)}` : ''}</dd>
      ${store.phone ? `<dt>電話</dt><dd><a href="tel:${h(store.phone)}">${h(store.phone)}</a></dd>` : ''}
      ${store.website ? `<dt>官網</dt><dd><a href="${h(store.website)}" target="_blank" rel="noopener">${h(store.website.replace(/^https?:\/\//, '').replace(/\/$/, ''))}</a></dd>` : ''}
    </dl>

    <div class="d-report">
      <span class="muted small">資訊有誤或已歇業？</span>
      <button class="btn small ghost" data-act="report">回報錯誤</button>
      <button class="btn small ghost" data-act="share-qr">店家 QR</button>
    </div>

    <div class="ad-slot" data-ad="drawer"></div>
  `;
  renderAd(drawerBody.querySelector('.ad-slot'));
  drawer.classList.add('open');
  drawer.setAttribute('aria-hidden', 'false');
  document.body.classList.add('drawer-open');
  drawerBody.scrollTop = 0;
}

drawerBody.addEventListener('click', async (e) => {
  const act = e.target.closest('[data-act]')?.dataset.act;
  if (!act || !currentStore) return;
  e.preventDefault();
  const s = currentStore;
  switch (act) {
    case 'copy-code': toast((await copyText(s.coupon.code)) ? `已複製優惠碼 ${s.coupon.code}` : '複製失敗'); break;
    case 'copy-addr': toast((await copyText(s.address || '')) ? '已複製地址' : '複製失敗'); break;
    case 'qr':
      openQr({
        title: s.coupon.title || '優惠券',
        subtitle: `${s.brand_name}｜${s.coupon.discount || ''}`,
        payload: s.coupon.url || s.coupon.code,
        note: '結帳時出示給店員掃描；請調高螢幕亮度。',
      });
      break;
    case 'share-qr':
      openQr({ title: s.name, subtitle: '掃描開啟此店家頁面', payload: shareUrl(s) });
      break;
    case 'share': {
      const url = shareUrl(s);
      if (navigator.share) {
        try { await navigator.share({ title: s.name, text: `${s.name}｜日本退稅・優惠券地圖`, url }); } catch { /* 使用者取消 */ }
      } else toast((await copyText(url)) ? '已複製分享連結' : '複製失敗');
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
