import { BadRequestException, ForbiddenException, NotFoundException } from '@nestjs/common';
import { AuthUser } from '../common/decorators/current-user.decorator';
import { Role } from '../common/types/domain.types';
import { canManageSet, canPractiseSet } from './practice-sets.rules';
import { PracticeSetsService } from './practice-sets.service';

const user = (id: string, role: Role): AuthUser => ({ id, email: `${id}@test.vn`, fullName: id, phone: null, bio: null, role });
const admin = user('admin-1', Role.ADMIN);
const owner = user('teacher-1', Role.TEACHER);
const otherTeacher = user('teacher-2', Role.TEACHER);
const student = user('student-1', Role.STUDENT);

const published = { id: 'pset-1', title: 'Số đếm', owner_id: 'teacher-1', is_published: true, quiz_mode: 'AUTO' };
const draft = { ...published, id: 'pset-2', is_published: false };

describe('practice set access rules', () => {
  it('anyone, logged out included, may practise a published set', () => {
    for (const u of [null, student, otherTeacher, owner, admin]) {
      expect(canPractiseSet(published, u)).toBe(true);
    }
  });

  it('a draft is only open to its owner teacher and admins', () => {
    expect(canPractiseSet(draft, null)).toBe(false);
    expect(canPractiseSet(draft, student)).toBe(false);
    expect(canPractiseSet(draft, otherTeacher)).toBe(false);
    expect(canPractiseSet(draft, owner)).toBe(true);
    expect(canPractiseSet(draft, admin)).toBe(true);
  });

  it('a teacher manages only their own sets, an admin every set, a student none', () => {
    expect(canManageSet(published, owner)).toBe(true);
    expect(canManageSet(published, otherTeacher)).toBe(false);
    expect(canManageSet(published, admin)).toBe(true);
    expect(canManageSet({ ...published, owner_id: 'student-1' }, student)).toBe(false);
    expect(canManageSet(published, null)).toBe(false);
  });
});

describe('PracticeSetsService', () => {
  /** db mock: answers by the first matching SQL fragment; tx queries are recorded. */
  const makeService = (opts: { set?: any; wordRows?: any[]; counts?: any } = {}) => {
    const txQueries: string[] = [];
    const tx = {
      query: jest.fn().mockImplementation((sql: string) => {
        txQueries.push(sql);
        if (sql.startsWith('SELECT')) return Promise.resolve({ rows: [] });
        return Promise.resolve({ rows: [{ word_id: 'w-1', box: 2, due_at: '2026-12-03T00:00:00Z' }] });
      }),
    };
    const db = {
      queryOne: jest.fn().mockImplementation((sql: string) => {
        if (sql.includes('FROM practice_sets WHERE id = $1')) return Promise.resolve(opts.set ?? null);
        if (sql.includes('AS words')) return Promise.resolve(opts.counts ?? { words: 0, questions: 0 });
        return Promise.resolve(null);
      }),
      queryAll: jest.fn().mockImplementation((sql: string) => {
        if (sql.includes('WHERE w.id = ANY')) {
          return Promise.resolve(opts.wordRows ?? []);
        }
        return Promise.resolve([]);
      }),
      query: jest.fn().mockResolvedValue({ rows: [] }),
      withTransaction: jest.fn().mockImplementation((work: (c: any) => Promise<unknown>) => work(tx)),
    } as any;
    const storage = { deleteFile: jest.fn(), fileExists: jest.fn().mockResolvedValue(true) } as any;
    return { service: new PracticeSetsService(db, storage), db, txQueries };
  };

  it('serves a published set to a logged-out visitor', async () => {
    const { service } = makeService({ set: published });
    const res = await service.practice('pset-1', null);
    expect(res).toMatchObject({ setId: 'pset-1', title: 'Số đếm', quizMode: 'AUTO', words: [], manualQuestions: [] });
  });

  it('hides a draft from visitors, students and other teachers, but not from its owner or an admin', async () => {
    const { service } = makeService({ set: draft });
    for (const u of [null, student, otherTeacher]) {
      await expect(service.practice('pset-2', u)).rejects.toThrow(NotFoundException);
    }
    await expect(service.practice('pset-2', owner)).resolves.toMatchObject({ setId: 'pset-2' });
    await expect(service.practice('pset-2', admin)).resolves.toMatchObject({ setId: 'pset-2' });
  });

  it('saves set-word reviews in practice_set_reviews, never in vocab_reviews', async () => {
    const { service, txQueries } = makeService({ wordRows: [{ id: 'w-1', owner_id: 'teacher-1', is_published: true }] });
    const res = await service.saveReviews(student, { results: [{ wordId: 'w-1', outcome: 'remembered' }] });
    expect(res.saved).toEqual([{ wordId: 'w-1', box: 2, dueAt: '2026-12-03T00:00:00Z' }]);
    const insert = txQueries.find((q) => q.includes('INSERT INTO'))!;
    expect(insert).toContain('INSERT INTO practice_set_reviews');
    expect(insert).toContain('ON CONFLICT (user_id, word_id)');
    expect(txQueries.join('\n')).not.toContain('vocab_reviews');
  });

  it('refuses reviews for words of a draft set or unknown words', async () => {
    const drafted = makeService({ wordRows: [{ id: 'w-1', owner_id: 'teacher-1', is_published: false }] });
    await expect(
      drafted.service.saveReviews(student, { results: [{ wordId: 'w-1', outcome: 'remembered' }] }),
    ).rejects.toThrow(ForbiddenException);

    const unknown = makeService({ wordRows: [] });
    await expect(
      unknown.service.saveReviews(student, { results: [{ wordId: 'lesson-word', outcome: 'forgot' }] }),
    ).rejects.toThrow(ForbiddenException);
    expect(unknown.db.withTransaction).not.toHaveBeenCalled();
  });

  it('lets only the owner teacher or an admin edit a set', async () => {
    const { service } = makeService({ set: published });
    await expect(service.update('pset-1', { title: 'Đổi tên' }, otherTeacher)).rejects.toThrow(ForbiddenException);
    await expect(service.saveWords('pset-1', { items: [] }, otherTeacher)).rejects.toThrow(ForbiddenException);
    await expect(service.remove('pset-1', otherTeacher)).rejects.toThrow(ForbiddenException);
  });

  it('refuses to publish a set without words or questions', async () => {
    const { service } = makeService({ set: draft, counts: { words: 0, questions: 0 } });
    await expect(service.update('pset-2', { isPublished: true }, owner)).rejects.toThrow(BadRequestException);
  });
});
