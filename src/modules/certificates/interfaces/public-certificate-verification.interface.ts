import { CertificateType } from '../enums/certificate-type.enum.js';
import { CertificateVerificationStatus } from '../enums/certificate-verification-status.enum.js';

export interface PublicCertificateDetails {
  certificateNumber: string;
  certificateType: CertificateType;
  studentName: string;
  courseName: string;
  batchCode: string | null;
  completionDate: string;
  issuedAt: Date;
  expiresAt: Date | null;
}

export interface PublicCertificateVerificationResult {
  valid: boolean;
  status: CertificateVerificationStatus;
  certificate: PublicCertificateDetails | null;
}
