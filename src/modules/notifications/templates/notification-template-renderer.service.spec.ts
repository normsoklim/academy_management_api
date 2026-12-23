import { Test, TestingModule } from '@nestjs/testing';

import { NotificationTemplateRendererService } from './notification-template-renderer.service.js';

describe('NotificationTemplateRendererService', () => {
  let service: NotificationTemplateRendererService;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [NotificationTemplateRendererService],
    }).compile();

    service = module.get<NotificationTemplateRendererService>(
      NotificationTemplateRendererService,
    );
  });

  const baseTemplate = {
    subject: 'Payment {{invoiceNumber}}',
    titleTemplate: 'Payment received',
    bodyTemplate: 'Hello {{studentName}}, your payment of {{amount}} {{currency}} has been received.',
    htmlTemplate:
      '<h2>Payment successful</h2><p>Hello {{studentName}}, your payment of {{amount}} {{currency}} has been received.</p>',
  };

  const data = {
    studentName: 'Dara',
    amount: '50.00',
    currency: 'USD',
    invoiceNumber: 'INV-2026-001',
    academyName: 'A&A Academy',
  };

  describe('render', () => {
    it('renders all fields for a known template key', () => {
      const result = service.render(
        'PAYMENT_SUCCESS',
        baseTemplate,
        data,
      );

      expect(result.subject).toBe('Payment INV-2026-001');
      expect(result.title).toBe('Payment received');
      expect(result.message).toBe(
        'Hello Dara, your payment of 50.00 USD has been received.',
      );
      expect(result.html).toContain('Hello Dara');
      expect(result.html).toContain('50.00');
    });

    it('escapes HTML in the plain-text message', () => {
      const result = service.render(
        'PAYMENT_SUCCESS',
        {
          ...baseTemplate,
          bodyTemplate: 'Hello <b>{{studentName}}</b>',
        },
        { studentName: '<script>alert(1)</script>', invoiceNumber: 'INV-1', amount: '50.00', currency: 'USD' },
      );

      expect(result.message).toBe(
        'Hello <b>&lt;script&gt;alert(1)&lt;/script&gt;</b>',
      );
    });

    it('returns null for optional fields that are not provided', () => {
      const result = service.render(
        'PAYMENT_SUCCESS',
        {
          subject: 'Payment {{invoiceNumber}}',
          titleTemplate: null,
          bodyTemplate: 'Hello {{studentName}}',
          htmlTemplate: null,
        },
        { studentName: 'Dara', invoiceNumber: 'INV-1' },
      );

      expect(result.subject).toBe('Payment INV-1');
      expect(result.title).toBeNull();
      expect(result.html).toBeNull();
    });

    it('rejects unknown template keys', () => {
      expect(() =>
        service.render('UNKNOWN_KEY', baseTemplate, data),
      ).toThrow('Unknown notification template key.');
    });

    it('rejects unsupported variables', () => {
      expect(() =>
        service.render(
          'PAYMENT_SUCCESS',
          baseTemplate,
          { ...data, unsupportedVar: 'x' },
        ),
      ).toThrow('Unsupported template variables: unsupportedVar');
    });

    it('rejects invalid Handlebars syntax', () => {
      expect(() =>
        service.render(
          'PAYMENT_SUCCESS',
          {
            ...baseTemplate,
            bodyTemplate: 'Hello {{#unclosed',
          },
          data,
        ),
      ).toThrow('Unable to render notification template.');
    });
  });
});
