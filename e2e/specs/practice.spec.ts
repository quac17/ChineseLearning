import { Page, expect, request, test } from '@playwright/test';
import { API_URL } from '../env';
import { SEED, anonymousApi, apiAs } from '../fixtures/auth';
import { createPaidCourse } from '../fixtures/data';
import { newStudent } from '../fixtures/payments';

// "Luyện tập theo bài" (#86): lesson flashcards, quiz and writing run in the
// lesson player's "Luyện tập" tab and follow the lesson's access rule. The menu
// pages /flashcards, /quiz and /writing list general sets only (practice-sets.spec.ts).
// Seed: lesson-hsk1-b1 (free) has 9 words, lesson-hsk1-b2 (paid) has 10.
// Every test uses a fresh student: review boxes are per learner.

const player = (lessonId: string, mode?: string) => `/learn/${SEED.hsk1}/${lessonId}${mode ? `?practice=${mode}` : ''}`;

interface Word {
  id: string;
  hanzi: string;
  pinyin: string;
  meaningVi: string;
  exampleZh: string | null;
  exampleVi: string | null;
}

test.describe('practice API', () => {
  test('decks and words follow lesson access', async () => {
    const anon = await anonymousApi();
    const decks = await (await anon.get('practice/decks')).json();
    const hsk1 = decks.courses.find((c: { courseId: string }) => c.courseId === SEED.hsk1);
    expect(hsk1.lessons.map((l: { lessonId: string }) => l.lessonId)).toEqual([SEED.hsk1FreeLesson]);

    expect((await anon.get(`practice/words?lessonId=${SEED.hsk1PaidLesson}`)).status()).toBe(403);
    expect((await anon.get('practice/words?due=true')).status()).toBe(401);
    expect((await (await anon.get(`practice/words?lessonId=${SEED.hsk1FreeLesson}`)).json()).words).toHaveLength(9);
  });

  test('Leitner: remembered moves up, forgotten is due now, locked words are refused', async () => {
    const api = await request.newContext();
    await newStudent(api);
    const words: Word[] = (await (await api.get(`${API_URL}/practice/words?lessonId=${SEED.hsk1FreeLesson}`)).json()).words;
    const [a, b, c] = words;

    const res = await api.post(`${API_URL}/practice/reviews`, {
      data: {
        results: [
          { vocabularyId: a.id, outcome: 'remembered' },
          { vocabularyId: b.id, outcome: 'forgot' },
          { vocabularyId: c.id, outcome: 'quiz_wrong' },
          { vocabularyId: c.id, outcome: 'quiz_correct' },
        ],
      },
    });
    expect(res.status(), await res.text()).toBe(201);
    const saved = Object.fromEntries((await res.json()).saved.map((s: { vocabularyId: string; box: number }) => [s.vocabularyId, s.box]));
    expect(saved).toEqual({ [a.id]: 2, [b.id]: 1, [c.id]: 1 });

    const due = (await (await api.get(`${API_URL}/practice/words?due=true`)).json()).words.map((w: Word) => w.id);
    expect(due.sort()).toEqual([b.id, c.id].sort());
    expect((await (await api.get(`${API_URL}/practice/decks`)).json()).dueCount).toBe(2);
    expect((await (await api.get(`${API_URL}/practice/due`)).json()).dueCount).toBe(2);

    // Words of a paid lesson without access cannot be reviewed.
    const paidWord = (await (await (await request.newContext({ storageState: 'e2e/.auth/studentA.json' })).get(
      `${API_URL}/practice/words?lessonId=${SEED.hsk1PaidLesson}`,
    )).json()).words[0];
    const refused = await api.post(`${API_URL}/practice/reviews`, {
      data: { results: [{ vocabularyId: paidWord.id, outcome: 'remembered' }] },
    });
    expect(refused.status()).toBe(403);
    expect((await api.post(`${API_URL}/practice/reviews`, { data: { results: [{ vocabularyId: a.id, outcome: 'maybe' }] } })).status()).toBe(400);
  });

  test('manual lesson quiz is gated by lesson access and playable by authorized learners', async ({ page }) => {
    const teacher = await apiAs('teacher');
    const { lessonId } = await createPaidCourse(teacher);

    const putRes = await teacher.put(`lessons/${lessonId}/quiz`, {
      data: {
        quizMode: 'MANUAL',
        questions: [
          {
            kind: 'listen',
            prompt: 'Nghe và chọn nghĩa đúng',
            payload: {
              ttsText: '谢谢',
              options: ['cảm ơn', 'xin chào', 'tạm biệt'],
              correctIndex: 0,
            },
          },
        ],
      },
    });
    expect(putRes.status(), await putRes.text()).toBe(200);

    // Unauthorized learner cannot load the paid lesson's manual quiz.
    const anon = await anonymousApi();
    expect((await anon.get(`practice/words?lessonId=${lessonId}`)).status()).toBe(403);

    // An old /quiz?lesson=… link moves to the player, where the owner teacher completes the quiz.
    const teacherCtx = await page.context().browser()!.newContext({ storageState: 'e2e/.auth/teacher.json' });
    const teacherPage = await teacherCtx.newPage();
    await teacherPage.goto(`/quiz?lesson=${lessonId}`);
    await expect(teacherPage).toHaveURL(new RegExp(`/learn/[^/]+/${lessonId}\\?practice=quiz`));
    await expect(teacherPage.getByRole('tab', { name: 'Luyện tập' })).toHaveAttribute('aria-selected', 'true');
    await expect(teacherPage.getByText('Dạng 5 · Nghe và chọn đáp án')).toBeVisible();
    await teacherPage.getByRole('button', { name: 'cảm ơn', exact: true }).click();
    await expect(teacherPage.getByRole('status').filter({ hasText: /Chính xác/ })).toBeVisible();
    await teacherPage.getByRole('button', { name: 'Xem kết quả' }).click();
    await expect(teacherPage.getByText('Bạn đúng 1 / 1 câu.')).toBeVisible();
    await teacherCtx.close();
  });
});

