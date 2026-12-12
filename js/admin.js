import {
  auth, db,
  onAuthStateChanged, signOut,
  collection, doc, getDoc, getDocs, setDoc, updateDoc, deleteDoc,
  query, where, orderBy, limit, serverTimestamp, onSnapshot
} from './firebase-config.js';
import {
  setImgSrc, showAlert, hideAlert, uploadImageAsChunks, deleteImageChunks,
  validateImageFile, showToast
} from './utils.js';
import { escapeHTML, getCategoryLabel, formatPrice } from './properties.js';

let currentAdminUid = null;
let editingId = null;
let editingPanel = null;
let existingImages = [];
let selectedFiles = [];
let removedExistingImages = [];
const cache = {};

const PANELS = {
  sale:   { title: 'Bất động sản bán',      collection: 'properties', filter: { listingType: 'sale'   }, formType: 'property', formTitle: 'Đăng bán' },
  rent:   { title: 'BĐS cho thuê',           collection: 'properties', filter: { listingType: 'rent'   }, formType: 'property', formTitle: 'Đăng cho thuê' },
  news:   { title: 'Tin tức pháp luật',      collection: 'articles',   filter: { type: 'news'          }, formType: 'article',  formTitle: 'Đăng tin tức' },
  consult:{ title: 'Tư vấn pháp lý',         collection: 'articles',   filter: { type: 'consult'       }, formType: 'article',  formTitle: 'Đăng tư vấn' },
  service:{ title: 'Dịch vụ pháp lý',        collection: 'articles',   filter: { type: 'service'       }, formType: 'article',  formTitle: 'Đăng dịch vụ' },
};

const SALE_CATS = [
  { value: 'can-ho', label: 'Căn hộ chung cư' },
  { value: 'nha-pho', label: 'Nhà phố' },
  { value: 'biet-thu', label: 'Biệt thự' },
  { value: 'dat-nen', label: 'Đất nền' },
  { value: 'van-phong', label: 'Văn phòng' },
  { value: 'mat-bang-kd', label: 'Mặt bằng kinh doanh' },
];
const RENT_CATS = [
  { value: 'can-ho', label: 'Căn hộ' },
  { value: 'nha-o', label: 'Nhà ở' },
  { value: 'mat-bang', label: 'Mặt bằng' },
  { value: 'van-phong', label: 'Văn phòng' },
  { value: 'kho-xuong', label: 'Kho xưởng' },
];

function debounce(fn, delay = 220) {
  let timer;
  return (...args) => {
    clearTimeout(timer);
    timer = setTimeout(() => fn(...args), delay);
  };
}

onAuthStateChanged(auth, async (user) => {
  const guard = document.getElementById('admin-guard');
  const app = document.getElementById('admin-app');
  if (!user) {
    guard.innerHTML = `<div class="guard-card"><h2>Cần đăng nhập</h2><p>Bạn cần đăng nhập bằng tài khoản quản trị viên.</p><a href="login.html" class="btn btn-primary">Đăng nhập</a></div>`;
    return;
  }
  if (!user.emailVerified) {
    guard.innerHTML = `<div class="guard-card"><h2>Email chưa xác thực</h2><p>Vui lòng xác thực email trước khi truy cập trang quản trị.</p><a href="index.html" class="btn btn-primary">Về trang chủ</a></div>`;
    return;
  }
  try {
    const userDoc = await getDoc(doc(db, 'users', user.uid));
    const userData = userDoc.exists() ? userDoc.data() : {};
    if (userData.disabled === true) {
      await signOut(auth);
      window.location.href = 'login.html?locked=1';
      return;
    }
    const role = userData.role || 'user';
    if (role !== 'admin') {
      guard.innerHTML = `<div class="guard-card"><h2>Không có quyền truy cập</h2><p>Đang chuyển về trang chủ...</p></div>`;
      setTimeout(() => { window.location.href = 'index.html'; }, 2000);
      return;
    }
    currentAdminUid = user.uid;
    guard.classList.add('hidden');
    app.classList.remove('hidden');
    document.getElementById('admin-name').textContent = userData.fullName || user.email;
    init();
  } catch (err) {
    console.error(err);
    guard.innerHTML = `<div class="guard-card"><h2>Có lỗi xảy ra</h2><p>Vui lòng tải lại trang.</p></div>`;
  }
});

document.getElementById('logout-btn')?.addEventListener('click', () => {
  signOut(auth).then(() => { window.location.href = 'index.html'; });
});

