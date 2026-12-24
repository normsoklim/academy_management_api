import { Injectable } from '@nestjs/common';

@Injectable()
export class AttendanceReportCalculationService {
  calculateSummary(records: { status: string | null }[]) {
    const present = records.filter((r) => r.status === 'PRESENT').length;
    const absent = records.filter((r) => r.status === 'ABSENT').length;
    const late = records.filter((r) => r.status === 'LATE').length;
    const excused = records.filter((r) => r.status === 'EXCUSED').length;
    const unmarked = records.filter((r) => r.status === null).length;

    const totalRecords = present + absent + late + excused;
    const attended = present + late;

    const attendanceRate =
      totalRecords === 0
        ? 0
        : Number(((attended / totalRecords) * 100).toFixed(2));

    return {
      totalRecords,
      present,
      absent,
      late,
      excused,
      unmarked,
      attended,
      attendanceRate,
    };
  }
}