test.describe('lesson practice in the player', () => {
  test('clicking Luyện tập or Chọn cách luyện khác mid-session returns to the mode picker', async ({ page }) => {
    await newStudent(page.request);
    await page.goto(player(SEED.hsk1FreeLesson));
    await page.getByRole('tab', { name: 'Luyện tập' }).click();
    await page.getByRole('button', { name: /^Quiz/ }).click();
    await expect(page.getByText(/Câu 1 \/ \d+/)).toBeVisible();

    await page.getByRole('button', { name: 'Chọn cách luyện khác' }).click();
    await expect(page.getByRole('button', { name: /^Flashcard/ })).toBeVisible();
    await expect(page.getByRole('button', { name: /^Quiz/ })).toBeVisible();
    await expect(page.getByRole('button', { name: /^Luyện viết/ })).toBeVisible();
    await expect(page.getByText(/Câu 1 \/ \d+/)).toHaveCount(0);

    await page.getByRole('button', { name: /^Flashcard/ }).click();
    await expect(page.getByText('1 / 9')).toBeVisible();
    await page.getByRole('button', { name: 'Chọn cách luyện khác' }).click();
    await expect(page.getByRole('button', { name: /^Flashcard/ })).toBeVisible();

    await page.getByRole('button', { name: /^Luyện viết/ }).click();
    await expect(page.getByRole('heading', { name: 'Viết theo nét' })).toBeVisible();
    await page.getByRole('button', { name: 'Chọn cách luyện khác' }).click();
    await expect(page.getByRole('button', { name: /^Luyện viết/ })).toBeVisible();
  });

  test('Link bài tập card previews up to 2 links in new tabs and opens all links below when clicked', async ({ page }) => {
    const teacher = await apiAs('teacher');
    const { courseId, lessonId } = await createPaidCourse(teacher);
    const patchRes = await teacher.patch(`lessons/${lessonId}`, {
      data: {
        isFree: true,
        links: [
          { label: 'Bài tập Quizlet 1', url: 'https://example.com/ex-1' },
          { label: 'Bài tập Wordwall 2', url: 'https://example.com/ex-2' },
          { label: 'Đề luyện nghe 3', url: 'https://example.com/ex-3' },
        ],
      },
    });
    expect(patchRes.status(), await patchRes.text()).toBe(200);

    await page.goto(`/learn/${courseId}/${lessonId}`);
    await page.getByRole('tab', { name: 'Luyện tập' }).click();

    const card = page.getByRole('button', { name: 'Link bài tập' });
    await expect(card).toBeVisible();
    await expect(card).toContainText('3 link');

    // At most the first 2 links appear inside the card preview and open in a new tab.
    const link1 = card.getByRole('link', { name: 'Bài tập Quizlet 1' });
    const link2 = card.getByRole('link', { name: 'Bài tập Wordwall 2' });
    await expect(link1).toHaveAttribute('href', 'https://example.com/ex-1');
    await expect(link1).toHaveAttribute('target', '_blank');
    await expect(link2).toHaveAttribute('href', 'https://example.com/ex-2');
    await expect(link2).toHaveAttribute('target', '_blank');
    await expect(card.getByRole('link', { name: 'Đề luyện nghe 3' })).toHaveCount(0);

    // Clicking a preview link opens a new tab without switching the card picker into the detail view.
    const [popup] = await Promise.all([page.waitForEvent('popup'), link1.click()]);
    await popup.close();
    await expect(card).toBeVisible();

    // Clicking the card itself opens the full list panel below, like Quiz.
    await card.locator('b', { hasText: 'Link bài tập' }).click();
    await expect(page.getByRole('heading', { name: 'Link bài tập' })).toBeVisible();
    await expect(page.getByRole('link', { name: /Bài tập Quizlet 1/ })).toHaveAttribute('target', '_blank');
    await expect(page.getByRole('link', { name: /Bài tập Wordwall 2/ })).toHaveAttribute('target', '_blank');
    await expect(page.getByRole('link', { name: /Đề luyện nghe 3/ })).toHaveAttribute('href', 'https://example.com/ex-3');

    await page.getByRole('button', { name: 'Chọn cách luyện khác' }).click();
    await expect(page.getByRole('button', { name: 'Link bài tập' })).toBeVisible();
  });

  test('flashcards: flip, answer, and the forgotten word is due today', async ({ page }) => {
    await newStudent(page.request);
    await page.goto(player(SEED.hsk1FreeLesson));
    await page.getByRole('tab', { name: 'Luyện tập' }).click();
    await page.getByRole('button', { name: /^Flashcard/ }).click();
    await expect(page.getByText('1 / 9')).toBeVisible();

    await page.getByRole('button', { name: /Mặt trước/ }).click();
    await expect(page.getByRole('button', { name: /Mặt sau/ })).toBeVisible();
    await page.getByRole('button', { name: 'Chưa nhớ · ôn lại' }).click();
    for (let i = 2; i <= 9; i++) {
      await expect(page.getByText(`${i} / 9`)).toBeVisible();
      await page.getByRole('button', { name: 'Đã nhớ' }).click();
    }
    await expect(page.getByText('Bạn nhớ 8 / 9 từ.')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Ôn lại 1 từ' })).toBeVisible();
    // Back to the mode picker without leaving the lesson.
    await page.getByRole('button', { name: 'Chọn cách luyện khác' }).click();
    await expect(page.getByRole('button', { name: /^Quiz/ })).toBeVisible();

    // "Ôn từ đến hạn" lives in My courses (and on the menu pages when something is due).
    await page.goto('/my-courses');
    await expect(page.getByRole('heading', { name: 'Hôm nay: 1 từ cần ôn' })).toBeVisible();
    await page.goto('/flashcards');
    await expect(page.getByRole('heading', { name: 'Hôm nay: 1 từ cần ôn' })).toBeVisible();
    await page.getByRole('link', { name: 'Ôn bằng flashcard' }).click();
    await expect(page).toHaveURL(/\/flashcards\?due=true/);
    await expect(page.getByText('1 / 1')).toBeVisible();
  });

  test('quiz: all five question types can be answered right', async ({ page }) => {
    await newStudent(page.request);
    const set = await (await page.request.get(`${API_URL}/practice/words?lessonId=${SEED.hsk1FreeLesson}`)).json();
    const words: Word[] = set.words;

    await page.goto(player(SEED.hsk1FreeLesson, 'quiz'));
    await expect(page.getByText(/Câu 1 \/ \d+/)).toBeVisible();
    const total = Number((await page.getByText(/Câu 1 \/ \d+/).textContent())!.match(/\/ (\d+)/)![1]);

    for (let i = 1; i <= total; i++) {
      await expect(page.getByText(`Câu ${i} / ${total}`)).toBeVisible();
      await answerRight(page, words);
      await expect(page.getByRole('status').filter({ hasText: /Chính xác/ })).toBeVisible();
      await page.getByRole('button', { name: i < total ? 'Câu tiếp' : 'Xem kết quả' }).click();
    }
    await expect(page.getByText(`Bạn đúng ${total} / ${total} câu.`)).toBeVisible();
  });

  test('writing: lists the lesson characters and walks through them', async ({ page }) => {
    await page.goto(player(SEED.hsk1FreeLesson, 'writing'));
    await expect(page.getByRole('heading', { name: 'Viết theo nét' })).toBeVisible();
    await expect(page.getByText(/Chữ 1 \/ \d+/)).toBeVisible();
    await expect(page.getByRole('img', { name: /Ô 田字格 để viết chữ 你/ })).toBeVisible();
    await page.getByRole('button', { name: 'Chữ tiếp' }).click();
    await expect(page.getByRole('img', { name: /viết chữ 好/ })).toBeVisible();
  });

  test('exercise links card previews at most 2 links, expands on card click, and unfinished modes can go back', async ({ page }) => {
    const teacher = await apiAs('teacher');
    const { courseId } = await createPaidCourse(teacher);
    const lessonRes = await teacher.post('lessons/youtube', {
      data: {
        courseId,
        title: 'Bài tập tổng hợp',
        youtubeUrl: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
        isFree: true,
        links: [
          { url: 'https://example.com/ex-1', label: 'Link bài tập 1' },
          { url: 'https://example.com/ex-2', label: 'Link bài tập 2' },
          { url: 'https://example.com/ex-3', label: 'Link bài tập 3' },
        ],
      },
    });
    expect(lessonRes.status()).toBe(201);
    const lesson = await lessonRes.json();

    const vocabRes = await teacher.put(`lessons/${lesson.id}/vocabulary`, {
      data: {
        items: [
          { hanzi: '一', pinyin: 'yī', meaningVi: 'một' },
          { hanzi: '二', pinyin: 'èr', meaningVi: 'hai' },
          { hanzi: '三', pinyin: 'sān', meaningVi: 'ba' },
          { hanzi: '四', pinyin: 'sì', meaningVi: 'bốn' },
        ],
      },
    });
    expect(vocabRes.status()).toBe(200);

    await page.goto(`/learn/${courseId}/${lesson.id}`);
    await page.getByRole('tab', { name: 'Luyện tập' }).click();

    // The "Link bài tập" card previews at most 2 links (opening in a new tab).
    const linksCard = page.getByRole('button', { name: 'Link bài tập' });
    await expect(linksCard).toBeVisible();
    await expect(linksCard).toContainText('3 link · +1 link khác');
    const preview1 = linksCard.getByRole('link', { name: 'Link bài tập 1' });
    const preview2 = linksCard.getByRole('link', { name: 'Link bài tập 2' });
    await expect(preview1).toHaveAttribute('href', 'https://example.com/ex-1');
    await expect(preview1).toHaveAttribute('target', '_blank');
    await expect(preview2).toHaveAttribute('href', 'https://example.com/ex-2');
    await expect(linksCard.getByRole('link', { name: 'Link bài tập 3' })).toHaveCount(0);

    // Clicking the card opens the full exercise links view below, like Quiz.
    await linksCard.locator('b', { hasText: 'Link bài tập' }).click();
    await expect(page.getByRole('heading', { name: 'Link bài tập' })).toBeVisible();
    await expect(page.getByRole('link', { name: /Link bài tập 3/ })).toHaveAttribute('href', 'https://example.com/ex-3');
    await page.getByRole('button', { name: 'Chọn cách luyện khác' }).click();
    await expect(page.getByRole('button', { name: 'Link bài tập' })).toBeVisible();

    // Unfinished Flashcard, Quiz and Writing sessions can also back out to the mode picker.
    await page.getByRole('button', { name: /^Flashcard/ }).click();
    await expect(page.getByText('1 / 4')).toBeVisible();
    await page.getByRole('button', { name: 'Chọn cách luyện khác' }).click();

    await page.getByRole('button', { name: /^Quiz/ }).click();
    await expect(page.getByText(/Câu 1 \/ \d+/)).toBeVisible();
    await page.getByRole('button', { name: 'Chọn cách luyện khác' }).click();

    await page.getByRole('button', { name: /^Luyện viết/ }).click();
    await expect(page.getByRole('heading', { name: 'Viết theo nét' })).toBeVisible();
    await page.getByRole('button', { name: 'Chọn cách luyện khác' }).click();
    await expect(page.getByRole('button', { name: 'Link bài tập' })).toBeVisible();
  });
});

test.describe('lesson practice stays gated', () => {
  test('a paid lesson without access has no practice tab and old links are refused', async ({ page }) => {
    await newStudent(page.request);
    await page.goto(player(SEED.hsk1PaidLesson));
    await expect(page.getByRole('heading', { name: 'Bài học này đã khoá' })).toBeVisible();
    await expect(page.getByRole('tab', { name: 'Luyện tập' })).toHaveCount(0);

    await page.goto(`/flashcards?lesson=${SEED.hsk1PaidLesson}`);
    await expect(page.getByRole('heading', { name: 'Không mở được bài luyện tập' })).toBeVisible();
    await expect(page.getByText('Bạn chưa có quyền luyện tập bài học này.')).toBeVisible();
    await expect(page).toHaveURL(/\/flashcards\?lesson=/);
  });

  test('the menu pages list general sets, never lesson decks', async ({ page }) => {
    for (const path of ['/flashcards', '/quiz', '/writing']) {
      await page.goto(path);
      await expect(page.getByText('Bộ đề chung · miễn phí')).toBeVisible();
      await expect(page.getByText(/HSK 1 – Nền tảng/)).toHaveCount(0);
      await expect(page.locator('a[href*="lesson="]')).toHaveCount(0);
    }
  });
});

/** Reads the current question and answers it correctly from the lesson's words. */
async function answerRight(page: Page, words: Word[]) {
  const type = (await page.getByText(/^Dạng \d/).textContent()) ?? '';

  if (type.startsWith('Dạng 1')) {
    const q = (await page.getByText(/nghĩa là gì\?/).textContent())!;
    const hanzi = q.match(/“(.+)”/)![1];
    const meaning = words.find((w) => w.hanzi === hanzi)!.meaningVi;
    await page.getByRole('button', { name: meaning, exact: true }).click();
    return;
  }

  if (type.startsWith('Dạng 2')) {
    const q = (await page.getByText(/^Xếp thành câu/).textContent())!;
    const vi = q.match(/“(.+)”/)![1];
    const word = words.find((w) => (w.exampleVi || w.meaningVi) === vi)!;
    let rest = word.exampleZh!.replace(/[，。！？、,.!?\s]/g, '');
    while (rest.length > 0) {
      // Pick the longest still-enabled piece that starts the remaining text.
      const pieces = page.locator('button[lang="zh-CN"]:not([aria-label^="Bỏ"]):enabled');
      const texts = await pieces.allTextContents();
      const next = texts.filter((t) => rest.startsWith(t)).sort((x, y) => y.length - x.length)[0];
      await pieces.nth(texts.indexOf(next)).click();
      rest = rest.slice(next.length);
    }
    await page.getByRole('button', { name: 'Kiểm tra' }).click();
    return;
  }

  if (type.startsWith('Dạng 3')) {
    const sentence = (await page.locator('p[lang="zh-CN"]').textContent())!.replace(/\s/g, '');
    const [before, after] = sentence.split('___');
    const word = words.find((w) => w.exampleZh?.replace(/\s/g, '') === `${before}${w.hanzi}${after}`)!;
    await page.getByLabel('Từ còn thiếu').fill(word.pinyin); // pinyin is accepted too
    await page.getByRole('button', { name: 'Kiểm tra' }).click();
    return;
  }

  if (type.startsWith('Dạng 5')) {
    const playBtn = page.locator('button[data-vocabulary-id]');
    const vocabId = await playBtn.getAttribute('data-vocabulary-id');
    const meaning = words.find((w) => w.id === vocabId)!.meaningVi;
    await page.getByRole('button', { name: meaning, exact: true }).click();
    return;
  }

  // Dạng 4: match each Hanzi with its meaning.
  const left = page.locator('button[lang="zh-CN"]');
  const count = await left.count();
  for (let i = 0; i < count; i++) {
    const hanzi = (await left.nth(i).textContent())!.trim();
    const meaning = words.find((w) => w.hanzi === hanzi)!.meaningVi;
    await left.nth(i).click();
    await page.getByRole('button', { name: meaning, exact: true }).click();
  }
}
