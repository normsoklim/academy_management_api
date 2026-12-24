import { Reflector } from '@nestjs/core';

import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard.js';
import { PermissionsGuard } from '../permissions/guards/permissions.guard.js';
import { AttendanceController } from './attendance.controller.js';
import { AttendanceService } from './attendance.service.js';

describe('AttendanceController', () => {
  const reflector = new Reflector();
  const makeRequest = (userId: string) =>
    ({
      user: { id: userId, email: 'a@b.c' },
      headers: {},
      ip: '127.0.0.1',
    } as any);
  let controller: AttendanceController;
  let attendanceService: {
    createSession: ReturnType<typeof vi.fn>;
    findSessions: ReturnType<typeof vi.fn>;
    findOne: ReturnType<typeof vi.fn>;
    getSessionRecords: ReturnType<typeof vi.fn>;
    markAttendance: ReturnType<typeof vi.fn>;
    markAllPresent: ReturnType<typeof vi.fn>;
    submitSession: ReturnType<typeof vi.fn>;
    updateSession: ReturnType<typeof vi.fn>;
    cancelSession: ReturnType<typeof vi.fn>;
    patchMarkAllPresent: ReturnType<typeof vi.fn>;
    updateAttendanceRecord: ReturnType<typeof vi.fn>;
    correctAttendance: ReturnType<typeof vi.fn>;
    requestExcuse: ReturnType<typeof vi.fn>;
    approveExcuse: ReturnType<typeof vi.fn>;
    getMyRecords: ReturnType<typeof vi.fn>;
    getReport: ReturnType<typeof vi.fn>;
    getReview: ReturnType<typeof vi.fn>;
    lockSession: ReturnType<typeof vi.fn>;
    getMyExcuses: ReturnType<typeof vi.fn>;
    listExcuses: ReturnType<typeof vi.fn>;
    getExcuse: ReturnType<typeof vi.fn>;
    rejectExcuse: ReturnType<typeof vi.fn>;
    getReportOverview: ReturnType<typeof vi.fn>;
    getStudentReport: ReturnType<typeof vi.fn>;
    getAbsenceReport: ReturnType<typeof vi.fn>;
    getLateReport: ReturnType<typeof vi.fn>;
    getCourseReport: ReturnType<typeof vi.fn>;
    getBatchReport: ReturnType<typeof vi.fn>;
    getTrainerReport: ReturnType<typeof vi.fn>;
    getTrends: ReturnType<typeof vi.fn>;
  };

  beforeEach(() => {
    attendanceService = {
      createSession: vi.fn(),
      findSessions: vi.fn(),
      findOne: vi.fn(),
      getSessionRecords: vi.fn(),
      markAttendance: vi.fn(),
      markAllPresent: vi.fn(),
      submitSession: vi.fn(),
      updateSession: vi.fn(),
      cancelSession: vi.fn(),
      patchMarkAllPresent: vi.fn(),
      updateAttendanceRecord: vi.fn(),
      correctAttendance: vi.fn(),
      getReview: vi.fn(),
      lockSession: vi.fn(),
      getMyExcuses: vi.fn(),
      listExcuses: vi.fn(),
      getExcuse: vi.fn(),
      rejectExcuse: vi.fn(),
      getReportOverview: vi.fn(),
      getStudentReport: vi.fn(),
      getAbsenceReport: vi.fn(),
      getLateReport: vi.fn(),
      getCourseReport: vi.fn(),
      getBatchReport: vi.fn(),
      getTrainerReport: vi.fn(),
      getTrends: vi.fn(),
      requestExcuse: vi.fn(),
      approveExcuse: vi.fn(),
      getMyRecords: vi.fn(),
      getReport: vi.fn(),
    };
    controller = new AttendanceController(
      attendanceService as unknown as AttendanceService,
    );
  });

  it('protects the controller with JWT authentication and permissions', () => {
    const guards = Reflect.getMetadata(
      '__guards__',
      AttendanceController,
    ) as unknown[];

    expect(guards).toEqual([JwtAuthGuard, PermissionsGuard]);
  });

  it.each([
    ['createSession', 'attendance.create'],
    ['findSessions', 'attendance.read'],
    ['findSession', 'attendance.read'],
    ['getSessionRecords', 'attendance.read'],
    ['markAttendance', 'attendance.update'],
    ['markAllPresent', 'attendance.update'],
    ['submitSession', 'attendance.submit'],
    ['updateSession', 'attendance.update'],
    ['cancelSession', 'attendance.update'],
    ['patchMarkAllPresent', 'attendance.update'],
    ['getReview', 'attendance.read'],
    ['lockSession', 'attendance.update'],
    ['updateAttendanceRecord', 'attendance.update'],
    ['correctAttendance', 'attendance.correct'],
    ['requestExcuse', 'attendance.excuse.request'],
    ['approveExcuse', 'attendance.excuse.approve'],
    ['getMyRecords', 'attendance.read'],
    ['getReport', 'attendance.reports.read'],
  ] as const)('%s requires %s', (method, permission) => {
    const handler = AttendanceController.prototype[method];
    const permissions = reflector.getAllAndOverride<string[]>(
      'required_permissions',
      [handler, AttendanceController],
    );

    expect(permissions).toContain(permission);
  });

  it('exposes the expected endpoints', () => {
    const actual = Object.getOwnPropertyNames(AttendanceController.prototype);

    const expected = [
      'approveExcuse',
      'cancelSession',
      'constructor',
      'correctAttendance',
      'createSession',
      'findSession',
      'findSessions',
      'getMyRecords',
      'getReport',
      'getSessionRecords',
      'markAllPresent',
      'markAttendance',
      'patchMarkAllPresent',
      'getReview',
      'lockSession',
      'requestExcuse',
      'submitSession',
      'updateAttendanceRecord',
      'updateSession',
      'getReportOverview',
      'getStudentReport',
      'getAbsenceReport',
      'getLateReport',
      'getCourseReport',
      'getBatchReport',
      'getTrainerReport',
      'getTrends',
    ];

    for (const method of expected) {
      expect(actual).toContain(method);
    }
  });

  it('createSession forwards dto, actor id and request info to the service', async () => {
    const dto = { batchId: 'batch-1', classDate: '2026-12-23' };
    const request = makeRequest('user-1');
    attendanceService.createSession.mockResolvedValue({ id: 's-1' });

    await controller.createSession(dto as any, request);

    expect(attendanceService.createSession).toHaveBeenCalledWith(
      dto,
      'user-1',
      expect.objectContaining({ requestId: null }),
    );
  });

  it('findSessions forwards query and actor id to the service', async () => {
    const query = { page: 1, limit: 10 };
    const request = makeRequest('user-1');
    attendanceService.findSessions.mockResolvedValue({ data: [], pagination: {} });

    await controller.findSessions(query, request);

    expect(attendanceService.findSessions).toHaveBeenCalledWith(query, 'user-1');
  });

  it('findSession forwards id and actor id to the service', async () => {
    const request = makeRequest('user-1');
    attendanceService.findOne.mockResolvedValue({ id: 's-1' });

    await controller.findSession('s-1', request);

    expect(attendanceService.findOne).toHaveBeenCalledWith('s-1', 'user-1');
  });

  it('getSessionRecords forwards session id, query and actor id', async () => {
    const query = { page: 1, limit: 50 };
    const request = makeRequest('user-1');
    attendanceService.getSessionRecords.mockResolvedValue({});

    await controller.getSessionRecords('s-1', query, request);

    expect(attendanceService.getSessionRecords).toHaveBeenCalledWith(
      's-1',
      'user-1',
      query,
    );
  });

  it('markAttendance merges the session id from the route into the dto', async () => {
    const dto = { records: [{ studentId: 's-1', status: 'PRESENT' }] };
    const request = makeRequest('user-1');
    attendanceService.markAttendance.mockResolvedValue({});

    await controller.markAttendance('s-1', dto as any, request);

    expect(attendanceService.markAttendance).toHaveBeenCalledWith(
      { sessionId: 's-1', records: [{ studentId: 's-1', status: 'PRESENT' }] },
      'user-1',
      expect.anything(),
    );
  });

  it('markAllPresent forwards session id and actor id', async () => {
    const request = makeRequest('user-1');
    attendanceService.markAllPresent.mockResolvedValue({});

    await controller.markAllPresent('s-1', request);

    expect(attendanceService.markAllPresent).toHaveBeenCalledWith(
      's-1',
      'user-1',
      expect.anything(),
    );
  });

  it('submitSession merges the session id from the route into the dto', async () => {
    const dto = { note: 'done' };
    const request = makeRequest('user-1');
    attendanceService.submitSession.mockResolvedValue({});

    await controller.submitSession('s-1', dto as any, request);

    expect(attendanceService.submitSession).toHaveBeenCalledWith(
      { sessionId: 's-1', note: 'done' },
      'user-1',
      expect.anything(),
    );
  });

  it('updateSession merges the session id from the route into the dto', async () => {
    const dto = { sessionTitle: 'Updated', notes: 'note' };
    const request = makeRequest('user-1');
    attendanceService.updateSession.mockResolvedValue({});

    await controller.updateSession('s-1', dto as any, request);

    expect(attendanceService.updateSession).toHaveBeenCalledWith(
      's-1',
      { sessionTitle: 'Updated', notes: 'note' },
      'user-1',
      expect.anything(),
    );
  });

  it('patchMarkAllPresent forwards session id, dto and actor id', async () => {
    const dto = { remarks: 'Morning class' };
    const request = makeRequest('user-1');
    attendanceService.markAllPresent.mockResolvedValue({});

    await controller.patchMarkAllPresent('s-1', dto as any, request);

    expect(attendanceService.markAllPresent).toHaveBeenCalledWith(
      's-1',
      'user-1',
      expect.anything(),
      dto,
    );
  });

  it('getReview forwards session id and actor id', async () => {
    const request = makeRequest('user-1');
    attendanceService.getReview.mockResolvedValue({});

    await controller.getReview('s-1', request);

    expect(attendanceService.getReview).toHaveBeenCalledWith(
      's-1',
      'user-1',
    );
  });

  it('lockSession forwards session id and actor id', async () => {
    const request = makeRequest('user-1');
    attendanceService.lockSession.mockResolvedValue({});

    await controller.lockSession('s-1', request);

    expect(attendanceService.lockSession).toHaveBeenCalledWith(
      's-1',
      'user-1',
      expect.anything(),
    );
  });

  it('getMyExcuses forwards actor id to the service', async () => {
    const request = makeRequest('user-1');
    attendanceService.getMyExcuses.mockResolvedValue([]);

    await controller.getMyExcuses(request);

    expect(attendanceService.getMyExcuses).toHaveBeenCalledWith('user-1');
  });

  it('listExcuses forwards query and actor id', async () => {
    const query = { status: 'PENDING' } as any;
    const request = makeRequest('user-1');
    attendanceService.listExcuses.mockResolvedValue({ data: [], pagination: {} });

    await controller.listExcuses(query, request);

    expect(attendanceService.listExcuses).toHaveBeenCalledWith(
      query,
      'user-1',
    );
  });

  it('getExcuse forwards excuse id and actor id', async () => {
    const request = makeRequest('user-1');
    attendanceService.getExcuse.mockResolvedValue({});

    await controller.getExcuse('e-1', request);

    expect(attendanceService.getExcuse).toHaveBeenCalledWith('e-1', 'user-1');
  });

  it('rejectExcuse forwards excuse id, dto and actor id', async () => {
    const dto = { reviewNote: 'Not valid' };
    const request = makeRequest('user-1');
    attendanceService.rejectExcuse.mockResolvedValue({});

    await controller.rejectExcuse('e-1', dto as any, request);

    expect(attendanceService.rejectExcuse).toHaveBeenCalledWith(
      'e-1',
      'user-1',
      dto,
      expect.anything(),
    );
  });

  it('getReportOverview forwards query and actor id', async () => {
    const query = { fromDate: '2026-12-01', toDate: '2026-12-31' } as any;
    const request = makeRequest('user-1');
    attendanceService.getReportOverview.mockResolvedValue({});

    await controller.getReportOverview(query, request);

    expect(attendanceService.getReportOverview).toHaveBeenCalledWith(
      query,
      'user-1',
    );
  });

  it('getStudentReport forwards student id, query and actor id', async () => {
    const query = { fromDate: '2026-12-01' } as any;
    const request = makeRequest('user-1');
    attendanceService.getStudentReport.mockResolvedValue({});

    await controller.getStudentReport('s-1', query, request);

    expect(attendanceService.getStudentReport).toHaveBeenCalledWith(
      's-1',
      query,
      'user-1',
    );
  });

  it('getAbsenceReport forwards query and actor id', async () => {
    const query = { status: 'ABSENT' } as any;
    const request = makeRequest('user-1');
    attendanceService.getAbsenceReport.mockResolvedValue({});

    await controller.getAbsenceReport(query, request);

    expect(attendanceService.getAbsenceReport).toHaveBeenCalledWith(
      query,
      'user-1',
    );
  });

  it('getLateReport forwards query and actor id', async () => {
    const query = { status: 'LATE' } as any;
    const request = makeRequest('user-1');
    attendanceService.getLateReport.mockResolvedValue({});

    await controller.getLateReport(query, request);

    expect(attendanceService.getLateReport).toHaveBeenCalledWith(
      query,
      'user-1',
    );
  });

  it('getCourseReport forwards course id, query and actor id', async () => {
    const query = { fromDate: '2026-12-01' } as any;
    const request = makeRequest('user-1');
    attendanceService.getCourseReport.mockResolvedValue({});

    await controller.getCourseReport('c-1', query, request);

    expect(attendanceService.getCourseReport).toHaveBeenCalledWith(
      'c-1',
      query,
      'user-1',
    );
  });

  it('getBatchReport forwards batch id, query and actor id', async () => {
    const query = { fromDate: '2026-12-01' } as any;
    const request = makeRequest('user-1');
    attendanceService.getBatchReport.mockResolvedValue({});

    await controller.getBatchReport('b-1', query, request);

    expect(attendanceService.getBatchReport).toHaveBeenCalledWith(
      'b-1',
      query,
      'user-1',
    );
  });

  it('getTrainerReport forwards trainer id, query and actor id', async () => {
    const query = { fromDate: '2026-12-01' } as any;
    const request = makeRequest('user-1');
    attendanceService.getTrainerReport.mockResolvedValue({});

    await controller.getTrainerReport('t-1', query, request);

    expect(attendanceService.getTrainerReport).toHaveBeenCalledWith(
      't-1',
      query,
      'user-1',
    );
  });

  it('getTrends forwards query and actor id', async () => {
    const query = { fromDate: '2026-10-01', toDate: '2026-12-31' } as any;
    const request = makeRequest('user-1');
    attendanceService.getTrends.mockResolvedValue([]);

    await controller.getTrends(query, request);

    expect(attendanceService.getTrends).toHaveBeenCalledWith(
      query,
      'user-1',
    );
  });

  it('updateAttendanceRecord forwards session id, record id, dto and actor id', async () => {
    const dto = { status: 'ABSENT', arrivalTime: '2026-12-23T08:30:00+07:00', remarks: 'Late' };
    const request = makeRequest('user-1');
    attendanceService.updateAttendanceRecord.mockResolvedValue({});

    await controller.updateAttendanceRecord('s-1', 'r-1', dto as any, request);

    expect(attendanceService.updateAttendanceRecord).toHaveBeenCalledWith(
      's-1',
      'r-1',
      dto,
      'user-1',
      expect.anything(),
    );
  });

  it('cancelSession forwards session id and actor id', async () => {
    const request = makeRequest('user-1');
    attendanceService.cancelSession.mockResolvedValue({});

    await controller.cancelSession('s-1', request);

    expect(attendanceService.cancelSession).toHaveBeenCalledWith(
      's-1',
      'user-1',
      expect.anything(),
    );
  });

  it('correctAttendance merges the record id from the route into the dto', async () => {
    const dto = { status: 'PRESENT', reason: 'typo' };
    const request = makeRequest('user-1');
    attendanceService.correctAttendance.mockResolvedValue({});

    await controller.correctAttendance('r-1', dto as any, request);

    expect(attendanceService.correctAttendance).toHaveBeenCalledWith(
      { recordId: 'r-1', status: 'PRESENT', reason: 'typo' },
      'user-1',
      expect.anything(),
    );
  });

  it('requestExcuse forwards dto and actor id', async () => {
    const dto = { studentId: 's-1', reason: 'sick' };
    const request = makeRequest('user-1');
    attendanceService.requestExcuse.mockResolvedValue({});

    await controller.requestExcuse(dto as any, request);

    expect(attendanceService.requestExcuse).toHaveBeenCalledWith(
      dto,
      'user-1',
      expect.anything(),
    );
  });

  it('approveExcuse merges the excuse id from the route into the dto', async () => {
    const dto = { status: 'APPROVED' };
    const request = makeRequest('user-1');
    attendanceService.approveExcuse.mockResolvedValue({});

    await controller.approveExcuse('e-1', dto as any, request);

    expect(attendanceService.approveExcuse).toHaveBeenCalledWith(
      { excuseId: 'e-1', status: 'APPROVED' },
      'user-1',
      expect.anything(),
    );
  });

  it('getMyRecords forwards actor id to the service', async () => {
    const request = makeRequest('user-1');
    attendanceService.getMyRecords.mockResolvedValue({});

    await controller.getMyRecords(request);

    expect(attendanceService.getMyRecords).toHaveBeenCalledWith('user-1');
  });

  it('getReport forwards query and actor id', async () => {
    const query = { batchId: 'b-1' };
    const request = makeRequest('user-1');
    attendanceService.getReport.mockResolvedValue({});

    await controller.getReport(query, request);

    expect(attendanceService.getReport).toHaveBeenCalledWith(query, 'user-1');
  });
});
