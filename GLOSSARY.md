# Glossary · Thuật ngữ

Code uses the **English term**; the UI uses the **Vietnamese term**. Avoid the
listed synonyms in code, issues and test names.

| Code term | Tiếng Việt (UI) | Meaning | Avoid |
|---|---|---|---|
| **Program** (`program_modules`, `module`) | Chương trình học | A learning track with its own colour theme: `easy` (Easy Steps), `yct` (YCT), `hsk` (HSK), `talk` (Giao tiếp). | track, category |
| **Course** (`courses`) | Khoá học | A sellable unit owned by one Teacher, belonging to one Program, made of Lessons and Documents. | class, product |
| **Lesson** (`lessons`) | Bài học / Bài giảng | One video inside a Course, either an Upload or a YouTube video. | video, episode |
| **Free preview** (`is_free` on a lesson) | Học thử / Miễn phí | A lesson anyone can watch, used to sell the Course. | demo, trial |
| **Free course** (`is_free` on a course) | Khoá học miễn phí | A Course whose every lesson is free. | |
| **Document** (`course_documents`) | Tài liệu | A Course attachment: a Word/PowerPoint file, one or more external links, or both. Opening it needs access. | attachment |
| **Document link** (`course_documents.links`) | Link tài liệu | One or more http(s) URLs on a Document, pointing at other academic material. Shown only to someone who can open that Document. | external resource |
| **Enrollment** (`course_enrollments`) | Quyền học khoá học | The row that grants a Student access to a Course (`can_view`). Created by a Teacher/Admin or by a paid Order. | subscription, purchase |
| **Review** (`course_reviews`) | Đánh giá | 1–5 stars and an optional comment from a Student with access to a paid Course; one per Student and Course. The Teacher's answer is the **reply** (Trả lời); an Admin may **hide** (Ẩn) it with a reason. | rating (that is the admin-entered, sourced survey score), feedback, comment |
| **Sourced rating** (`rating_value` + `rating_source`) | Điểm khảo sát (kèm nguồn) | A score an Admin enters only together with its real source (e.g. an offline survey). Never merged with Reviews. | |
| **Access** | Quyền xem | Whether a user may watch a Lesson or download a Document; computed by `checkUserCourseAccess`. | permission (when meaning roles) |
| **Role** | Vai trò | `ADMIN` (Quản trị), `TEACHER` (Giáo viên), `STUDENT` (Học sinh). | |
| **Order** (`orders`, planned) | Đơn hàng | One purchase attempt of one Course by one Student, with a status. | payment, transaction |
| **Payment event** (`payment_events`, planned) | Sự kiện thanh toán | A received gateway webhook, stored for idempotency and audit. | |
| **Gateway** | Cổng thanh toán | A payment provider behind the `PaymentGateway` adapter (PayOS first). | |
| **Signed URL** | Link xem có thời hạn | Short-lived GCS URL for a paid video or document, issued after the access check. | public link |
| **Flashcard / Quiz / Writing practice** (`PracticeMode`) | Flashcard / Quiz / Luyện viết chữ Hán | The three practice modes. They run on a Lesson practice or on a General set. | |
| **Lesson practice** (`lesson_vocabulary`, `lesson_quiz_questions`) | Luyện tập theo bài | The words and the quiz (`quiz_mode` AUTO/MANUAL) a Teacher writes for one Lesson. Practised only in the lesson player's "Luyện tập" tab, with the same Access as the Lesson (free preview or `can_view`). | lesson deck |
| **General set** (`practice_sets`, `practice_set_words`, `practice_set_questions`) | Bộ đề chung | A standalone flashcard / quiz set made by an Admin or a Teacher, not tied to any Lesson, optionally in a Program. Listed on the menu pages Flashcard / Quiz / Luyện viết once **published** (Xuất bản), free for everyone including logged-out visitors. A Teacher edits only their own sets, an Admin edits all. | public deck, free course |
| **Leitner box** (`vocab_reviews`, `practice_set_reviews`) | Hộp Leitner / tiến độ ôn | Per learner and word, box 1–5 waiting 1, 2, 4, 8, 16 days. Lesson words and General set words are kept in separate tables; only logged-in learners have boxes. | score, progress (that is lesson progress) |
| **Due review** | Ôn từ đến hạn | Lesson words whose box is due today, across the Lessons the learner can still watch. Shown in My courses and at the top of the menu pages; the Review reminder links to it. General set words are not included (each set shows its own "cần ôn" count). | |
| **Review reminder** (`review_reminders`) | Nhắc ôn tập mỗi ngày | Opt-in email, at most one per Vietnam day, sent when a learner has words due in their Leitner boxes. | notification, newsletter |
| **Mailer** (`MailModule`) | Email | The email backend behind the `Mailer` adapter: `console` (local/e2e) or `smtp`. | |
