import {
  BadRequestException,
  Injectable,
} from '@nestjs/common';
import * as Handlebars from 'handlebars';

import {
  NOTIFICATION_TEMPLATE_VARIABLES,
} from './constants/notification-template-variables.js';

export interface CompiledTemplate {
  subject?: string | null;
  title?: string | null;
  message?: string | null;
  html?: string | null;
}

@Injectable()
export class NotificationTemplateRendererService {
  render(
    templateKey: string,
    template: {
      subject?: string | null;
      titleTemplate?: string | null;
      bodyTemplate?: string | null;
      htmlTemplate?: string | null;
    },
    data: Record<string, unknown>,
  ): CompiledTemplate {
    const allowedVariables =
      NOTIFICATION_TEMPLATE_VARIABLES[templateKey];

    if (!allowedVariables) {
      throw new BadRequestException(
        'Unknown notification template key.',
      );
    }

    const suppliedVariables = Object.keys(data ?? {});

    const invalidVariables = suppliedVariables.filter(
      (key) => !allowedVariables.includes(key),
    );

    if (invalidVariables.length > 0) {
      throw new BadRequestException(
        `Unsupported template variables: ${invalidVariables.join(', ')}`,
      );
    }

    try {
      const compile = (source?: string | null): string | null => {
        if (!source) {
          return null;
        }

        return Handlebars.compile(source, {
          strict: true,
          noEscape: false,
        })(data ?? {});
      };

      return {
        subject: compile(template.subject),
        title: compile(template.titleTemplate),
        message: compile(template.bodyTemplate),
        html: compile(template.htmlTemplate),
      };
    } catch {
      throw new BadRequestException(
        'Unable to render notification template. Check the template syntax and required variables.',
      );
    }
  }
}
