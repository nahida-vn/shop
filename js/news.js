import { loadArticles } from './article-utils.js';

document.addEventListener('DOMContentLoaded', () => {
  loadArticles('news-grid', 'news', { limitCount: 20 });
});
