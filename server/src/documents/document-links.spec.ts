import { BadRequestException } from '@nestjs/common';
import { documentLinksForViewer, normalizeDocumentLinks } from './document-links';

describe('normalizeDocumentLinks', () => {
  it('keeps http(s) links and names a link after its host when no name is given', () => {
    expect(
      normalizeDocumentLinks([
        { url: '  https://example.com/hsk  ', label: '  Đề tham khảo  ' },
        { url: 'http://hoclieu.edu.vn/bai-1', label: '' },
        { url: '   ', label: '   ' },
      ]),
    ).toEqual([
      { url: 'https://example.com/hsk', label: 'Đề tham khảo' },
      { url: 'http://hoclieu.edu.vn/bai-1', label: 'hoclieu.edu.vn' },
    ]);
  });

  it('rejects a missing path, a non-http scheme, and more than 10 links', () => {
    expect(() => normalizeDocumentLinks([{ url: '', label: 'Bài đọc' }])).toThrow(BadRequestException);
    expect(() => normalizeDocumentLinks([{ url: 'javascript:alert(1)', label: '' }])).toThrow(BadRequestException);
    expect(() => normalizeDocumentLinks([{ url: 'not a url', label: '' }])).toThrow(BadRequestException);
    expect(() =>
      normalizeDocumentLinks(Array.from({ length: 11 }, () => ({ url: 'https://example.com', label: '' }))),
    ).toThrow(BadRequestException);
  });
});

describe('documentLinksForViewer', () => {
  const stored = [{ url: 'https://example.com/a', label: 'Bài đọc' }];

  it('hides every URL when the viewer cannot download the document', () => {
    expect(documentLinksForViewer(stored, false)).toEqual([]);
  });

  it('returns the stored links when the viewer can download', () => {
    expect(documentLinksForViewer(stored, true)).toEqual(stored);
    expect(documentLinksForViewer(null, true)).toEqual([]);
  });
});
