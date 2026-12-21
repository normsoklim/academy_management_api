import { CertificateType } from '../enums/certificate-type.enum.js';
import { CertificateIssuanceRequestStatus } from '../enums/certificate-issuance-request-status.enum.js';

export interface IssuanceRequestResult {
  id: string;
  enrollmentId: string;
  certificateType: CertificateType;
  status: CertificateIssuanceRequestStatus;
  requestedBy: string;
  requestedAt: Date;
  reviewedBy: string | null;
  reviewedAt: Date | null;
  rejectionReason: string | null;
  certificateId: string | null;
}