function init() {
  document.querySelectorAll('.admin-nav button[data-panel]').forEach(btn => {
    btn.addEventListener('click', () => switchPanel(btn.dataset.panel));
  });
  initImageUpload();
  initForm();
  initUsersList();
  switchPanel('sale');
}

let currentPanel = null;

function switchPanel(name) {
  currentPanel = name;
  document.querySelectorAll('.admin-nav button[data-panel]').forEach(b =>
    b.classList.toggle('active', b.dataset.panel === name));

  const formSec = document.getElementById('panel-form');
  const listSec = document.getElementById('panel-list');
  const usersSec = document.getElementById('panel-users');

  formSec.classList.remove('active');
  listSec.classList.remove('active');
  usersSec.classList.remove('active');

  if (name === 'users') {
    usersSec.classList.add('active');
    return;
  }

  const cfg = PANELS[name];
  if (!cfg) return;

  resetForm();
  renderListSection(listSec, cfg);
  renderFormSection(formSec, cfg);
  formSec.classList.add('active');
  listSec.classList.add('active');
}

function renderFormSection(sec, cfg) {
  const title = sec.querySelector('.panel-card h2');
  if (!title) {
    const h2 = document.createElement('h2');
    h2.className = 'panel-card-title';
    h2.textContent = cfg.formTitle;
    sec.querySelector('.panel-card').insertBefore(h2, sec.querySelector('.form-alert'));
  } else {
    title.textContent = editingId && editingPanel === currentPanel ? `Sửa: ${cfg.formTitle}` : cfg.formTitle;
  }

  const container = document.getElementById('form-dynamic');
  if (cfg.formType === 'property') renderPropertyForm(container, cfg);
  else renderArticleForm(container);

  document.getElementById('form-submit-btn').textContent =
    editingId && editingPanel === currentPanel ? 'Cập nhật' : 'Đăng';
}

function renderPropertyForm(container, cfg) {
  const isSale = cfg.filter.listingType === 'sale';
  const cats = isSale ? SALE_CATS : RENT_CATS;
  container.innerHTML = `
    <div class="form-grid">
      <div class="form-group full">
        <label for="p-title">Tiêu đề *</label>
        <input type="text" id="p-title" name="title" required maxlength="200" placeholder="VD: Căn hộ 2PN view sông">
      </div>
      <div class="form-group">
        <label for="p-price">Giá (VNĐ) *</label>
        <input type="number" id="p-price" name="price" required min="0" placeholder="VD: ${isSale ? '3200000000' : '15000000'}">
      </div>
      <div class="form-group">
        <label for="p-area">Diện tích (m²) *</label>
        <input type="number" id="p-area" name="area" required min="1" step="any" placeholder="VD: 75">
      </div>
      <div class="form-group">
        <label for="p-category">Loại *</label>
        <select id="p-category" name="category" required>
          <option value="">-- Chọn loại --</option>
          ${cats.map(c => `<option value="${c.value}">${c.label}</option>`).join('')}
        </select>
      </div>
      <div class="form-group">
        <label for="p-status">Trạng thái</label>
        <select id="p-status" name="status">
          <option value="published">Công khai</option>
          <option value="hidden">Ẩn</option>
        </select>
      </div>
      <div class="form-group full">
        <label for="p-address">Địa chỉ *</label>
        <input type="text" id="p-address" name="address" required maxlength="300" placeholder="Số nhà, đường, phường/xã, quận/huyện, tỉnh/thành">
      </div>
      <div class="form-group full">
        <label for="p-description">Mô tả</label>
        <textarea id="p-description" name="description" maxlength="20000" placeholder="Mô tả chi tiết..."></textarea>
      </div>
      <div class="form-group full">
        <label class="checkbox-inline">
          <input type="checkbox" name="featured" id="p-featured">
          Đánh dấu là tin nổi bật
        </label>
      </div>
      <div class="form-group full">
        <label>Hình ảnh * (<span id="img-count-badge">0</span>/20)</label>
        <div class="upload-dropzone" id="upload-dropzone">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M12 16V4M7 9l5-5 5 5M4 16v3a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-3" stroke-linecap="round" stroke-linejoin="round"/></svg>
          <div>Kéo thả ảnh vào đây, hoặc <b>bấm để chọn ảnh</b> (JPG, PNG, WebP, tối đa 10MB/ảnh)</div>
          <input type="file" id="image-input" accept="image/jpeg,image/png,image/webp,image/gif" multiple>
        </div>
        <div class="image-preview-grid" id="image-preview-grid"></div>
      </div>
    </div>`;
}

