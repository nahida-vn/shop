import {
  auth, db,
  onAuthStateChanged, signOut,
  doc, getDoc
} from './firebase-config.js';

if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('/sw.js').catch(() => {});
}

function applyUserUI(displayName, role) {
  document.querySelectorAll('.guest-box').forEach(el => el.classList.add('hidden'));
  document.querySelectorAll('.user-box').forEach(el => el.classList.add('visible'));
  document.querySelectorAll('.user-name').forEach(el => { el.textContent = displayName; });
  document.querySelectorAll('.avatar-circle').forEach(el => {
    el.textContent = (displayName || 'U').charAt(0).toUpperCase();
  });
  document.querySelectorAll('.admin-link').forEach(el => {
    el.classList.toggle('hidden', role !== 'admin');
  });
}

function applyGuestUI() {
  document.querySelectorAll('.guest-box').forEach(el => el.classList.remove('hidden'));
  document.querySelectorAll('.user-box').forEach(el => el.classList.remove('visible'));
  document.querySelectorAll('.admin-link').forEach(el => el.classList.add('hidden'));
}

document.addEventListener('DOMContentLoaded', () => {
  const navToggle = document.querySelector('.nav-toggle');
  const mainNav = document.querySelector('.main-nav');

  const closeNav = () => {
    if (!mainNav) return;
    mainNav.classList.remove('open');
    navToggle?.setAttribute('aria-expanded', 'false');
  };

  if (navToggle && mainNav) {
    navToggle.addEventListener('click', () => {
      const nextOpen = !mainNav.classList.contains('open');
      mainNav.classList.toggle('open', nextOpen);
      navToggle.setAttribute('aria-expanded', String(nextOpen));
      if (nextOpen) {
        document.dispatchEvent(new CustomEvent('app:nav-open'));
      }
    });

    document.addEventListener('app:filter-open', closeNav);
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && mainNav.classList.contains('open')) closeNav();
    });
    document.addEventListener('click', (e) => {
      if (
        mainNav.classList.contains('open') &&
        !mainNav.contains(e.target) &&
        !navToggle.contains(e.target)
      ) {
        closeNav();
      }
    });
  }

  const currentPage = window.location.pathname.split('/').pop() || 'index.html';
  document.querySelectorAll('.main-nav a').forEach(link => {
    if (link.getAttribute('href') === currentPage) {
      link.classList.add('active');
    }
    link.addEventListener('click', closeNav);
  });

  onAuthStateChanged(auth, async (user) => {
    if (user) {
      const allowedPages = ['login.html', 'register.html'];
      if (!user.emailVerified && !allowedPages.includes(currentPage)) {
        await signOut(auth);
        window.location.href = 'login.html?unverified=1';
        return;
      }

      const cacheKey = `tg_user_ui_${user.uid}`;
      let displayName = user.email;
      let role = 'user';

      try {
        const cached = sessionStorage.getItem(cacheKey);
        if (cached) {
          const parsed = JSON.parse(cached);
          displayName = parsed.displayName || displayName;
          role = parsed.role || 'user';
        }
      } catch (_) {}

      applyUserUI(displayName, role);

      try {
        const docSnap = await getDoc(doc(db, 'users', user.uid));
        if (docSnap.exists()) {
          const userData = docSnap.data();
          if (userData.disabled === true) {
            sessionStorage.removeItem(cacheKey);
            await signOut(auth);
            window.location.href = 'login.html?locked=1';
            return;
          }
          displayName = userData.fullName || user.email;
          role = userData.role || 'user';
          try {
            sessionStorage.setItem(cacheKey, JSON.stringify({ displayName, role }));
          } catch (_) {}
          applyUserUI(displayName, role);
        }
      } catch (err) {
        console.error('Không thể tải hồ sơ người dùng:', err);
      }
    } else {
      applyGuestUI();
    }
  });

  document.addEventListener('click', (e) => {
    const logoutBtn = e.target.closest('.logout-btn');
    if (!logoutBtn) return;
    const uid = auth.currentUser?.uid;
    if (uid) {
      try { sessionStorage.removeItem(`tg_user_ui_${uid}`); } catch (_) {}
    }
    signOut(auth).then(() => {
      window.location.href = 'index.html';
    });
  });
});
