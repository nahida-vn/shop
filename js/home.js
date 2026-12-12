import { loadProperties } from './properties.js';

const SALE_OPTIONS = [
  ['', 'Tất cả'],
  ['can-ho', 'Căn hộ chung cư'],
  ['nha-pho', 'Nhà phố'],
  ['biet-thu', 'Biệt thự'],
  ['dat-nen', 'Đất nền'],
  ['van-phong', 'Văn phòng'],
  ['mat-bang-kd', 'Mặt bằng kinh doanh'],
];

const RENT_OPTIONS = [
  ['', 'Tất cả'],
  ['can-ho', 'Căn hộ'],
  ['nha-o', 'Nhà ở'],
  ['mat-bang', 'Mặt bằng'],
  ['van-phong', 'Văn phòng'],
  ['kho-xuong', 'Kho xưởng'],
];

const SALE_PRICES = [
  ['', 'Tất cả'],
  ['0-1000000000', 'Dưới 1 tỷ'],
  ['1000000000-3000000000', '1 – 3 tỷ'],
  ['3000000000-5000000000', '3 – 5 tỷ'],
  ['5000000000-10000000000', '5 – 10 tỷ'],
  ['10000000000-', 'Trên 10 tỷ'],
];

const RENT_PRICES = [
  ['', 'Tất cả'],
  ['0-5000000', 'Dưới 5 triệu/tháng'],
  ['5000000-10000000', '5 – 10 triệu/tháng'],
  ['10000000-20000000', '10 – 20 triệu/tháng'],
  ['20000000-', 'Trên 20 triệu/tháng'],
];

function populateSelect(selectEl, items) {
  if (!selectEl) return;
  selectEl.innerHTML = items.map(([val, label]) => `<option value="${val}">${label}</option>`).join('');
}

function initHeroSearchTabs() {
  const form = document.getElementById('hero-search-form');
  const catSelect = document.getElementById('s-category');
  const priceSelect = document.getElementById('s-price');
  const tabs = document.querySelectorAll('.search-mode-tabs .mode-tab');
  if (!form || tabs.length === 0) return;

  tabs.forEach(tab => {
    tab.addEventListener('click', () => {
      const mode = tab.dataset.mode;
      tabs.forEach(t => {
        const active = t === tab;
        t.classList.toggle('active', active);
        t.setAttribute('aria-selected', String(active));
      });
      if (mode === 'rent') {
        form.action = 'rental.html';
        populateSelect(catSelect, RENT_OPTIONS);
        populateSelect(priceSelect, RENT_PRICES);
      } else {
        form.action = 'real-estate.html';
        populateSelect(catSelect, SALE_OPTIONS);
        populateSelect(priceSelect, SALE_PRICES);
      }
    });
  });
}

function initDirectoryTabs() {
  const tabs = document.querySelectorAll('.dir-tabs .dir-tab');
  const saleGrid = document.getElementById('dir-sale');
  const rentGrid = document.getElementById('dir-rent');
  if (tabs.length === 0 || !saleGrid || !rentGrid) return;

  tabs.forEach(tab => {
    tab.addEventListener('click', () => {
      const dir = tab.dataset.dir;
      tabs.forEach(t => {
        const active = t === tab;
        t.classList.toggle('active', active);
        t.setAttribute('aria-selected', String(active));
      });
      saleGrid.classList.toggle('hidden', dir !== 'sale');
      rentGrid.classList.toggle('hidden', dir !== 'rent');
    });
  });
}

function initMobileSearchToggle() {
  const toggleBtn = document.getElementById('mobile-search-more');
  const form = document.getElementById('hero-search-form');
  if (!toggleBtn || !form) return;

  toggleBtn.addEventListener('click', () => {
    const expanded = form.classList.toggle('filters-expanded');
    toggleBtn.setAttribute('aria-expanded', String(expanded));
    toggleBtn.textContent = expanded ? 'Thu gọn bộ lọc' : 'Thêm lọc: Loại hình & Giá';
  });
}

document.addEventListener('DOMContentLoaded', () => {
  initHeroSearchTabs();
  initDirectoryTabs();
  initMobileSearchToggle();
  loadProperties('featured-grid', { featuredOnly: true, listingType: 'sale', limitCount: 4 });
  loadProperties('rental-grid', { limitCount: 4, listingType: 'rent', orderField: 'createdAt' });
});
