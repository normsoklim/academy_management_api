import {
  Injectable,
  InternalServerErrorException,
} from '@nestjs/common';

import { ConfigService } from '@nestjs/config';

import {
  DeleteObjectCommand,
  GetObjectCommand,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';

import { getSignedUrl } from '@aws-sdk/s3-request-presigner';

@Injectable()
export class LearningMaterialStorageService {
  private readonly client: S3Client;
  private readonly bucket: string;
  private readonly endpoint: string;

  constructor(
    private readonly configService: ConfigService,
  ) {
    const accountId =
      this.configService.getOrThrow<string>('R2_ACCOUNT_ID');

    this.bucket =
      this.configService.getOrThrow<string>('R2_BUCKET_NAME');

    this.endpoint = `https://${accountId}.r2.cloudflarestorage.com`;

    this.client = new S3Client({
      region: 'auto',

      endpoint: this.endpoint,

      credentials: {
        accessKeyId:
          this.configService.getOrThrow<string>(
            'R2_ACCESS_KEY_ID',
          ),

        secretAccessKey:
          this.configService.getOrThrow<string>(
            'R2_SECRET_ACCESS_KEY',
          ),
      },
    });
  }

  async upload(
    storageKey: string,
    file: Express.Multer.File,
  ): Promise<void> {
    try {
      await this.client.send(
        new PutObjectCommand({
          Bucket: this.bucket,
          Key: storageKey,
          Body: file.buffer,
          ContentType: file.mimetype,
          ContentLength: file.size,
        }),
      );
    } catch {
      throw new InternalServerErrorException(
        'Unable to upload learning material.',
      );
    }
  }

  async getDownloadUrl(
    storageKey: string,
    filename: string,
  ): Promise<string> {
    try {
      const command = new GetObjectCommand({
        Bucket: this.bucket,
        Key: storageKey,
        ResponseContentDisposition:
          `attachment; filename="${filename.replace(/["\\\r\n]/g, '_')}"`,
      });

      return await getSignedUrl(
        this.client,
        command,
        { expiresIn: 300 },
      );
    } catch {
      throw new InternalServerErrorException(
        'Unable to generate learning material download URL.',
      );
    }
  }

  async delete(storageKey: string): Promise<void> {
    try {
      await this.client.send(
        new DeleteObjectCommand({
          Bucket: this.bucket,
          Key: storageKey,
        }),
      );
    } catch {
      throw new InternalServerErrorException(
        'Unable to delete learning material from storage.',
      );
    }
  }
}
