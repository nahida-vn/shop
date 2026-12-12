# ??? - Giai đoạn 1: Nền tảng Firebase

## Đã hoàn thành

1. `js/firebase-config.js` — khởi tạo Firebase (Auth, Firestore) — Storage không được dùng trong code (ảnh lưu dạng base64 trong Firestore)
2. `firestore.rules` — quy tắc bảo mật cho `properties` và `users`
3. `storage.rules` — quy tắc bảo mật cho Storage (dự phòng, chưa dùng đến)

## Cách thiết lập

### 1. Tạo project Firebase
- Vào [Firebase Console](https://console.firebase.google.com) → Add project
- Bật **Authentication** (Email/Password)
- Bật **Cloud Firestore** (chọn chế độ Production)
- Bật **Storage**

### 2. Lấy config
- Project settings → General → Your apps → Web app (</> icon)
- Copy đoạn `firebaseConfig` và dán thay thế vào `js/firebase-config.js`

### 3. Deploy security rules
Dùng Firebase CLI:
```bash
firebase login
firebase init          # chọn Firestore và Storage
firebase deploy --only firestore:rules,storage:rules
```
Hoặc copy nội dung `firestore.rules` / `storage.rules` dán trực tiếp vào
tab **Rules** trong Console (Firestore Database → Rules, Storage → Rules).

### 4. Tạo tài khoản admin đầu tiên
Vì user tự đăng ký luôn có `role = "user"` (theo rules), tài khoản admin
đầu tiên phải được tạo thủ công:
1. Đăng ký một tài khoản bình thường qua form đăng ký (sẽ ra ở giai đoạn sau)
2. Vào Firestore Console → collection `users` → tìm document của tài khoản đó
3. Sửa field `role` từ `"user"` thành `"admin"` (làm trực tiếp trong Console,
   không qua rules, nên không bị chặn)

## Cấu trúc dữ liệu (đã áp dụng trong rules)

**properties/{propertyId}**
| field | kiểu | ghi chú |
|---|---|---|
| title | string | |
| description | string | |
| price | number | |
| area | number | |
| address | string | |
| category | string | |
| images | array<object/string> | Ảnh dạng base64 chunk (lưu trong collection media_chunks) |
| createdBy | string | uid của admin |
| createdAt | timestamp | |
| updatedAt | timestamp | |
| status | string | vd: "published" / "hidden" |

**users/{uid}**
| field | kiểu | ghi chú |
|---|---|---|
| fullName | string | |
| email | string | |
| phone | string | |
| role | string | "user" hoặc "admin" — chỉ admin đổi được |
| createdAt | timestamp | |

## Giai đoạn 2: Frontend (đang xây dựng)
- `index.html` — trang chủ: tìm kiếm, danh mục, BĐS nổi bật, BĐS mới nhất
- `real-estate.html` — danh sách BĐS: lọc theo loại/giá/diện tích/khu vực, sắp xếp, tải thêm
- `property-detail.html` — chi tiết BĐS: gallery ảnh, thông số, mô tả, khung liên hệ admin
- `css/style.css`, `js/properties.js`, `js/header.js`, `js/real-estate.js`, `js/property-detail.js`

### Deploy composite index
Trang danh sách dùng `where('status','==','published')` kết hợp `orderBy`,
nên cần composite index. Đã khai báo sẵn trong `firestore.indexes.json`:
```bash
firebase deploy --only firestore:indexes
```
Nếu chưa deploy, lần đầu chạy Firestore sẽ báo lỗi kèm link tạo index
trực tiếp trên Console — bạn có thể bấm link đó thay vì dùng CLI.

## Giai đoạn 3: Authentication (đã hoàn thành)
- `login.html`, `register.html` — form đăng nhập/đăng ký
- `js/auth.js` — xử lý đăng ký (tạo `users/{uid}` với `role: "user"`),
  đăng nhập (đọc `role` để điều hướng: admin → `admin.html`,
  user → `index.html`), dịch lỗi Firebase sang tiếng Việt, **quên mật khẩu** (`sendPasswordResetEmail` — modal xất hiện khi bấm liên kết trên trang đăng nhập)
- `header.js` (đã có từ trước, không đổi) — tự cập nhật trạng thái
  đăng nhập trên mọi trang qua `onAuthStateChanged`

## Giai đoạn 4: Trang quản trị (đã hoàn thành)
- `admin.html` — chỉ vào được nếu `role == "admin"` (kiểm tra qua `js/admin.js`,
  còn `firestore.rules`/`storage.rules` là lớp bảo vệ thật sự phía server)
- 2 tab: **Đăng tin mới** (dùng chung form cho cả sửa tin) và **Quản lý tin đăng**
  (bảng realtime, tìm kiếm, sửa, xóa)
- Upload nhiều ảnh: kéo-thả hoặc chọn file → ảnh được mã hóa base64, chia chunk 450KB,
  lưu vào collection `media_chunks` trong Firestore; khi xóa tin sẽ xóa luôn các chunk ảnh
- Tab "Quản lý người dùng" đã có sẵn trong sidebar nhưng đang khóa (disabled)
  — để làm ở bước sau, tránh dồn quá nhiều việc vào 1 lần

## Giai đoạn 5: Quản lý người dùng (đã hoàn thành)
- Tab "Quản lý người dùng" trong `admin.html`: bảng realtime tất cả user,
  tìm kiếm theo tên/email, đổi vai trò (User ⇄ Admin) qua dropdown, nút
  Khóa/Mở khóa tài khoản. Admin không thể tự đổi vai trò/khóa chính mình
  (tránh tự khóa mất quyền truy cập)

### ⚠️ Giới hạn quan trọng của việc "khóa tài khoản"
Dự án này **không có backend** (không dùng Cloud Functions / Admin SDK),
nên không thể vô hiệu hóa tài khoản Firebase Authentication theo đúng
nghĩa server-side (`admin.auth().updateUser(uid,{disabled:true})` chỉ
chạy được ở backend). Cách đã triển khai là **mô phỏng khóa tài khoản**
bằng Firestore, gồm 3 lớp:
1. Field `disabled: true/false` trên document `users/{uid}`
2. `firestore.rules`: user bị khóa không tự sửa được hồ sơ, không tạo
   được `inquiries` mới
3. `header.js` (mọi trang) + `auth.js` (lúc đăng nhập): tự phát hiện
   `disabled == true` → đăng xuất ngay lập tức, hiện thông báo

Nói cách khác: user bị khóa **không đăng nhập vào Firebase Auth được
lâu** (bị đăng xuất tức thì) và **không thao tác được gì có ý nghĩa
trong app**, nhưng tài khoản Auth gốc về mặt kỹ thuật vẫn tồn tại. Nếu
sau này cần khóa "cứng" 100% ở tầng Authentication, sẽ cần thêm Cloud
Functions — ngoài phạm vi kiến trúc thuần frontend hiện tại.

## Giai đoạn 6: Giao diện bất động sản công khai (đã hoàn thành)
- Trang danh sách (`real-estate.html`, `rental.html`): lọc theo loại/giá/diện tích/khu vực, sắp xếp, tải thêm
- Trang chi tiết (`property-detail.html`): gallery ảnh, thông số, mô tả, khung liên hệ admin
- Trang tin tức (`news.html`, `article-detail.html`): danh sách bài viết, đọc chi tiết

> **Lưu ý:** Collection `inquiries` (đưa cơ liên hệ) **chưa được triển khai** trong mã nguồn hiện tại. Rule Firestore và logic JS cho `inquiries` chưa được viết. Chức năng này dự kiến ở giai đoạn tiếp theo.

## Giai đoạn 7: Dọn dẹp code trùng lặp (đã hoàn thành)
- **File JS trùng lặp ở cấp gốc dự án** (`admin.js`, `auth.js`,
  `firebase-config.js`, `header.js`, `properties.js` nằm ngoài `js/`):
  đây là artifact từ quá trình tải file cục bộ, **không tồn tại trong
  mã nguồn chính thức** — không có gì để xóa ở phía mã nguồn, chỉ cần
  bạn xóa các bản thừa đó trong thư mục dự án ở máy mình.
- **Trùng lặp logic thật sự đã xử lý:** hàm `showAlert()`/`hideAlert()`
  từng được định nghĩa giống hệt nhau ở cả `js/auth.js` và `js/admin.js`
  → gộp về `js/utils.js` (file mới), 2 file kia dùng chung.
  `login.html`, `register.html`, `admin.html` được thêm
  `<script src="js/utils.js">` (load trước `auth.js`/`admin.js`).
- Đã kiểm tra: mọi HTML chỉ tham chiếu đúng `js/...`, không file nào bị
  gọi sai đường dẫn; `node --check` toàn bộ file `.js` không lỗi cú pháp;
  không có tính năng nào (Đăng tin, Quản lý tin, Quản lý người dùng,
  Quản lý Inquiry) bị ảnh hưởng.

## Giai đoạn tiếp theo (chưa thực hiện)

- **Quản lý yêu cầu liên hệ (`inquiries`)**: thêm form liên hệ ở trang chi tiết BDS, tab quản lý trong admin, rule Firestore tương ứng.
- **Trang "Yêu cầu liên hệ của tôi"** cho User: xem lại các inquiry đã gửi — rule được viết sẵn sau khi triển khai inquiry.
- **Firebase App Check**: bật reCAPTCHA v3/Enterprise cho Firestore để chặn truy cập tự động ngoài luồng — ⚠️ yêu cầu Blaze plan (có billing), không dùng được với Spark free.
- **Cloud Function**: khóa tài khoản "cứng" ở tầng Firebase Auth (`admin.auth().updateUser(uid, {disabled:true})`) — ⚠️ yêu cầu Blaze plan (có billing).
