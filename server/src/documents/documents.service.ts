import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Response } from 'express';
import * as path from 'path';
import { DatabaseService } from '../database/database.service';
import { CoursesService } from '../courses/courses.service';
import { contentDisposition, StorageService } from '../common/storage/storage.service';
import { AuthUser } from '../common/decorators/current-user.decorator';
import { generateId } from '../common/types/domain.types';
import { DocumentLink, normalizeDocumentLinks } from './document-links';
import { UpdateDocumentDto, UploadDocumentDto } from './dto/document.dto';

@Injectable()
export class DocumentsService {
  constructor(
    private readonly db: DatabaseService,
    private readonly coursesService: CoursesService,
    private readonly storage: StorageService,
  ) {}

  async create(
    dto: UploadDocumentDto,
    file: Express.Multer.File | undefined,
    user: AuthUser,
  ) {
    const links = normalizeDocumentLinks(dto.links);
    this.assertHasContent(Boolean(file), links);

    let storageKey: string | null = null;
    let originalFileName: string | null = null;
    let ext: string | null = null;
    let mimeType: string | null = null;
    let fileSize: number | null = null;

    if (file) {
      storageKey = `documents/${file.filename}`;
      try {
        await this.coursesService.assertCanManageCourse(dto.courseId, user);
        // On `gcs` multer only wrote a scratch copy: move it into the bucket.
        await this.storage.persistUpload(storageKey, file.path, file.mimetype || 'application/octet-stream');
      } catch (err) {
        await this.storage.deleteFile(storageKey);
        throw err;
      }
      ext = path.extname(file.originalname).toLowerCase().replace('.', '');
      originalFileName = Buffer.from(file.originalname, 'latin1').toString('utf8');
      mimeType = file.mimetype || 'application/octet-stream';
      fileSize = file.size;
    } else {
      await this.coursesService.assertCanManageCourse(dto.courseId, user);
    }

    const id = generateId('doc');
    const maxRow = await this.db.queryOne(
      'SELECT COALESCE(MAX(sort_order), -1)::int AS max_order FROM course_documents WHERE course_id = $1',
      [dto.courseId],
    );
    const nextOrder = (maxRow?.max_order ?? -1) + 1;

    return this.db.queryOne(
      `INSERT INTO course_documents
         (id, course_id, title, description, original_file_name, storage_key, file_type, mime_type, file_size, sort_order, is_free, links)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12::jsonb)
       RETURNING *`,
      [
        id,
        dto.courseId,
        dto.title.trim(),
        dto.description?.trim() || null,
        originalFileName,
        storageKey,
        ext,
        mimeType,
        fileSize,
        nextOrder,
        dto.isFree ?? false,
        JSON.stringify(links),
      ],
    );
  }

  async update(id: string, dto: UpdateDocumentDto, user: AuthUser) {
    const doc = await this.db.queryOne(
      'SELECT * FROM course_documents WHERE id = $1',
      [id],
    );
    if (!doc) {
      throw new NotFoundException('Không tìm thấy tài liệu.');
    }
    await this.coursesService.assertCanManageCourse(doc.course_id, user);

    const sets: string[] = ['updated_at = NOW()'];
    const params: any[] = [];
    let idx = 1;

    if (dto.title !== undefined) {
      sets.push(`title = $${idx++}`);
      params.push(dto.title.trim());
    }
    if (dto.description !== undefined) {
      sets.push(`description = $${idx++}`);
      params.push(dto.description.trim() || null);
    }
    if (dto.isFree !== undefined) {
      sets.push(`is_free = $${idx++}`);
      params.push(dto.isFree);
    }
    if (dto.links !== undefined) {
      const links = normalizeDocumentLinks(dto.links);
      this.assertHasContent(Boolean(doc.storage_key), links);
      sets.push(`links = $${idx++}::jsonb`);
      params.push(JSON.stringify(links));
    }

    params.push(id);
    return this.db.queryOne(
      `UPDATE course_documents SET ${sets.join(', ')} WHERE id = $${idx} RETURNING *`,
      params,
    );
  }

  async reorder(courseId: string, orderedIds: string[], user: AuthUser) {
    await this.coursesService.assertCanManageCourse(courseId, user);
    for (let i = 0; i < orderedIds.length; i++) {
      await this.db.query(
        'UPDATE course_documents SET sort_order = $1, updated_at = NOW() WHERE id = $2 AND course_id = $3',
        [i, orderedIds[i], courseId],
      );
    }
    return { reordered: true, count: orderedIds.length };
  }

  async download(docId: string, user: AuthUser | null, res: Response) {
    const doc = await this.db.queryOne(
      'SELECT * FROM course_documents WHERE id = $1',
      [docId],
    );

    if (!doc) {
      throw new NotFoundException('Không tìm thấy tài liệu.');
    }

    if (!doc.is_free) {
      const hasAccess = await this.coursesService.checkUserCourseAccess(
        doc.course_id,
        user,
      );
      if (!hasAccess) {
        throw new ForbiddenException(
          'Bạn chưa được cấp quyền tải tài liệu của khóa học này.',
        );
      }
    }

    if (!doc.storage_key) {
      throw new NotFoundException('Tài liệu này không có tệp để tải.');
    }

    const contentType = doc.mime_type || 'application/octet-stream';

    // Bucket: redirect to a short-lived signed URL that downloads under the original name.
    if (this.storage.usesSignedUrls) {
      const signed = await this.storage.getSignedReadUrl(doc.storage_key, {
        contentType,
        downloadName: doc.original_file_name,
      });
      res.setHeader('Cache-Control', 'private, no-store');
      res.redirect(302, signed.url);
      return;
    }

    res.setHeader('Content-Type', contentType);
    res.setHeader('Content-Length', await this.storage.getFileSize(doc.storage_key));
    res.setHeader('Content-Disposition', contentDisposition(doc.original_file_name));

    this.storage.pipeTo(res, doc.storage_key);
  }

  async remove(id: string, user: AuthUser) {
    const doc = await this.db.queryOne(
      'SELECT * FROM course_documents WHERE id = $1',
      [id],
    );
    if (!doc) {
      throw new NotFoundException('Không tìm thấy tài liệu.');
    }

    await this.coursesService.assertCanManageCourse(doc.course_id, user);
    if (doc.storage_key) await this.storage.deleteFile(doc.storage_key);
    await this.db.query('DELETE FROM course_documents WHERE id = $1', [id]);
    return { deleted: true, id };
  }

  /** A document is a file, one or more links, or both. */
  private assertHasContent(hasFile: boolean, links: DocumentLink[]) {
    if (!hasFile && links.length === 0) {
      throw new BadRequestException('Hãy tải một tệp hoặc thêm ít nhất một link tài liệu.');
    }
  }
}