function renderArticleForm(container) {
  container.innerHTML = `
    <div class="form-grid">
      <div class="form-group full">
        <label for="a-title">Tiêu đề *</label>
        <input type="text" id="a-title" name="title" required maxlength="200" placeholder="VD: Quy định mới về sổ đỏ năm 2026">
      </div>
      <div class="form-group">
        <label for="a-status">Trạng thái</label>
        <select id="a-status" name="status">
          <option value="published">Công khai</option>
          <option value="hidden">Ẩn</option>
        </select>
      </div>
      <div class="form-group full">
        <label for="a-content">Nội dung *</label>
        <textarea id="a-content" name="content" class="article-editor" required maxlength="100000" placeholder="Nội dung bài viết..."></textarea>
      </div>
      <div class="form-group full">
        <label>Ảnh đại diện (tùy chọn)</label>
        <div class="upload-dropzone" id="upload-dropzone-single">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M12 16V4M7 9l5-5 5 5M4 16v3a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-3" stroke-linecap="round" stroke-linejoin="round"/></svg>
          <div>Chọn ảnh đại diện (JPG, PNG, WebP, tối đa 10MB)</div>
          <input type="file" id="article-image-input" accept="image/jpeg,image/png,image/webp,image/gif">
        </div>
        <div class="image-preview-grid" id="article-image-preview"></div>
      </div>
    </div>`;
}

function renderListSection(sec, cfg) {
  const searchInput = document.getElementById('list-search');
  searchInput.placeholder = `Tìm ${cfg.title.toLowerCase()}...`;
  searchInput.value = '';

  const thead = document.getElementById('list-thead');
  if (cfg.formType === 'property') {
    thead.innerHTML = `<tr><th>Ảnh</th><th>Tiêu đề</th><th>Loại</th><th>Giá</th><th>Trạng thái</th><th>Hành động</th></tr>`;
  } else {
    thead.innerHTML = `<tr><th>Tiêu đề</th><th>Trạng thái</th><th>Ngày</th><th>Hành động</th></tr>`;
  }

  loadListData(cfg);
  searchInput.oninput = debounce(() => filterList(searchInput.value.trim().toLowerCase(), cfg), 220);
}

async function loadListData(cfg, keyword = '') {
  const tbody = document.getElementById('list-tbody');
  tbody.innerHTML = `<tr><td colspan="6" class="state-message">Đang tải...</td></tr>`;

  try {
    const cacheKey = `${cfg.collection}_${JSON.stringify(cfg.filter)}`;
    if (!cache[cacheKey]) {
      const constraints = [];
      Object.entries(cfg.filter).forEach(([k, v]) => { constraints.push(where(k, '==', v)); });
      constraints.push(orderBy('createdAt', 'desc'));
      constraints.push(limit(200));
      const snap = await getDocs(query(collection(db, cfg.collection), ...constraints));
      cache[cacheKey] = snap.docs.map(d => ({ id: d.id, data: d.data() }));
    }

    let docs = cache[cacheKey];
    if (keyword) {
      docs = docs.filter(({ data }) =>
        (data.title || '').toLowerCase().includes(keyword) ||
        (data.address || '').toLowerCase().includes(keyword) ||
        (data.content || '').toLowerCase().includes(keyword));
    }

    document.getElementById('list-count').textContent = docs.length;

    if (docs.length === 0) {
      tbody.innerHTML = `<tr><td colspan="6" class="state-message">Chưa có mục nào.</td></tr>`;
      return;
    }

    if (cfg.formType === 'property') renderPropertyRows(tbody, docs);
    else renderArticleRows(tbody, docs);
  } catch (err) {
    console.error(err);
    tbody.innerHTML = `<tr><td colspan="6" class="state-message error">Không thể tải dữ liệu.</td></tr>`;
  }
}

function filterList(keyword, cfg) {
  const cacheKey = `${cfg.collection}_${JSON.stringify(cfg.filter)}`;
  const docs = cache[cacheKey] || [];
  const filtered = keyword
    ? docs.filter(({ data }) =>
        (data.title || '').toLowerCase().includes(keyword) ||
        (data.address || '').toLowerCase().includes(keyword) ||
        (data.content || '').toLowerCase().includes(keyword))
    : docs;

  document.getElementById('list-count').textContent = filtered.length;
  const tbody = document.getElementById('list-tbody');
  if (filtered.length === 0) {
    tbody.innerHTML = `<tr><td colspan="6" class="state-message">Không tìm thấy.</td></tr>`;
    return;
  }
  if (cfg.formType === 'property') renderPropertyRows(tbody, filtered);
  else renderArticleRows(tbody, filtered);
}

