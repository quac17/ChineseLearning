import { Page, expect, test } from '@playwright/test';
import { API_URL } from '../env';
import { SEED, apiAs, storageStateFor } from '../fixtures/auth';
import { setAccess } from '../fixtures/data';
import { checkout, newStudent } from '../fixtures/payments';

// Issue #85: every screen works on a phone. At 375px no page may scroll
// sideways (wide tables scroll inside their own box), and no text field is
// under 16px, which makes iOS Safari zoom in on focus.
// Read-only apart from a fresh learner: nothing here is saved.

const PHONE = { width: 375, height: 812 };

async function expectFitsPhone(page: Page, screen: string) {
  const { scrollWidth, innerWidth } = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    innerWidth: window.innerWidth,
  }));
  expect(scrollWidth, `${screen} scrolls sideways`).toBeLessThanOrEqual(innerWidth);

  const smallFields = await page.evaluate(() =>
    Array.from(document.querySelectorAll<HTMLElement>('input, select, textarea'))
      .filter((el) => {
        const type = (el as HTMLInputElement).type;
        if (['checkbox', 'radio', 'file', 'hidden', 'range', 'color'].includes(type)) return false;
        const box = el.getBoundingClientRect();
        return box.width > 0 && box.height > 0 && parseFloat(getComputedStyle(el).fontSize) < 16;
      })
      .map((el) => el.getAttribute('aria-label') || el.id || el.tagName),
  );
  expect(smallFields, `${screen}: fields under 16px make iOS zoom in`).toEqual([]);
}

/** Opens a page and waits until its data has loaded before measuring. */
async function visit(page: Page, path: string) {
  await page.goto(path);
  await expect(page.locator('h1').first()).toBeVisible({ timeout: 15_000 });
  await page.waitForLoadState('networkidle');
}

