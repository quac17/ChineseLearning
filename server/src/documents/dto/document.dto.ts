import { plainToInstance, Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayNotEmpty,
  IsArray,
  IsBoolean,
  IsOptional,
  IsString,
  MaxLength,
  MinLength,
  ValidateNested,
} from 'class-validator';
import { MAX_DOCUMENT_LINKS } from '../document-links';

/** Multipart upload sends the link list as a JSON string; JSON bodies send an array. */
function parseLinks(value: unknown): unknown {
  if (value == null || value === '') return undefined;
  if (typeof value !== 'string') return value;
  const trimmed = value.trim();
  if (!trimmed) return undefined;
  try {
    return JSON.parse(trimmed);
  } catch {
    return value;
  }
}

/** Nested validation only accepts class instances, so a parsed JSON array is instantiated here. */
export function asLinkDtos(value: unknown): unknown {
  const parsed = parseLinks(value);
  if (!Array.isArray(parsed)) return parsed;
  return plainToInstance(DocumentLinkDto, parsed);
}

export class DocumentLinkDto {
  @IsString({ message: 'Đường dẫn link tài liệu không hợp lệ' })
  @MaxLength(2000, { message: 'Đường dẫn link tài liệu tối đa 2000 ký tự' })
  url: string;

  @IsOptional()
  @IsString()
  @MaxLength(120, { message: 'Tên link tối đa 120 ký tự' })
  label?: string;
}

export class UploadDocumentDto {
  @IsString()
  courseId: string;

  @IsString()
  @MinLength(2, { message: 'Tiêu đề tài liệu tối thiểu 2 ký tự' })
  title: string;

  @IsOptional()
  @IsString()
  description?: string;

  @IsOptional()
  @Transform(({ value }) => value === true || value === 'true')
  @IsBoolean()
  isFree?: boolean;

  /** External academic links. Omitted means none. */
  @IsOptional()
  @Transform(({ value }) => asLinkDtos(value))
  @IsArray({ message: 'Danh sách link tài liệu không hợp lệ' })
  @ArrayMaxSize(MAX_DOCUMENT_LINKS, { message: `Mỗi tài liệu tối đa ${MAX_DOCUMENT_LINKS} link` })
  @ValidateNested({ each: true })
  @Type(() => DocumentLinkDto)
  links?: DocumentLinkDto[];
}

export class UpdateDocumentDto {
  @IsOptional()
  @IsString()
  @MinLength(2, { message: 'Tiêu đề tài liệu tối thiểu 2 ký tự' })
  title?: string;

  @IsOptional()
  @IsString()
  description?: string;

  @IsOptional()
  @Transform(({ value }) => value === true || value === 'true')
  @IsBoolean()
  isFree?: boolean;

  /** Replace the link list. An empty array clears it; omitted leaves it unchanged. */
  @IsOptional()
  @Transform(({ value }) => asLinkDtos(value))
  @IsArray({ message: 'Danh sách link tài liệu không hợp lệ' })
  @ArrayMaxSize(MAX_DOCUMENT_LINKS, { message: `Mỗi tài liệu tối đa ${MAX_DOCUMENT_LINKS} link` })
  @ValidateNested({ each: true })
  @Type(() => DocumentLinkDto)
  links?: DocumentLinkDto[];
}

export class ReorderDocumentsDto {
  @IsString()
  courseId: string;

  @IsArray()
  @ArrayNotEmpty()
  @IsString({ each: true })
  orderedIds: string[];
}
