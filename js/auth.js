import {
  auth, db,
  createUserWithEmailAndPassword, signInWithEmailAndPassword, signOut,
  onAuthStateChanged, sendEmailVerification, sendPasswordResetEmail,
  doc, getDoc, setDoc, serverTimestamp
} from './firebase-config.js';
import { showAlert, hideAlert } from './utils.js';

function translateAuthError(code) {
  const map = {
    'auth/email-already-in-use': 'Email này đã được đăng ký. Vui lòng đăng nhập.',
    'auth/invalid-email': 'Địa chỉ email không hợp lệ.',
    'auth/weak-password': 'Mật khẩu quá yếu, cần ít nhất 6 ký tự.',
    'auth/user-not-found': 'Tài khoản không tồn tại.',
    'auth/wrong-password': 'Sai mật khẩu. Vui lòng thử lại.',
    'auth/invalid-credential': 'Email hoặc mật khẩu không đúng.',
    'auth/too-many-requests': 'Bạn đã thử quá nhiều lần. Vui lòng thử lại sau.',
    'auth/network-request-failed': 'Lỗi kết nối mạng. Vui lòng kiểm tra internet.',
    'auth/email-not-verified': 'Vui lòng xác thực email trước khi đăng nhập.',
    'auth/missing-email': 'Vui lòng nhập địa chỉ email.'
  };
  return map[code] || 'Đã xảy ra lỗi, vui lòng thử lại.';
}

function isValidEmail(email) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

function isValidPhone(phone) {
  return /^0[0-9]{9,10}$/.test(phone);
}

function initPasswordToggles() {
  const eyeOpen = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/></svg>';
  const eyeOff = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19m-6.72-1.07a3 3 0 1 1-4.24-4.24"/><line x1="1" y1="1" x2="23" y2="23" stroke-linecap="round"/></svg>';

  document.querySelectorAll('.pw-toggle-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      const input = document.getElementById(btn.dataset.target);
      if (!input) return;
      const show = input.type === 'password';
      input.type = show ? 'text' : 'password';
      btn.setAttribute('aria-label', show ? 'Ẩn mật khẩu' : 'Hiện mật khẩu');
      btn.innerHTML = show ? eyeOff : eyeOpen;
    });
  });
}

function redirectIfLoggedIn() {
  onAuthStateChanged(auth, user => {
    if (user && user.emailVerified) window.location.href = 'index.html';
  });
}

function initForgotPasswordForm() {
  const btn = document.getElementById('forgot-password-btn');
  const modal = document.getElementById('forgot-password-modal');
  const closeBtn = document.getElementById('forgot-modal-close');
  const form = document.getElementById('forgot-password-form');
  const alertBox = document.getElementById('forgot-alert');
  if (!btn || !modal || !form) return;

  btn.addEventListener('click', () => {
    modal.classList.add('active');
    const loginEmail = document.getElementById('login-email');
    const forgotEmail = document.getElementById('forgot-email');
    if (loginEmail && forgotEmail && loginEmail.value.trim()) {
      forgotEmail.value = loginEmail.value.trim();
    }
    forgotEmail?.focus();
  });

  const closeModal = () => modal.classList.remove('active');
  closeBtn?.addEventListener('click', closeModal);
  modal.addEventListener('click', (e) => { if (e.target === modal) closeModal(); });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeModal(); });

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    hideAlert(alertBox);
    const email = document.getElementById('forgot-email').value.trim();
    const submitBtn = form.querySelector('button[type="submit"]');

    if (!isValidEmail(email)) {
      showAlert(alertBox, 'Vui lòng nhập địa chỉ email hợp lệ.');
      return;
    }

    submitBtn.disabled = true;
    submitBtn.textContent = 'Đang gửi...';

    try {
      await sendPasswordResetEmail(auth, email);
      showAlert(
        alertBox,
        `Email đặt lại mật khẩu đã được gửi đến ${email}. Vui lòng kiểm tra hộp thư (cả Spam) và làm theo hướng dẫn.`,
        'success'
      );
      submitBtn.textContent = 'Đã gửi';
      form.reset();
    } catch (err) {
      console.error('Lỗi gửi email đặt lại mật khẩu:', err);
      showAlert(alertBox, translateAuthError(err.code));
      submitBtn.disabled = false;
      submitBtn.textContent = 'Gửi email';
    }
  });
}

