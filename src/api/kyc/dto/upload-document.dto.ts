// src/api/kyc/dto/upload-document.dto.ts
import { IsBase64, IsEnum, IsUUID, MaxLength } from 'class-validator';
import { ApiProperty } from '@nestjs/swagger';
import { MAX_DOCUMENT_BASE64_CHARS } from '../../limits';
import { DocumentType } from '../../../domain/value-objects/document-type.enum';

export class UploadDocumentRequestDto {
  @ApiProperty() @IsUUID() customerId!: string;
  @ApiProperty({ enum: DocumentType }) @IsEnum(DocumentType) documentType!: DocumentType;
  @ApiProperty({
    description:
      'Base64-encoded file bytes, at most 5 MB decoded. Sent as JSON, not multipart (see README known limitations).',
    maxLength: MAX_DOCUMENT_BASE64_CHARS,
  })
  @IsBase64()
  @MaxLength(MAX_DOCUMENT_BASE64_CHARS)
  fileBase64!: string;
}
