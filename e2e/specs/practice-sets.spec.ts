import { APIRequestContext, expect, request, test } from '@playwright/test';
import { API_URL } from '../env';
import { SEED, anonymousApi, apiAs, storageStateFor } from '../fixtures/auth';
import { uniq } from '../fixtures/data';
import { newStudent } from '../fixtures/payments';

// "Bộ đề chung" (#86): standalone flashcard / quiz sets made by an admin or a
// teacher. Published sets are free for everyone on /flashcards and /quiz;
// logged-in learners get their progress saved in the set's own Leitner boxes.
// Every test creates its own sets, so parallel specs never share one.

const WORDS = [
  { hanzi: '三', pinyin: 'san1', meaningVi: 'ba' },
  { hanzi: '四', pinyin: 'sì', meaningVi: 'bốn' },
];

async function createSet(api: APIRequestContext, opts: { publish?: boolean } = {}) {
  const res = await api.post('practice-sets', { data: { title: `E2E bộ đề ${uniq()}`, module: 'hsk' } });
  expect(res.status(), await res.text()).toBe(201);
  const set = await res.json();
  const words = await api.put(`practice-sets/${set.id}/words`, { data: { items: WORDS } });
  expect(words.status(), await words.text()).toBe(200);
  if (opts.publish) {
    const pub = await api.patch(`practice-sets/${set.id}`, { data: { isPublished: true } });
    expect(pub.status(), await pub.text()).toBe(200);
  }
  return set as { id: string; title: string };
}

async function otherTeacher() {
  const admin = await apiAs('admin');
  const email = `gv-bode-${uniq()}@e2e.test`;
  await admin.post('users', { data: { email, password: 'Matkhau@123', fullName: 'Giáo viên khác', role: 'TEACHER' } });
  const other = await request.newContext({ baseURL: `${API_URL}/`, storageState: { cookies: [], origins: [] } });
  expect((await other.post('auth/login', { data: { email, password: 'Matkhau@123' } })).ok()).toBeTruthy();
  return other;
}

