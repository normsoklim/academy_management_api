export interface CertificateEligibilityReason {
  code: string;
  message: string;
}

export interface CertificateEligibilityResult {
  eligible: boolean;
  enrollmentId: string;
  certificateType: string;
  reasons: CertificateEligibilityReason[];
}
