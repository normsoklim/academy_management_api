import { Module } from '@nestjs/common';
import { HttpModule } from '@nestjs/axios';
import { ConfigModule } from '@nestjs/config';

import { BakongService } from './bakong.service.js';

@Module({
  imports: [HttpModule, ConfigModule],
  providers: [BakongService],
  exports: [BakongService],
})
export class BakongModule {}
