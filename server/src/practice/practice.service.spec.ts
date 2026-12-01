import { ForbiddenException } from '@nestjs/common';
import { AuthUser } from '../common/decorators/current-user.decorator';
import { Role } from '../common/types/domain.types';
import { PracticeService } from './practice.service';

const student: AuthUser = { id: 'student-1', email: 's@test.vn', fullName: 'S', phone: null, bio: null, role: Role.STUDENT };

/** Lesson practice ("Luyện tập theo bài") keeps the lesson access rule after the split (#86). */
describe('PracticeService lesson practice', () => {
  const makeService = (opts: { watchable?: any; allowed?: any[] }) => {
    const txQueries: string[] = [];
    const tx = {
      query: jest.fn().mockImplementation((sql: string) => {
        txQueries.push(sql);
        if (sql.startsWith('SELECT')) return Promise.resolve({ rows: [] });
        return Promise.resolve({ rows: [{ word_id: 'v-1', box: 1, due_at: '2026-12-01T00:00:00Z' }] });
      }),
    };
    const db = {
      queryOne: jest.fn().mockImplementation((sql: string) => {
        if (sql.includes('WHERE l.id = $3')) return Promise.resolve(opts.watchable ?? null);
        if (sql.includes('SELECT 1 FROM lessons')) return Promise.resolve({ '?column?': 1 });
        return Promise.resolve(null);
      }),
      queryAll: jest.fn().mockImplementation((sql: string) =>
        Promise.resolve(sql.includes('WHERE v.id = ANY') ? opts.allowed ?? [] : []),
      ),
      withTransaction: jest.fn().mockImplementation((work: (c: any) => Promise<unknown>) => work(tx)),
    } as any;
    return { service: new PracticeService(db), db, txQueries };
  };

  it('refuses the words of a paid lesson the learner cannot watch', async () => {
    const { service } = makeService({ watchable: null });
    await expect(service.words(null, { lessonId: 'lesson-paid' })).rejects.toThrow(ForbiddenException);
    await expect(service.words(student, { lessonId: 'lesson-paid' })).rejects.toThrow(ForbiddenException);
  });

  it('returns the lesson and course ids so old links can open the lesson player', async () => {
    const { service } = makeService({
      watchable: { id: 'lesson-free', title: 'Bài 1', quiz_mode: 'AUTO', course_id: 'course-1', course_title: 'HSK 1' },
    });
    await expect(service.words(null, { lessonId: 'lesson-free' })).resolves.toMatchObject({
      lessonId: 'lesson-free',
      courseId: 'course-1',
      title: 'HSK 1 · Bài 1',
    });
  });

  it('saves lesson-word reviews in vocab_reviews only, after the access check', async () => {
    const refused = makeService({ allowed: [] });
    await expect(
      refused.service.saveReviews(student, { results: [{ vocabularyId: 'v-1', outcome: 'remembered' }] }),
    ).rejects.toThrow(ForbiddenException);
    expect(refused.db.withTransaction).not.toHaveBeenCalled();

    const ok = makeService({ allowed: [{ id: 'v-1' }] });
    const res = await ok.service.saveReviews(student, { results: [{ vocabularyId: 'v-1', outcome: 'forgot' }] });
    expect(res.saved).toEqual([{ vocabularyId: 'v-1', box: 1, dueAt: '2026-12-01T00:00:00Z' }]);
    expect(ok.txQueries.find((q) => q.includes('INSERT INTO'))).toContain('INSERT INTO vocab_reviews');
    expect(ok.txQueries.join('\n')).not.toContain('practice_set_reviews');
  });
});
