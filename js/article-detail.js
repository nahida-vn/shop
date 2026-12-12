import { db, doc, getDoc } from './firebase-config.js';
import { setImgSrc } from './utils.js';
import { escapeHTML } from './properties.js';

const params = new URLSearchParams(window.location.search);
const articleId = params.get('id');
const articleType = params.get('type') || 'news';

const mainEl = document.getElementById('article-detail-main');

const BACK_LINKS = { 'news': 'news.html', 'consult': 'legal.html', 'service': 'legal.html' };
const TYPE_LABELS = { 'news': 'Tin tức pháp luật', 'consult': 'Tư vấn pháp lý', 'service': 'Dịch vụ pháp lý' };

async function loadArticle() {
  if (!articleId) {
    showNotFound();
    return;
  }

  document.getElementById('bc-list-link').href = BACK_LINKS[articleType] || 'news.html';
  document.getElementById('bc-list-link').textContent = TYPE_LABELS[articleType] || 'Bài viết';

  try {
    const docSnap = await getDoc(doc(db, 'articles', articleId));
    if (!docSnap.exists() || docSnap.data().status !== 'published') {
      showNotFound();
      return;
    }
    render(docSnap.data());
  } catch (err) {
    console.error('Lỗi khi tải bài viết:', err);
    mainEl.innerHTML = `<p class="state-message error">Không thể tải dữ liệu.</p>`;
  }
}

function showNotFound() {
  const listPage = BACK_LINKS[articleType] || 'news.html';
  mainEl.innerHTML = `
    <div class="state-message">
      Không tìm thấy bài viết.
      <br><a href="${listPage}" class="btn btn-primary empty-state-cta">Quay lại danh sách</a>
    </div>`;
}

function render(data) {
  const resolvedType = data.type || articleType;
  document.getElementById('bc-list-link').href = BACK_LINKS[resolvedType] || 'news.html';
  document.getElementById('bc-list-link').textContent = TYPE_LABELS[resolvedType] || 'Bài viết';

  document.title = `${data.title || 'Bài viết'} — ???`;
  document.getElementById('bc-title').textContent = data.title || '';
  document.getElementById('ad-type').textContent = TYPE_LABELS[resolvedType] || 'Bài viết';
  document.getElementById('ad-title').textContent = data.title || '';

  const dateEl = document.getElementById('ad-date');
  dateEl.textContent = data.createdAt ? data.createdAt.toDate().toLocaleDateString('vi-VN') : '';

  const imgWrap = document.getElementById('ad-image-wrap');
  const imgEl = document.getElementById('ad-image');
  if (data.image) {
    setImgSrc(imgEl, data.image);
    imgEl.style.display = 'block';
    imgEl.alt = data.title || '';
  } else {
    imgWrap.style.display = 'none';
  }

  const contentEl = document.getElementById('ad-content');
  const paragraphs = (data.content || '')
    .split(/\n{2,}/)
    .map(p => p.trim())
    .filter(Boolean)
    .map(p => `<p>${escapeHTML(p).replace(/\n/g, '<br>')}</p>`)
    .join('');
  contentEl.innerHTML = paragraphs || '<p>Đang cập nhật nội dung.</p>';
}

loadArticle();
