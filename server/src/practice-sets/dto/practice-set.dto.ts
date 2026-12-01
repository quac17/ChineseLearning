import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsIn,
  IsOptional,
  IsString,
  MaxLength,
  MinLength,
  ValidateNested,
} from 'class-validator';
import { ReviewOutcome } from '../../practice/leitner';

export class CreatePracticeSetDto {
  @IsString()
  @MinLength(3, { message: 'Tên bộ đề cần ít nhất 3 ký tự' })
  @MaxLength(255, { message: 'Tên bộ đề tối đa 255 ký tự' })
  title: string;

  @IsOptional()
  @IsString()
  @MaxLength(2000, { message: 'Mô tả tối đa 2.000 ký tự' })
  description?: string;

  /** Program code (hsk, yct…) or empty for a set outside any program. */
  @IsOptional()
  @IsString()
  @MaxLength(20)
  module?: string | null;
}

export class UpdatePracticeSetDto {
  @IsOptional()
  @IsString()
  @MinLength(3, { message: 'Tên bộ đề cần ít nhất 3 ký tự' })
  @MaxLength(255, { message: 'Tên bộ đề tối đa 255 ký tự' })
  title?: string;

  @IsOptional()
  @IsString()
  @MaxLength(2000, { message: 'Mô tả tối đa 2.000 ký tự' })
  description?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(20)
  module?: string | null;

  @IsOptional()
  @IsBoolean({ message: 'Trạng thái xuất bản không hợp lệ' })
  isPublished?: boolean;
}

export class SetReviewResultDto {
  @IsString()
  @MaxLength(64)
  wordId: string;

  @IsIn(['remembered', 'forgot', 'quiz_correct', 'quiz_wrong'], { message: 'Kết quả ôn tập không hợp lệ' })
  outcome: ReviewOutcome;
}

export class SaveSetReviewsDto {
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(200)
  @ValidateNested({ each: true })
  @Type(() => SetReviewResultDto)
  results: SetReviewResultDto[];
}
