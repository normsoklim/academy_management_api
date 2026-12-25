import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

import { QuizzesController } from './quizzes.controller.js';
import { QuizzesService } from './quizzes.service.js';

import { Quiz } from '../entities/quiz.entity.js';
import { QuizQuestion } from '../entities/quiz-question.entity.js';
import { QuizQuestionOption } from '../entities/quiz-question-option.entity.js';
import { QuizQuestionMap } from './entities/quiz-question-map.entity.js';
import { QuizAttempt } from '../entities/quiz-attempt.entity.js';
import { QuizAttemptQuestion } from './entities/quiz-attempt-question.entity.js';
import { QuizAnswer } from '../entities/quiz-answer.entity.js';
import { QuizAttemptSelectedOption } from './entities/quiz-attempt-selected-option.entity.js';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      Quiz,
      QuizQuestion,
      QuizQuestionOption,
      QuizQuestionMap,
      QuizAttempt,
      QuizAttemptQuestion,
      QuizAnswer,
      QuizAttemptSelectedOption,
    ]),
  ],
  controllers: [QuizzesController],
  providers: [QuizzesService],
  exports: [QuizzesService],
})
export class QuizzesModule {}
