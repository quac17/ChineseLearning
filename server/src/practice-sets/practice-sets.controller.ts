import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Put,
  Req,
  Res,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { Request, Response } from 'express';
import { AuthUser, CurrentUser } from '../common/decorators/current-user.decorator';
import { Roles } from '../common/decorators/roles.decorator';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { OptionalJwtAuthGuard } from '../common/guards/optional-jwt-auth.guard';
import { RolesGuard } from '../common/guards/roles.guard';
import { Role } from '../common/types/domain.types';
import { SaveLessonQuizDto } from '../practice/dto/lesson-quiz.dto';
import { audioUploadInterceptorOptions } from '../vocabulary/audio-upload';
import { SaveVocabularyDto } from '../vocabulary/dto/vocabulary.dto';
import { CreatePracticeSetDto, SaveSetReviewsDto, UpdatePracticeSetDto } from './dto/practice-set.dto';
import { PracticeSetsService } from './practice-sets.service';

/**
 * General practice sets ("Bộ đề chung"). Learner routes use
 * OptionalJwtAuthGuard: published sets are free for everyone, drafts only for
 * their owner teacher or an admin. Every write needs ADMIN or TEACHER, and the
 * service checks that a teacher owns the set.
 */
@Controller('practice-sets')
export class PracticeSetsController {
  constructor(private readonly sets: PracticeSetsService) {}

  @Get()
  @UseGuards(OptionalJwtAuthGuard)
  listPublished(@CurrentUser() user: AuthUser | null) {
    return this.sets.listPublished(user);
  }

  @Get('manage')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.ADMIN, Role.TEACHER)
  listManaged(@CurrentUser() user: AuthUser) {
    return this.sets.listManaged(user);
  }

  @Get('manage/:id')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.ADMIN, Role.TEACHER)
  getManaged(@Param('id') id: string, @CurrentUser() user: AuthUser) {
    return this.sets.getManaged(id, user);
  }

  /** Logged-in learners only: logged-out visitors practise without saving. */
  @Post('reviews')
  @UseGuards(JwtAuthGuard)
  saveReviews(@Body() dto: SaveSetReviewsDto, @CurrentUser() user: AuthUser) {
    return this.sets.saveReviews(user, dto);
  }

  @Post()
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.ADMIN, Role.TEACHER)
  create(@Body() dto: CreatePracticeSetDto, @CurrentUser() user: AuthUser) {
    return this.sets.create(dto, user);
  }

  @Patch(':id')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.ADMIN, Role.TEACHER)
  update(@Param('id') id: string, @Body() dto: UpdatePracticeSetDto, @CurrentUser() user: AuthUser) {
    return this.sets.update(id, dto, user);
  }

  @Delete(':id')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.ADMIN, Role.TEACHER)
  remove(@Param('id') id: string, @CurrentUser() user: AuthUser) {
    return this.sets.remove(id, user);
  }

  /** Words, pool and manual questions for a flashcard / quiz / writing session. */
  @Get(':id/practice')
  @UseGuards(OptionalJwtAuthGuard)
  practice(@Param('id') id: string, @CurrentUser() user: AuthUser | null) {
    return this.sets.practice(id, user);
  }

  @Get(':id/words')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.ADMIN, Role.TEACHER)
  listWords(@Param('id') id: string, @CurrentUser() user: AuthUser) {
    return this.sets.listWords(id, user);
  }

  @Put(':id/words')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.ADMIN, Role.TEACHER)
  saveWords(@Param('id') id: string, @Body() dto: SaveVocabularyDto, @CurrentUser() user: AuthUser) {
    return this.sets.saveWords(id, dto, user);
  }

  @Post(':id/words/:wordId/audio')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.ADMIN, Role.TEACHER)
  @UseInterceptors(FileInterceptor('file', audioUploadInterceptorOptions))
  uploadWordAudio(
    @Param('id') id: string,
    @Param('wordId') wordId: string,
    @UploadedFile() file: Express.Multer.File,
    @CurrentUser() user: AuthUser,
  ) {
    return this.sets.uploadWordAudio(id, wordId, file, user);
  }

  @Delete(':id/words/:wordId/audio')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.ADMIN, Role.TEACHER)
  removeWordAudio(@Param('id') id: string, @Param('wordId') wordId: string, @CurrentUser() user: AuthUser) {
    return this.sets.removeWordAudio(id, wordId, user);
  }

  /** Same access as the set: anyone for a published set. */
  @Get(':id/words/:wordId/audio')
  @UseGuards(OptionalJwtAuthGuard)
  serveWordAudio(
    @Param('id') id: string,
    @Param('wordId') wordId: string,
    @CurrentUser() user: AuthUser | null,
    @Req() req: Request,
    @Res() res: Response,
  ) {
    return this.sets.serveWordAudio(id, wordId, user, req, res);
  }

  @Get(':id/quiz')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.ADMIN, Role.TEACHER)
  getQuiz(@Param('id') id: string, @CurrentUser() user: AuthUser) {
    return this.sets.getQuiz(id, user);
  }

  @Put(':id/quiz')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.ADMIN, Role.TEACHER)
  saveQuiz(@Param('id') id: string, @Body() dto: SaveLessonQuizDto, @CurrentUser() user: AuthUser) {
    return this.sets.saveQuiz(id, dto, user);
  }

  @Post(':id/questions/:questionId/audio')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.ADMIN, Role.TEACHER)
  @UseInterceptors(FileInterceptor('file', audioUploadInterceptorOptions))
  uploadQuestionAudio(
    @Param('id') id: string,
    @Param('questionId') questionId: string,
    @UploadedFile() file: Express.Multer.File,
    @CurrentUser() user: AuthUser,
  ) {
    return this.sets.uploadQuestionAudio(id, questionId, file, user);
  }

  @Delete(':id/questions/:questionId/audio')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.ADMIN, Role.TEACHER)
  removeQuestionAudio(@Param('id') id: string, @Param('questionId') questionId: string, @CurrentUser() user: AuthUser) {
    return this.sets.removeQuestionAudio(id, questionId, user);
  }

  /** Same access as the set: anyone for a published set. */
  @Get(':id/questions/:questionId/audio')
  @UseGuards(OptionalJwtAuthGuard)
  serveQuestionAudio(
    @Param('id') id: string,
    @Param('questionId') questionId: string,
    @CurrentUser() user: AuthUser | null,
    @Req() req: Request,
    @Res() res: Response,
  ) {
    return this.sets.serveQuestionAudio(id, questionId, user, req, res);
  }
}
