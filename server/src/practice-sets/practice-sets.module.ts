import { Module } from '@nestjs/common';
import { PracticeSetsController } from './practice-sets.controller';
import { PracticeSetsService } from './practice-sets.service';

/** General practice sets ("Bộ đề chung", #86): free flashcard / quiz sets outside the courses. */
@Module({
  controllers: [PracticeSetsController],
  providers: [PracticeSetsService],
})
export class PracticeSetsModule {}
