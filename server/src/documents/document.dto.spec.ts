import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { UpdateDocumentDto, UploadDocumentDto } from './dto/document.dto';

describe('document link DTO', () => {
  it('reads a JSON string of links from a multipart upload', async () => {
    const dto = plainToInstance(UploadDocumentDto, {
      courseId: 'course-1',
      title: 'Giáo trình',
      links: JSON.stringify([{ url: 'https://example.com/a', label: 'Bài đọc' }]),
    });
    expect(await validate(dto)).toEqual([]);
    expect(dto.links).toEqual([{ url: 'https://example.com/a', label: 'Bài đọc' }]);
  });

  it('reads a link array from a JSON update', async () => {
    const dto = plainToInstance(UpdateDocumentDto, {
      links: [{ url: 'https://example.com/b', label: 'Đề' }],
    });
    expect(await validate(dto)).toEqual([]);
    expect(dto.links).toEqual([{ url: 'https://example.com/b', label: 'Đề' }]);
  });

  it('rejects a link list that is not JSON', async () => {
    const dto = plainToInstance(UploadDocumentDto, {
      courseId: 'course-1',
      title: 'Giáo trình',
      links: 'not-json',
    });
    const errors = await validate(dto);
    expect(errors.some((e) => e.property === 'links')).toBe(true);
  });
});
