import { db, doc, getDoc } from './firebase-config.js';
import { setImgSrc, loadImageBase64, showToast } from './utils.js';
import {
  escapeHTML, getCategoryLabel, formatPrice, formatArea, formatPricePerM2, thumbPlaceholderSVG
} from './properties.js';

const propertyId = new URLSearchParams(window.location.search).get('id');
const mainContent = document.getElementById('detail-main');

async function loadPropertyDetail() {
  if (!propertyId) {
    showNotFound();
    return;
  }

  try {
    const docSnap = await getDoc(doc(db, 'properties', propertyId));
    if (!docSnap.exists() || docSnap.data().status !== 'published') {
      showNotFound();
      return;
    }
    renderDetail(docSnap.data());
  } catch (err) {
    console.error('Lỗi khi tải bất động sản:', err);
    mainContent.innerHTML = `<p class="state-message error">Không thể tải dữ liệu. Vui lòng thử lại sau.</p>`;
  }
}

function showNotFound() {
  mainContent.innerHTML = `
    <div class="state-message">
      Không tìm thấy bất động sản này, có thể tin đã bị gỡ.
      <br><a href="real-estate.html" class="btn btn-primary empty-state-cta">Xem danh sách bất động sản</a>
    </div>`;
}

function initContactActions(title) {
  const copyBtn = document.getElementById('copy-phone-btn');
  const shareBtn = document.getElementById('share-listing-btn');

  copyBtn?.addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText('???');
      showToast('Đã sao chép số hotline: ???', 'success', 2500);
    } catch (_) {
      showToast('Hotline: ???', 'info', 2500);
    }
  });

  shareBtn?.addEventListener('click', async () => {
    const url = window.location.href;
    if (navigator.share) {
      try {
        await navigator.share({ title: title || '??? BĐS', url });
        return;
      } catch (_) {}
    }
    try {
      await navigator.clipboard.writeText(url);
      showToast('Đã sao chép liên kết tin đăng', 'success', 2500);
    } catch (_) {
      showToast('Không thể sao chép liên kết', 'error', 2500);
    }
  });
}

