import {
  boolean,
  integer,
  jsonb,
  pgSequence,
  pgTable,
  serial,
  text,
  timestamp,
  uniqueIndex,
} from 'drizzle-orm/pg-core';

export const volunteerNumberSeq = pgSequence('volunteer_number_seq', {
  startWith: 1,
  increment: 1,
  cycle: false,
});

export const appSettings = pgTable('app_settings', {
  id: integer('id').primaryKey(),
  closingDate: timestamp('closing_date', { withTimezone: true }).notNull(),
  isRegistrationOpen: boolean('is_registration_open').notNull().default(true),
  welcomeNote: text('welcome_note').notNull(),
  assessmentDurationMinutes: integer('assessment_duration_minutes').notNull().default(20),
  updatedBy: text('updated_by'),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
});

export const posts = pgTable('posts', {
  id: serial('id').primaryKey(),
  code: text('code').notNull().unique(),
  name: text('name').notNull(),
  department: text('department').notNull(), // ICT | DAW | CMP | WLF
  requiresZone: boolean('requires_zone').notNull().default(false),
  requiresLga: boolean('requires_lga').notNull().default(false),
  genderRestriction: text('gender_restriction').notNull().default('any'), // any | male | female
  applicationLimit: integer('application_limit'),
  isOpen: boolean('is_open').notNull().default(true),
  sortOrder: integer('sort_order').notNull().default(0),
  acceptanceTemplate: text('acceptance_template'),
  onboardingWhatsappLink: text('onboarding_whatsapp_link'),
});

export const adminUsers = pgTable('admin_users', {
  id: serial('id').primaryKey(),
  uid: text('uid').unique(),
  email: text('email').notNull().unique(),
  fullName: text('full_name').notNull(),
  role: text('role').notNull(), // super_admin | department_reviewer | zone_coordinator
  department: text('department'), // ICT | DAW | CMP | WLF
  zoneCode: text('zone_code'), // A | B | C | D | E
  isActive: boolean('is_active').notNull().default(true),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
});

export const questionBank = pgTable('question_bank', {
  id: serial('id').primaryKey(),
  category: text('category').notNull(), // deen | ethics | role | written | experience
  postCode: text('post_code'), // null = shared across category/department
  department: text('department'), // ICT | DAW | CMP | WLF
  prompt: text('prompt').notNull(),
  options: jsonb('options').$type<string[]>(),
  correctIndex: integer('correct_index'), // NEVER sent to browser during assessment
  sourceCitation: text('source_citation'), // Required for Deen questions
  isApproved: boolean('is_approved').notNull().default(false),
  approvedBy: text('approved_by'),
  approvedAt: timestamp('approved_at', { withTimezone: true }),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
});

