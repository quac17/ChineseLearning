import { BadRequestException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { Role } from '../common/types/domain.types';
import { CreateYoutubeLessonDto, UpdateLessonDto, UploadVideoLessonDto } from './dto/lesson.dto';
import { LessonsService } from './lessons.service';

describe('lesson links DTO', () => {
  it('reads a JSON string of links from a multipart video upload', async () => {
    const dto = plainToInstance(UploadVideoLessonDto, {
      courseId: 'course-1',
      title: 'Bài 1: Xin chào',
      links: JSON.stringify([{ url: 'https://example.com/ex-1', label: 'Bài tập 1' }]),
    });
    expect(await validate(dto)).toEqual([]);
    expect(dto.links).toEqual([{ url: 'https://example.com/ex-1', label: 'Bài tập 1' }]);
  });

  it('reads a link array on YouTube create and JSON update, and leaves omitted links undefined', async () => {
    const createDto = plainToInstance(CreateYoutubeLessonDto, {
      courseId: 'course-1',
      title: 'Bài 1',
      youtubeUrl: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
      links: [{ url: 'https://example.com/quizlet', label: 'Quizlet' }],
    });
    expect(await validate(createDto)).toEqual([]);
    expect(createDto.links).toEqual([{ url: 'https://example.com/quizlet', label: 'Quizlet' }]);

    const omittedDto = plainToInstance(UpdateLessonDto, { title: 'Bài 1 (sửa)' });
    expect(await validate(omittedDto)).toEqual([]);
    expect(omittedDto.links).toBeUndefined();
  });

  it('rejects non-JSON link strings and more than 10 links', async () => {
    const badJson = plainToInstance(UploadVideoLessonDto, {
      courseId: 'course-1',
      title: 'Bài 1',
      links: 'not-json',
    });
    expect((await validate(badJson)).some((e) => e.property === 'links')).toBe(true);

    const tooMany = plainToInstance(UpdateLessonDto, {
      links: Array.from({ length: 11 }, (_, i) => ({ url: `https://example.com/${i}`, label: `Link ${i}` })),
    });
    expect((await validate(tooMany)).some((e) => e.property === 'links')).toBe(true);
  });
});

describe('LessonsService lesson links', () => {
  const teacher = {
    id: 'teacher-1',
    email: 'teacher@test.vn',
    fullName: 'GV',
    phone: null,
    bio: null,
    role: Role.TEACHER,
  };

  function makeService() {
    const db = {
      query: jest.fn(),
      queryOne: jest.fn().mockImplementation(async (sql: string, params?: unknown[]) => {
        if (sql.includes('MAX(sort_order)')) return { max_order: 0 };
        if (sql.includes('SELECT * FROM lessons WHERE id')) {
          return { id: 'lesson-1', course_id: 'course-1', storage_key: null, links: [] };
        }
        return { id: 'lesson-1', sql, params };
      }),
      queryAll: jest.fn(),
    };
    const coursesService = {
      assertCanManageCourse: jest.fn().mockResolvedValue({ id: 'course-1', teacher_id: teacher.id }),
      checkUserCourseAccess: jest.fn(),
    };
    const sections = { assertSectionInCourse: jest.fn() };
    const storage = {
      persistUpload: jest.fn().mockResolvedValue(undefined),
      deleteFile: jest.fn().mockResolvedValue(undefined),
    };
    const service = new LessonsService(
      db as any,
      coursesService as any,
      sections as any,
      storage as any,
      new ConfigService(),
    );
    return { service, db, storage };
  }

  it('normalizes and stores links when creating a YouTube lesson and updating a lesson', async () => {
    const { service, db } = makeService();
    await service.createYoutubeLesson(
      {
        courseId: 'course-1',
        title: 'Bài 1',
        youtubeUrl: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
        links: [
          { url: '  https://quizlet.com/hsk1  ', label: '  Thẻ từ HSK 1  ' },
          { url: 'https://kahoot.it/challenge/123', label: '' },
        ],
      },
      teacher,
    );

    const insertCall = db.queryOne.mock.calls.find(([sql]: [string]) => sql.includes('INSERT INTO lessons'));
    expect(JSON.parse(insertCall[1][12])).toEqual([
      { url: 'https://quizlet.com/hsk1', label: 'Thẻ từ HSK 1' },
      { url: 'https://kahoot.it/challenge/123', label: 'kahoot.it' },
    ]);

    await service.updateLesson('lesson-1', { links: [] }, teacher);
    const updateCall = db.queryOne.mock.calls.find(([sql]: [string]) => sql.includes('UPDATE lessons SET'));
    expect(updateCall[0]).toContain('links = $1::jsonb');
    expect(updateCall[1]).toEqual(['[]', 'lesson-1']);
  });

  it('deletes the uploaded video file if a lesson link uses a non-http(s) scheme', async () => {
    const { service, storage } = makeService();
    const file = {
      filename: '123-abc.mp4',
      originalname: 'bai1.mp4',
      mimetype: 'video/mp4',
      size: 1024,
      path: '/tmp/123-abc.mp4',
    } as Express.Multer.File;

    await expect(
      service.createUploadedLesson(
        {
          courseId: 'course-1',
          title: 'Bài 1',
          links: [{ url: 'javascript:alert(1)', label: 'XSS' }],
        },
        file,
        teacher,
      ),
    ).rejects.toThrow(BadRequestException);

    expect(storage.deleteFile).toHaveBeenCalledWith('videos/123-abc.mp4');
  });
});