test.describe('phone layout (375px)', () => {
  test.use({ viewport: PHONE });

  test('learner screens fit the phone', async ({ page }) => {
    test.slow(); // one page load per screen
    const student = await newStudent(page.request);
    await setAccess(await apiAs('teacher'), SEED.hsk1, student.id, true);
    // A few words due today, so the practice pages show their review state.
    const words = (await (await page.request.get(`${API_URL}/practice/words?lessonId=${SEED.hsk1FreeLesson}`)).json()).words;
    const reviews = await page.request.post(`${API_URL}/practice/reviews`, {
      data: { results: words.slice(0, 3).map((w: { id: string }) => ({ vocabularyId: w.id, outcome: 'forgot' })) },
    });
    expect(reviews.ok(), await reviews.text()).toBeTruthy();

    await test.step('player and its tabs', async () => {
      await page.goto(`/learn/${SEED.hsk1}/${SEED.hsk1FreeLesson}`);
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible({ timeout: 15_000 });
      // The custom video bar (play, time, seek, speed, full screen) fits the screen.
      await expect(page.getByRole('combobox', { name: 'Tốc độ phát' })).toBeVisible();
      await expectFitsPhone(page, 'player');
      const fullScreen = await page.getByTitle('Toàn màn hình').boundingBox();
      expect(fullScreen!.x + fullScreen!.width).toBeLessThanOrEqual(PHONE.width);
      expect(fullScreen!.height).toBeGreaterThanOrEqual(40);
      for (const tab of ['Từ vựng & tài liệu', 'Ghi chú & hỏi đáp']) {
        await page.getByRole('tab', { name: tab }).click();
        await expect(page.getByRole('tabpanel')).toBeVisible();
        await expectFitsPhone(page, `player tab ${tab}`);
      }
    });

    for (const path of ['/my-courses', '/account', '/flashcards', '/quiz', '/writing', `/courses/${SEED.hsk1}`]) {
      await test.step(path, async () => {
        await visit(page, path);
        await expectFitsPhone(page, path);
      });
    }

    await test.step('practice sessions', async () => {
      for (const path of ['/flashcards', '/quiz', '/writing']) {
        await page.goto(`${path}?lesson=${SEED.hsk1FreeLesson}`);
        await page.waitForLoadState('networkidle');
        await expectFitsPhone(page, `${path} session`);
      }
    });

    await test.step('account orders', async () => {
      await visit(page, '/account');
      await page.getByRole('link', { name: 'Đơn hàng' }).filter({ visible: true }).first().click();
      await expect(page.getByRole('heading', { name: 'Đơn hàng' })).toBeVisible();
      await expectFitsPhone(page, 'account orders');
    });
  });

  test('checkout fits the phone', async ({ page }) => {
    await newStudent(page.request);
    const order = await (await checkout(page.request, SEED.hsk1)).json();
    await visit(page, `/checkout/${order.id}`);
    await expectFitsPhone(page, 'checkout');
  });

  test.describe('as the teacher', () => {
    test.use({ storageState: storageStateFor('teacher') });

    test('dashboard and every course-editor tab fit the phone', async ({ page }) => {
      test.slow();
      for (const path of ['/teacher', '/teacher/courses']) {
        await visit(page, path);
        await expectFitsPhone(page, path);
      }
      for (const tab of ['/info', '/lessons', '/vocabulary', '/quiz', '/documents', '/students', '/pricing', '/reviews']) {
        const path = `/teacher/courses/${SEED.hsk1}${tab}`;
        await test.step(path, async () => {
          await visit(page, path);
          await expectFitsPhone(page, path);
          // The open tab is scrolled into view in the sideways tab row.
          await expect(page.getByRole('navigation', { name: 'Phần của khoá học' }).locator('[aria-current="page"]')).toBeInViewport();
        });
      }
    });

    test('vocabulary rows become one card per word', async ({ page }) => {
      await visit(page, `/teacher/courses/${SEED.hsk1}/vocabulary`);
      const hanzi = page.getByRole('textbox', { name: 'Chữ Hán từ 1', exact: true });
      const example = page.getByRole('textbox', { name: 'Câu ví dụ từ 1', exact: true });
      await expect(hanzi).toBeVisible();
      // Every field of the word is on screen without scrolling sideways.
      for (const field of [hanzi, example, page.getByRole('button', { name: 'Xoá từ 1', exact: true })]) {
        const box = await field.boundingBox();
        expect(box!.x + box!.width).toBeLessThanOrEqual(PHONE.width);
      }
      // The example sentence sits under the word, full width, not in a far-right column.
      const [hanziBox, exampleBox] = [await hanzi.boundingBox(), await example.boundingBox()];
      expect(exampleBox!.y).toBeGreaterThan(hanziBox!.y + hanziBox!.height);
      expect(exampleBox!.width).toBeGreaterThan(PHONE.width / 2);
    });

    test('manual quiz editor with every question kind fits the phone', async ({ page }) => {
      await visit(page, `/teacher/courses/${SEED.hsk1}/quiz`);
      await page.getByRole('radio', { name: 'Tạo thủ công từng câu hỏi' }).check();
      await page.getByRole('button', { name: /Tạo mẫu từ từ vựng/ }).click();
      for (const kind of ['order', 'fill', 'match', 'listen']) {
        await page.getByLabel('Loại câu hỏi mới').selectOption(kind);
        await page.getByRole('button', { name: '+ Thêm câu hỏi' }).click();
      }
      await expect(page.getByRole('article', { name: 'Câu hỏi 1', exact: true })).toBeVisible();
      await expectFitsPhone(page, 'quiz editor (manual)');
    });
  });

  test.describe('as the admin', () => {
    test.use({ storageState: storageStateFor('admin') });

    test('every admin page fits the phone; tables scroll in their own box', async ({ page }) => {
      test.slow();
      for (const path of ['/admin', '/admin/users', '/admin/programs', '/admin/courses', '/admin/prices', '/admin/ratings', '/admin/reviews', '/admin/orders']) {
        await test.step(path, async () => {
          await visit(page, path);
          await expectFitsPhone(page, path);
          const nav = page.getByRole('navigation', { name: 'Quản trị' });
          await expect(nav.locator('[aria-current="page"]')).toBeInViewport();
          // One row of links, even when the page below is short.
          expect((await nav.boundingBox())!.height, `${path}: admin nav height`).toBeLessThan(90);
        });
      }
    });
  });
});