export const applicants = pgTable(
  'applicants',
  {
    id: serial('id').primaryKey(),
    volunteerNumber: text('volunteer_number').notNull().unique(),
    fullName: text('full_name').notNull(),
    gender: text('gender').notNull(), // male | female
    whatsapp: text('whatsapp').notNull().unique(), // +234XXXXXXXXXX
    nyscCode: text('nysc_code').notNull().unique(), // OS/26A/1234
    lga: text('lga').notNull(),
    zoneCode: text('zone_code').notNull(), // A-E derived server-side
    institution: text('institution').notNull(),
    courseOfStudy: text('course_of_study').notNull(),
    areasOfInterest: jsonb('areas_of_interest').$type<string[]>().notNull(),
    skills: jsonb('skills').$type<string[]>().notNull(),
    weeklyAvailability: text('weekly_availability').notNull(),
    email: text('email'),
    previousExperience: text('previous_experience'),
    portfolioUrl: text('portfolio_url'),
    ndpaConsent: boolean('ndpa_consent').notNull(),
    ndpaConsentAt: timestamp('ndpa_consent_at', { withTimezone: true }).notNull(),
    firstChoicePostId: integer('first_choice_post_id')
      .references(() => posts.id)
      .notNull(),
    firstChoiceZone: text('first_choice_zone'),
    firstChoiceLga: text('first_choice_lga'),
    secondChoicePostId: integer('second_choice_post_id').references(() => posts.id),
    secondChoiceZone: text('second_choice_zone'),
    secondChoiceLga: text('second_choice_lga'),
    status: text('status').notNull().default('draft'), // draft | submitted | under_review | shortlisted | appointed | not_selected
    reviewerNotes: text('reviewer_notes'),
    acceptanceSubject: text('acceptance_subject'),
    acceptanceMessage: text('acceptance_message'),
    acceptanceWhatsappLink: text('acceptance_whatsapp_link'),
    acceptanceChannel: text('acceptance_channel'), // email | whatsapp | both | portal
    acceptanceSentAt: timestamp('acceptance_sent_at', { withTimezone: true }),
    acceptanceConfirmedAt: timestamp('acceptance_confirmed_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
    submittedAt: timestamp('submitted_at', { withTimezone: true }),
  },
  (table) => [
    uniqueIndex('applicants_whatsapp_idx').on(table.whatsapp),
    uniqueIndex('applicants_nysc_code_idx').on(table.nyscCode),
    uniqueIndex('applicants_volunteer_number_idx').on(table.volunteerNumber),
  ],
);

export const assessments = pgTable('assessments', {
  id: serial('id').primaryKey(),
  applicantId: integer('applicant_id')
    .references(() => applicants.id)
    .notNull(),
  attemptNumber: integer('attempt_number').notNull().default(1),
  isActive: boolean('is_active').notNull().default(true),
  resetReason: text('reset_reason'),
  resetBy: text('reset_by'),
  startedAt: timestamp('started_at', { withTimezone: true }).notNull(),
  expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
  submittedAt: timestamp('submitted_at', { withTimezone: true }),
  autoSubmitted: boolean('auto_submitted').notNull().default(false),
  tabSwitchCount: integer('tab_switch_count').notNull().default(0),
  tabSwitchEvents: jsonb('tab_switch_events').$type<Array<{ at: string }>>().notNull().default([]),
  deenQuestionIds: jsonb('deen_question_ids').$type<number[]>().notNull(),
  ethicsQuestionIds: jsonb('ethics_question_ids').$type<number[]>().notNull(),
  roleQuestionIds: jsonb('role_question_ids').$type<number[]>().notNull(),
  writtenQuestionId: integer('written_question_id').notNull(),
  experienceQuestionIds: jsonb('experience_question_ids').$type<number[]>().notNull(),
  // Maps questionId (string key) -> shuffled original option indices (e.g. [2, 0, 3, 1])
  optionOrders: jsonb('option_orders').$type<Record<string, number[]>>().notNull(),
  // Maps questionId (string key) -> selected original option index (number) or text answer (string)
  answers: jsonb('answers').$type<Record<string, number | string>>().notNull().default({}),
  deenScore: integer('deen_score').notNull().default(0),
  ethicsScore: integer('ethics_score').notNull().default(0),
  roleScore: integer('role_score').notNull().default(0),
  objectiveTotal: integer('objective_total').notNull().default(0),
  rubricUnderstanding: integer('rubric_understanding'),
  rubricPracticality: integer('rubric_practicality'),
  rubricConduct: integer('rubric_conduct'),
  rubricClarity: integer('rubric_clarity'),
  writtenScore: integer('written_score'),
  totalScore: integer('total_score'),
  gradedBy: text('graded_by'),
  gradedAt: timestamp('graded_at', { withTimezone: true }),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
});

export const auditLogs = pgTable('audit_logs', {
  id: serial('id').primaryKey(),
  actorEmail: text('actor_email').notNull(),
  actorRole: text('actor_role').notNull(),
  action: text('action').notNull(),
  entityType: text('entity_type').notNull(),
  entityId: text('entity_id'),
  details: jsonb('details').$type<Record<string, unknown>>(),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
});
