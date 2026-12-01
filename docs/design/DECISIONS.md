# Quyết định thiết kế

Ghi theo ngày. Mỗi mục: đã chốt gì, vì sao, còn để lại việc gì.

## 2026-11-21 · Thiết kế toàn bộ màn hình còn lại trước khi code

- **Phạm vi:** thiết kế mọi màn hình trước khi triển khai code.
  - Học viên: web và app.
  - Giáo viên, admin: chỉ web.
  - Thêm một trang canvas cho các trạng thái chung.
- **Khu giáo viên và admin:** bố cục bảng điều khiển (menu trái, bảng dữ liệu), dùng chung token với phần học viên.
- **Trạng thái mục tiêu:** vẽ như khi đã có giá và PayOS. Ô cần thêm dữ liệu ở backend gắn nhãn **Cần backend**.
- **Không có giỏ hàng:** mỗi lần mua một khoá bằng mã QR PayOS.
- **Từ vựng gắn với bài học:** giáo viên nhập chữ Hán, pinyin, nghĩa và câu ví dụ cho từng bài. Flashcard, quiz và luyện viết sinh từ đó. Phát âm dùng giọng đọc tiếng Trung của trình duyệt.
- **Khu giáo viên:**
  - Menu trái gồm Tổng quan và Khoá học.
  - Trình sửa khoá có 7 tab: Thông tin, Bài giảng, Từ vựng, Tài liệu, Học viên, Đánh giá, Giá & bán.
- **Giá:** admin đặt giá. Giáo viên chỉ xem, không thấy doanh thu.
- **Admin:** thống kê, người dùng, khoá học (đặt giá), đơn hàng PayOS (tra cứu, cấp quyền thủ công).
- **Tiến độ học:** có trong thiết kế, cần thêm bảng ghi tiến độ ở backend.
- **Quên mật khẩu:** có trong thiết kế, cần backend gửi email.
- **Đánh giá và số học viên:**
  - Không hiển thị điểm sao nhập tay tuỳ ý như thể học viên đã chấm, vì đó là thông tin gây nhầm lẫn mà Luật Bảo vệ quyền lợi người tiêu dùng 2023 cấm.
  - Admin chỉ được nhập điểm khi **có nguồn thật** (ví dụ "khảo sát 120 học viên lớp offline 2025"), và nguồn đó hiện ngay cạnh số sao. Bỏ trống thì phần đánh giá bị ẩn.
  - Số học viên lấy từ số người được cấp quyền, cộng thêm số học viên offline nếu có ghi chú.
