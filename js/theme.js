function getSunSVG() {
  return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="5"/><path d="M12 1v2M12 21v2M4.2 4.2l1.4 1.4M18.4 18.4l1.4 1.4M1 12h2M21 12h2M4.2 19.8l1.4-1.4M18.4 5.6l1.4-1.4" stroke-linecap="round"/></svg>';
}

function getMoonSVG() {
  return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z" stroke-linecap="round" stroke-linejoin="round"/></svg>';
}

function initTheme() {
  const saved = localStorage.getItem('theme');
  const prefersDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
  const theme = saved || (prefersDark ? 'dark' : 'light');
  document.documentElement.setAttribute('data-theme', theme);
  updateToggleIcons(theme);
}

function toggleTheme() {
  const current = document.documentElement.getAttribute('data-theme');
  const next = current === 'dark' ? 'light' : 'dark';
  document.documentElement.setAttribute('data-theme', next);
  localStorage.setItem('theme', next);
  updateToggleIcons(next);
}

function updateToggleIcons(theme) {
  const isDark = theme === 'dark';
  const svg = isDark ? getSunSVG() : getMoonSVG();
  document.querySelectorAll('.theme-toggle').forEach(btn => {
    btn.setAttribute('aria-pressed', String(isDark));
    btn.setAttribute('title', isDark ? 'Chuyển sang giao diện sáng' : 'Chuyển sang giao diện tối');
    let icon = btn.querySelector('.theme-icon');
    if (!icon) {
      icon = document.createElement('span');
      icon.className = 'theme-icon';
      icon.setAttribute('aria-hidden', 'true');
      btn.prepend(icon);
    }
    icon.innerHTML = svg;
  });
}

function initHeaderScroll() {
  const header = document.querySelector('.site-header');
  if (!header) return;
  let ticking = false;
  const update = () => {
    header.classList.toggle('scrolled', window.scrollY > 12);
    ticking = false;
  };
  window.addEventListener('scroll', () => {
    if (!ticking) {
      requestAnimationFrame(update);
      ticking = true;
    }
  }, { passive: true });
  update();
}

function initScrollAnimations() {
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (reducedMotion || !('IntersectionObserver' in window)) return;

  const observer = new IntersectionObserver((entries) => {
    entries.forEach(entry => {
      if (!entry.isIntersecting) return;
      const target = entry.target;
      if (target.classList.contains('anim-stagger')) {
        const children = Array.from(target.children).filter(
          el => !el.classList.contains('skeleton-card') && !el.classList.contains('reveal-in')
        );
        children.forEach((el, i) => {
          el.classList.remove('reveal-pending');
          el.style.setProperty('--reveal-delay', `${Math.min(i, 7) * 45}ms`);
          el.classList.add('reveal-in');
        });
      } else {
        target.classList.remove('reveal-pending');
        target.classList.add('reveal-in');
      }
      observer.unobserve(target);
    });
  }, { threshold: 0.05, rootMargin: '0px 0px -24px 0px' });

  const prepareStaggerGroup = (group) => {
    const items = Array.from(group.children).filter(el => !el.classList.contains('skeleton-card'));
    if (items.length === 0) return;

    const rect = group.getBoundingClientRect();
    const alreadyInView = rect.top < window.innerHeight * 0.96;

    if (alreadyInView) {
      items.forEach((el, i) => {
        el.classList.remove('reveal-pending');
        el.style.setProperty('--reveal-delay', `${Math.min(i, 7) * 45}ms`);
        el.classList.add('reveal-in');
      });
    } else {
      items.forEach(el => {
        if (!el.classList.contains('reveal-in')) el.classList.add('reveal-pending');
      });
      observer.observe(group);
    }
  };

  document.querySelectorAll('.anim-on-scroll').forEach(el => {
    el.classList.add('reveal-pending');
    observer.observe(el);
  });

  document.querySelectorAll('.anim-stagger').forEach(group => {
    prepareStaggerGroup(group);

    if ('MutationObserver' in window) {
      const mo = new MutationObserver(() => {
        prepareStaggerGroup(group);
      });
      mo.observe(group, { childList: true });
    }
  });
}

document.addEventListener('DOMContentLoaded', () => {
  initTheme();
  initHeaderScroll();
  initScrollAnimations();
  document.querySelectorAll('.theme-toggle').forEach(btn => btn.addEventListener('click', toggleTheme));
});
