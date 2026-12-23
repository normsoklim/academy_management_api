export interface CertificateOverview {
  totalCertificates: number;
  issuedCertificates: number;
  revokedCertificates: number;
  pendingCertificates: number;
  distinctStudents: number;
}

export interface CertificateTrend {
  period: string;
  totalIssued: number;
}

export interface CertificateStatusDistribution {
  status: string;
  totalCertificates: number;
}

export interface CertificateCourseDistribution {
  courseId: string;
  courseName: string;
  totalCertificates: number;
  distinctStudents: number;
}

export interface CertificateBatchDistribution {
  batchId: string;
  batchName: string;
  totalCertificates: number;
}

export interface CertificateRevocationReport {
  totalRevoked: number;
  revocationTrends: CertificateTrend[];
}

export interface CertificateStudentDistribution {
  studentId: string;
  studentName: string;
  totalCertificates: number;
}

export interface CertificateGrowthReport {
  currentPeriod: number;
  previousPeriod: number;
  growthPercentage: number | null;
}