test.describe('general sets API', () => {
  test('drafts stay private, published sets are free, only the owner or an admin edits', async () => {
    const teacher = await apiAs('teacher');
    const anon = await anonymousApi();

    const empty = await (await teacher.post('practice-sets', { data: { title: `E2E rỗng ${uniq()}` } })).json();
    expect((await teacher.patch(`practice-sets/${empty.id}`, { data: { isPublished: true } })).status()).toBe(400);

    const set = await createSet(teacher);
    expect((await anon.get(`practice-sets/${set.id}/practice`)).status()).toBe(404);
    expect((await (await anon.get('practice-sets')).json()).map((x: { id: string }) => x.id)).not.toContain(set.id);
    // The owner previews the draft.
    expect((await teacher.get(`practice-sets/${set.id}/practice`)).status()).toBe(200);

    expect((await teacher.patch(`practice-sets/${set.id}`, { data: { isPublished: true } })).status()).toBe(200);
    const practice = await (await anon.get(`practice-sets/${set.id}/practice`)).json();
    expect(practice.words.map((w: { pinyin: string }) => w.pinyin)).toEqual(['sān', 'sì']);
    expect((await (await anon.get('practice-sets')).json()).map((x: { id: string }) => x.id)).toContain(set.id);

    const other = await otherTeacher();
    expect((await other.patch(`practice-sets/${set.id}`, { data: { title: 'Bị đổi tên' } })).status()).toBe(403);
    expect((await other.put(`practice-sets/${set.id}/words`, { data: { items: [] } })).status()).toBe(403);
    expect((await other.delete(`practice-sets/${set.id}`)).status()).toBe(403);
    expect((await (await other.get('practice-sets/manage')).json()).map((x: { id: string }) => x.id)).not.toContain(set.id);

    expect((await (await apiAs('studentA')).post('practice-sets', { data: { title: 'Học sinh tạo' } })).status()).toBe(403);
    expect((await anon.post('practice-sets/reviews', { data: { results: [{ wordId: practice.words[0].id, outcome: 'remembered' }] } })).status()).toBe(401);

    const admin = await apiAs('admin');
    expect((await admin.patch(`practice-sets/${set.id}`, { data: { description: 'Admin sửa mô tả' } })).status()).toBe(200);
    expect((await (await admin.get('practice-sets/manage')).json()).map((x: { id: string }) => x.id)).toContain(set.id);
    expect((await admin.delete(`practice-sets/${empty.id}`)).status()).toBe(200);
  });

  test('set reviews have their own boxes and never mix with lesson words', async () => {
    const set = await createSet(await apiAs('teacher'), { publish: true });
    const api = await request.newContext();
    await newStudent(api);
    const words = (await (await api.get(`${API_URL}/practice-sets/${set.id}/practice`)).json()).words;

    const res = await api.post(`${API_URL}/practice-sets/reviews`, {
      data: {
        results: [
          { wordId: words[0].id, outcome: 'remembered' },
          { wordId: words[1].id, outcome: 'forgot' },
        ],
      },
    });
    expect(res.status(), await res.text()).toBe(201);
    const boxes = (await (await api.get(`${API_URL}/practice-sets/${set.id}/practice`)).json()).words.map((w: { box: number }) => w.box);
    expect(boxes).toEqual([2, 1]);
    const listed = (await (await api.get(`${API_URL}/practice-sets`)).json()).find((x: { id: string }) => x.id === set.id);
    expect(listed.dueCount).toBe(1);
    // Lesson "ôn từ đến hạn" is unchanged by set words.
    expect((await (await api.get(`${API_URL}/practice/due`)).json()).dueCount).toBe(0);

    // A lesson word cannot go into set boxes, nor a set word into lesson boxes.
    const lessonWord = (await (await api.get(`${API_URL}/practice/words?lessonId=${SEED.hsk1FreeLesson}`)).json()).words[0];
    expect(
      (await api.post(`${API_URL}/practice-sets/reviews`, { data: { results: [{ wordId: lessonWord.id, outcome: 'remembered' }] } })).status(),
    ).toBe(403);
    expect(
      (await api.post(`${API_URL}/practice/reviews`, { data: { results: [{ vocabularyId: words[0].id, outcome: 'remembered' }] } })).status(),
    ).toBe(403);
  });
});

