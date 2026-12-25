import type { EntityManager } from 'typeorm';

import { CourseCategory } from '../../modules/courses/entities/course-category.entity.js';
import { Course } from '../../modules/courses/entities/course.entity.js';
import { CourseLevel } from '../../modules/courses/enums/course-level.enum.js';
import { CourseStatus } from '../../modules/courses/enums/course-status.enum.js';
import { CourseCurrency } from '../../modules/courses/enums/course-currency.enum.js';
import { Batch } from '../../modules/batches/entities/batch.entity.js';
import { BatchStatus } from '../../modules/batches/enums/batch-status.enum.js';
import { Student } from '../../modules/students/entities/student.entity.js';
import { StudentGender } from '../../modules/students/enums/student-gender.enum.js';
import { StudentStatus } from '../../modules/students/enums/student-status.enum.js';
import { StudentRegistrationSource } from '../../modules/students/enums/student-registration-source.enum.js';
import { Enrollment } from '../../modules/enrollments/entities/enrollment.entity.js';
import { EnrollmentStatus } from '../../modules/enrollments/enums/enrollment-status.enum.js';
import { EnrollmentSource } from '../../modules/enrollments/enums/enrollment-source.enum.js';
import { Invoice } from '../../modules/invoices/entities/invoice.entity.js';
import { InvoiceStatus } from '../../modules/invoices/enums/invoice-status.enum.js';

/**
 * Seed test data for Bakong KHQR payment verification testing.
 *
 * Creates a complete chain:
 *   CourseCategory → Course (price: 0.10 USD) → Batch → Student → Enrollment → Invoice (totalAmount: 0.10 USD)
 *
 * The invoice is ISSUED with an outstanding balance, so it appears as payable
 * in the Bakong KHQR test panel. The amount matches the course price exactly
 * (0.1 USD), which is useful for testing small-amount KHQR payments.
 */
export async function seedBakongTestData(
  manager: EntityManager,
): Promise<void> {
  // 1. Course Category
  const categoryRepo = manager.getRepository(CourseCategory);
  let category = await categoryRepo.findOne({
    where: { code: 'TEST_BAKONG' },
  });
  if (!category) {
    category = categoryRepo.create({
      name: 'Bakong Test Category',
      code: 'TEST_BAKONG',
      description: 'Category for Bakong KHQR test data',
      isActive: true,
    });
    await categoryRepo.save(category);
  }

  // 2. Course with 0.10 USD price
  const courseRepo = manager.getRepository(Course);
  let course = await courseRepo.findOne({
    where: { courseCode: 'BAKONG_TEST_01' },
  });
  if (!course) {
    course = courseRepo.create({
      courseCode: 'BAKONG_TEST_01',
      categoryId: category.id,
      title: 'Bakong KHQR Test Course (0.10 USD)',
      slug: 'bakong-khqr-test-course-01',
      shortDescription: 'Test course for Bakong KHQR payment verification',
      description: 'A low-priced course (0.10 USD) for testing Bakong KHQR payment verification flow.',
      level: CourseLevel.BEGINNER,
      durationHours: 10,
      price: '0.10',
      currency: CourseCurrency.USD,
      status: CourseStatus.PUBLISHED,
    });
    await courseRepo.save(course);
  }

  // 3. Batch
  const batchRepo = manager.getRepository(Batch);
  let batch = await batchRepo.findOne({
    where: { batchCode: 'BAKONG_TEST_BATCH_01' },
  });
  if (!batch) {
    const now = new Date();
    const startDate = new Date(now.getFullYear(), now.getMonth(), 1);
    const endDate = new Date(now.getFullYear(), now.getMonth() + 3, 0);
    batch = batchRepo.create({
      batchCode: 'BAKONG_TEST_BATCH_01',
      courseId: course.id,
      name: 'Bakong KHQR Test Batch',
      description: 'Test batch for Bakong KHQR payment verification',
      startDate: startDate.toISOString().split('T')[0],
      endDate: endDate.toISOString().split('T')[0],
      enrollmentStartDate: startDate.toISOString().split('T')[0],
      enrollmentEndDate: endDate.toISOString().split('T')[0],
      capacity: 50,
      price: '0.10',
      currency: 'USD',
      status: BatchStatus.ONGOING,
      isPubliclyAvailable: true,
    });
    await batchRepo.save(batch);
  }

  // 4. Student
  const studentRepo = manager.getRepository(Student);
  let student = await studentRepo.findOne({
    where: { studentCode: 'BAKONG_TEST_STUDENT_01' },
  });
  if (!student) {
    student = studentRepo.create({
      studentCode: 'BAKONG_TEST_STUDENT_01',
      firstName: 'Bakong',
      lastName: 'Test Student',
      gender: StudentGender.OTHER,
      email: 'bakong.test@example.com',
      phone: '012345678',
      status: StudentStatus.ACTIVE,
      registrationSource: StudentRegistrationSource.ADMIN,
      isGuest: false,
    });
    await studentRepo.save(student);
  }

  // 5. Enrollment
  const enrollmentRepo = manager.getRepository(Enrollment);
  let enrollment = await enrollmentRepo.findOne({
    where: { studentId: student.id, batchId: batch.id },
  });
  if (!enrollment) {
    enrollment = enrollmentRepo.create({
      enrollmentNumber: 'ENR-BAKONG-001',
      studentId: student.id,
      batchId: batch.id,
      source: EnrollmentSource.ADMIN,
      status: EnrollmentStatus.CONFIRMED,
      basePrice: '0.10',
      discountAmount: '0.00',
      finalPrice: '0.10',
      currency: 'USD',
      confirmedAt: new Date(),
    });
    await enrollmentRepo.save(enrollment);
  }

  // 6. Invoice (ISSUED with outstanding balance = 0.10 USD)
  const invoiceRepo = manager.getRepository(Invoice);
  let invoice = await invoiceRepo.findOne({
    where: { enrollmentId: enrollment.id },
  });
  if (!invoice) {
    const now = new Date();
    const dueDate = new Date(now.getFullYear(), now.getMonth() + 1, 0);
    invoice = invoiceRepo.create({
      invoiceNumber: 'INV-BAKONG-001',
      enrollmentId: enrollment.id,
      studentId: student.id,
      billToName: 'Bakong Test Student',
      billToEmail: 'bakong.test@example.com',
      invoiceDate: now.toISOString().split('T')[0],
      dueDate: dueDate.toISOString().split('T')[0],
      currency: 'USD',
      subtotal: '0.10',
      discountAmount: '0.00',
      taxAmount: '0.00',
      totalAmount: '0.10',
      status: InvoiceStatus.ISSUED,
      billingPurpose: 'enrollment_fee',
      notes: 'Test invoice for Bakong KHQR payment verification (0.10 USD)',
    });
    await invoiceRepo.save(invoice);
  }

  console.log('Bakong test data seeded successfully');
  console.log(`  Course: ${course.title} (${course.price} ${course.currency})`);
  console.log(`  Batch: ${batch.name}`);
  console.log(`  Student: ${student.firstName} ${student.lastName}`);
  console.log(`  Enrollment: ${enrollment.enrollmentNumber} (${enrollment.finalPrice} ${enrollment.currency})`);
  console.log(`  Invoice: ${invoice.invoiceNumber} (${invoice.totalAmount} ${invoice.currency}, ${invoice.status})`);
}
