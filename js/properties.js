import {
  db, collection, query, where, orderBy, limit, getDocs
} from './firebase-config.js';
import { setImgSrc, showToast } from './utils.js';

const FAV_STORAGE_KEY = 'app_favorites';

function getFavorites() {
  try {
    const raw = localStorage.getItem(FAV_STORAGE_KEY);
    const arr = raw ? JSON.parse(raw) : [];
    return Array.isArray(arr) ? arr : [];
  } catch (_) {
    return [];
  }
}

function saveFavorites(list) {
  try {
    localStorage.setItem(FAV_STORAGE_KEY, JSON.stringify(list));
  } catch (_) {}
}

function isFavorite(id) {
  return getFavorites().includes(id);
}

function toggleFavorite(id) {
  const list = getFavorites();
  const idx = list.indexOf(id);
  let active;
  if (idx >= 0) {
    list.splice(idx, 1);
    active = false;
  } else {
    list.push(id);
    active = true;
  }
  saveFavorites(list);
  document.querySelectorAll(`.fav-btn[data-fav-id="${CSS.escape(id)}"]`).forEach(btn => {
    btn.classList.toggle('active', active);
    btn.setAttribute('aria-pressed', String(active));
    btn.setAttribute('aria-label', active ? 'Bỏ khỏi tin yêu thích' : 'Lưu tin yêu thích');
  });
  showToast(active ? 'Đã lưu vào tin yêu thích' : 'Đã bỏ khỏi tin yêu thích', active ? 'success' : 'info', 2200);
}

document.addEventListener('click', (e) => {
  const favBtn = e.target.closest('.fav-btn');
  if (!favBtn) return;
  e.preventDefault();
  e.stopPropagation();
  const id = favBtn.dataset.favId;
  if (id) toggleFavorite(id);
});

const CATEGORY_LABELS = {
  'can-ho': 'Căn hộ chung cư',
  'nha-pho': 'Nhà phố',
  'biet-thu': 'Biệt thự',
  'dat-nen': 'Đất nền',
  'van-phong': 'Văn phòng',
  'mat-bang-kd': 'Mặt bằng kinh doanh'
};

const RENT_CATEGORY_LABELS = {
  'can-ho': 'Căn hộ',
  'nha-o': 'Nhà ở',
  'mat-bang': 'Mặt bằng',
  'van-phong': 'Văn phòng',
  'kho-xuong': 'Kho xưởng'
};

function getCategoryLabel(value, listingType) {
  if (listingType === 'rent') return RENT_CATEGORY_LABELS[value] || escapeHTML(value || '') || 'Chưa phân loại';
  return CATEGORY_LABELS[value] || escapeHTML(value || '') || 'Chưa phân loại';
}

function formatPrice(value, listingType) {
  if (!value && value !== 0) return 'Liên hệ';
  const n = Number(value);
  if (n === 0) return 'Thỏa thuận';
  if (listingType === 'rent') {
    if (n >= 1e6) return (n / 1e6).toFixed(n % 1e6 === 0 ? 0 : 1) + ' triệu/tháng';
    return n.toLocaleString('vi-VN') + ' đ/tháng';
  }
  if (n >= 1e9) return (n / 1e9).toFixed(n % 1e9 === 0 ? 0 : 1) + ' tỷ';
  if (n >= 1e6) return (n / 1e6).toFixed(0) + ' triệu';
  return n.toLocaleString('vi-VN') + ' đ';
}

function formatArea(value) {
  if (!value && value !== 0) return '—';
  return Number(value).toLocaleString('vi-VN') + ' m²';
}

function formatPricePerM2(price, area, listingType) {
  if (!price || !area) return '—';
  return formatPrice(price / area, listingType) + '/m²';
}

function thumbPlaceholderSVG() {
  return `
    <div class="thumb-placeholder">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5">
        <path d="M3 21h18M5 21V8l7-5 7 5v13M9 21v-6h6v6" stroke-linecap="round" stroke-linejoin="round"/>
      </svg>
    </div>`;
}

function escapeHTML(str) {
  if (typeof str !== 'string') return '';
  return str
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#039;');
}

