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
 * Seed a complete course → batch → enrollment → invoice chain.
 *
 * Creates:
 *   CourseCategory → Course (price: 1.00 USD) → Batch → Student → Enrollment → Invoice (totalAmount: 1.00 USD)
 *
 * The course price is 1.00 USD and the amount flows unchanged through the
 * batch, enrollment (basePrice = finalPrice = 1.00 USD) and invoice
 * (totalAmount = 1.00 USD), so the full chain can be used to verify pricing
 * consistency end to end.
 *
 * The seed is idempotent: re-running it does not duplicate records because
 * each entity is looked up by its unique code/number before creation.
 */
export async function seedCourseBatchEnrollmentInvoice(
  manager: EntityManager,
): Promise<void> {
  // 1. Course Category
  const categoryRepo = manager.getRepository(CourseCategory);
  let category = await categoryRepo.findOne({
    where: { code: 'USD_1_COURSE' },
  });
  if (!category) {
    category = categoryRepo.create({
      name: 'USD 1.00 Course Category',
      code: 'USD_1_COURSE',
      description: 'Category for the 1.00 USD course seeding chain',
      isActive: true,
    });
    await categoryRepo.save(category);
  }

  // 2. Course with 1.00 USD price
  const courseRepo = manager.getRepository(Course);
  let course = await courseRepo.findOne({
    where: { courseCode: 'USD_1_COURSE_01' },
  });
  if (!course) {
    course = courseRepo.create({
      courseCode: 'USD_1_COURSE_01',
      categoryId: category.id,
      title: 'USD 1.00 Course',
      slug: 'usd-1-00-course',
      shortDescription: 'Course seeded at 1.00 USD for the course → batch → enrollment → invoice chain',
      description: 'A course priced at exactly 1.00 USD used to verify pricing flows through batch, enrollment and invoice.',
      level: CourseLevel.BEGINNER,
      durationHours: 20,
      price: '1.00',
      currency: CourseCurrency.USD,
      status: CourseStatus.PUBLISHED,
    });
    await courseRepo.save(course);
  }

  // 3. Batch
  const batchRepo = manager.getRepository(Batch);
  let batch = await batchRepo.findOne({
    where: { batchCode: 'USD_1_BATCH_01' },
  });
  if (!batch) {
    const now = new Date();
    const startDate = new Date(now.getFullYear(), now.getMonth(), 1);
    const endDate = new Date(now.getFullYear(), now.getMonth() + 3, 0);
    batch = batchRepo.create({
      batchCode: 'USD_1_BATCH_01',
      courseId: course.id,
      name: 'USD 1.00 Batch',
      description: 'Batch seeded for the 1.00 USD course',
      startDate: startDate.toISOString().split('T')[0],
      endDate: endDate.toISOString().split('T')[0],
      enrollmentStartDate: startDate.toISOString().split('T')[0],
      enrollmentEndDate: endDate.toISOString().split('T')[0],
      capacity: 50,
      price: '1.00',
      currency: 'USD',
      status: BatchStatus.ONGOING,
      isPubliclyAvailable: true,
    });
    await batchRepo.save(batch);
  }

  // 4. Student
  const studentRepo = manager.getRepository(Student);
  let student = await studentRepo.findOne({
    where: { studentCode: 'USD_1_STUDENT_01' },
  });
  if (!student) {
    student = studentRepo.create({
      studentCode: 'USD_1_STUDENT_01',
      firstName: 'USD',
      lastName: 'One Dollar Student',
      gender: StudentGender.OTHER,
      email: 'usd.one@example.com',
      phone: '0123456789',
      status: StudentStatus.ACTIVE,
      registrationSource: StudentRegistrationSource.ADMIN,
      isGuest: false,
    });
    await studentRepo.save(student);
  }

  // 5. Enrollment (price snapshotted at 1.00 USD)
  const enrollmentRepo = manager.getRepository(Enrollment);
  let enrollment = await enrollmentRepo.findOne({
    where: { studentId: student.id, batchId: batch.id },
  });
  if (!enrollment) {
    enrollment = enrollmentRepo.create({
      enrollmentNumber: 'ENR-USD-001',
      studentId: student.id,
      batchId: batch.id,
      source: EnrollmentSource.ADMIN,
      status: EnrollmentStatus.CONFIRMED,
      basePrice: '1.00',
      discountAmount: '0.00',
      finalPrice: '1.00',
      currency: 'USD',
      confirmedAt: new Date(),
    });
    await enrollmentRepo.save(enrollment);
  }

  // 6. Invoice (ISSUED, totalAmount = 1.00 USD)
  const invoiceRepo = manager.getRepository(Invoice);
  let invoice = await invoiceRepo.findOne({
    where: { enrollmentId: enrollment.id },
  });
  if (!invoice) {
    const now = new Date();
    const dueDate = new Date(now.getFullYear(), now.getMonth() + 1, 0);
    invoice = invoiceRepo.create({
      invoiceNumber: 'INV-USD-001',
      enrollmentId: enrollment.id,
      studentId: student.id,
      billToName: 'USD One Dollar Student',
      billToEmail: 'usd.one@example.com',
      invoiceDate: now.toISOString().split('T')[0],
      dueDate: dueDate.toISOString().split('T')[0],
      currency: 'USD',
      subtotal: '1.00',
      discountAmount: '0.00',
      taxAmount: '0.00',
      totalAmount: '1.00',
      status: InvoiceStatus.ISSUED,
      billingPurpose: 'enrollment_fee',
      notes: 'Seeded invoice for the 1.00 USD course → batch → enrollment → invoice chain',
    });
    await invoiceRepo.save(invoice);
  }

  console.log('Course → batch → enrollment → invoice seeded successfully');
  console.log(`  Course: ${course.title} (${course.price} ${course.currency})`);
  console.log(`  Batch: ${batch.name} (${batch.price} ${batch.currency})`);
  console.log(`  Student: ${student.firstName} ${student.lastName}`);
  console.log(`  Enrollment: ${enrollment.enrollmentNumber} (${enrollment.finalPrice} ${enrollment.currency})`);
  console.log(`  Invoice: ${invoice.invoiceNumber} (${invoice.totalAmount} ${invoice.currency}, ${invoice.status})`);
}
