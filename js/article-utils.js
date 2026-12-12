import {
  db, collection, query, where, orderBy, limit, getDocs
} from './firebase-config.js';
import { setImgSrc } from './utils.js';
import { escapeHTML } from './properties.js';

const ARTICLE_TYPE_LABELS = {
  'news': 'Tin tức pháp luật',
  'consult': 'Tư vấn pháp lý',
  'service': 'Dịch vụ pháp lý'
};

function getArticleTypeLabel(type) {
  return ARTICLE_TYPE_LABELS[type] || escapeHTML(type || '') || 'Bài viết';
}

function renderArticleCard(id, data, type) {
  const safeId = escapeHTML(id);
  const urlId = encodeURIComponent(id);
  const urlType = encodeURIComponent(type);
  const hasImg = !!data.image;
  const thumb = hasImg
    ? `<img id="article-img-${safeId}" src="css/placeholder.svg" alt="${escapeHTML(data.title || 'Bài viết')}" loading="lazy" decoding="async">`
    : `<div class="thumb-placeholder"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M4 6h16M4 12h16M4 18h10" stroke-linecap="round"/></svg></div>`;

  const detailUrl = `article-detail.html?type=${urlType}&id=${urlId}`;
  const dateStr = data.createdAt
    ? data.createdAt.toDate().toLocaleDateString('vi-VN')
    : '';
  const rawContent = data.content || '';
  const excerpt = rawContent.length > 150 ? `${rawContent.substring(0, 150)}...` : rawContent;

  return `
    <article class="article-card" data-id="${safeId}">
      <a href="${detailUrl}" class="article-thumb">${thumb}</a>
      <div class="article-body">
        <span class="article-type-tag">${getArticleTypeLabel(type)}</span>
        <a href="${detailUrl}">
          <h3 class="article-title">${escapeHTML(data.title || '')}</h3>
        </a>
        <p class="article-excerpt">${escapeHTML(excerpt)}</p>
        ${dateStr ? `<span class="article-date">${dateStr}</span>` : ''}
      </div>
    </article>`;
}

function renderArticleSkeleton(count) {
  let html = '';
  for (let i = 0; i < count; i++) {
    html += `
      <div class="skeleton-card article-skeleton" aria-hidden="true">
        <div class="thumb-wrap"></div>
        <div class="card-body">
          <div class="skeleton-block w-40 h-14"></div>
          <div class="skeleton-block w-90 h-18"></div>
          <div class="skeleton-block w-70 h-14"></div>
        </div>
      </div>`;
  }
  return html;
}

async function loadArticles(containerId, type, options = {}) {
  const container = document.getElementById(containerId);
  if (!container) return;

  const limitCount = options.limitCount || 12;
  container.innerHTML = renderArticleSkeleton(Math.min(limitCount, 6));

  try {
    const constraints = [
      where('status', '==', 'published'),
      where('type', '==', type),
      orderBy('createdAt', 'desc')
    ];

    if (limitCount) constraints.push(limit(limitCount));

    const snapshot = await getDocs(query(collection(db, 'articles'), ...constraints));

    if (snapshot.empty) {
      container.innerHTML = `<p class="state-message">Chưa có bài viết nào.</p>`;
      return;
    }

    let html = '';
    snapshot.forEach(docSnap => { html += renderArticleCard(docSnap.id, docSnap.data(), type); });
    container.innerHTML = html;

    snapshot.forEach(docSnap => {
      const data = docSnap.data();
      const imgEl = document.getElementById(`article-img-${docSnap.id}`);
      if (imgEl && data.image) setImgSrc(imgEl, data.image);
    });
  } catch (err) {
    console.error('Lỗi khi tải bài viết:', err);
    container.innerHTML = `<p class="state-message error">Không thể tải dữ liệu.</p>`;
  }
}

export { ARTICLE_TYPE_LABELS, getArticleTypeLabel, renderArticleCard, loadArticles };