function renderPropertyRows(tbody, docs) {
  tbody.innerHTML = docs.map(({ id, data }) => {
    const safeId = escapeHTML(id);
    const isPub = data.status === 'published';
    return `
      <tr>
        <td><img class="row-thumb" id="thumb-${safeId}" src="css/placeholder.svg" alt="" loading="lazy"></td>
        <td class="row-title">${escapeHTML(data.title || '')}</td>
        <td>${getCategoryLabel(data.category, data.listingType)}</td>
        <td>${formatPrice(data.price, data.listingType)}</td>
        <td><span class="status-pill ${isPub ? 'published' : 'hidden-pill'}">${isPub ? 'Đã đăng' : 'Đã ẩn'}</span></td>
        <td class="row-actions">
          <button type="button" class="edit-btn" data-id="${safeId}">Sửa</button>
          <button type="button" class="delete-btn" data-id="${safeId}">Xóa</button>
        </td>
      </tr>`;
  }).join('');

  docs.forEach(({ id, data }) => {
    const img = document.getElementById(`thumb-${id}`);
    if (img && data.images && data.images[0]) setImgSrc(img, data.images[0]);
  });

  tbody.querySelectorAll('.edit-btn').forEach(b => b.addEventListener('click', () => startEdit(b.dataset.id)));
  tbody.querySelectorAll('.delete-btn').forEach(b => b.addEventListener('click', () => deleteItem(b.dataset.id)));
}

function renderArticleRows(tbody, docs) {
  tbody.innerHTML = docs.map(({ id, data }) => {
    const safeId = escapeHTML(id);
    const isPub = data.status === 'published';
    return `
      <tr>
        <td class="row-title">${escapeHTML(data.title || '')}</td>
        <td><span class="status-pill ${isPub ? 'published' : 'hidden-pill'}">${isPub ? 'Đã đăng' : 'Đã ẩn'}</span></td>
        <td>${data.createdAt ? data.createdAt.toDate().toLocaleDateString('vi-VN') : '—'}</td>
        <td class="row-actions">
          <button type="button" class="edit-btn" data-id="${safeId}">Sửa</button>
          <button type="button" class="delete-btn" data-id="${safeId}">Xóa</button>
        </td>
      </tr>`;
  }).join('');

  tbody.querySelectorAll('.edit-btn').forEach(b => b.addEventListener('click', () => startEdit(b.dataset.id)));
  tbody.querySelectorAll('.delete-btn').forEach(b => b.addEventListener('click', () => deleteItem(b.dataset.id)));
}

function initForm() {
  document.getElementById('admin-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const cfg = PANELS[currentPanel];
    if (!cfg) return;

    const alertBox = document.getElementById('form-alert-admin');
    hideAlert(alertBox);

    try {
      if (cfg.formType === 'property') await submitProperty(cfg, alertBox);
      else await submitArticle(cfg, alertBox);
    } catch (err) {
      console.error(err);
      showAlert(alertBox, err?.message || 'Có lỗi xảy ra, vui lòng thử lại.');
    }
  });

  document.getElementById('cancel-edit-btn').addEventListener('click', () => resetForm());
}