test('a teacher publishes a set; a visitor practises it free; a student keeps progress', async ({ browser }) => {
  test.slow(); // three browser contexts and an editor round trip
  const title = `E2E Bộ đề số đếm ${uniq()}`;

  // 1. The teacher builds the set: two words, one manual question, then publishes.
  const teacherCtx = await browser.newContext({ storageState: storageStateFor('teacher') });
  const page = await teacherCtx.newPage();
  await page.goto('/teacher/practice-sets');
  await page.getByRole('button', { name: '+ Tạo bộ đề' }).click();
  await page.getByLabel('Tên bộ đề').fill(title);
  await page.getByRole('button', { name: 'Tạo bản nháp' }).click();
  await expect(page).toHaveURL(/\/teacher\/practice-sets\/[^/?]+\?tab=words/);
  const setId = new URL(page.url()).pathname.split('/').pop()!;

  for (const [i, w] of WORDS.entries()) {
    await page.getByRole('button', { name: '+ Thêm từ' }).click();
    await page.getByLabel(`Chữ Hán từ ${i + 1}`).fill(w.hanzi);
    await page.getByLabel(`Pinyin từ ${i + 1}`).fill(w.pinyin);
    await page.getByLabel(`Nghĩa từ ${i + 1}`).fill(w.meaningVi);
  }
  await page.getByRole('button', { name: 'Lưu từ vựng' }).click();
  await expect(page.getByText('Đã lưu 2 từ vựng')).toBeVisible();

  await page.getByRole('tab', { name: 'Quiz' }).click();
  await page.getByLabel('Tạo thủ công từng câu hỏi').check();
  await page.getByLabel('Loại câu hỏi mới').selectOption('choice');
  await page.getByRole('button', { name: '+ Thêm câu hỏi' }).click();
  await page.getByLabel('Nội dung câu hỏi *').fill('“三” nghĩa là gì?');
  for (const [i, opt] of ['ba', 'bốn', 'năm', 'sáu'].entries()) {
    await page.getByLabel(`Nội dung đáp án ${i + 1} câu 1`).fill(opt);
  }
  await page.getByRole('button', { name: 'Lưu cấu hình Quiz' }).click();
  await expect(page.getByText('Đã lưu chế độ thủ công (1 câu hỏi)')).toBeVisible();

  await page.getByRole('tab', { name: 'Thông tin' }).click();
  await page.getByRole('button', { name: 'Xuất bản', exact: true }).click();
  await expect(page.getByText('Đã xuất bản bộ đề')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Đang hiện ở menu Flashcard / Quiz' })).toBeVisible();
  await teacherCtx.close();

  // 2. A logged-out visitor finds it on /flashcards and /quiz; nothing is saved.
  const visitorCtx = await browser.newContext({ storageState: { cookies: [], origins: [] } });
  const visitor = await visitorCtx.newPage();
  await visitor.goto('/flashcards');
  await expect(visitor.getByRole('heading', { name: 'Flashcard', level: 1 })).toBeVisible();
  await visitor.getByRole('link', { name: `Flashcard: ${title}` }).click();
  await expect(visitor).toHaveURL(new RegExp(`/flashcards\\?set=${setId}`));
  await expect(visitor.getByText('1 / 2')).toBeVisible();
  await visitor.getByRole('button', { name: 'Đã nhớ' }).click();
  await visitor.getByRole('button', { name: 'Đã nhớ' }).click();
  await expect(visitor.getByText('Bạn nhớ 2 / 2 từ.')).toBeVisible();
  await expect(visitor.getByRole('link', { name: 'Đăng nhập để lưu tiến độ' })).toBeVisible();

  await visitor.goto('/quiz');
  await visitor.getByRole('link', { name: `Quiz: ${title}` }).click();
  await expect(visitor.getByText('Dạng 1 · Chọn đáp án')).toBeVisible();
  await visitor.getByRole('button', { name: 'ba', exact: true }).click();
  await expect(visitor.getByRole('status').filter({ hasText: /Chính xác/ })).toBeVisible();
  await visitor.getByRole('button', { name: 'Xem kết quả' }).click();
  await expect(visitor.getByText('Bạn đúng 1 / 1 câu.')).toBeVisible();
  await visitorCtx.close();

  // 3. A logged-in student: progress goes to the set's Leitner boxes.
  const studentCtx = await browser.newContext({ storageState: { cookies: [], origins: [] } });
  const student = await studentCtx.newPage();
  await newStudent(student.request);
  await student.goto(`/flashcards?set=${setId}`);
  await expect(student.getByText('1 / 2')).toBeVisible();
  await student.getByRole('button', { name: 'Chưa nhớ · ôn lại' }).click();
  await expect(student.getByText('2 / 2')).toBeVisible();
  await student.getByRole('button', { name: 'Đã nhớ' }).click();
  await expect(student.getByText('Bạn nhớ 1 / 2 từ.')).toBeVisible();
  await expect(student.getByRole('link', { name: 'Đăng nhập để lưu tiến độ' })).toHaveCount(0);

  await expect
    .poll(async () => (await (await student.request.get(`${API_URL}/practice-sets/${setId}/practice`)).json()).words.map((w: { box: number | null }) => w.box))
    .toEqual([1, 2]);
  await student.goto('/flashcards');
  await expect(student.getByRole('listitem').filter({ hasText: title })).toContainText('1 cần ôn');
  await studentCtx.close();
});
