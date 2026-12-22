import {
  Injectable,
  InternalServerErrorException,
} from '@nestjs/common';

import { ConfigService } from '@nestjs/config';

import {
  DeleteObjectCommand,
  GetObjectCommand,
  HeadObjectCommand,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';

import { getSignedUrl } from '@aws-sdk/s3-request-presigner';

@Injectable()
export class R2VideoStorageService {
  private readonly client: S3Client;
  private readonly bucket: string;

  constructor(private readonly configService: ConfigService) {
    this.bucket = this.configService.getOrThrow<string>('R2_BUCKET_NAME');

    this.client = new S3Client({
      region: 'auto',
      endpoint: this.configService.getOrThrow<string>('R2_ENDPOINT'),
      credentials: {
        accessKeyId: this.configService.getOrThrow<string>(
          'R2_ACCESS_KEY_ID',
        ),
        secretAccessKey: this.configService.getOrThrow<string>(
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
      throw new InternalServerErrorException('Unable to upload video.');
    }
  }

  async createUploadUrl(
    storageKey: string,
    contentType: string,
    expiresIn = 600,
  ): Promise<string> {
    try {
      const command = new PutObjectCommand({
        Bucket: this.bucket,
        Key: storageKey,
        ContentType: contentType,
      });

      return await getSignedUrl(this.client, command, {
        expiresIn,
      });
    } catch {
      throw new InternalServerErrorException(
        'Unable to generate video upload URL.',
      );
    }
  }

  async verifyObject(storageKey: string) {
    try {
      const command = new HeadObjectCommand({
        Bucket: this.bucket,
        Key: storageKey,
      });

      return await this.client.send(command);
    } catch {
      throw new InternalServerErrorException(
        'Unable to verify uploaded video object.',
      );
    }
  }

  async createPlaybackUrl(
    storageKey: string,
    contentType: string,
    expiresIn = 300,
  ): Promise<string> {
    try {
      const command = new GetObjectCommand({
        Bucket: this.bucket,
        Key: storageKey,
        ResponseContentType: contentType,
        ResponseContentDisposition: 'inline',
      });

      return await getSignedUrl(this.client, command, {
        expiresIn,
      });
    } catch {
      throw new InternalServerErrorException(
        'Unable to generate video playback URL.',
      );
    }
  }

  async deleteObject(storageKey: string): Promise<void> {
    try {
      await this.client.send(
        new DeleteObjectCommand({
          Bucket: this.bucket,
          Key: storageKey,
        }),
      );
    } catch {
      throw new InternalServerErrorException(
        'Unable to delete video.',
      );
    }
  }

  async getPlaybackUrl(storageKey: string): Promise<string> {
    try {
      const command = new GetObjectCommand({
        Bucket: this.bucket,
        Key: storageKey,
      });

      return await getSignedUrl(this.client, command, {
        expiresIn: 300,
      });
    } catch {
      throw new InternalServerErrorException(
        'Unable to generate video playback URL.',
      );
    }
  }

  async delete(storageKey: string): Promise<void> {
    return this.deleteObject(storageKey);
  }
}