function renderPropertyCard(id, p) {
  const safeId = escapeHTML(id);
  const urlId = encodeURIComponent(id);
  const hasImg = (p.images && p.images.length > 0);
  const thumb = hasImg
    ? `<img id="card-img-${safeId}" src="css/placeholder.svg" alt="${escapeHTML(p.title || 'Bất động sản')}" loading="lazy" decoding="async">`
    : thumbPlaceholderSVG();

  const listingType = p.listingType || 'sale';
  const detailUrl = `property-detail.html?id=${urlId}`;
  const favActive = isFavorite(id);

  return `
    <article class="property-card" data-id="${safeId}">
      <div class="thumb-box">
        <a href="${detailUrl}" class="thumb-wrap">
          ${thumb}
          ${p.featured ? '<span class="badge">Nổi bật</span>' : ''}
          <span class="badge category-badge">${getCategoryLabel(p.category, listingType)}</span>
          ${listingType === 'rent' ? '<span class="badge rent-badge">Cho thuê</span>' : ''}
        </a>
        <button class="fav-btn${favActive ? ' active' : ''}" type="button" aria-label="${favActive ? 'Bỏ khỏi tin yêu thích' : 'Lưu tin yêu thích'}" aria-pressed="${favActive}" data-fav-id="${safeId}">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" width="18" height="18" aria-hidden="true">
            <path d="M12 21s-7.5-4.6-10-9.3C.5 8.3 2.3 4.5 6 4c2.1-.3 4 .9 6 3 2-2.1 3.9-3.3 6-3 3.7.5 5.5 4.3 4 7.7C19.5 16.4 12 21 12 21z"/>
          </svg>
        </button>
      </div>
      <div class="card-body">
        <a href="${detailUrl}">
          <div class="price">${formatPrice(p.price, listingType)}</div>
          <h3 class="title">${escapeHTML(p.title || 'Chưa có tiêu đề')}</h3>
        </a>
        <div class="address">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
            <path d="M12 21s-7-6.2-7-11a7 7 0 0 1 14 0c0 4.8-7 11-7 11z"/>
            <circle cx="12" cy="10" r="2.5"/>
          </svg>
          <span>${escapeHTML(p.address || 'Đang cập nhật')}</span>
        </div>
        <div class="spec-strip">
          <span>DT: <b>${formatArea(p.area)}</b></span>
          <span>Giá/m²: <b>${formatPricePerM2(p.price, p.area, listingType)}</b></span>
        </div>
      </div>
    </article>`;
}

function renderSkeletonCards(count) {
  let html = '';
  for (let i = 0; i < count; i++) {
    html += `
      <div class="skeleton-card" aria-hidden="true">
        <div class="thumb-wrap"></div>
        <div class="card-body">
          <div class="skeleton-block w-60"></div>
          <div class="skeleton-block w-90"></div>
          <div class="skeleton-block w-40"></div>
        </div>
      </div>`;
  }
  return html;
}

async function loadProperties(containerId, options = {}) {
  const container = document.getElementById(containerId);
  if (!container) return;

  container.innerHTML = renderSkeletonCards(options.limitCount || 4);

  try {
    const constraints = [where('status', '==', 'published')];

    if (options.featuredOnly) {
      constraints.push(where('featured', '==', true));
    }
    if (options.listingType) {
      constraints.push(where('listingType', '==', options.listingType));
    }
    constraints.push(orderBy(options.orderField || 'createdAt', 'desc'));
    if (options.limitCount) {
      constraints.push(limit(options.limitCount));
    }

    const snapshot = await getDocs(query(collection(db, 'properties'), ...constraints));

    const sectionHead = container.closest('.section')?.querySelector('.see-all');

    if (snapshot.empty) {
      if (sectionHead) sectionHead.classList.add('hidden');
      const isRent = options.listingType === 'rent';
      const listHref = isRent ? 'rental.html' : 'real-estate.html';
      const listText = isRent ? 'Xem mục cho thuê' : 'Xem mục mua bán';
      container.innerHTML = `
        <div class="empty-inventory-card">
          <div class="empty-inventory-copy">
            <strong>Danh sách bất động sản đang được cập nhật</strong>
            <p>Hiện chưa có tin đăng công khai ở mục này. Liên hệ chuyên viên ??? tại ??? để nhận danh sách sản phẩm phù hợp nhu cầu.</p>
          </div>
          <div class="empty-inventory-actions">
            <a href="tel:???" class="btn btn-primary">Gọi ???</a>
            <a href="https://zalo.me/???" target="_blank" rel="noopener noreferrer" class="btn btn-outline">Nhận tin qua Zalo</a>
            <a href="${listHref}" class="btn btn-outline">${listText}</a>
          </div>
        </div>`;
      return;
    }

    if (sectionHead) sectionHead.classList.remove('hidden');

    let html = '';
    snapshot.forEach(docSnap => {
      html += renderPropertyCard(docSnap.id, docSnap.data());
    });
    container.innerHTML = html;

    snapshot.forEach(docSnap => {
      const pData = docSnap.data();
      const imgEl = document.getElementById(`card-img-${docSnap.id}`);
      if (imgEl && pData.images && pData.images[0]) {
        setImgSrc(imgEl, pData.images[0]);
      }
    });
  } catch (err) {
    console.error('Lỗi khi tải danh sách bất động sản:', err);
    container.innerHTML = `<p class="state-message error">Không thể tải dữ liệu. Vui lòng thử lại sau.</p>`;
  }
}

export {
  CATEGORY_LABELS,
  RENT_CATEGORY_LABELS,
  getCategoryLabel,
  formatPrice,
  formatArea,
  formatPricePerM2,
  thumbPlaceholderSVG,
  renderPropertyCard,
  escapeHTML,
  renderSkeletonCards,
  loadProperties
};
