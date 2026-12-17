import { Logger } from '@nestjs/common';

export class AppLogger {
  private static readonly logger = new Logger('A&A-AMS');

  static log(message: string, context?: string) {
    this.logger.log(message, context);
  }

  static warn(message: string, context?: string) {
    this.logger.warn(message, context);
  }

  static error(message: string, stack?: string, context?: string) {
    this.logger.error(message, stack, context);
  }

  static debug(message: string, context?: string) {
    this.logger.debug(message, context);
  }
}
