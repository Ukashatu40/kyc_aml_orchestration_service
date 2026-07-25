// src/api/kyc/dto/upload-document.dto.ts
import { IsBase64, IsEnum, IsUUID } from 'class-validator';
import { ApiProperty } from '@nestjs/swagger';
import { DocumentType } from '../../../domain/value-objects/document-type.enum';

export class UploadDocumentRequestDto {
  @ApiProperty() @IsUUID() customerId!: string;
  @ApiProperty({ enum: DocumentType }) @IsEnum(DocumentType) documentType!: DocumentType;
  @ApiProperty({
    description:
      'Base64-encoded file bytes — see README known limitations re: true multipart support',
  })
  @IsBase64()
  fileBase64!: string;
}