function renderDetail(p) {
  document.title = `${p.title || 'Bất động sản'} — ???`;

  const listingType = p.listingType || 'sale';
  const listPage = listingType === 'rent' ? 'rental.html' : 'real-estate.html';
  const listLabel = listingType === 'rent' ? 'Cho thuê' : 'Bất động sản';
  document.getElementById('bc-link').href = listPage;
  document.getElementById('bc-link').textContent = listLabel;
  document.getElementById('bc-title').textContent = p.title || '';

  const badgesHTML = `
    <span class="tag">${getCategoryLabel(p.category, listingType)}</span>
    ${p.featured ? '<span class="tag featured">Tin nổi bật</span>' : ''}
  `;
  document.querySelector('.detail-header .badges').innerHTML = badgesHTML;

  document.getElementById('p-title').textContent = p.title || 'Chưa có tiêu đề';
  document.getElementById('p-price').textContent = formatPrice(p.price, listingType);
  document.getElementById('p-address').textContent = p.address || 'Đang cập nhật';

  document.getElementById('spec-area').textContent = formatArea(p.area);
  document.getElementById('spec-price-m2').textContent = formatPricePerM2(p.price, p.area, listingType);
  document.getElementById('spec-category').textContent = getCategoryLabel(p.category, listingType);
  document.getElementById('spec-date').textContent = p.createdAt
    ? p.createdAt.toDate().toLocaleDateString('vi-VN')
    : '—';

  document.getElementById('p-description').textContent = p.description || 'Chưa có mô tả cho bất động sản này.';
  initContactActions(p.title);

  const images = (p.images && p.images.length > 0) ? p.images : [];
  const track = document.getElementById('gallery-track');
  const thumbsWrap = document.getElementById('gallery-thumbs');
  const dotsWrap = document.getElementById('gallery-dots');
  const counterEl = document.getElementById('gallery-counter');
  const zoomBtn = document.getElementById('gal-zoom');
  const lightbox = document.getElementById('gallery-lightbox');
  const lightboxImg = document.getElementById('lightbox-img');
  const lightboxCap = document.getElementById('lightbox-caption');

  if (images.length === 0) {
    track.innerHTML = thumbPlaceholderSVG();
    thumbsWrap.innerHTML = '';
    dotsWrap.innerHTML = '';
    document.getElementById('gal-prev').style.display = 'none';
    document.getElementById('gal-next').style.display = 'none';
    return;
  }

  let currentIdx = 0;
  let autoTimer = null;
  let touchStartX = 0;
  let touchDiffX = 0;
  let isDragging = false;
  const loadedSlides = new Set();
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  function ensureSlideLoaded(idx) {
    const norm = ((idx % images.length) + images.length) % images.length;
    if (loadedSlides.has(norm)) return;
    loadedSlides.add(norm);
    const imgEl = document.getElementById(`gal-img-${norm}`);
    if (imgEl) setImgSrc(imgEl, images[norm]);
  }

  async function updateLightboxImage() {
    if (!lightbox?.classList.contains('active')) return;
    const src = await loadImageBase64(images[currentIdx]);
    if (lightboxImg) lightboxImg.src = src || 'css/placeholder.svg';
    if (lightboxCap) lightboxCap.textContent = `${currentIdx + 1} / ${images.length}`;
  }

  function goTo(idx) {
    if (idx < 0) idx = images.length - 1;
    if (idx >= images.length) idx = 0;
    currentIdx = idx;
    ensureSlideLoaded(idx);
    ensureSlideLoaded(idx + 1);
    track.style.transform = `translateX(-${idx * 100}%)`;
    thumbsWrap.querySelectorAll('img').forEach((el, i) => el.classList.toggle('active', i === idx));
    dotsWrap.querySelectorAll('span').forEach((el, i) => el.classList.toggle('active', i === idx));
    if (counterEl) counterEl.textContent = `${idx + 1} / ${images.length}`;
    thumbsWrap.querySelector(`[data-index="${idx}"]`)?.scrollIntoView({
      behavior: reducedMotion ? 'auto' : 'smooth',
      inline: 'center',
      block: 'nearest'
    });
    updateLightboxImage();
    resetAuto();
  }

  function resetAuto() {
    if (autoTimer) clearInterval(autoTimer);
    if (images.length > 1 && !reducedMotion && !lightbox?.classList.contains('active')) {
      autoTimer = setInterval(() => goTo(currentIdx + 1), 4500);
    }
  }

  function openLightbox() {
    if (!lightbox) return;
    lightbox.classList.add('active');
    document.body.style.overflow = 'hidden';
    if (autoTimer) clearInterval(autoTimer);
    updateLightboxImage();
  }

  function closeLightbox() {
    if (!lightbox) return;
    lightbox.classList.remove('active');
    document.body.style.overflow = '';
    resetAuto();
  }

  function handleTouchStart(e) {
    touchStartX = e.touches[0].clientX;
    isDragging = true;
    if (autoTimer) clearInterval(autoTimer);
  }

  function handleTouchMove(e) {
    if (!isDragging) return;
    touchDiffX = e.touches[0].clientX - touchStartX;
    const offset = -currentIdx * 100 + (touchDiffX / track.offsetWidth) * 100;
    track.style.transform = `translateX(${offset}%)`;
    track.style.transition = 'none';
  }

  function handleTouchEnd() {
    if (!isDragging) return;
    isDragging = false;
    track.style.transition = '';
    if (Math.abs(touchDiffX) > 50) {
      goTo(touchDiffX > 0 ? currentIdx - 1 : currentIdx + 1);
    } else {
      goTo(currentIdx);
    }
    touchDiffX = 0;
    resetAuto();
  }

  track.innerHTML = images.map((_, i) =>
    `<img id="gal-img-${i}" src="css/placeholder.svg" alt="${escapeHTML(p.title || 'Bất động sản')} - Ảnh ${i + 1}" decoding="async">`
  ).join('');

  // Prioritize first slide + preload adjacent, then hydrate thumbnails
  ensureSlideLoaded(0);
  if (images.length > 1) ensureSlideLoaded(1);

  if (counterEl) {
    counterEl.textContent = `1 / ${images.length}`;
    counterEl.classList.remove('hidden');
  }
  zoomBtn?.classList.remove('hidden');

  thumbsWrap.innerHTML = images.map((_, i) =>
    `<img id="gallery-thumb-${i}" src="css/placeholder.svg" alt="Ảnh thu nhỏ ${i + 1}" data-index="${i}" class="${i === 0 ? 'active' : ''}" loading="lazy" decoding="async">`
  ).join('');

  images.forEach((item, i) => {
    const thumbEl = document.getElementById(`gallery-thumb-${i}`);
    if (thumbEl) {
      setImgSrc(thumbEl, item);
      thumbEl.addEventListener('click', () => goTo(i));
    }
  });

  dotsWrap.innerHTML = images.map((_, i) =>
    `<span data-index="${i}" class="${i === 0 ? 'active' : ''}"></span>`
  ).join('');

  dotsWrap.querySelectorAll('span').forEach(el => {
    el.addEventListener('click', () => goTo(Number(el.dataset.index)));
  });

  if (images.length <= 1) {
    document.getElementById('gal-prev').style.display = 'none';
    document.getElementById('gal-next').style.display = 'none';
  }

  document.getElementById('gal-prev').addEventListener('click', () => goTo(currentIdx - 1));
  document.getElementById('gal-next').addEventListener('click', () => goTo(currentIdx + 1));

  track.addEventListener('click', (e) => {
    if (e.target.tagName === 'IMG' && Math.abs(touchDiffX) < 10) openLightbox();
  });
  zoomBtn?.addEventListener('click', openLightbox);

  document.getElementById('lightbox-close')?.addEventListener('click', closeLightbox);
  document.getElementById('lightbox-prev')?.addEventListener('click', () => goTo(currentIdx - 1));
  document.getElementById('lightbox-next')?.addEventListener('click', () => goTo(currentIdx + 1));
  lightbox?.addEventListener('click', (e) => {
    if (e.target === lightbox) closeLightbox();
  });

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && lightbox?.classList.contains('active')) {
      closeLightbox();
    } else if (e.key === 'ArrowLeft') {
      goTo(currentIdx - 1);
    } else if (e.key === 'ArrowRight') {
      goTo(currentIdx + 1);
    }
  });

  track.addEventListener('mouseenter', () => { if (autoTimer) clearInterval(autoTimer); });
  track.addEventListener('mouseleave', resetAuto);
  track.addEventListener('touchstart', handleTouchStart, { passive: true });
  track.addEventListener('touchmove', handleTouchMove, { passive: true });
  track.addEventListener('touchend', handleTouchEnd, { passive: true });

  resetAuto();
}

loadPropertyDetail();
