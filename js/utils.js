import {
  db, doc, getDocs, collection, query, where, limit, writeBatch, serverTimestamp
} from './firebase-config.js';

function showAlert(el, message, type = 'error') {
  if (!el) return;
  el.textContent = message;
  el.className = 'form-alert visible' + (type === 'success' ? ' success' : '');
}

function hideAlert(el) {
  if (!el) return;
  el.className = 'form-alert';
}

const CHUNK_SIZE = 450 * 1024;
const ALLOWED_IMAGE_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/gif']);
const MAX_IMAGE_BYTES = 10 * 1024 * 1024;
const SAFE_DATA_IMG_RE = /^data:image\/(png|jpeg|jpg|webp|gif);base64,[A-Za-z0-9+/=]+$/i;

const mediaMemoryCache = new Map();
const inflightMediaRequests = new Map();

const IDB_NAME = 'app_cache';
const IDB_STORE = 'images';
const IDB_VER = 1;
let idbPromise = null;

function openDB() {
  if (!('indexedDB' in window)) return Promise.reject(new Error('IndexedDB unavailable'));
  if (!idbPromise) {
    idbPromise = new Promise((resolve, reject) => {
      const req = indexedDB.open(IDB_NAME, IDB_VER);
      req.onupgradeneeded = () => {
        const database = req.result;
        if (!database.objectStoreNames.contains(IDB_STORE)) {
          database.createObjectStore(IDB_STORE);
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => {
        idbPromise = null;
        reject(req.error);
      };
    });
  }
  return idbPromise;
}

async function idbSave(mediaId, base64) {
  try {
    const database = await openDB();
    database.transaction(IDB_STORE, 'readwrite').objectStore(IDB_STORE).put(base64, mediaId);
  } catch (_) {}
}

async function idbDelete(mediaId) {
  try {
    const database = await openDB();
    database.transaction(IDB_STORE, 'readwrite').objectStore(IDB_STORE).delete(mediaId);
  } catch (_) {}
}

async function idbLoad(mediaId) {
  try {
    const database = await openDB();
    return new Promise((resolve) => {
      const tx = database.transaction(IDB_STORE, 'readonly');
      const req = tx.objectStore(IDB_STORE).get(mediaId);
      req.onsuccess = () => resolve(req.result || null);
      req.onerror = () => resolve(null);
    });
  } catch (_) {
    return null;
  }
}

function isSafeMediaUrl(val) {
  if (typeof val !== 'string') return false;
  if (SAFE_DATA_IMG_RE.test(val)) return true;
  try {
    const parsed = new URL(val, window.location.origin);
    return parsed.protocol === 'https:';
  } catch (_) {
    return false;
  }
}

function validateImageFile(file) {
  if (!file || !ALLOWED_IMAGE_TYPES.has(file.type)) {
    return 'Chỉ hỗ trợ ảnh JPG, PNG, WebP hoặc GIF.';
  }
  if (file.size > MAX_IMAGE_BYTES) {
    return `Ảnh "${file.name}" vượt quá giới hạn 10MB.`;
  }
  return null;
}

function compressImage(file, maxW = 1600, quality = 0.82) {
  return new Promise((resolve) => {
    if (!file || !ALLOWED_IMAGE_TYPES.has(file.type) || file.type === 'image/gif') {
      resolve(file);
      return;
    }
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      let { width, height } = img;
      const needsResize = width > maxW || height > maxW;
      if (needsResize) {
        if (width > height) {
          height = Math.round((height / width) * maxW);
          width = maxW;
        } else {
          width = Math.round((width / height) * maxW);
          height = maxW;
        }
      } else if (file.size <= 350 * 1024) {
        resolve(file);
        return;
      }

      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        resolve(file);
        return;
      }
      ctx.drawImage(img, 0, 0, width, height);

      const targetType = 'image/webp';
      canvas.toBlob((blob) => {
        if (blob && (needsResize || blob.size < file.size)) {
          resolve(new File([blob], file.name.replace(/\.[^.]+$/, '.webp'), { type: blob.type }));
        } else {
          resolve(file);
        }
      }, targetType, quality);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      resolve(file);
    };
    img.src = url;
  });
}

function fileToBase64(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.readAsDataURL(file);
    reader.onload = () => resolve(reader.result);
    reader.onerror = (error) => reject(error);
  });
}

