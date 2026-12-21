import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { IsNull, Repository } from 'typeorm';

import { RefreshToken } from '../entities/refresh-token.entity.js';

export interface CreateRefreshTokenData {
  userId: string;
  tokenHash: string;
  expiresAt: Date;
  userAgent?: string | null;
  ipAddress?: string | null;
}

@Injectable()
export class RefreshTokensRepository {
  constructor(
    @InjectRepository(RefreshToken)
    private readonly refreshTokenRepository: Repository<RefreshToken>,
  ) {}

  async create(data: CreateRefreshTokenData): Promise<RefreshToken> {
    const token = this.refreshTokenRepository.create({
      userId: data.userId,
      tokenHash: data.tokenHash,
      expiresAt: data.expiresAt,
      userAgent: data.userAgent ?? null,
      ipAddress: data.ipAddress ?? null,
    });

    return this.refreshTokenRepository.save(token);
  }

  /**
   * Loads a refresh token by its hash, including the hidden `tokenHash`
   * column. Only the refresh/logout flows should call this.
   */
  async findByTokenHash(tokenHash: string): Promise<RefreshToken | null> {
    return this.refreshTokenRepository
      .createQueryBuilder('token')
      .addSelect('token.tokenHash')
      .where('token.tokenHash = :tokenHash', { tokenHash })
      .getOne();
  }

  async revoke(id: string, replacedByTokenId: string | null = null): Promise<void> {
    await this.refreshTokenRepository.update(id, {
      revokedAt: new Date(),
      replacedByTokenId,
    });
  }

  /**
   * Revokes every active refresh token for a user. Used on logout, password
   * reset, and when reuse of a rotated token is detected.
   */
  async revokeAllForUser(userId: string): Promise<void> {
    await this.refreshTokenRepository.update(
      { userId, revokedAt: IsNull() },
      { revokedAt: new Date() },
    );
  }
}
