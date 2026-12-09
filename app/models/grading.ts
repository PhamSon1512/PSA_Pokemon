import { createId } from '@paralleldrive/cuid2';
import { index, integer, sqliteTable as table, text } from 'drizzle-orm/sqlite-core';
import { cards } from './card';
import { users } from './user';

export const gradingSubmissions = table(
  'grading_submissions',
  {
    id: text('id')
      .primaryKey()
      .$defaultFn(() => createId()),
    submissionNo: text('submission_no').notNull().unique(),
    userId: text('user_id')
      .notNull()
      .references(() => users.id),
    contactName: text('contact_name').notNull(),
    contactPhone: text('contact_phone').notNull(),
    contactEmail: text('contact_email'),
    shippingAddress: text('shipping_address').notNull(),
    shippingProvince: text('shipping_province').notNull().default(''),
    shippingDistrict: text('shipping_district').notNull().default(''),
    shippingWard: text('shipping_ward').notNull().default(''),
    status: text('status', {
      enum: [
        'DRAFT',
        'SUBMITTED',
        'AWAITING_CARDS',
        'RECEIVED',
        'IN_REVIEW',
        'GRADED',
        'CERTIFIED',
        'RETURNING',
        'COMPLETED',
        'REJECTED',
        'CANCELLED',
        'NEEDS_INFO',
      ],
    })
      .notNull()
      .default('DRAFT'),
    prevStatus: text('prev_status'),
    serviceLevel: text('service_level', { enum: ['STANDARD', 'EXPRESS', 'SUPER_EXPRESS'] })
      .notNull()
      .default('STANDARD'),
    serviceFee: integer('service_fee'),
    feePaid: integer('fee_paid', { mode: 'boolean' }).notNull().default(false),
    feePaidAt: integer('fee_paid_at', { mode: 'timestamp' }),
    assignedTo: text('assigned_to').references(() => users.id),
    trackingCode: text('tracking_code'),
    notes: text('notes'),
    customerNote: text('customer_note'),
    rejectReason: text('reject_reason'),
    slaDeadline: integer('sla_deadline', { mode: 'timestamp' }),
    submittedAt: integer('submitted_at', { mode: 'timestamp' }),
    receivedAt: integer('received_at', { mode: 'timestamp' }),
    completedAt: integer('completed_at', { mode: 'timestamp' }),
    createdAt: integer('created_at', { mode: 'timestamp' })
      .notNull()
      .$default(() => new Date()),
    updatedAt: integer('updated_at', { mode: 'timestamp' }),
    deletedAt: integer('deleted_at', { mode: 'timestamp' }),
    createdBy: text('created_by').references(() => users.id),
    updatedBy: text('updated_by').references(() => users.id),
  },
  (t) => [index('gs_user_id_idx').on(t.userId), index('gs_status_idx').on(t.status), index('gs_assigned_to_idx').on(t.assignedTo)],
);

export const gradingItems = table(
  'grading_items',
  {
    id: text('id')
      .primaryKey()
      .$defaultFn(() => createId()),
    submissionId: text('submission_id')
      .notNull()
      .references(() => gradingSubmissions.id, { onDelete: 'cascade' }),
    cardName: text('card_name').notNull(),
    setName: text('set_name').notNull(),
    cardNumber: text('card_number'),
    language: text('language').notNull().default('Japanese'),
    year: text('year'),
    rarity: text('rarity'),
    conditionNotes: text('condition_notes'),
    frontImageKey: text('front_image_key'),
    backImageKey: text('back_image_key'),
    itemGrade: text('item_grade'),
    gradeDetails: text('grade_details'),
    certNumber: text('cert_number').unique(),
    cardRecordId: text('card_record_id').references(() => cards.id),
    sortOrder: integer('sort_order').notNull().default(0),
    createdAt: integer('created_at', { mode: 'timestamp' })
      .notNull()
      .$default(() => new Date()),
  },
  (t) => [index('gi_submission_id_idx').on(t.submissionId)],
);

export const gradingEvents = table(
  'grading_events',
  {
    id: text('id')
      .primaryKey()
      .$defaultFn(() => createId()),
    submissionId: text('submission_id')
      .notNull()
      .references(() => gradingSubmissions.id, { onDelete: 'cascade' }),
    eventType: text('event_type').notNull(),
    payload: text('payload'),
    actorId: text('actor_id').references(() => users.id),
    actorRole: text('actor_role'),
    createdAt: integer('created_at', { mode: 'timestamp' })
      .notNull()
      .$default(() => new Date()),
  },
  (t) => [index('ge_submission_id_idx').on(t.submissionId)],
);