function initRegisterForm() {
  const form = document.getElementById('register-form');
  if (!form) return;

  const alertBox = document.getElementById('form-alert');
  const submitBtn = form.querySelector('button[type="submit"]');

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    hideAlert(alertBox);

    const fullName = form.fullName.value.trim();
    const phone = form.phone.value.trim();
    const email = form.email.value.trim();
    const password = form.password.value;
    const passwordConfirm = form.passwordConfirm.value;

    if (fullName.length < 2 || fullName.length > 100) {
      showAlert(alertBox, 'Họ tên phải từ 2-100 ký tự.');
      return;
    }
    if (!isValidPhone(phone)) {
      showAlert(alertBox, 'Số điện thoại không hợp lệ (10-11 số, bắt đầu bằng 0).');
      return;
    }
    if (!isValidEmail(email)) {
      showAlert(alertBox, 'Email không hợp lệ.');
      return;
    }
    if (password !== passwordConfirm) {
      showAlert(alertBox, 'Mật khẩu nhập lại không khớp.');
      return;
    }
    if (password.length < 6) {
      showAlert(alertBox, 'Mật khẩu cần ít nhất 6 ký tự.');
      return;
    }

    submitBtn.disabled = true;
    submitBtn.textContent = 'Đang xử lý...';

    try {
      const cred = await createUserWithEmailAndPassword(auth, email, password);

      await sendEmailVerification(cred.user);

      await setDoc(doc(db, 'users', cred.user.uid), {
        fullName,
        email,
        phone,
        role: 'user',
        createdAt: serverTimestamp()
      });

      await signOut(auth);
      showAlert(
        alertBox,
        `Đăng ký thành công! Một email xác thực đã được gửi đến ${email}. Vui lòng kiểm tra hộp thư (cả Spam) và xác thực email trước khi đăng nhập.`,
        'success'
      );
      submitBtn.textContent = 'Đã đăng ký';
    } catch (err) {
      console.error('Lỗi đăng ký:', err);
      showAlert(alertBox, translateAuthError(err.code));
      submitBtn.disabled = false;
      submitBtn.textContent = 'Đăng ký';
    }
  });
}

function initLoginForm() {
  const form = document.getElementById('login-form');
  if (!form) return;

  const alertBox = document.getElementById('form-alert');
  const submitBtn = form.querySelector('button[type="submit"]');

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    hideAlert(alertBox);

    const email = form.email.value.trim();
    const password = form.password.value;

    if (!isValidEmail(email)) {
      showAlert(alertBox, 'Email không hợp lệ.');
      submitBtn.disabled = false;
      return;
    }
    if (password.length < 6) {
      showAlert(alertBox, 'Mật khẩu không hợp lệ.');
      submitBtn.disabled = false;
      return;
    }

    submitBtn.disabled = true;
    submitBtn.textContent = 'Đang đăng nhập...';

    try {
      const cred = await signInWithEmailAndPassword(auth, email, password);

      if (!cred.user.emailVerified) {
        await sendEmailVerification(cred.user);
        await signOut(auth);
        showAlert(
          alertBox,
          `Email ${email} chưa được xác thực. Một email xác thực mới đã được gửi. Vui lòng kiểm tra hộp thư (cả Spam).`
        );
        submitBtn.disabled = false;
        submitBtn.textContent = 'Đăng nhập';
        return;
      }

      const userDoc = await getDoc(doc(db, 'users', cred.user.uid));
      const data = userDoc.exists() ? userDoc.data() : {};

      if (data.disabled === true) {
        await signOut(auth);
        showAlert(alertBox, 'Tài khoản của bạn đã bị khóa. Vui lòng liên hệ quản trị viên.');
        submitBtn.disabled = false;
        submitBtn.textContent = 'Đăng nhập';
        return;
      }

      window.location.href = (data.role === 'admin') ? 'admin.html' : 'index.html';
    } catch (err) {
      console.error('Lỗi đăng nhập:', err);
      showAlert(alertBox, translateAuthError(err.code));
      submitBtn.disabled = false;
      submitBtn.textContent = 'Đăng nhập';
    }
  });
}

function checkLockedRedirect() {
  const params = new URLSearchParams(window.location.search);
  const alertBox = document.getElementById('form-alert');
  if (params.get('locked') === '1' && alertBox) {
    showAlert(alertBox, 'Tài khoản của bạn đã bị khóa. Vui lòng liên hệ quản trị viên.');
  }
  if (params.get('unverified') === '1' && alertBox) {
    showAlert(alertBox, 'Email chưa được xác thực. Vui lòng kiểm tra hộp thư (cả Spam) và xác thực email trước khi đăng nhập.');
  }
}

initPasswordToggles();
redirectIfLoggedIn();
initRegisterForm();
initLoginForm();
initForgotPasswordForm();
checkLockedRedirect();
