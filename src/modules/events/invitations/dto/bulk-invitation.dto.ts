import { IsArray, IsNotEmpty, ValidateNested } from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';

class BulkInvitationItemDto {
  @ApiProperty({ example: 'student1@example.com' })
  email: string;

  @ApiPropertyOptional({ example: 'Student One' })
  fullName?: string;
}

export class BulkInvitationDto {
  @ApiProperty({
    example: [
      { email: 'student1@example.com', fullName: 'Student One' },
      { email: 'student2@example.com', fullName: 'Student Two' },
    ],
  })
  @IsArray()
  @IsNotEmpty()
  @ValidateNested({ each: true })
  invitations: BulkInvitationItemDto[];
}