async function uploadImageAsChunks(propertyId, file) {
  const err = validateImageFile(file);
  if (err) throw new Error(err);

  const compressed = await compressImage(file);
  const base64Data = await fileToBase64(compressed);
  const mediaId = `img_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  const totalLength = base64Data.length;
  const numChunks = Math.ceil(totalLength / CHUNK_SIZE);

  const batch = writeBatch(db);
  for (let i = 0; i < numChunks; i++) {
    const start = i * CHUNK_SIZE;
    const end = Math.min(start + CHUNK_SIZE, totalLength);
    const chunkStr = base64Data.substring(start, end);

    const chunkRef = doc(db, 'media_chunks', `${mediaId}_${i}`);
    batch.set(chunkRef, {
      mediaId,
      propertyId,
      chunkIndex: i,
      totalChunks: numChunks,
      data: chunkStr,
      createdAt: serverTimestamp()
    });
  }

  await batch.commit();

  const mediaDict = {
    mediaId,
    name: compressed.name,
    mimeType: compressed.type,
    totalChunks: numChunks
  };

  mediaMemoryCache.set(mediaId, base64Data);
  idbSave(mediaId, base64Data);
  return mediaDict;
}

async function fetchMediaFromSource(mediaDictOrId, mediaId) {
  if (typeof mediaDictOrId === 'object' && mediaDictOrId.base64 && isSafeMediaUrl(mediaDictOrId.base64)) {
    mediaMemoryCache.set(mediaId, mediaDictOrId.base64);
    return mediaDictOrId.base64;
  }

  const cached = await idbLoad(mediaId);
  if (cached && isSafeMediaUrl(cached)) {
    mediaMemoryCache.set(mediaId, cached);
    return cached;
  }

  try {
    const snapshot = await getDocs(
      query(collection(db, 'media_chunks'), where('mediaId', '==', mediaId), limit(100))
    );

    if (snapshot.empty) {
      return '';
    }

    const chunks = [];
    snapshot.forEach(d => chunks.push(d.data()));
    chunks.sort((a, b) => a.chunkIndex - b.chunkIndex);
    const fullBase64 = chunks.map(c => c.data).join('');
    if (!isSafeMediaUrl(fullBase64)) {
      return '';
    }
    mediaMemoryCache.set(mediaId, fullBase64);
    idbSave(mediaId, fullBase64);
    return fullBase64;
  } catch (err) {
    console.error(`Lỗi khi nạp ảnh (${mediaId}):`, err);
    return '';
  }
}

async function loadImageBase64(mediaDictOrId) {
  if (!mediaDictOrId) return '';

  if (typeof mediaDictOrId === 'string') {
    if (mediaDictOrId.startsWith('http') || mediaDictOrId.startsWith('data:')) {
      return isSafeMediaUrl(mediaDictOrId) ? mediaDictOrId : '';
    }
  }

  const mediaId = typeof mediaDictOrId === 'object' ? mediaDictOrId.mediaId : mediaDictOrId;
  if (!mediaId) return '';

  if (mediaMemoryCache.has(mediaId)) {
    return mediaMemoryCache.get(mediaId);
  }

  if (inflightMediaRequests.has(mediaId)) {
    return inflightMediaRequests.get(mediaId);
  }

  const reqPromise = fetchMediaFromSource(mediaDictOrId, mediaId).finally(() => {
    inflightMediaRequests.delete(mediaId);
  });
  inflightMediaRequests.set(mediaId, reqPromise);
  return reqPromise;
}

async function setImgSrc(imgEl, mediaDictOrId, placeholder = 'css/placeholder.svg') {
  if (!imgEl) return;
  const src = await loadImageBase64(mediaDictOrId);
  imgEl.src = src || placeholder;
}

async function deleteImageChunks(mediaItemOrList) {
  if (!mediaItemOrList) return;
  const items = Array.isArray(mediaItemOrList) ? mediaItemOrList : [mediaItemOrList];

  for (const item of items) {
    const mediaId = typeof item === 'object' ? item.mediaId : item;
    if (!mediaId || typeof mediaId !== 'string' || mediaId.startsWith('http')) continue;

    mediaMemoryCache.delete(mediaId);
    idbDelete(mediaId);

    try {
      const snapshot = await getDocs(
        query(collection(db, 'media_chunks'), where('mediaId', '==', mediaId), limit(100))
      );

      if (!snapshot.empty) {
        const batch = writeBatch(db);
        snapshot.forEach(d => batch.delete(d.ref));
        await batch.commit();
      }
    } catch (err) {
      console.error(`Lỗi khi xóa chunk ảnh (${mediaId}):`, err);
    }
  }
}

function showToast(message, type = 'info', duration = 3500) {
  let container = document.querySelector('.toast-container');
  if (!container) {
    container = document.createElement('div');
    container.className = 'toast-container';
    container.setAttribute('aria-live', 'polite');
    document.body.appendChild(container);
  }

  const toast = document.createElement('div');
  toast.className = 'toast' + (type === 'error' ? ' error' : type === 'success' ? ' success' : '');
  toast.textContent = message;
  container.appendChild(toast);

  requestAnimationFrame(() => toast.classList.add('show'));

  setTimeout(() => {
    toast.classList.remove('show');
    setTimeout(() => toast.remove(), 350);
  }, duration);
}

export {
  ALLOWED_IMAGE_TYPES,
  MAX_IMAGE_BYTES,
  validateImageFile,
  showAlert,
  hideAlert,
  fileToBase64,
  uploadImageAsChunks,
  loadImageBase64,
  setImgSrc,
  deleteImageChunks,
  showToast
};
