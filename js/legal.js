import { loadArticles } from './article-utils.js';

document.addEventListener('DOMContentLoaded', () => {
  loadArticles('consult-grid', 'consult', { limitCount: 10 });
  loadArticles('service-grid', 'service', { limitCount: 10 });
});
