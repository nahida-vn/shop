import {
  db, collection, query, where, orderBy, limit, startAfter, getDocs
} from './firebase-config.js';
import { setImgSrc } from './utils.js';
import {
  renderPropertyCard, renderSkeletonCards, escapeHTML, getCategoryLabel
} from './properties.js';

const PAGE_SIZE = 12;
const MAX_AUTO_FILTER_PAGES = 3;

export function createListingPage(options) {
  const { extraConstraints, emptyMsg, countLabel } = options;

  let loadedDocs = [];
  let lastVisible = null;
  let hasMoreOnServer = true;

  const grid = document.getElementById('results-grid');
  const countEl = document.getElementById('results-count');
  const loadMoreBtn = document.getElementById('load-more-btn');
  const form = document.getElementById('filter-form');
  const sortSelect = document.getElementById('sort-select');
  const activeFiltersEl = document.getElementById('active-filters');
  const sidebar = document.getElementById('filter-sidebar') || document.querySelector('.filter-sidebar');
  const backdrop = document.getElementById('filter-backdrop');
  const filterCloseBtn = document.getElementById('filter-close-btn');
  const mobileFilterBtn = document.querySelector('.mobile-filter-toggle');

  const isRentPage = window.location.pathname.includes('rental');
  const listingType = isRentPage ? 'rent' : 'sale';

  function getFilters() {
    const formData = new FormData(form);
    const categories = formData.getAll('category');
    return {
      keyword: (formData.get('q') || '').trim().toLowerCase(),
      categories,
      region: formData.get('region') || '',
      priceMin: formData.get('priceMin') ? Number(formData.get('priceMin')) * 1e6 : null,
      priceMax: formData.get('priceMax') ? Number(formData.get('priceMax')) * 1e6 : null,
      areaMin: formData.get('areaMin') ? Number(formData.get('areaMin')) : null,
      areaMax: formData.get('areaMax') ? Number(formData.get('areaMax')) : null,
    };
  }

  function hasActiveFilter(filters) {
    return Boolean(
      filters.keyword ||
      filters.categories.length > 0 ||
      filters.region ||
      filters.priceMin !== null ||
      filters.priceMax !== null ||
      filters.areaMin !== null ||
      filters.areaMax !== null
    );
  }

  function getSortConfig() {
    switch (sortSelect.value) {
      case 'price_asc': return ['price', 'asc'];
      case 'price_desc': return ['price', 'desc'];
      case 'area_desc': return ['area', 'desc'];
      default: return ['createdAt', 'desc'];
    }
  }

  function applyClientFilters(docs, filters) {
    return docs.filter(({ data }) => {
      if (filters.categories.length > 0 && !filters.categories.includes(data.category)) return false;
      if (filters.priceMin !== null && (data.price || 0) < filters.priceMin) return false;
      if (filters.priceMax !== null && (data.price || 0) > filters.priceMax) return false;
      if (filters.areaMin !== null && (data.area || 0) < filters.areaMin) return false;
      if (filters.areaMax !== null && (data.area || 0) > filters.areaMax) return false;
      if (filters.region && !(data.address || '').toLowerCase().includes(filters.region.toLowerCase())) return false;
      if (filters.keyword) {
        const haystack = `${data.title || ''} ${data.address || ''}`.toLowerCase();
        if (!haystack.includes(filters.keyword)) return false;
      }
      return true;
    });
  }

  function renderActiveChips(filters) {
    if (!activeFiltersEl) return;
    const chips = [];
    if (filters.keyword) {
      chips.push({ key: 'q', label: `Từ khóa: "${escapeHTML(filters.keyword)}"` });
    }
    filters.categories.forEach(cat => {
      chips.push({ key: 'category', value: cat, label: getCategoryLabel(cat, listingType) });
    });
    if (filters.priceMin !== null || filters.priceMax !== null) {
      const minTxt = filters.priceMin !== null ? `${filters.priceMin / 1e6}` : '0';
      const maxTxt = filters.priceMax !== null ? `${filters.priceMax / 1e6}` : '∞';
      chips.push({ key: 'price', label: `Giá: ${minTxt} - ${maxTxt} triệu` });
    }
    if (filters.areaMin !== null || filters.areaMax !== null) {
      const minTxt = filters.areaMin !== null ? `${filters.areaMin}` : '0';
      const maxTxt = filters.areaMax !== null ? `${filters.areaMax}` : '∞';
      chips.push({ key: 'area', label: `DT: ${minTxt} - ${maxTxt} m²` });
    }
    if (filters.region) {
      chips.push({ key: 'region', label: escapeHTML(filters.region) });
    }

    if (mobileFilterBtn) {
      mobileFilterBtn.textContent = '';
      mobileFilterBtn.insertAdjacentHTML(
        'afterbegin',
        '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M4 6h16M7 12h10M10 18h4" stroke-linecap="round"/></svg>'
      );
      mobileFilterBtn.append(` Bộ lọc${chips.length ? ` (${chips.length})` : ''}`);
    }

    activeFiltersEl.innerHTML = chips.map(c =>
      `<button type="button" class="filter-chip" data-filter-key="${c.key}" data-filter-value="${escapeHTML(c.value || '')}">${c.label} <span aria-hidden="true">&times;</span></button>`
    ).join('');
  }

  function renderResults() {
    const filters = getFilters();
    renderActiveChips(filters);
    const filtered = applyClientFilters(loadedDocs, filters);

    if (filtered.length === 0) {
      const resetCta = hasActiveFilter(filters)
        ? '<br><button type="button" class="btn btn-outline empty-state-cta" id="empty-reset-btn">Xóa tất cả bộ lọc</button>'
        : '';
      grid.innerHTML = `<div class="state-message">${emptyMsg}${resetCta}</div>`;
      document.getElementById('empty-reset-btn')?.addEventListener('click', () => {
        form.reset();
        fetchNextPage(true);
      });
    } else {
      grid.innerHTML = filtered.map(({ id, data }) => renderPropertyCard(id, data)).join('');
      filtered.forEach(({ id, data }) => {
        const imgEl = document.getElementById(`card-img-${id}`);
        if (imgEl && data.images && data.images[0]) setImgSrc(imgEl, data.images[0]);
      });
    }
    countEl.innerHTML = `Hiển thị <b>${filtered.length}</b> / ${loadedDocs.length} ${countLabel}`;
    loadMoreBtn.style.display = hasMoreOnServer ? 'inline-flex' : 'none';
  }

  async function fetchNextPage(reset) {
    if (reset) {
      loadedDocs = [];
      lastVisible = null;
      hasMoreOnServer = true;
      grid.innerHTML = renderSkeletonCards(6);
    }
    loadMoreBtn.disabled = true;
    loadMoreBtn.textContent = 'Đang tải...';
    try {
      const filters = getFilters();
      const [sortField, sortDir] = getSortConfig();
      const maxPages = (reset && hasActiveFilter(filters)) ? MAX_AUTO_FILTER_PAGES : 1;

      for (let page = 0; page < maxPages; page++) {
        const constraints = [
          where('status', '==', 'published'),
          ...extraConstraints,
          orderBy(sortField, sortDir),
          limit(PAGE_SIZE)
        ];
        let q = query(collection(db, 'properties'), ...constraints);
        if (lastVisible) q = query(q, startAfter(lastVisible));
        const snapshot = await getDocs(q);
        if (!snapshot.empty) {
          snapshot.forEach(docSnap => loadedDocs.push({ id: docSnap.id, data: docSnap.data() }));
          lastVisible = snapshot.docs[snapshot.docs.length - 1];
        }
        hasMoreOnServer = snapshot.size === PAGE_SIZE;

        if (!hasMoreOnServer) break;
        if (applyClientFilters(loadedDocs, filters).length >= PAGE_SIZE) break;
      }
      renderResults();
    } catch (err) {
      console.error('Lỗi khi tải danh sách:', err);
      grid.innerHTML = `<p class="state-message error">Không thể tải dữ liệu. Vui lòng thử lại sau.</p>`;
    } finally {
      loadMoreBtn.disabled = false;
      loadMoreBtn.textContent = 'Tải thêm';
    }
  }

  function applyParamsFromURL() {
    const params = new URLSearchParams(window.location.search);
    const q = params.get('q');
    if (q) form.querySelector('[name="q"]').value = q;
    const category = params.get('category');
    if (category) {
      form.querySelectorAll('input[name="category"]').forEach(r => {
        if (r.value === category) r.checked = true;
      });
    }
    const price = params.get('price');
    if (price) {
      const [min, max] = price.split('-');
      if (min) form.querySelector('[name="priceMin"]').value = Number(min) / 1e6;
      if (max) form.querySelector('[name="priceMax"]').value = Number(max) / 1e6;
    }
  }

  function openMobileFilter() {
    document.dispatchEvent(new CustomEvent('app:filter-open'));
    sidebar?.classList.add('open');
    backdrop?.classList.add('open');
    document.body.style.overflow = 'hidden';
  }

  function closeMobileFilter() {
    sidebar?.classList.remove('open');
    backdrop?.classList.remove('open');
    document.body.style.overflow = '';
  }

  activeFiltersEl?.addEventListener('click', (e) => {
    const chip = e.target.closest('.filter-chip');
    if (!chip) return;
    const key = chip.dataset.filterKey;
    const val = chip.dataset.filterValue;
    if (key === 'q') form.querySelector('[name="q"]').value = '';
    else if (key === 'region') form.querySelector('[name="region"]').value = '';
    else if (key === 'price') {
      form.querySelector('[name="priceMin"]').value = '';
      form.querySelector('[name="priceMax"]').value = '';
    } else if (key === 'area') {
      form.querySelector('[name="areaMin"]').value = '';
      form.querySelector('[name="areaMax"]').value = '';
    } else if (key === 'category') {
      form.querySelectorAll('input[name="category"]').forEach(el => {
        if (el.value === val) el.checked = false;
      });
    }
    fetchNextPage(true);
  });

  form.addEventListener('submit', (e) => {
    e.preventDefault();
    fetchNextPage(true);
    closeMobileFilter();
  });
  form.addEventListener('reset', () => setTimeout(() => fetchNextPage(true), 0));
  sortSelect.addEventListener('change', () => fetchNextPage(true));
  loadMoreBtn.addEventListener('click', () => fetchNextPage(false));

  mobileFilterBtn?.addEventListener('click', openMobileFilter);
  filterCloseBtn?.addEventListener('click', closeMobileFilter);
  backdrop?.addEventListener('click', closeMobileFilter);
  document.addEventListener('app:nav-open', closeMobileFilter);
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && sidebar?.classList.contains('open')) {
      closeMobileFilter();
    }
  });

  applyParamsFromURL();
  fetchNextPage(true);
}