- **Đánh giá thật của học viên (#41):**
  - Ai được đánh giá: tài khoản **Học sinh** đang có quyền xem (`can_view`) một khoá **trả phí**. Không tính khoá miễn phí; giáo viên và admin không tự chấm. Không bắt buộc đã xem bài nào, vì bài YouTube chỉ ghi tiến độ khi học viên tự tích, nếu bắt buộc thì người đã mua thật có thể bị chặn.
  - Mỗi học viên một đánh giá cho mỗi khoá: 1–5 sao, nhận xét không bắt buộc (tối đa 1.000 ký tự), sửa được khi còn quyền xem. Mất quyền (thu hồi, hoàn tiền) thì đánh giá vẫn giữ và vẫn tính, vì nó nói về một lần mua thật; người viết chỉ còn xoá được.
  - Giáo viên phụ trách khoá (hoặc admin) trả lời một lần dưới mỗi đánh giá, sửa hoặc xoá được câu trả lời.
  - Chỉ admin ẩn đánh giá, bắt buộc ghi lý do (5–300 ký tự). Chỉ ẩn nội dung vi phạm (xúc phạm, quảng cáo, thông tin cá nhân), **không ẩn vì điểm thấp**. Đánh giá bị ẩn không hiện công khai và không tính vào điểm trung bình; người viết vẫn thấy đánh giá của mình kèm lý do.
  - Điểm trung bình chỉ hiện khi có **từ 3 đánh giá đang hiện** (`REVIEWS_MIN_TO_SHOW`); dưới mức đó API trả `average: null`, trang khoá chỉ ghi số đánh giá. Danh sách đánh giá vẫn hiện từ đánh giá đầu tiên.
  - Điểm khảo sát có nguồn và điểm của học viên online là **hai số riêng**, không cộng gộp: điểm khảo sát luôn kèm nguồn, điểm thật ghi "N đánh giá của học viên".
  - Tên người viết hiện rút gọn công khai ("Nguyễn Văn An" → "N. V. An"); giáo viên và admin thấy tên đầy đủ.

## 2026-12-01 · Tách luyện tập theo bài và bộ đề chung (#86)

- **Hai loại luyện tập** (chủ dự án chốt trong #86):
  - **Luyện tập theo bài:** từ vựng và quiz giáo viên soạn cho một bài. Chỉ chạy trong trình phát của bài đó, ở tab **Luyện tập** (điện thoại: tab thứ ba), cùng quyền xem với video: bài học thử, khoá miễn phí hoặc `can_view`. Bài đã khoá không có tab này và API vẫn trả 403.
  - **Bộ đề chung:** admin hoặc giáo viên tạo bộ flashcard / quiz không gắn bài nào (tên, mô tả, chương trình tuỳ chọn, từ vựng có âm thanh, quiz tự động từ từ vựng hoặc câu hỏi thủ công 5 dạng). Xuất bản rồi thì **miễn phí cho mọi người, kể cả khách chưa đăng nhập**. Bản nháp chỉ người tạo và admin xem được (để xem trước).
- **Menu Flashcard / Quiz / Luyện viết** (`/flashcards`, `/quiz`, `/writing`) chỉ liệt kê bộ đề chung, không còn liệt kê bài học. Link cũ `?lesson=…` chuyển sang tab Luyện tập của trình phát sau khi kiểm tra quyền; không có quyền thì báo lỗi, không chuyển.
- **Ôn từ đến hạn** (từ của bài học đến hạn trong hộp Leitner, trên mọi bài còn xem được) nằm ở **Khoá học của tôi** (luôn hiện với học sinh) và ở đầu trang menu khi có từ đến hạn. Đường dẫn `/flashcards?due=true` giữ nguyên vì email nhắc ôn đã gửi dùng nó.
- **Tiến độ:** đăng nhập thì kết quả vào hộp Leitner; khách vẫn luyện được nhưng không lưu gì, và thấy dòng nhắc nhẹ "Đăng nhập để lưu tiến độ". Từ của bộ đề chung có hộp riêng (`practice_set_reviews`), không cộng vào "ôn từ đến hạn" và chưa vào email nhắc ôn; mỗi bộ đề tự hiện "N cần ôn".
- **Dữ liệu:** bốn bảng mới (`practice_sets`, `practice_set_words`, `practice_set_questions`, `practice_set_reviews`) thay vì gộp vào bảng của bài học. Lý do: production đang có dữ liệu, bảng mới không đổi gì ở `lesson_vocabulary`, `lesson_quiz_questions`, `vocab_reviews`, nên mọi truy vấn và ràng buộc cũ giữ nguyên; hai loại từ không thể đụng nhau trong hộp Leitner. Mã lưu từ, câu hỏi, âm thanh và hộp Leitner dùng chung (`word-store.ts`, `quiz-store.ts`, `leitner-store.ts`).
- **Xuất bản** cần ít nhất một từ hoặc một câu hỏi. Giáo viên chỉ sửa bộ đề mình tạo; admin sửa mọi bộ đề. Xoá bộ đề xoá luôn từ, câu hỏi, tệp âm thanh và tiến độ ôn của người học trong bộ đề đó.
- **Còn để lại:** email nhắc ôn chưa tính từ của bộ đề chung; chưa có sắp xếp thứ tự bộ đề trên menu (theo `sort_order` rồi ngày tạo); chưa nhập từ hàng loạt sang bộ đề từ một bài học có sẵn.
