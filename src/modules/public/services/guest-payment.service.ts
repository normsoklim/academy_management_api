import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { DataSource, EntityManager, IsNull } from 'typeorm';
import { Decimal } from 'decimal.js';

import { Enrollment } from '../../enrollments/entities/enrollment.entity.js';
import { EnrollmentStatus } from '../../enrollments/enums/enrollment-status.enum.js';
import { Payment } from '../../payments/entities/payment.entity.js';
import { PaymentMethod } from '../../payments/enums/payment-method.enum.js';
import { PaymentProvider } from '../../payments/enums/payment-provider.enum.js';
import { PaymentStatus } from '../../payments/enums/payment-status.enum.js';
import { BakongQrService } from '../../payments/bakong-qr.service.js';
import { PaywayHashService } from '../../payments/providers/payway-hash.service.js';

import type { AuditRequestInfo } from '../../../common/request-info.js';

export interface GuestPaymentInitiationResult {
  paymentId: string;
  paymentNumber: string;
  status: string;
  amount: string;
  currency: string;
  provider: string | null;
  checkoutUrl: string | null;
  qrString: string | null;
  qrImage: string | null;
  transactionReference: string | null;
  alreadyInitiated: boolean;
}

@Injectable()
export class GuestPaymentService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly bakongQrService: BakongQrService,
    private readonly paywayHashService: PaywayHashService,
    private readonly configService: ConfigService,
  ) {}

  async initiate(
    enrollmentId: string,
    provider: 'BAKONG' | 'ABA_PAYWAY',
    requestInfo: AuditRequestInfo = {},
  ): Promise<GuestPaymentInitiationResult> {
    return this.dataSource.transaction(async (manager) => {
      const enrollmentRepo = manager.getRepository(Enrollment);
      const paymentRepo = manager.getRepository(Payment);

      const enrollment = await enrollmentRepo.findOne({
        where: { id: enrollmentId, deletedAt: IsNull() },
      });

      if (!enrollment) {
        throw new NotFoundException('Registration not found.');
      }

      if (enrollment.status !== EnrollmentStatus.PENDING) {
        throw new ConflictException(
          'This registration is not awaiting payment.',
        );
      }

      const payment = await paymentRepo.findOne({
        where: {
          enrollmentId,
          deletedAt: IsNull(),
          status: PaymentStatus.PENDING,
        },
      });

      if (!payment) {
        throw new NotFoundException('Pending payment not found.');
      }

      // Zero-amount enrollment: no external payment needed.
      if (new Decimal(payment.amount).eq(0)) {
        return {
          paymentId: payment.id,
          paymentNumber: payment.paymentNumber,
          status: payment.status,
          amount: payment.amount,
          currency: payment.currency,
          provider: null,
          checkoutUrl: null,
          qrString: null,
          qrImage: null,
          transactionReference: null,
          alreadyInitiated: false,
        };
      }

      // If already initiated with a provider reference, return existing info.
      if (payment.transactionReference) {
        return {
          paymentId: payment.id,
          paymentNumber: payment.paymentNumber,
          status: payment.status,
          amount: payment.amount,
          currency: payment.currency,
          provider: payment.provider,
          checkoutUrl: null,
          qrString: null,
          qrImage: null,
          transactionReference: payment.transactionReference,
          alreadyInitiated: true,
        };
      }

      // Set the provider on the existing payment.
      const resolvedProvider =
        provider === 'BAKONG' ? PaymentProvider.BAKONG : PaymentProvider.ABA_PAYWAY;
      payment.provider = resolvedProvider;
      payment.method = PaymentMethod.KHQR;
      await paymentRepo.save(payment);

      if (resolvedProvider === PaymentProvider.BAKONG) {
        const qrResult = await this.bakongQrService.generate(
          payment.id,
          '',
          requestInfo,
        );

        return {
          paymentId: payment.id,
          paymentNumber: payment.paymentNumber,
          status: payment.status,
          amount: payment.amount,
          currency: payment.currency,
          provider: payment.provider,
          checkoutUrl: null,
          qrString: qrResult.qrString,
          qrImage: qrResult.qrImage,
          transactionReference: qrResult.transactionId,
          alreadyInitiated: false,
        };
      }

      // ABA PayWay: initiate checkout on the existing payment.
      return this.initiatePaywayCheckout(
        manager,
        payment,
        enrollment,
        requestInfo,
      );
    });
  }

  private async initiatePaywayCheckout(
    manager: EntityManager,
    payment: Payment,
    _enrollment: Enrollment,
    _requestInfo: AuditRequestInfo,
  ): Promise<GuestPaymentInitiationResult> {
    const baseUrl = this.configService.get<string>('ABA_PAYWAY_BASE_URL');
    const purchasePath = this.configService.get<string>(
      'ABA_PAYWAY_PURCHASE_URL',
    );
    const merchantId = this.configService.get<string>('ABA_PAYWAY_MERCHANT_ID');
    const apiKey = this.configService.get<string>('ABA_PAYWAY_API_KEY');

    if (!baseUrl || !purchasePath || !merchantId || !apiKey) {
      throw new BadRequestException('PayWay configuration is incomplete.');
    }

    const url = `${baseUrl}${purchasePath}`;
    const reqTime = this.paywayHashService.formatRequestTime();
    const tranId = payment.paymentNumber;

    const successUrl =
      this.configService.get<string>('ABA_PAYWAY_SUCCESS_URL', '');
    const cancelUrl =
      this.configService.get<string>('ABA_PAYWAY_CANCEL_URL', '');

    const fields = {
      req_time: reqTime,
      merchant_id: merchantId,
      tran_id: tranId,
      amount: payment.amount,
      firstname: '',
      lastname: '',
      email: '',
      phone: '',
      type: 'purchase',
      payment_option: '',
      return_url: successUrl,
      cancel_url: cancelUrl,
      continue_success_url: successUrl,
      currency: payment.currency,
    };

    const hash = this.paywayHashService.generatePurchaseHash(fields, apiKey);

    const formData = new FormData();
    for (const [key, value] of Object.entries(fields)) {
      if (value !== '') {
        formData.append(key, value);
      }
    }
    formData.append('hash', hash);

    const response = await fetch(url, {
      method: 'POST',
      body: formData,
      signal: AbortSignal.timeout(15000),
    });

    if (!response.ok) {
      throw new BadRequestException(
        `PayWay purchase failed with status ${response.status}.`,
      );
    }

    const payload = (await response.json()) as Record<string, unknown>;
    const data = (payload.data ?? payload) as Record<string, unknown>;
    const statusObject =
      typeof payload.status === 'object' && payload.status !== null
        ? (payload.status as Record<string, unknown>)
        : undefined;
    const statusCode = statusObject?.code;

    if (statusCode && statusCode !== '00') {
      const message =
        typeof statusObject?.message === 'string'
          ? statusObject.message
          : 'unknown error';
      const code = statusCode === undefined ? '' : String(statusCode);
      throw new BadRequestException(
        `PayWay purchase rejected (${code}): ${message}.`,
      );
    }

    const transactionReference =
      (data.payway_id ?? data.tran_id ?? statusObject?.tran_id ??
        payment.paymentNumber) as string;
    const checkoutUrl =
      (data.checkout_url ?? data.abapay_deeplink ?? null) as
        | string
        | null;

    // Attach the provider reference to the existing payment.
    payment.transactionReference = transactionReference;
    await manager.getRepository(Payment).save(payment);

    return {
      paymentId: payment.id,
      paymentNumber: payment.paymentNumber,
      status: payment.status,
      amount: payment.amount,
      currency: payment.currency,
      provider: payment.provider,
      checkoutUrl,
      qrString: (data.qrString ?? null) as string | null,
      qrImage: (data.qrImage ?? null) as string | null,
      transactionReference,
      alreadyInitiated: false,
    };
  }

  async getPaymentStatus(enrollmentId: string) {
    return this.dataSource.transaction(async (manager) => {
      const enrollmentRepo = manager.getRepository(Enrollment);
      const paymentRepo = manager.getRepository(Payment);

      const enrollment = await enrollmentRepo.findOne({
        where: { id: enrollmentId, deletedAt: IsNull() },
      });

      if (!enrollment) {
        throw new NotFoundException('Registration not found.');
      }

      const payment = await paymentRepo.findOne({
        where: { enrollmentId, deletedAt: IsNull() },
        order: { createdAt: 'DESC' },
      });

      if (!payment) {
        return {
          enrollmentStatus: enrollment.status,
          paymentStatus: null,
          amount: null,
          currency: null,
          paidAt: null,
        };
      }

      return {
        enrollmentStatus: enrollment.status,
        paymentStatus: payment.status,
        amount: payment.amount,
        currency: payment.currency,
        paidAt: payment.receivedAt ?? payment.verifiedAt ?? null,
      };
    });
  }
}
