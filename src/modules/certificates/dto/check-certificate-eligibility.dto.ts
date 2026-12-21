import { IsEnum, IsUUID } from 'class-validator';
import { ApiProperty } from '@nestjs/swagger';

import { CertificateType } from '../enums/certificate-type.enum.js';

export class CheckCertificateEligibilityDto {
  @ApiProperty({ description: 'Enrollment ID', format: 'uuid' })
  @IsUUID()
  enrollmentId: string;

  @ApiProperty({ enum: CertificateType, description: 'Certificate type' })
  @IsEnum(CertificateType)
  certificateType: CertificateType;
}
