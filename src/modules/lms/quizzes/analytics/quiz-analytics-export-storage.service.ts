import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

import {
  GetObjectCommand,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';

export interface SignedExportResult {
  downloadUrl: string;
  expiresAt: Date;
}

/**
 * Minimal object-storage bridge for analytics exports. Configuration is
 * resolved lazily so the application can still boot (and tests can run) when
 * Cloudflare R2 is not configured; in that case exports fall back to an inline
 * response.
 */
@Injectable()
export class QuizAnalyticsExportStorageService {
  private readonly logger = new Logger(
    QuizAnalyticsExportStorageService.name,
  );

  constructor(private readonly configService: ConfigService) {}

  isConfigured(): boolean {
    const accountId = this.configService.get<string>('R2_ACCOUNT_ID');
    const bucket = this.configService.get<string>('R2_BUCKET_NAME');
    const accessKeyId = this.configService.get<string>(
      'R2_ACCESS_KEY_ID',
    );
    const secretAccessKey = this.configService.get<string>(
      'R2_SECRET_ACCESS_KEY',
    );
    const endpoint = this.configService.get<string>('R2_ENDPOINT');

    return Boolean(
      bucket &&
        accessKeyId &&
        secretAccessKey &&
        (endpoint || accountId),
    );
  }

  private createClient(): { client: S3Client; bucket: string } {
    const bucket = this.configService.getOrThrow<string>('R2_BUCKET_NAME');
    const accountId = this.configService.get<string>('R2_ACCOUNT_ID');
    const endpoint =
      this.configService.get<string>('R2_ENDPOINT') ??
      `https://${accountId}.r2.cloudflarestorage.com`;

    const client = new S3Client({
      region: this.configService.get<string>('R2_REGION', 'auto'),
      endpoint,
      credentials: {
        accessKeyId:
          this.configService.getOrThrow<string>('R2_ACCESS_KEY_ID'),
        secretAccessKey:
          this.configService.getOrThrow<string>('R2_SECRET_ACCESS_KEY'),
      },
    });

    return { client, bucket };
  }

  async uploadAndSign(
    storageKey: string,
    buffer: Buffer,
    contentType: string,
    filename: string,
    expiresInSeconds = 300,
  ): Promise<SignedExportResult | null> {
    if (!this.isConfigured()) {
      return null;
    }

    try {
      const { client, bucket } = this.createClient();

      await client.send(
        new PutObjectCommand({
          Bucket: bucket,
          Key: storageKey,
          Body: buffer,
          ContentType: contentType,
          ContentLength: buffer.length,
          ContentDisposition: `attachment; filename="${filename.replace(/["\\\r\n]/g, '_')}"`,
        }),
      );

      const downloadUrl = await getSignedUrl(
        client,
        new GetObjectCommand({
          Bucket: bucket,
          Key: storageKey,
          ResponseContentType: contentType,
          ResponseContentDisposition: `attachment; filename="${filename.replace(/["\\\r\n]/g, '_')}"`,
        }),
        { expiresIn: expiresInSeconds },
      );

      return {
        downloadUrl,
        expiresAt: new Date(Date.now() + expiresInSeconds * 1000),
      };
    } catch (error) {
      this.logger.warn(
        `Quiz analytics export storage failed; falling back to inline response: ${
          error instanceof Error ? error.message : String(error)
        }`,
      );
      return null;
    }
  }
}