async function submitProperty(cfg, alertBox) {
  const title = document.getElementById('p-title').value.trim();
  const rawPrice = document.getElementById('p-price').value.trim();
  const price = Number(rawPrice);
  const area = Number(document.getElementById('p-area').value);
  const category = document.getElementById('p-category').value;
  const address = document.getElementById('p-address').value.trim();
  const description = document.getElementById('p-description').value.trim();
  const featured = document.getElementById('p-featured')?.checked || false;
  const status = document.getElementById('p-status').value;

  if (!title || title.length > 200) { showAlert(alertBox, 'Tiêu đề không hợp lệ.'); return; }
  if (rawPrice === '' || !Number.isFinite(price) || price < 0 || price > 1000000000000) { showAlert(alertBox, 'Giá không hợp lệ.'); return; }
  if (!Number.isFinite(area) || area <= 0 || area > 1000000) { showAlert(alertBox, 'Diện tích không hợp lệ.'); return; }
  if (!category) { showAlert(alertBox, 'Chọn loại bất động sản.'); return; }
  if (!address || address.length > 300) { showAlert(alertBox, 'Địa chỉ không hợp lệ.'); return; }
  if (existingImages.length === 0 && selectedFiles.length === 0) { showAlert(alertBox, 'Vui lòng tải lên ít nhất 1 hình ảnh.'); return; }
  if (existingImages.length + selectedFiles.length > 20) { showAlert(alertBox, 'Tối đa 20 ảnh cho mỗi tin đăng.'); return; }

  const btn = document.getElementById('form-submit-btn');
  btn.disabled = true;
  btn.textContent = 'Đang xử lý...';

  try {
    const docRef = editingId ? doc(db, 'properties', editingId) : doc(collection(db, 'properties'));
    const uploaded = await uploadImages(docRef.id, selectedFiles);
    const finalImages = [...existingImages, ...uploaded];
    if (removedExistingImages.length > 0) {
      await deleteImageChunks(removedExistingImages);
      removedExistingImages = [];
    }

    const data = {
      title, price, area, address, category, description, featured, status,
      listingType: cfg.filter.listingType,
      images: finalImages,
      updatedAt: serverTimestamp()
    };
    if (!editingId) {
      data.createdBy = currentAdminUid;
      data.createdAt = serverTimestamp();
    }
    const wasEditing = Boolean(editingId);
    await setDoc(docRef, data, { merge: true });
    refreshCache(cfg);
    showAlert(alertBox, wasEditing ? 'Cập nhật thành công!' : 'Đăng thành công!', 'success');
    showToast(wasEditing ? 'Đã cập nhật tin bất động sản' : 'Đã đăng tin bất động sản mới', 'success');
    resetForm();
    loadListData(cfg);
  } finally {
    btn.disabled = false;
    btn.textContent = editingId ? 'Cập nhật' : 'Đăng';
  }
}

async function submitArticle(cfg, alertBox) {
  const title = document.getElementById('a-title').value.trim();
  const content = document.getElementById('a-content').value.trim();
  const status = document.getElementById('a-status').value;

  if (!title || title.length > 200) { showAlert(alertBox, 'Tiêu đề không hợp lệ (tối đa 200 ký tự).'); return; }
  if (!content) { showAlert(alertBox, 'Nội dung không được để trống.'); return; }
  if (content.length > 100000) { showAlert(alertBox, 'Nội dung quá dài (tối đa 100.000 ký tự).'); return; }

  const fileInput = document.getElementById('article-image-input');
  let image = existingImages[0] || null;

  if (fileInput.files.length > 0) {
    const fileErr = validateImageFile(fileInput.files[0]);
    if (fileErr) {
      showAlert(alertBox, fileErr);
      return;
    }
  }

  const btn = document.getElementById('form-submit-btn');
  btn.disabled = true;
  btn.textContent = 'Đang xử lý...';

  try {
    if (fileInput.files.length > 0) {
      const dict = await uploadImageAsChunks(`article_${Date.now()}`, fileInput.files[0]);
      image = dict;
      if (existingImages[0] && removedExistingImages.length === 0) removedExistingImages.push(existingImages[0]);
    }
    if (removedExistingImages.length > 0) {
      await deleteImageChunks(removedExistingImages);
      removedExistingImages = [];
    }

    const docRef = editingId ? doc(db, 'articles', editingId) : doc(collection(db, 'articles'));
    const data = {
      title, content, status,
      type: cfg.filter.type,
      image,
      updatedAt: serverTimestamp()
    };
    if (!editingId) {
      data.createdBy = currentAdminUid;
      data.createdAt = serverTimestamp();
    }
    const wasEditing = Boolean(editingId);
    await setDoc(docRef, data, { merge: true });
    refreshCache(cfg);
    showAlert(alertBox, wasEditing ? 'Cập nhật thành công!' : 'Đăng thành công!', 'success');
    showToast(wasEditing ? 'Đã cập nhật bài viết' : 'Đã đăng bài viết mới', 'success');
    resetForm();
    loadListData(cfg);
  } finally {
    btn.disabled = false;
    btn.textContent = editingId ? 'Cập nhật' : 'Đăng';
  }
}

function refreshCache(cfg) {
  const key = `${cfg.collection}_${JSON.stringify(cfg.filter)}`;
  delete cache[key];
}

function startEdit(id) {
  const cfg = PANELS[currentPanel];
  if (!cfg) return;
  const key = `${cfg.collection}_${JSON.stringify(cfg.filter)}`;
  const item = (cache[key] || []).find(d => d.id === id);
  if (!item) return;
  const data = item.data;

  editingId = id;
  editingPanel = currentPanel;

  if (cfg.formType === 'property') {
    existingImages = data.images ? [...data.images] : [];
    selectedFiles = [];
    removedExistingImages = [];
    document.getElementById('p-title').value = data.title || '';
    document.getElementById('p-price').value = data.price ?? '';
    document.getElementById('p-area').value = data.area ?? '';
    document.getElementById('p-category').value = data.category || '';
    document.getElementById('p-address').value = data.address || '';
    document.getElementById('p-description').value = data.description || '';
    document.getElementById('p-featured').checked = !!data.featured;
    document.getElementById('p-status').value = data.status || 'published';
    renderImagePreview();
  } else {
    existingImages = data.image ? [data.image] : [];
    selectedFiles = [];
    removedExistingImages = [];
    document.getElementById('a-title').value = data.title || '';
    document.getElementById('a-content').value = data.content || '';
    document.getElementById('a-status').value = data.status || 'published';
    renderArticleImagePreview();
  }

  document.getElementById('cancel-edit-btn').classList.remove('hidden');
  document.getElementById('form-submit-btn').textContent = 'Cập nhật';
  const titleEl = document.querySelector('#panel-form .panel-card h2');
  if (titleEl) titleEl.textContent = `Sửa: ${cfg.formTitle}`;
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

async function deleteItem(id) {
  const cfg = PANELS[currentPanel];
  if (!cfg) return;
  const key = `${cfg.collection}_${JSON.stringify(cfg.filter)}`;
  const item = (cache[key] || []).find(d => d.id === id);
  if (!item) return;
  if (!window.confirm(`Xóa "${item.data.title}"? Hành động này không thể hoàn tác.`)) return;

  try {
    if (cfg.formType === 'property') {
      await deleteImageChunks(item.data.images || []);
    } else if (item.data.image) {
      await deleteImageChunks([item.data.image]);
    }
    await deleteDoc(doc(db, cfg.collection, id));
    if (editingId === id) resetForm();
    refreshCache(cfg);
    loadListData(cfg);
    showToast('Đã xóa thành công', 'success');
  } catch (err) {
    console.error(err);
    showToast('Xóa thất bại.', 'error');
  }
}

function resetForm() {
  editingId = null;
  editingPanel = null;
  existingImages = [];
  selectedFiles = [];
  removedExistingImages = [];
  document.getElementById('admin-form').reset();
  document.getElementById('cancel-edit-btn').classList.add('hidden');
  document.getElementById('form-submit-btn').textContent = 'Đăng';
  const titleEl = document.querySelector('#panel-form .panel-card h2');
  if (titleEl && currentPanel) {
    const cfg = PANELS[currentPanel];
    if (cfg) titleEl.textContent = cfg.formTitle;
  }
  const badge = document.getElementById('img-count-badge');
  if (badge) badge.textContent = '0';
  const preview = document.getElementById('image-preview-grid');
  if (preview) preview.innerHTML = '<p class="image-preview-empty">Chưa có ảnh nào.</p>';
  const preview2 = document.getElementById('article-image-preview');
  if (preview2) preview2.innerHTML = '';
}

function initImageUpload() {
  document.addEventListener('change', (e) => {
    if (e.target.id === 'image-input') {
      addFiles(e.target.files);
      e.target.value = '';
    }
  });
  document.addEventListener('click', (e) => {
    const dz = e.target.closest('#upload-dropzone');
    if (dz) document.getElementById('image-input')?.click();
  });
  document.addEventListener('dragover', (e) => {
    const dz = e.target.closest('#upload-dropzone');
    if (dz) { e.preventDefault(); dz.classList.add('dragover'); }
  });
  document.addEventListener('dragleave', (e) => {
    const dz = e.target.closest('#upload-dropzone');
    if (dz) { e.preventDefault(); dz.classList.remove('dragover'); }
  });
  document.addEventListener('drop', (e) => {
    const dz = e.target.closest('#upload-dropzone');
    if (dz && e.dataTransfer.files) {
      e.preventDefault();
      dz.classList.remove('dragover');
      addFiles(e.dataTransfer.files);
    }
  });
  document.addEventListener('click', (e) => {
    const dz = e.target.closest('#upload-dropzone-single');
    if (dz) document.getElementById('article-image-input')?.click();
  });
  document.addEventListener('change', (e) => {
    if (e.target.id === 'article-image-input' && e.target.files.length > 0) {
      const err = validateImageFile(e.target.files[0]);
      if (err) {
        showToast(err, 'error');
        e.target.value = '';
        return;
      }
      renderArticleImagePreview();
    }
  });
}

function addFiles(fileList) {
  let rejected = 0;
  Array.from(fileList).forEach(f => {
    const err = validateImageFile(f);
    if (err) {
      rejected++;
      return;
    }
    if (existingImages.length + selectedFiles.length < 20) {
      selectedFiles.push(f);
    }
  });
  if (rejected > 0) {
    showToast('Một số tệp không hợp lệ (chỉ hỗ trợ JPG, PNG, WebP, GIF ≤ 10MB).', 'error');
  }
  renderImagePreview();
}

async function renderImagePreview() {
  const grid = document.getElementById('image-preview-grid');
  if (!grid) return;
  const badge = document.getElementById('img-count-badge');
  if (badge) badge.textContent = String(existingImages.length + selectedFiles.length);

  grid.innerHTML = '';
  let idx = 0;
  if (existingImages.length === 0 && selectedFiles.length === 0) {
    grid.innerHTML = '<p class="image-preview-empty">Chưa có ảnh nào.</p>';
    return;
  }
  for (let i = 0; i < existingImages.length; i++) {
    const w = document.createElement('div');
    w.className = 'image-preview-item';
    const img = document.createElement('img');
    setImgSrc(img, existingImages[i]);
    w.innerHTML = (idx === 0 ? '<span class="cover-tag">Ảnh bìa</span>' : '') + `<button type="button" class="remove-img" data-type="existing" data-index="${i}" aria-label="Xóa ảnh">✕</button>`;
    w.insertBefore(img, w.firstChild);
    grid.appendChild(w);
    idx++;
  }
  for (let i = 0; i < selectedFiles.length; i++) {
    const w = document.createElement('div');
    w.className = 'image-preview-item';
    const img = document.createElement('img');
    const objUrl = URL.createObjectURL(selectedFiles[i]);
    img.onload = () => URL.revokeObjectURL(objUrl);
    img.src = objUrl;
    w.innerHTML = (idx === 0 ? '<span class="cover-tag">Ảnh bìa</span>' : '') + `<button type="button" class="remove-img" data-type="new" data-index="${i}" aria-label="Xóa ảnh">✕</button>`;
    w.insertBefore(img, w.firstChild);
    grid.appendChild(w);
    idx++;
  }
  grid.querySelectorAll('.remove-img').forEach(btn => {
    btn.addEventListener('click', () => {
      const i = Number(btn.dataset.index);
      if (btn.dataset.type === 'existing') {
        const r = existingImages.splice(i, 1)[0];
        if (r) removedExistingImages.push(r);
      } else {
        selectedFiles.splice(i, 1);
      }
      renderImagePreview();
    });
  });
}

function renderArticleImagePreview() {
  const grid = document.getElementById('article-image-preview');
  if (!grid) return;
  grid.innerHTML = '';
  const fileInput = document.getElementById('article-image-input');
  if (existingImages.length > 0) {
    for (const item of existingImages) {
      const w = document.createElement('div');
      w.className = 'image-preview-item';
      const img = document.createElement('img');
      setImgSrc(img, item);
      w.innerHTML = '<span class="cover-tag">Ảnh đại diện</span><button type="button" class="remove-img" data-type="article-existing" aria-label="Xóa ảnh">✕</button>';
      w.insertBefore(img, w.firstChild);
      grid.appendChild(w);
    }
    grid.querySelector('.remove-img[data-type="article-existing"]')?.addEventListener('click', () => {
      removedExistingImages.push(...existingImages);
      existingImages = [];
      fileInput.value = '';
      renderArticleImagePreview();
    });
  } else if (fileInput.files.length > 0) {
    const w = document.createElement('div');
    w.className = 'image-preview-item';
    const img = document.createElement('img');
    const objUrl = URL.createObjectURL(fileInput.files[0]);
    img.onload = () => URL.revokeObjectURL(objUrl);
    img.src = objUrl;
    w.innerHTML = '<span class="cover-tag">Ảnh đại diện</span><button type="button" class="remove-img" data-type="article-new" aria-label="Xóa ảnh">✕</button>';
    w.insertBefore(img, w.firstChild);
    grid.appendChild(w);
    grid.querySelector('.remove-img[data-type="article-new"]')?.addEventListener('click', () => {
      fileInput.value = '';
      renderArticleImagePreview();
    });
  }
}

async function uploadImages(propertyId, files) {
  const result = [];
  for (const f of files) result.push(await uploadImageAsChunks(propertyId, f));
  return result;
}

let allUserDocs = [];

function initUsersList() {
  onSnapshot(query(collection(db, 'users'), orderBy('createdAt', 'desc')), snap => {
    allUserDocs = snap.docs.map(d => ({ id: d.id, data: d.data() }));
    renderUsers(allUserDocs);
  }, () => {
    document.getElementById('users-table-body').innerHTML = `<tr><td colspan="6" class="state-message error">Không thể tải.</td></tr>`;
  });
  document.getElementById('user-search').addEventListener('input', debounce((e) => {
    const kw = e.target.value.trim().toLowerCase();
    renderUsers(allUserDocs.filter(({ data }) =>
      (data.fullName || '').toLowerCase().includes(kw) || (data.email || '').toLowerCase().includes(kw)));
  }, 220));
}

function renderUsers(docs) {
  const tbody = document.getElementById('users-table-body');
  document.getElementById('total-users-count').textContent = allUserDocs.length;
  if (docs.length === 0) {
    tbody.innerHTML = `<tr><td colspan="6" class="state-message">Không tìm thấy.</td></tr>`;
    return;
  }
  tbody.innerHTML = docs.map(({ id, data }) => {
    const safeId = escapeHTML(id);
    const isSelf = id === currentAdminUid;
    const disabled = data.disabled === true;
    return `<tr>
      <td class="row-title">${escapeHTML(data.fullName || '(chưa cập nhật)')}</td>
      <td>${escapeHTML(data.email || '')}</td>
      <td>${escapeHTML(data.phone || '—')}</td>
      <td><select class="role-select" data-id="${safeId}" ${isSelf ? 'disabled' : ''}>
        <option value="user" ${data.role === 'user' ? 'selected' : ''}>User</option>
        <option value="admin" ${data.role === 'admin' ? 'selected' : ''}>Admin</option>
      </select></td>
      <td><span class="status-pill ${disabled ? 'hidden-pill' : 'published'}">${disabled ? 'Đã khóa' : 'Hoạt động'}</span></td>
      <td class="row-actions">
        <button type="button" class="toggle-lock-btn" data-id="${safeId}" data-action="${disabled ? 'unlock' : 'lock'}" ${isSelf ? 'disabled' : ''}>${disabled ? 'Mở khóa' : 'Khóa'}</button>
      </td>
    </tr>`;
  }).join('');
  tbody.querySelectorAll('.role-select').forEach(s => s.addEventListener('change', () => changeRole(s)));
  tbody.querySelectorAll('.toggle-lock-btn').forEach(b => b.addEventListener('click', () => toggleLock(b)));
}

async function changeRole(sel) {
  const uid = sel.dataset.id;
  const nr = sel.value;
  const item = allUserDocs.find(u => u.id === uid);
  if (!item) return;
  if (!window.confirm(nr === 'admin' ? `Cấp quyền admin cho "${item.data.fullName || item.data.email}"?` : `Thu hồi quyền admin của "${item.data.fullName || item.data.email}"?`)) {
    sel.value = item.data.role;
    return;
  }
  try {
    await updateDoc(doc(db, 'users', uid), { role: nr });
    showToast('Đã cập nhật vai trò', 'success');
  } catch (err) {
    console.error(err);
    showToast('Cập nhật thất bại.', 'error');
    sel.value = item.data.role;
  }
}

async function toggleLock(btn) {
  const uid = btn.dataset.id;
  const lock = btn.dataset.action === 'lock';
  const item = allUserDocs.find(u => u.id === uid);
  if (!item) return;
  if (!window.confirm(lock ? `Khóa tài khoản "${item.data.fullName || item.data.email}"?` : `Mở khóa "${item.data.fullName || item.data.email}"?`)) return;
  try {
    await updateDoc(doc(db, 'users', uid), { disabled: lock });
    showToast(lock ? 'Đã khóa tài khoản' : 'Đã mở khóa tài khoản', 'success');
  } catch (err) {
    console.error(err);
    showToast('Cập nhật thất bại.', 'error');
  }
}
