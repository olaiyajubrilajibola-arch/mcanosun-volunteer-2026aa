import 'dotenv/config';
import express from 'express';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { z } from 'zod';
import { and, desc, eq, inArray, isNull, sql } from 'drizzle-orm';
import * as XLSX from 'xlsx';

import { db } from './src/db/index.ts';
import {
  adminUsers,
  appSettings,
  applicants,
  assessments,
  auditLogs,
  posts,
  questionBank,
} from './src/db/schema.ts';
import { ensureSequenceAndSeeds } from './src/db/seed.ts';
import {
  ALL_LGAS,
  ASSESSMENT_COUNTS,
  DEPARTMENT_NAMES,
  getZoneForLga,
  isValidHttpUrl,
  normalizeNigerianPhone,
  normalizeNyscCode,
  NYSC_CODE_REGEX,
  REMOVED_POST_CODES,
  RUBRIC_MAX,
  VOLUNTEER_NUMBER_REGEX,
  ZONES,
  type ApplicationStatus,
  type ZoneCode,
} from './src/shared/constants.ts';
import { getDefaultAcceptanceTemplate } from './src/shared/acceptanceTemplates.ts';
import { requireCandidate, signCandidateToken, type CandidateRequest } from './src/lib/candidateAuth.ts';
import { requireAdmin, requireSuperAdmin, type AuthRequest } from './src/middleware/auth.ts';
import { createRateLimiter } from './src/lib/rateLimit.ts';
import {
  finalizeAssessment,
  isExpiredWithGrace,
  logAdminAction,
  shuffleArray,
} from './src/lib/assessmentEngine.ts';

const app = express();
app.set('trust proxy', 1);
app.use(express.json({ limit: '1mb' }));

// Security headers (compatible with AI Studio iframe embedding — intentionally no X-Frame-Options)
app.use((_req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  next();
});

// Lazy one-time database seed/sequence bootstrap (runs on first incoming API request, never eager at startup)
let seedPromise: Promise<void> | null = null;
async function ensureReady(): Promise<void> {
  if (!seedPromise) {
    seedPromise = ensureSequenceAndSeeds().catch((err) => {
      seedPromise = null;
      throw err;
    });
  }
  await seedPromise;
}

app.get('/api/health', (_req, res) => {
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
  res.json({ ok: true });
});

app.use('/api', async (req, res, next) => {
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
  try {
    await ensureReady();
    next();
  } catch (err) {
    console.error('Database initialization warning:', err);
    // Allow read-only public config to still attempt querying an already-seeded DB
    if (req.method === 'GET' && req.path === '/public/config') {
      next();
      return;
    }
    res.status(503).json({ error: 'The portal is temporarily unavailable. Please try again shortly.' });
  }
});

// Rate limiters
const registerLimiter = createRateLimiter({
  name: 'register',
  max: 12,
  windowMs: 15 * 60 * 1000,
  message: 'Too many registration attempts from this device. Please try again in a few minutes.',
});
const resumeLimiter = createRateLimiter({
  name: 'resume',
  max: 20,
  windowMs: 10 * 60 * 1000,
  message: 'Too many lookup attempts. Please wait a moment and try again.',
});
const answerLimiter = createRateLimiter({
  name: 'answers',
  max: 180,
  windowMs: 5 * 60 * 1000,
});
const adminLimiter = createRateLimiter({
  name: 'admin',
  max: 180,
  windowMs: 5 * 60 * 1000,
});

// Helper: verify if an admin profile can access a given applicant row
function canAccessApplicant(
  admin: NonNullable<AuthRequest['adminProfile']>,
  applicant: { zoneCode: string },
  firstChoiceDept: string,
): boolean {
  if (admin.role === 'super_admin') return true;
  if (admin.role === 'department_reviewer') {
    return !!admin.department && admin.department === firstChoiceDept;
  }
  if (admin.role === 'zone_coordinator') {
    return !!admin.zoneCode && admin.zoneCode === applicant.zoneCode;
  }
  return false;
}

// =========================================================================
// PUBLIC ROUTES
// =========================================================================

app.get('/api/public/config', async (_req, res) => {
  try {
    const [settingsRows, postRows, countsRows, approvedCountsRows] = await Promise.all([
      db.select().from(appSettings).where(eq(appSettings.id, 1)).limit(1),
      db.select().from(posts).orderBy(posts.sortOrder),
      db
        .select({
          postId: applicants.firstChoicePostId,
          count: sql<number>`count(*)::int`,
        })
        .from(applicants)
        .groupBy(applicants.firstChoicePostId),
      db
        .select({
          category: questionBank.category,
          department: questionBank.department,
          count: sql<number>`count(*)::int`,
        })
        .from(questionBank)
        .where(eq(questionBank.isApproved, true))
        .groupBy(questionBank.category, questionBank.department),
    ]);

    const settings = settingsRows[0];
    const countMap = new Map<number, number>();
    for (const row of countsRows) {
      countMap.set(row.postId, row.count);
    }

    const approvedDeen = approvedCountsRows.find((r) => r.category === 'deen')?.count ?? 0;
    const approvedEthics = approvedCountsRows.find((r) => r.category === 'ethics')?.count ?? 0;
    const approvedExp = approvedCountsRows.find((r) => r.category === 'experience')?.count ?? 0;

    const now = Date.now();
    const isPastClosing = settings ? now > new Date(settings.closingDate).getTime() : false;

    res.json({
      settings: settings
        ? {
            closingDate: settings.closingDate,
            isRegistrationOpen: settings.isRegistrationOpen && !isPastClosing,
            isPastClosing,
            welcomeNote: settings.welcomeNote,
            assessmentDurationMinutes: settings.assessmentDurationMinutes,
          }
        : null,
      zones: ZONES,
      posts: postRows
        .filter((p) => !REMOVED_POST_CODES.has(p.code))
        .map((p) => {
          const currentCount = countMap.get(p.id) ?? 0;
          const limitReached = p.applicationLimit !== null && currentCount >= p.applicationLimit;
          return {
            id: p.id,
            code: p.code,
            name: p.name,
            department: p.department,
            requiresZone: p.requiresZone,
            requiresLga: p.requiresLga,
            genderRestriction: p.genderRestriction,
            applicationLimit: p.applicationLimit,
            isOpen: p.isOpen,
            sortOrder: p.sortOrder,
            currentCount,
            limitReached,
            available: p.isOpen && !limitReached,
          };
        }),
      questionReadiness: {
        deenApproved: approvedDeen,
        ethicsApproved: approvedEthics,
        experienceApproved: approvedExp,
      },
    });
  } catch (err) {
    console.error('Error loading public config:', err);
    res.status(500).json({ error: 'Unable to load portal details. Please refresh.' });
  }
});

const registerSchema = z.object({
  fullName: z.string().trim().min(3, 'Please enter your full name.').max(120),
  gender: z.enum(['male', 'female']),
  whatsapp: z.string().trim().min(8).max(25),
  nyscCode: z.string().trim().min(8).max(20),
  lga: z.string().trim().refine((v) => ALL_LGAS.includes(v), {
    message: 'Please select a valid Osun State LGA.',
  }),
  institution: z.string().trim().min(2, 'Please enter your institution.').max(160),
  courseOfStudy: z.string().trim().min(2, 'Please enter your course of study.').max(140),
  areasOfInterest: z
    .array(z.string().trim().min(1))
    .min(1, 'Select at least one area of interest.')
    .max(20, 'Please select at most 20 areas of interest.'),
  skills: z
    .array(z.string().trim().min(1))
    .min(1, 'Select at least one skill.')
    .max(20, 'Please select at most 20 skills.'),
  weeklyAvailability: z.string().trim().min(2).max(80),
  email: z.string().trim().max(254).email('Please enter a valid email address.').optional().or(z.literal('')),
  previousExperience: z.string().trim().max(1500).optional().or(z.literal('')),
  portfolioUrl: z
    .string()
    .trim()
    .max(300)
    .refine((v) => isValidHttpUrl(v), {
      message: 'Portfolio link must start with https:// or http://',
    })
    .optional()
    .or(z.literal('')),
  ndpaConsent: z.literal(true, {
    error: 'You must consent to data use under the Nigeria Data Protection Act to continue.',
  }),
  firstChoicePostId: z.number().int().positive(),
  firstChoiceZone: z.enum(['A', 'B', 'C', 'D', 'E']).optional().nullable(),
  firstChoiceLga: z.string().trim().optional().nullable(),
  secondChoicePostId: z.number().int().positive().optional().nullable(),
  secondChoiceZone: z.enum(['A', 'B', 'C', 'D', 'E']).optional().nullable(),
  secondChoiceLga: z.string().trim().optional().nullable(),
  // Spam protection fields
  website_url_hp: z.string().max(0).optional(),
  formStartedAt: z.number().optional(),
});

app.post('/api/public/register', registerLimiter, async (req, res) => {
  try {
    const parsed = registerSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: parsed.error.issues[0]?.message || 'Please check the highlighted form fields.',
        issues: parsed.error.issues.map((i) => ({ path: i.path.join('.'), message: i.message })),
      });
      return;
    }

    const data = parsed.data;

    // Honeypot + quick-bot check
    if (data.website_url_hp && data.website_url_hp.length > 0) {
      res.status(400).json({ error: 'Submission could not be verified.' });
      return;
    }

    const normalizedPhone = normalizeNigerianPhone(data.whatsapp);
    if (!normalizedPhone) {
      res.status(400).json({
        error: 'Enter a valid Nigerian WhatsApp number (for example, 08031234567 or +2348031234567).',
      });
      return;
    }

    const normalizedCode = normalizeNyscCode(data.nyscCode);
    if (!NYSC_CODE_REGEX.test(normalizedCode)) {
      res.status(400).json({
        error: 'NYSC state code must match OS/26A/1234 (batch A, B, or C).',
      });
      return;
    }

    const zoneCode = getZoneForLga(data.lga);
    if (!zoneCode) {
      res.status(400).json({ error: 'Selected LGA does not belong to Osun State.' });
      return;
    }

    // Check global closing date & registration switch
    const settingsRows = await db.select().from(appSettings).where(eq(appSettings.id, 1)).limit(1);
    const settings = settingsRows[0];
    if (!settings || !settings.isRegistrationOpen || Date.now() > settings.closingDate.getTime()) {
      res.status(403).json({ error: 'Volunteer registration is currently closed.' });
      return;
    }

    // Validate first and second choice posts
    const postIds = [data.firstChoicePostId];
    if (data.secondChoicePostId) postIds.push(data.secondChoicePostId);
    const selectedPosts = await db.select().from(posts).where(inArray(posts.id, postIds));
    const firstPost = selectedPosts.find((p) => p.id === data.firstChoicePostId);
    if (!firstPost) {
      res.status(400).json({ error: 'Selected first choice post was not found.' });
      return;
    }
    if (!firstPost.isOpen || REMOVED_POST_CODES.has(firstPost.code)) {
      res.status(400).json({ error: `${firstPost.name} is currently closed to new applications.` });
      return;
    }
    if (firstPost.genderRestriction === 'male' && data.gender !== 'male') {
      res.status(400).json({ error: `${firstPost.name} is reserved for brothers only.` });
      return;
    }
    if (firstPost.genderRestriction === 'female' && data.gender !== 'female') {
      res.status(400).json({ error: `${firstPost.name} is reserved for sisters only.` });
      return;
    }
    if (firstPost.requiresZone && !data.firstChoiceZone) {
      res.status(400).json({ error: `Please select a Zone (A–E) for ${firstPost.name}.` });
      return;
    }
    if (firstPost.requiresLga && (!data.firstChoiceLga || !ALL_LGAS.includes(data.firstChoiceLga))) {
      res.status(400).json({ error: `Please select an LGA for ${firstPost.name}.` });
      return;
    }

    let secondPost = null;
    if (data.secondChoicePostId) {
      if (data.secondChoicePostId === data.firstChoicePostId) {
        // Ignore identical second choice unless zone/lga differs
        if (
          (data.secondChoiceZone ?? null) === (data.firstChoiceZone ?? null) &&
          (data.secondChoiceLga ?? null) === (data.firstChoiceLga ?? null)
        ) {
          res.status(400).json({ error: 'Second choice must be different from your first choice.' });
          return;
        }
      }
      secondPost = selectedPosts.find((p) => p.id === data.secondChoicePostId) ?? null;
      if (!secondPost || !secondPost.isOpen || REMOVED_POST_CODES.has(secondPost.code)) {
        res.status(400).json({ error: 'Selected second choice post is unavailable.' });
        return;
      }
      if (secondPost.genderRestriction === 'male' && data.gender !== 'male') {
        res.status(400).json({ error: `${secondPost.name} is reserved for brothers only.` });
        return;
      }
      if (secondPost.genderRestriction === 'female' && data.gender !== 'female') {
        res.status(400).json({ error: `${secondPost.name} is reserved for sisters only.` });
        return;
      }
      if (secondPost.requiresZone && !data.secondChoiceZone) {
        res.status(400).json({ error: `Please select a Zone (A–E) for ${secondPost.name}.` });
        return;
      }
      if (secondPost.requiresLga && (!data.secondChoiceLga || !ALL_LGAS.includes(data.secondChoiceLga))) {
        res.status(400).json({ error: `Please select an LGA for ${secondPost.name}.` });
        return;
      }
    }

    // Create applicant inside transaction with capacity check + permanent PostgreSQL sequence number
    const created = await db.transaction(async (tx) => {
      if (firstPost.applicationLimit !== null) {
        const currentRows = await tx
          .select({ count: sql<number>`count(*)::int` })
          .from(applicants)
          .where(eq(applicants.firstChoicePostId, firstPost.id));
        if ((currentRows[0]?.count ?? 0) >= firstPost.applicationLimit) {
          throw Object.assign(new Error(`${firstPost.name} has reached its application limit.`), {
            statusCode: 409,
          });
        }
      }

      const seqRes = await tx.execute(sql`SELECT nextval('volunteer_number_seq')::bigint AS seq`);
      const seqNum = Number((seqRes.rows[0] as { seq: string | number }).seq);
      const padded = String(seqNum).padStart(4, '0');
      const volunteerNumber = `MCAN-OS-26-${firstPost.department}-${padded}`;

      const inserted = await tx
        .insert(applicants)
        .values({
          volunteerNumber,
          fullName: data.fullName,
          gender: data.gender,
          whatsapp: normalizedPhone,
          nyscCode: normalizedCode,
          lga: data.lga,
          zoneCode,
          institution: data.institution,
          courseOfStudy: data.courseOfStudy,
          areasOfInterest: data.areasOfInterest,
          skills: data.skills,
          weeklyAvailability: data.weeklyAvailability,
          email: data.email || null,
          previousExperience: data.previousExperience || null,
          portfolioUrl: data.portfolioUrl || null,
          ndpaConsent: true,
          ndpaConsentAt: new Date(),
          firstChoicePostId: firstPost.id,
          firstChoiceZone: firstPost.requiresZone ? data.firstChoiceZone ?? null : null,
          firstChoiceLga: firstPost.requiresLga ? data.firstChoiceLga ?? null : null,
          secondChoicePostId: secondPost ? secondPost.id : null,
          secondChoiceZone: secondPost?.requiresZone ? data.secondChoiceZone ?? null : null,
          secondChoiceLga: secondPost?.requiresLga ? data.secondChoiceLga ?? null : null,
          status: 'draft',
        })
        .returning();

      return inserted[0];
    });

    const token = signCandidateToken(created.id, created.volunteerNumber);
    res.status(201).json({
      token,
      applicant: {
        id: created.id,
        volunteerNumber: created.volunteerNumber,
        fullName: created.fullName,
        whatsapp: created.whatsapp,
        nyscCode: created.nyscCode,
        lga: created.lga,
        zoneCode: created.zoneCode,
        firstChoicePostName: firstPost.name,
        firstChoiceDepartment: firstPost.department,
        status: created.status,
      },
    });
  } catch (err: unknown) {
    const pgErr = err as {
      code?: string;
      constraint?: string;
      detail?: string;
      cause?: { code?: string; constraint?: string; detail?: string };
      statusCode?: number;
      message?: string;
    };
    const code = pgErr.code || pgErr.cause?.code;
    const constraint = pgErr.constraint || pgErr.cause?.constraint || '';
    const detail = pgErr.detail || pgErr.cause?.detail || '';
    const conflictTarget = `${constraint} ${detail}`;

    if (pgErr.statusCode === 409) {
      res.status(409).json({ error: pgErr.message || 'Application limit reached.' });
      return;
    }

    if (code === '23505') {
      if (conflictTarget.includes('whatsapp')) {
        res.status(409).json({
          error:
            'This WhatsApp number is already registered. Use Resume / Check Result with your Volunteer Number to continue.',
        });
        return;
      }
      if (conflictTarget.includes('nysc_code')) {
        res.status(409).json({
          error:
            'This NYSC state code is already registered. Use Resume / Check Result with your Volunteer Number to continue.',
        });
        return;
      }
      res.status(409).json({
        error: 'An application with this WhatsApp number or NYSC state code already exists.',
      });
      return;
    }

    console.error('Registration error:', err);
    res.status(500).json({ error: 'Unable to save registration. Please check your connection and try again.' });
  }
});

const resumeSchema = z.object({
  volunteerNumber: z.string().trim().min(5).max(40),
  whatsapp: z.string().trim().min(8).max(25),
});

app.post('/api/public/resume', resumeLimiter, async (req, res) => {
  try {
    const parsed = resumeSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Please enter both your Volunteer Number and WhatsApp number.' });
      return;
    }

    const vNum = parsed.data.volunteerNumber.trim().toUpperCase();
    if (!VOLUNTEER_NUMBER_REGEX.test(vNum)) {
      res.status(400).json({ error: 'Volunteer Number format should look like MCAN-OS-26-ICT-0001.' });
      return;
    }

    const phone = normalizeNigerianPhone(parsed.data.whatsapp);
    if (!phone) {
      res.status(400).json({ error: 'Please enter a valid Nigerian WhatsApp number.' });
      return;
    }

    const rows = await db
      .select()
      .from(applicants)
      .where(and(eq(applicants.volunteerNumber, vNum), eq(applicants.whatsapp, phone)))
      .limit(1);

    const applicant = rows[0];
    if (!applicant) {
      res.status(404).json({
        error: 'No matching application found. Double-check your Volunteer Number and WhatsApp number.',
      });
      return;
    }

    const token = signCandidateToken(applicant.id, applicant.volunteerNumber);
    res.json({ token, volunteerNumber: applicant.volunteerNumber });
  } catch (err) {
    console.error('Resume lookup error:', err);
    res.status(500).json({ error: 'Unable to look up your application right now. Please try again.' });
  }
});

// =========================================================================
// CANDIDATE PROTECTED ROUTES (Bearer HMAC Token)
// =========================================================================

app.get('/api/candidate/me', requireCandidate, async (req: CandidateRequest, res) => {
  try {
    const applicantId = req.candidate!.applicantId;
    const rows = await db.select().from(applicants).where(eq(applicants.id, applicantId)).limit(1);
    const applicant = rows[0];
    if (!applicant) {
      res.status(404).json({ error: 'Application not found.' });
      return;
    }

    const postIds = [applicant.firstChoicePostId];
    if (applicant.secondChoicePostId) postIds.push(applicant.secondChoicePostId);
    const postRows = await db.select().from(posts).where(inArray(posts.id, postIds));
    const firstPost = postRows.find((p) => p.id === applicant.firstChoicePostId) ?? null;
    const secondPost = applicant.secondChoicePostId
      ? postRows.find((p) => p.id === applicant.secondChoicePostId) ?? null
      : null;

    const attemptRows = await db
      .select()
      .from(assessments)
      .where(and(eq(assessments.applicantId, applicant.id), eq(assessments.isActive, true)))
      .orderBy(desc(assessments.id))
      .limit(1);

    let activeAttempt = attemptRows[0] ?? null;

    // Auto-submit on server if timer expired while candidate was away
    if (activeAttempt && !activeAttempt.submittedAt && isExpiredWithGrace(activeAttempt.expiresAt)) {
      const finalized = await finalizeAssessment(activeAttempt.id, true);
      if (finalized) activeAttempt = finalized.assessment;
    }

    let writtenPrompt: string | null = null;
    let writtenAnswer: string | null = null;
    let experienceQA: Array<{ prompt: string; answer: string }> = [];

    if (activeAttempt && activeAttempt.submittedAt) {
      const qIds = [activeAttempt.writtenQuestionId, ...activeAttempt.experienceQuestionIds];
      const qRows = await db
        .select({ id: questionBank.id, prompt: questionBank.prompt })
        .from(questionBank)
        .where(inArray(questionBank.id, qIds));
      const qMap = new Map(qRows.map((q) => [q.id, q.prompt]));
      writtenPrompt = qMap.get(activeAttempt.writtenQuestionId) ?? null;
      const ans = activeAttempt.answers ?? {};
      writtenAnswer = typeof ans[String(activeAttempt.writtenQuestionId)] === 'string'
        ? String(ans[String(activeAttempt.writtenQuestionId)])
        : '';
      experienceQA = activeAttempt.experienceQuestionIds.map((id) => ({
        prompt: qMap.get(id) ?? '',
        answer: typeof ans[String(id)] === 'string' ? String(ans[String(id)]) : '',
      }));
    }

    // Re-read applicant status if auto-submitted updated it
    const refreshedApplicant = activeAttempt?.submittedAt
      ? (await db.select().from(applicants).where(eq(applicants.id, applicantId)).limit(1))[0] ?? applicant
      : applicant;

    const settingsRows = await db.select().from(appSettings).where(eq(appSettings.id, 1)).limit(1);

    res.json({
      serverNow: new Date().toISOString(),
      durationMinutes: settingsRows[0]?.assessmentDurationMinutes ?? 20,
      applicant: {
        id: refreshedApplicant.id,
        volunteerNumber: refreshedApplicant.volunteerNumber,
        fullName: refreshedApplicant.fullName,
        gender: refreshedApplicant.gender,
        whatsapp: refreshedApplicant.whatsapp,
        nyscCode: refreshedApplicant.nyscCode,
        lga: refreshedApplicant.lga,
        zoneCode: refreshedApplicant.zoneCode,
        institution: refreshedApplicant.institution,
        courseOfStudy: refreshedApplicant.courseOfStudy,
        areasOfInterest: refreshedApplicant.areasOfInterest,
        skills: refreshedApplicant.skills,
        weeklyAvailability: refreshedApplicant.weeklyAvailability,
        email: refreshedApplicant.email,
        status: refreshedApplicant.status,
        createdAt: refreshedApplicant.createdAt,
        submittedAt: refreshedApplicant.submittedAt,
        firstChoicePost: firstPost
          ? {
              id: firstPost.id,
              code: firstPost.code,
              name: firstPost.name,
              department: firstPost.department,
              departmentName: DEPARTMENT_NAMES[firstPost.department as keyof typeof DEPARTMENT_NAMES] ?? firstPost.department,
              zone: refreshedApplicant.firstChoiceZone,
              lga: refreshedApplicant.firstChoiceLga,
            }
          : null,
        secondChoicePost: secondPost
          ? {
              id: secondPost.id,
              code: secondPost.code,
              name: secondPost.name,
              department: secondPost.department,
              departmentName: DEPARTMENT_NAMES[secondPost.department as keyof typeof DEPARTMENT_NAMES] ?? secondPost.department,
              zone: refreshedApplicant.secondChoiceZone,
              lga: refreshedApplicant.secondChoiceLga,
            }
          : null,
        acceptance:
          refreshedApplicant.acceptanceMessage && refreshedApplicant.acceptanceSentAt
            ? {
                subject:
                  refreshedApplicant.acceptanceSubject ||
                  `MCAN Osun Appointment — ${refreshedApplicant.volunteerNumber}`,
                message: refreshedApplicant.acceptanceMessage,
                whatsappGroupLink: refreshedApplicant.acceptanceWhatsappLink || null,
                channel: refreshedApplicant.acceptanceChannel || null,
                sentAt: refreshedApplicant.acceptanceSentAt,
                confirmedAt: refreshedApplicant.acceptanceConfirmedAt || null,
              }
            : null,
      },
      assessment: activeAttempt
        ? {
            id: activeAttempt.id,
            attemptNumber: activeAttempt.attemptNumber,
            startedAt: activeAttempt.startedAt,
            expiresAt: activeAttempt.expiresAt,
            submittedAt: activeAttempt.submittedAt,
            autoSubmitted: activeAttempt.autoSubmitted,
            tabSwitchCount: activeAttempt.tabSwitchCount,
            scores: activeAttempt.submittedAt
              ? {
                  deenScore: activeAttempt.deenScore,
                  ethicsScore: activeAttempt.ethicsScore,
                  roleScore: activeAttempt.roleScore,
                  objectiveTotal: activeAttempt.objectiveTotal,
                  writtenScore: activeAttempt.writtenScore,
                  totalScore: activeAttempt.totalScore,
                  rubric:
                    activeAttempt.writtenScore !== null
                      ? {
                          understanding: activeAttempt.rubricUnderstanding,
                          practicality: activeAttempt.rubricPracticality,
                          conduct: activeAttempt.rubricConduct,
                          clarity: activeAttempt.rubricClarity,
                        }
                      : null,
                }
              : null,
            writtenPrompt,
            writtenAnswer,
            experienceQA,
          }
        : null,
    });
  } catch (err) {
    console.error('Error loading candidate profile:', err);
    res.status(500).json({ error: 'Unable to load your application details.' });
  }
});

app.post('/api/candidate/assessment/start', requireCandidate, async (req: CandidateRequest, res) => {
  try {
    const applicantId = req.candidate!.applicantId;

    const result = await db.transaction(async (tx) => {
      const appRows = await tx
        .select()
        .from(applicants)
        .where(eq(applicants.id, applicantId))
        .for('update');
      const applicant = appRows[0];
      if (!applicant) {
        return { error: 'Application not found.', status: 404 as const };
      }

      const existingRows = await tx
        .select()
        .from(assessments)
        .where(and(eq(assessments.applicantId, applicantId), eq(assessments.isActive, true)))
        .limit(1);

      if (existingRows[0]) {
        return { assessment: existingRows[0], created: false as const };
      }

      const previousCountRows = await tx
        .select({ count: sql<number>`count(*)::int` })
        .from(assessments)
        .where(eq(assessments.applicantId, applicantId));
      const attemptNumber = (previousCountRows[0]?.count ?? 0) + 1;

      const postRows = await tx
        .select()
        .from(posts)
        .where(eq(posts.id, applicant.firstChoicePostId))
        .limit(1);
      const firstPost = postRows[0];
      if (!firstPost) {
        return { error: 'Selected post not found.', status: 404 as const };
      }

      // Draw STRICTLY APPROVED questions only (sequential awaits on single pg transaction client!)
      const deenBank = await tx
        .select()
        .from(questionBank)
        .where(and(eq(questionBank.category, 'deen'), eq(questionBank.isApproved, true)));
      const ethicsBank = await tx
        .select()
        .from(questionBank)
        .where(and(eq(questionBank.category, 'ethics'), eq(questionBank.isApproved, true)));
      const roleBank = await tx
        .select()
        .from(questionBank)
        .where(
          and(
            eq(questionBank.category, 'role'),
            eq(questionBank.department, firstPost.department),
            eq(questionBank.isApproved, true),
          ),
        );
      const writtenBank = await tx
        .select()
        .from(questionBank)
        .where(
          and(
            eq(questionBank.category, 'written'),
            eq(questionBank.postCode, firstPost.code),
            eq(questionBank.isApproved, true),
          ),
        );
      const expBank = await tx
        .select()
        .from(questionBank)
        .where(and(eq(questionBank.category, 'experience'), eq(questionBank.isApproved, true)));
      const settingsRows = await tx.select().from(appSettings).where(eq(appSettings.id, 1)).limit(1);

      if (
        deenBank.length < ASSESSMENT_COUNTS.deen ||
        ethicsBank.length < ASSESSMENT_COUNTS.ethics ||
        roleBank.length < ASSESSMENT_COUNTS.role ||
        writtenBank.length < ASSESSMENT_COUNTS.written ||
        expBank.length < ASSESSMENT_COUNTS.experience
      ) {
        return {
          status: 503 as const,
          error:
            'Assessment questions for this post are currently being finalized and approved by the review committee. Your registration and Volunteer Number are safely saved — please check back shortly.',
        };
      }

      const drawnDeen = shuffleArray(deenBank).slice(0, ASSESSMENT_COUNTS.deen);
      const drawnEthics = shuffleArray(ethicsBank).slice(0, ASSESSMENT_COUNTS.ethics);
      const drawnRole = shuffleArray(roleBank).slice(0, ASSESSMENT_COUNTS.role);
      const drawnWritten = shuffleArray(writtenBank)[0];
      const drawnExp = shuffleArray(expBank).slice(0, ASSESSMENT_COUNTS.experience);

      const optionOrders: Record<string, number[]> = {};
      for (const q of [...drawnDeen, ...drawnEthics, ...drawnRole]) {
        const len = q.options?.length ?? 4;
        optionOrders[String(q.id)] = shuffleArray(Array.from({ length: len }, (_, i) => i));
      }

      const durationMinutes = settingsRows[0]?.assessmentDurationMinutes ?? 20;
      const startedAt = new Date();
      const expiresAt = new Date(startedAt.getTime() + durationMinutes * 60 * 1000);

      const inserted = await tx
        .insert(assessments)
        .values({
          applicantId,
          attemptNumber,
          isActive: true,
          startedAt,
          expiresAt,
          deenQuestionIds: drawnDeen.map((q) => q.id),
          ethicsQuestionIds: drawnEthics.map((q) => q.id),
          roleQuestionIds: drawnRole.map((q) => q.id),
          writtenQuestionId: drawnWritten.id,
          experienceQuestionIds: drawnExp.map((q) => q.id),
          optionOrders,
          answers: {},
        })
        .returning();

      return { assessment: inserted[0], created: true as const };
    });

    if ('error' in result) {
      res.status(result.status ?? 500).json({ error: result.error });
      return;
    }

    res.json({
      created: result.created,
      assessmentId: result.assessment.id,
      startedAt: result.assessment.startedAt,
      expiresAt: result.assessment.expiresAt,
      submittedAt: result.assessment.submittedAt,
      serverNow: new Date().toISOString(),
    });
  } catch (err) {
    console.error('Error starting assessment:', err);
    res.status(500).json({ error: 'Unable to start the assessment right now. Please try again.' });
  }
});

app.get('/api/candidate/assessment/session', requireCandidate, async (req: CandidateRequest, res) => {
  try {
    const applicantId = req.candidate!.applicantId;
    const rows = await db
      .select()
      .from(assessments)
      .where(and(eq(assessments.applicantId, applicantId), eq(assessments.isActive, true)))
      .limit(1);

    let attempt = rows[0];
    if (!attempt) {
      res.status(404).json({ error: 'No active assessment found. Start from the instructions page.' });
      return;
    }

    // Server-side expiry enforcement
    if (!attempt.submittedAt && isExpiredWithGrace(attempt.expiresAt)) {
      const finalized = await finalizeAssessment(attempt.id, true);
      if (finalized) attempt = finalized.assessment;
    }

    if (attempt.submittedAt) {
      res.json({
        submitted: true,
        autoSubmitted: attempt.autoSubmitted,
        serverNow: new Date().toISOString(),
      });
      return;
    }

    const allIds = [
      ...attempt.deenQuestionIds,
      ...attempt.ethicsQuestionIds,
      ...attempt.roleQuestionIds,
      attempt.writtenQuestionId,
      ...attempt.experienceQuestionIds,
    ];

    // NEVER select correctIndex or sourceCitation here!
    const qRows = await db
      .select({
        id: questionBank.id,
        category: questionBank.category,
        prompt: questionBank.prompt,
        options: questionBank.options,
      })
      .from(questionBank)
      .where(inArray(questionBank.id, allIds));

    const qMap = new Map(qRows.map((q) => [q.id, q]));

    const buildMcq = (id: number) => {
      const q = qMap.get(id);
      if (!q) return null;
      const originalOptions = q.options ?? [];
      const order = attempt.optionOrders[String(id)] ?? originalOptions.map((_, i) => i);
      return {
        id: q.id,
        category: q.category,
        prompt: q.prompt,
        // Send { originalIndex, text } in persisted shuffled order — never correctIndex
        options: order.map((originalIndex) => ({
          originalIndex,
          text: originalOptions[originalIndex] ?? '',
        })),
      };
    };

    const writtenQ = qMap.get(attempt.writtenQuestionId);

    res.json({
      submitted: false,
      assessmentId: attempt.id,
      startedAt: attempt.startedAt,
      expiresAt: attempt.expiresAt,
      serverNow: new Date().toISOString(),
      tabSwitchCount: attempt.tabSwitchCount,
      savedAnswers: attempt.answers ?? {},
      sections: {
        deen: attempt.deenQuestionIds.map(buildMcq).filter(Boolean),
        ethics: attempt.ethicsQuestionIds.map(buildMcq).filter(Boolean),
        role: attempt.roleQuestionIds.map(buildMcq).filter(Boolean),
        written: writtenQ
          ? { id: writtenQ.id, category: 'written', prompt: writtenQ.prompt }
          : null,
        experience: attempt.experienceQuestionIds
          .map((id) => {
            const q = qMap.get(id);
            return q ? { id: q.id, category: 'experience', prompt: q.prompt } : null;
          })
          .filter(Boolean),
      },
    });
  } catch (err) {
    console.error('Error loading assessment session:', err);
    res.status(500).json({ error: 'Unable to load assessment questions. Please retry.' });
  }
});

const saveAnswersSchema = z.object({
  answers: z.record(z.string(), z.union([z.number().int().min(0).max(10), z.string().max(4000)])),
});

app.patch('/api/candidate/assessment/answers', requireCandidate, answerLimiter, async (req: CandidateRequest, res) => {
  try {
    const parsed = saveAnswersSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid answer payload.' });
      return;
    }

    const applicantId = req.candidate!.applicantId;

    const outcome = await db.transaction(async (tx) => {
      const rows = await tx
        .select()
        .from(assessments)
        .where(and(eq(assessments.applicantId, applicantId), eq(assessments.isActive, true)))
        .for('update');
      const attempt = rows[0];
      if (!attempt) return { status: 404 as const, error: 'No active assessment found.' };
      if (attempt.submittedAt) return { status: 409 as const, error: 'Assessment already submitted.', submitted: true };

      if (isExpiredWithGrace(attempt.expiresAt)) {
        return { status: 409 as const, error: 'Time has ended.', expired: true, attemptId: attempt.id };
      }

      const validIds = new Set<string>([
        ...attempt.deenQuestionIds.map(String),
        ...attempt.ethicsQuestionIds.map(String),
        ...attempt.roleQuestionIds.map(String),
        String(attempt.writtenQuestionId),
        ...attempt.experienceQuestionIds.map(String),
      ]);

      const merged = { ...(attempt.answers ?? {}) };
      for (const [k, v] of Object.entries(parsed.data.answers)) {
        if (validIds.has(k)) {
          merged[k] = v;
        }
      }

      await tx
        .update(assessments)
        .set({ answers: merged, updatedAt: new Date() })
        .where(eq(assessments.id, attempt.id));

      return { status: 200 as const, savedCount: Object.keys(merged).length };
    });

    if ('expired' in outcome && outcome.expired) {
      await finalizeAssessment(outcome.attemptId, true);
      res.status(409).json({ error: 'Time has ended. Your saved answers were submitted automatically.', submitted: true, autoSubmitted: true });
      return;
    }

    if (outcome.status !== 200) {
      res.status(outcome.status).json(outcome);
      return;
    }

    res.json({ saved: true, serverNow: new Date().toISOString(), savedCount: outcome.savedCount });
  } catch (err) {
    console.error('Error saving answers:', err);
    res.status(500).json({ error: 'Could not sync answers right now. They remain saved on your device.' });
  }
});

app.post('/api/candidate/assessment/tab-switch', requireCandidate, answerLimiter, async (req: CandidateRequest, res) => {
  try {
    const applicantId = req.candidate!.applicantId;
    const nowIso = new Date().toISOString();

    await db.transaction(async (tx) => {
      const rows = await tx
        .select()
        .from(assessments)
        .where(and(eq(assessments.applicantId, applicantId), eq(assessments.isActive, true)))
        .for('update');
      const attempt = rows[0];
      if (!attempt || attempt.submittedAt) return;

      const events = [...(attempt.tabSwitchEvents ?? [])];
      if (events.length < 100) {
        events.push({ at: nowIso });
      }
      await tx
        .update(assessments)
        .set({
          tabSwitchCount: attempt.tabSwitchCount + 1,
          tabSwitchEvents: events,
          updatedAt: new Date(),
        })
        .where(eq(assessments.id, attempt.id));
    });

    res.json({ logged: true });
  } catch (err) {
    console.error('Tab switch log error:', err);
    res.status(500).json({ error: 'Failed to record event.' });
  }
});

app.post('/api/candidate/assessment/submit', requireCandidate, async (req: CandidateRequest, res) => {
  try {
    const applicantId = req.candidate!.applicantId;
    const autoSubmitted = Boolean(req.body?.autoSubmitted);

    // Optional final answers batch flushed on submit
    if (req.body?.answers && typeof req.body.answers === 'object') {
      const parsed = saveAnswersSchema.safeParse({ answers: req.body.answers });
      if (parsed.success) {
        await db.transaction(async (tx) => {
          const rows = await tx
            .select()
            .from(assessments)
            .where(and(eq(assessments.applicantId, applicantId), eq(assessments.isActive, true)))
            .for('update');
          const attempt = rows[0];
          if (!attempt || attempt.submittedAt) return;
          const validIds = new Set<string>([
            ...attempt.deenQuestionIds.map(String),
            ...attempt.ethicsQuestionIds.map(String),
            ...attempt.roleQuestionIds.map(String),
            String(attempt.writtenQuestionId),
            ...attempt.experienceQuestionIds.map(String),
          ]);
          const merged = { ...(attempt.answers ?? {}) };
          for (const [k, v] of Object.entries(parsed.data.answers)) {
            if (validIds.has(k)) merged[k] = v;
          }
          await tx
            .update(assessments)
            .set({ answers: merged, updatedAt: new Date() })
            .where(eq(assessments.id, attempt.id));
        });
      }
    }

    const activeRows = await db
      .select({ id: assessments.id })
      .from(assessments)
      .where(and(eq(assessments.applicantId, applicantId), eq(assessments.isActive, true)))
      .limit(1);

    const active = activeRows[0];
    if (!active) {
      res.status(404).json({ error: 'No active assessment found.' });
      return;
    }

    const finalized = await finalizeAssessment(active.id, autoSubmitted);
    if (!finalized) {
      res.status(404).json({ error: 'Assessment not found.' });
      return;
    }

    res.json({
      alreadySubmitted: finalized.alreadySubmitted,
      autoSubmitted: finalized.assessment.autoSubmitted,
      submittedAt: finalized.assessment.submittedAt,
      scores: {
        deenScore: finalized.assessment.deenScore,
        ethicsScore: finalized.assessment.ethicsScore,
        roleScore: finalized.assessment.roleScore,
        objectiveTotal: finalized.assessment.objectiveTotal,
        writtenScore: finalized.assessment.writtenScore,
        totalScore: finalized.assessment.totalScore,
      },
    });
  } catch (err) {
    console.error('Error submitting assessment:', err);
    res.status(500).json({ error: 'Unable to submit right now. Your answers are saved — please retry.' });
  }
});

app.post('/api/candidate/acceptance/confirm', requireCandidate, async (req: CandidateRequest, res) => {
  try {
    const applicantId = req.candidate!.applicantId;
    const rows = await db.select().from(applicants).where(eq(applicants.id, applicantId)).limit(1);
    const appRow = rows[0];
    if (!appRow) {
      res.status(404).json({ error: 'Application not found.' });
      return;
    }
    if (!appRow.acceptanceMessage || !appRow.acceptanceSentAt) {
      res.status(400).json({ error: 'No acceptance notice has been published for your application yet.' });
      return;
    }
    if (appRow.acceptanceConfirmedAt) {
      res.json({ confirmed: true, confirmedAt: appRow.acceptanceConfirmedAt });
      return;
    }

    const now = new Date();
    const [updated] = await db
      .update(applicants)
      .set({ acceptanceConfirmedAt: now, updatedAt: now })
      .where(eq(applicants.id, applicantId))
      .returning();

    await logAdminAction({
      actorEmail: appRow.email || appRow.whatsapp,
      actorRole: 'candidate',
      action: 'CONFIRM_ACCEPTANCE',
      entityType: 'applicant',
      entityId: appRow.volunteerNumber,
      details: { confirmedAt: now.toISOString() },
    });

    res.json({
      confirmed: true,
      confirmedAt: updated?.acceptanceConfirmedAt ?? now,
    });
  } catch (err) {
    console.error('Error confirming acceptance:', err);
    res.status(500).json({ error: 'Unable to confirm acceptance right now. Please try again.' });
  }
});

// =========================================================================
// ADMIN PROTECTED ROUTES (Firebase Auth + RBAC)
// =========================================================================

app.use('/api/admin', adminLimiter, requireAdmin);

app.get('/api/admin/me', async (req: AuthRequest, res) => {
  try {
    const draftCountRows = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(questionBank)
      .where(eq(questionBank.isApproved, false));
    res.json({
      admin: req.adminProfile,
      pendingDraftQuestions: draftCountRows[0]?.count ?? 0,
    });
  } catch (err) {
    console.error('Error in admin/me:', err);
    res.status(500).json({ error: 'Unable to load admin profile.' });
  }
});

app.get('/api/admin/overview', async (req: AuthRequest, res) => {
  try {
    const admin = req.adminProfile!;
    const [allPosts, allApplicants, allAssessments, qStats] = await Promise.all([
      db.select().from(posts).orderBy(posts.sortOrder),
      db.select().from(applicants),
      db
        .select()
        .from(assessments)
        .where(eq(assessments.isActive, true)),
      db
        .select({
          category: questionBank.category,
          isApproved: questionBank.isApproved,
          count: sql<number>`count(*)::int`,
        })
        .from(questionBank)
        .groupBy(questionBank.category, questionBank.isApproved),
    ]);

    const postMap = new Map(allPosts.map((p) => [p.id, p]));
    const assessmentByApplicant = new Map(allAssessments.map((a) => [a.applicantId, a]));

    const visibleApplicants = allApplicants.filter((a) => {
      const p = postMap.get(a.firstChoicePostId);
      return p ? canAccessApplicant(admin, a, p.department) : false;
    });

    const statusCounts: Record<string, number> = {
      draft: 0,
      submitted: 0,
      under_review: 0,
      shortlisted: 0,
      appointed: 0,
      not_selected: 0,
    };

    let pendingWrittenCount = 0;
    let tabFlaggedCount = 0;
    const postTotals = new Map<number, number>();
    const zoneTotals: Record<string, number> = { A: 0, B: 0, C: 0, D: 0, E: 0 };
    const lgaTotals: Record<string, number> = {};
    for (const lga of ALL_LGAS) lgaTotals[lga] = 0;

    for (const appRow of visibleApplicants) {
      statusCounts[appRow.status] = (statusCounts[appRow.status] ?? 0) + 1;
      postTotals.set(appRow.firstChoicePostId, (postTotals.get(appRow.firstChoicePostId) ?? 0) + 1);
      zoneTotals[appRow.zoneCode] = (zoneTotals[appRow.zoneCode] ?? 0) + 1;
      lgaTotals[appRow.lga] = (lgaTotals[appRow.lga] ?? 0) + 1;

      const assess = assessmentByApplicant.get(appRow.id);
      if (assess?.submittedAt && assess.writtenScore === null) {
        pendingWrittenCount += 1;
      }
      if (assess && assess.tabSwitchCount > 0) {
        tabFlaggedCount += 1;
      }
    }

    const postBreakdown = allPosts
      .filter((p) =>
        !REMOVED_POST_CODES.has(p.code) &&
        (admin.role === 'department_reviewer' ? p.department === admin.department : true),
      )
      .map((p) => {
        const total = postTotals.get(p.id) ?? 0;
        return {
          id: p.id,
          code: p.code,
          name: p.name,
          department: p.department,
          departmentName: DEPARTMENT_NAMES[p.department as keyof typeof DEPARTMENT_NAMES] ?? p.department,
          isOpen: p.isOpen,
          applicationLimit: p.applicationLimit,
          total,
          vacant: total === 0,
        };
      });

    const vacantPostsCount = postBreakdown.filter((p) => p.vacant).length;

    const draftQuestions = qStats
      .filter((s) => !s.isApproved)
      .reduce((acc, s) => acc + s.count, 0);
    const approvedQuestions = qStats
      .filter((s) => s.isApproved)
      .reduce((acc, s) => acc + s.count, 0);

    res.json({
      totals: {
        applicants: visibleApplicants.length,
        submitted:
          visibleApplicants.filter((a) => a.status !== 'draft').length,
        pendingWrittenCount,
        shortlisted: statusCounts.shortlisted ?? 0,
        appointed: statusCounts.appointed ?? 0,
        tabFlaggedCount,
        vacantPostsCount,
        draftQuestions,
        approvedQuestions,
      },
      statusCounts,
      postBreakdown,
      zoneBreakdown: ZONES.map((z) => ({
        code: z.code,
        name: z.name,
        total: zoneTotals[z.code] ?? 0,
        lgas: z.lgas.map((lga) => ({ name: lga, total: lgaTotals[lga] ?? 0 })),
      })),
    });
  } catch (err) {
    console.error('Error loading overview:', err);
    res.status(500).json({ error: 'Unable to load dashboard summary.' });
  }
});

async function queryFilteredApplicants(
  admin: NonNullable<AuthRequest['adminProfile']>,
  query: Record<string, string | undefined>,
) {
  const [allPosts, allApplicants, allAssessments] = await Promise.all([
    db.select().from(posts).orderBy(posts.sortOrder),
    db.select().from(applicants).orderBy(desc(applicants.createdAt)),
    db.select().from(assessments).where(eq(assessments.isActive, true)),
  ]);

  const postMap = new Map(allPosts.map((p) => [p.id, p]));
  const assessMap = new Map(allAssessments.map((a) => [a.applicantId, a]));

  const search = (query.search || '').trim().toLowerCase();
  const postId = query.postId ? Number(query.postId) : null;
  const department = query.department || '';
  const zoneCode = query.zoneCode || '';
  const lga = query.lga || '';
  const status = query.status || '';
  const minScore = query.minScore !== undefined && query.minScore !== '' ? Number(query.minScore) : null;
  const maxScore = query.maxScore !== undefined && query.maxScore !== '' ? Number(query.maxScore) : null;

  return allApplicants
    .map((appRow) => {
      const firstPost = postMap.get(appRow.firstChoicePostId);
      const secondPost = appRow.secondChoicePostId ? postMap.get(appRow.secondChoicePostId) : null;
      const assess = assessMap.get(appRow.id) ?? null;
      return {
        appRow,
        firstPost,
        secondPost,
        assess,
      };
    })
    .filter(({ appRow, firstPost, assess }) => {
      if (!firstPost) return false;
      if (!canAccessApplicant(admin, appRow, firstPost.department)) return false;
      if (postId && appRow.firstChoicePostId !== postId && appRow.secondChoicePostId !== postId) return false;
      if (department && firstPost.department !== department) return false;
      if (zoneCode && appRow.zoneCode !== zoneCode && appRow.firstChoiceZone !== zoneCode) return false;
      if (lga && appRow.lga !== lga && appRow.firstChoiceLga !== lga) return false;
      if (status && appRow.status !== status) return false;

      const scoreToFilter = assess?.totalScore ?? assess?.objectiveTotal ?? null;
      if (minScore !== null && (scoreToFilter === null || scoreToFilter < minScore)) return false;
      if (maxScore !== null && (scoreToFilter === null || scoreToFilter > maxScore)) return false;

      if (search) {
        const hay = [
          appRow.fullName,
          appRow.volunteerNumber,
          appRow.whatsapp,
          appRow.nyscCode,
          appRow.lga,
          firstPost.name,
          appRow.institution,
        ]
          .join(' ')
          .toLowerCase();
        if (!hay.includes(search)) return false;
      }
      return true;
    })
    .map(({ appRow, firstPost, secondPost, assess }) => ({
      id: appRow.id,
      volunteerNumber: appRow.volunteerNumber,
      fullName: appRow.fullName,
      gender: appRow.gender,
      whatsapp: appRow.whatsapp,
      nyscCode: appRow.nyscCode,
      lga: appRow.lga,
      zoneCode: appRow.zoneCode,
      institution: appRow.institution,
      courseOfStudy: appRow.courseOfStudy,
      email: appRow.email,
      weeklyAvailability: appRow.weeklyAvailability,
      status: appRow.status,
      firstChoicePostId: appRow.firstChoicePostId,
      firstChoicePostCode: firstPost?.code ?? '',
      firstChoicePostName: firstPost?.name ?? '',
      firstChoiceDepartment: firstPost?.department ?? '',
      firstChoiceZone: appRow.firstChoiceZone,
      firstChoiceLga: appRow.firstChoiceLga,
      secondChoicePostName: secondPost?.name ?? null,
      acceptanceSentAt: appRow.acceptanceSentAt,
      acceptanceChannel: appRow.acceptanceChannel,
      acceptanceConfirmedAt: appRow.acceptanceConfirmedAt,
      createdAt: appRow.createdAt,
      submittedAt: appRow.submittedAt,
      assessment: assess
        ? {
            id: assess.id,
            attemptNumber: assess.attemptNumber,
            submittedAt: assess.submittedAt,
            autoSubmitted: assess.autoSubmitted,
            tabSwitchCount: assess.tabSwitchCount,
            deenScore: assess.deenScore,
            ethicsScore: assess.ethicsScore,
            roleScore: assess.roleScore,
            objectiveTotal: assess.objectiveTotal,
            writtenScore: assess.writtenScore,
            totalScore: assess.totalScore,
          }
        : null,
    }));
}

app.get('/api/admin/applicants', async (req: AuthRequest, res) => {
  try {
    const list = await queryFilteredApplicants(
      req.adminProfile!,
      req.query as Record<string, string | undefined>,
    );
    res.json({ applicants: list });
  } catch (err) {
    console.error('Error listing applicants:', err);
    res.status(500).json({ error: 'Unable to load applicants.' });
  }
});

app.get('/api/admin/applicants/:id', async (req: AuthRequest, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: 'Invalid applicant ID.' });
      return;
    }

    const appRows = await db.select().from(applicants).where(eq(applicants.id, id)).limit(1);
    const appRow = appRows[0];
    if (!appRow) {
      res.status(404).json({ error: 'Applicant not found.' });
      return;
    }

    const postIds = [appRow.firstChoicePostId];
    if (appRow.secondChoicePostId) postIds.push(appRow.secondChoicePostId);
    const postRows = await db.select().from(posts).where(inArray(posts.id, postIds));
    const firstPost = postRows.find((p) => p.id === appRow.firstChoicePostId);
    const secondPost = appRow.secondChoicePostId
      ? postRows.find((p) => p.id === appRow.secondChoicePostId) ?? null
      : null;

    if (!firstPost || !canAccessApplicant(req.adminProfile!, appRow, firstPost.department)) {
      res.status(403).json({ error: 'You do not have access to this applicant record.' });
      return;
    }

    const allAttempts = await db
      .select()
      .from(assessments)
      .where(eq(assessments.applicantId, appRow.id))
      .orderBy(desc(assessments.id));

    const active = allAttempts.find((a) => a.isActive) ?? allAttempts[0] ?? null;

    let writtenQuestion: { id: number; prompt: string; answer: string } | null = null;
    let experienceQA: Array<{ prompt: string; answer: string }> = [];

    if (active) {
      const qIds = [active.writtenQuestionId, ...active.experienceQuestionIds];
      const qRows = await db
        .select({ id: questionBank.id, prompt: questionBank.prompt })
        .from(questionBank)
        .where(inArray(questionBank.id, qIds));
      const qMap = new Map(qRows.map((q) => [q.id, q.prompt]));
      const ans = active.answers ?? {};
      writtenQuestion = {
        id: active.writtenQuestionId,
        prompt: qMap.get(active.writtenQuestionId) ?? '',
        answer: typeof ans[String(active.writtenQuestionId)] === 'string'
          ? String(ans[String(active.writtenQuestionId)])
          : '',
      };
      experienceQA = active.experienceQuestionIds.map((qId) => ({
        prompt: qMap.get(qId) ?? '',
        answer: typeof ans[String(qId)] === 'string' ? String(ans[String(qId)]) : '',
      }));
    }

    res.json({
      applicant: {
        ...appRow,
        firstChoicePost: firstPost,
        secondChoicePost: secondPost,
      },
      activeAssessment: active,
      attemptHistory: allAttempts.map((a) => ({
        id: a.id,
        attemptNumber: a.attemptNumber,
        isActive: a.isActive,
        startedAt: a.startedAt,
        submittedAt: a.submittedAt,
        objectiveTotal: a.objectiveTotal,
        writtenScore: a.writtenScore,
        totalScore: a.totalScore,
        tabSwitchCount: a.tabSwitchCount,
        resetReason: a.resetReason,
        resetBy: a.resetBy,
      })),
      writtenQuestion,
      experienceQA,
    });
  } catch (err) {
    console.error('Error loading applicant detail:', err);
    res.status(500).json({ error: 'Unable to load applicant details.' });
  }
});

const statusUpdateSchema = z.object({
  status: z.enum(['submitted', 'under_review', 'shortlisted', 'appointed', 'not_selected']),
  reviewerNotes: z.string().max(2000).optional(),
});

app.patch('/api/admin/applicants/:id/status', async (req: AuthRequest, res) => {
  try {
    const id = Number(req.params.id);
    const parsed = statusUpdateSchema.safeParse(req.body);
    if (!Number.isInteger(id) || !parsed.success) {
      res.status(400).json({ error: 'Invalid status update payload.' });
      return;
    }

    const appRows = await db.select().from(applicants).where(eq(applicants.id, id)).limit(1);
    const appRow = appRows[0];
    if (!appRow) {
      res.status(404).json({ error: 'Applicant not found.' });
      return;
    }
    const postRows = await db.select().from(posts).where(eq(posts.id, appRow.firstChoicePostId)).limit(1);
    if (!postRows[0] || !canAccessApplicant(req.adminProfile!, appRow, postRows[0].department)) {
      res.status(403).json({ error: 'You cannot update applicants outside your assigned scope.' });
      return;
    }

    const [updated] = await db
      .update(applicants)
      .set({
        status: parsed.data.status,
        reviewerNotes: parsed.data.reviewerNotes ?? appRow.reviewerNotes,
        updatedAt: new Date(),
      })
      .where(eq(applicants.id, id))
      .returning();

    await logAdminAction({
      actorEmail: req.adminProfile!.email,
      actorRole: req.adminProfile!.role,
      action: 'UPDATE_STATUS',
      entityType: 'applicant',
      entityId: appRow.volunteerNumber,
      details: { previousStatus: appRow.status, newStatus: parsed.data.status },
    });

    res.json({ applicant: updated });
  } catch (err) {
    console.error('Error updating applicant status:', err);
    res.status(500).json({ error: 'Unable to update applicant status.' });
  }
});

const gradeSchema = z.object({
  understanding: z.number().int().min(0).max(RUBRIC_MAX.understanding),
  practicality: z.number().int().min(0).max(RUBRIC_MAX.practicality),
  conduct: z.number().int().min(0).max(RUBRIC_MAX.conduct),
  clarity: z.number().int().min(0).max(RUBRIC_MAX.clarity),
});

app.post('/api/admin/applicants/:id/grade', async (req: AuthRequest, res) => {
  try {
    const id = Number(req.params.id);
    const parsed = gradeSchema.safeParse(req.body);
    if (!Number.isInteger(id) || !parsed.success) {
      res.status(400).json({ error: 'Rubric scores must be within valid ranges (10, 10, 5, 5).' });
      return;
    }

    const appRows = await db.select().from(applicants).where(eq(applicants.id, id)).limit(1);
    const appRow = appRows[0];
    if (!appRow) {
      res.status(404).json({ error: 'Applicant not found.' });
      return;
    }
    const postRows = await db.select().from(posts).where(eq(posts.id, appRow.firstChoicePostId)).limit(1);
    if (!postRows[0] || !canAccessApplicant(req.adminProfile!, appRow, postRows[0].department)) {
      res.status(403).json({ error: 'You cannot grade applicants outside your assigned scope.' });
      return;
    }

    const { understanding, practicality, conduct, clarity } = parsed.data;
    const writtenScore = understanding + practicality + conduct + clarity;

    const updated = await db.transaction(async (tx) => {
      const attemptRows = await tx
        .select()
        .from(assessments)
        .where(and(eq(assessments.applicantId, id), eq(assessments.isActive, true)))
        .for('update');
      const attempt = attemptRows[0];
      if (!attempt || !attempt.submittedAt) return null;

      const totalScore = attempt.objectiveTotal + writtenScore;
      const [row] = await tx
        .update(assessments)
        .set({
          rubricUnderstanding: understanding,
          rubricPracticality: practicality,
          rubricConduct: conduct,
          rubricClarity: clarity,
          writtenScore,
          totalScore,
          gradedBy: req.adminProfile!.email,
          gradedAt: new Date(),
          updatedAt: new Date(),
        })
        .where(eq(assessments.id, attempt.id))
        .returning();

      if (appRow.status === 'submitted') {
        await tx
          .update(applicants)
          .set({ status: 'under_review', updatedAt: new Date() })
          .where(eq(applicants.id, id));
      }
      return row;
    });

    if (!updated) {
      res.status(400).json({ error: 'This applicant has not submitted an assessment yet.' });
      return;
    }

    await logAdminAction({
      actorEmail: req.adminProfile!.email,
      actorRole: req.adminProfile!.role,
      action: 'GRADE_WRITTEN',
      entityType: 'assessment',
      entityId: appRow.volunteerNumber,
      details: { understanding, practicality, conduct, clarity, writtenScore, totalScore: updated.totalScore },
    });

    res.json({ assessment: updated });
  } catch (err) {
    console.error('Error grading written answer:', err);
    res.status(500).json({ error: 'Unable to save written grade.' });
  }
});

const resetAttemptSchema = z.object({
  reason: z.string().trim().min(5, 'Please provide a brief reason for resetting this attempt.').max(500),
});

app.post('/api/admin/applicants/:id/reset-attempt', async (req: AuthRequest, res) => {
  try {
    const admin = req.adminProfile!;
    if (admin.role === 'zone_coordinator') {
      res.status(403).json({ error: 'Only Super Admins and Department Reviewers can reset assessment attempts.' });
      return;
    }

    const id = Number(req.params.id);
    const parsed = resetAttemptSchema.safeParse(req.body);
    if (!Number.isInteger(id) || !parsed.success) {
      res.status(400).json({ error: parsed.error?.issues[0]?.message || 'A reset reason is required.' });
      return;
    }

    const appRows = await db.select().from(applicants).where(eq(applicants.id, id)).limit(1);
    const appRow = appRows[0];
    if (!appRow) {
      res.status(404).json({ error: 'Applicant not found.' });
      return;
    }
    const postRows = await db.select().from(posts).where(eq(posts.id, appRow.firstChoicePostId)).limit(1);
    if (!postRows[0] || !canAccessApplicant(admin, appRow, postRows[0].department)) {
      res.status(403).json({ error: 'You cannot reset attempts outside your assigned scope.' });
      return;
    }

    await db.transaction(async (tx) => {
      await tx
        .update(assessments)
        .set({
          isActive: false,
          resetReason: parsed.data.reason,
          resetBy: admin.email,
          updatedAt: new Date(),
        })
        .where(and(eq(assessments.applicantId, id), eq(assessments.isActive, true)));

      await tx
        .update(applicants)
        .set({
          status: 'draft',
          updatedAt: new Date(),
        })
        .where(eq(applicants.id, id));
    });

    await logAdminAction({
      actorEmail: admin.email,
      actorRole: admin.role,
      action: 'RESET_ATTEMPT',
      entityType: 'applicant',
      entityId: appRow.volunteerNumber,
      details: { reason: parsed.data.reason },
    });

    res.json({ reset: true });
  } catch (err) {
    console.error('Error resetting attempt:', err);
    res.status(500).json({ error: 'Unable to reset assessment attempt.' });
  }
});

const recordAcceptanceSchema = z.object({
  channel: z.enum(['email', 'whatsapp', 'both', 'portal']),
  markAppointed: z.boolean().optional(),
  publishToPortal: z.boolean().optional(),
  recipientEmail: z.string().trim().email().optional().or(z.literal('')),
  subject: z.string().trim().max(200).optional(),
  message: z.string().trim().max(5000).optional(),
  whatsappGroupLink: z
    .string()
    .trim()
    .max(500)
    .refine((v) => !v || isValidHttpUrl(v), {
      message: 'WhatsApp group link must start with https:// or http://',
    })
    .optional()
    .or(z.literal('')),
});

app.post('/api/admin/applicants/:id/record-acceptance', async (req: AuthRequest, res) => {
  try {
    const admin = req.adminProfile!;
    const id = Number(req.params.id);
    const parsed = recordAcceptanceSchema.safeParse(req.body);
    if (!Number.isInteger(id) || id <= 0 || !parsed.success) {
      res.status(400).json({ error: parsed.error?.issues[0]?.message || 'Invalid acceptance log payload.' });
      return;
    }

    const appRows = await db.select().from(applicants).where(eq(applicants.id, id)).limit(1);
    const appRow = appRows[0];
    if (!appRow) {
      res.status(404).json({ error: 'Applicant not found.' });
      return;
    }

    const postRows = await db.select().from(posts).where(eq(posts.id, appRow.firstChoicePostId)).limit(1);
    if (!postRows[0] || !canAccessApplicant(admin, appRow, postRows[0].department)) {
      res.status(403).json({ error: 'You cannot send acceptance notices outside your assigned scope.' });
      return;
    }

    const now = new Date();
    const shouldPublish = Boolean(parsed.data.publishToPortal || parsed.data.message);
    const updatePayload: Partial<typeof applicants.$inferInsert> = {
      updatedAt: now,
    };

    if (shouldPublish && parsed.data.message) {
      updatePayload.acceptanceSubject =
        parsed.data.subject?.trim() || `MCAN Osun Appointment — ${appRow.volunteerNumber}`;
      updatePayload.acceptanceMessage = parsed.data.message.trim();
      updatePayload.acceptanceWhatsappLink =
        parsed.data.whatsappGroupLink !== undefined
          ? parsed.data.whatsappGroupLink.trim() || null
          : postRows[0].onboardingWhatsappLink || null;
      updatePayload.acceptanceChannel = parsed.data.channel;
      updatePayload.acceptanceSentAt = now;
    } else if (parsed.data.markAppointed && !appRow.acceptanceSentAt) {
      updatePayload.acceptanceChannel = parsed.data.channel;
      updatePayload.acceptanceSentAt = now;
    }

    if (parsed.data.markAppointed) {
      const stamp = now.toLocaleDateString('en-NG', {
        day: 'numeric',
        month: 'short',
        year: 'numeric',
      });
      const existingNotes = appRow.reviewerNotes ? `${appRow.reviewerNotes}\n` : '';
      const acceptanceNote = `Acceptance notice prepared/sent via ${parsed.data.channel} on ${stamp} by ${admin.email}.`;
      updatePayload.status = 'appointed';
      updatePayload.reviewerNotes = `${existingNotes}${acceptanceNote}`;
    }

    const [updated] = await db
      .update(applicants)
      .set(updatePayload)
      .where(eq(applicants.id, id))
      .returning();

    const updatedApplicant = updated ?? appRow;

    await logAdminAction({
      actorEmail: admin.email,
      actorRole: admin.role,
      action: 'SEND_ACCEPTANCE',
      entityType: 'applicant',
      entityId: appRow.volunteerNumber,
      details: {
        channel: parsed.data.channel,
        markAppointed: Boolean(parsed.data.markAppointed),
        publishedToPortal: Boolean(shouldPublish && parsed.data.message),
        recipientEmail: parsed.data.recipientEmail || appRow.email || null,
        whatsapp: appRow.whatsapp,
      },
    });

    res.json({
      recorded: true,
      status: updatedApplicant.status,
      acceptanceSentAt: updatedApplicant.acceptanceSentAt,
      acceptanceChannel: updatedApplicant.acceptanceChannel,
    });
  } catch (err) {
    console.error('Error recording acceptance notice:', err);
    res.status(500).json({ error: 'Unable to record acceptance notice.' });
  }
});

app.get('/api/admin/export/excel', async (req: AuthRequest, res) => {
  try {
    const admin = req.adminProfile!;
    const rows = await queryFilteredApplicants(
      admin,
      req.query as Record<string, string | undefined>,
    );

    const sheetData = rows.map((r) => ({
      'Volunteer Number': r.volunteerNumber,
      'Full Name': r.fullName,
      Gender: r.gender === 'male' ? 'Brother (Male)' : 'Sister (Female)',
      WhatsApp: r.whatsapp,
      'NYSC Code': r.nyscCode,
      'Zone (PPA)': `Zone ${r.zoneCode}`,
      'LGA (PPA)': r.lga,
      Institution: r.institution,
      Course: r.courseOfStudy,
      'First Choice Post': r.firstChoicePostName,
      Department: DEPARTMENT_NAMES[r.firstChoiceDepartment as keyof typeof DEPARTMENT_NAMES] ?? r.firstChoiceDepartment,
      'Choice Zone': r.firstChoiceZone ? `Zone ${r.firstChoiceZone}` : '',
      'Choice LGA': r.firstChoiceLga ?? '',
      'Second Choice': r.secondChoicePostName ?? '',
      Availability: r.weeklyAvailability,
      Status: r.status,
      'Deen (/25)': r.assessment?.deenScore ?? '',
      'Work Ethics (/20)': r.assessment?.ethicsScore ?? '',
      'Role Knowledge (/25)': r.assessment?.roleScore ?? '',
      'Objective Total (/70)': r.assessment?.objectiveTotal ?? '',
      'Written (/30)': r.assessment?.writtenScore ?? 'Pending',
      'Final Total (/100)': r.assessment?.totalScore ?? '',
      'Tab Switches': r.assessment?.tabSwitchCount ?? 0,
      'Submitted At': r.submittedAt ? new Date(r.submittedAt).toISOString() : '',
    }));

    const workbook = XLSX.utils.book_new();
    const worksheet = XLSX.utils.json_to_sheet(sheetData);
    XLSX.utils.book_append_sheet(workbook, worksheet, 'Applicants');
    const buffer = XLSX.write(workbook, { type: 'buffer', bookType: 'xlsx' }) as Buffer;

    await logAdminAction({
      actorEmail: admin.email,
      actorRole: admin.role,
      action: 'EXPORT_EXCEL',
      entityType: 'applicants',
      details: { rowCount: rows.length },
    });

    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', 'attachment; filename="MCAN-Osun-Volunteers.xlsx"');
    res.send(buffer);
  } catch (err) {
    console.error('Excel export error:', err);
    res.status(500).json({ error: 'Unable to export Excel spreadsheet.' });
  }
});

app.get('/api/admin/export/backup', requireSuperAdmin, async (req: AuthRequest, res) => {
  try {
    const [settingsRows, postRows, questionRows, applicantRows, assessmentRows, adminRows, auditRows] =
      await Promise.all([
        db.select().from(appSettings),
        db.select().from(posts),
        db.select().from(questionBank),
        db.select().from(applicants),
        db.select().from(assessments),
        db.select().from(adminUsers),
        db.select().from(auditLogs).orderBy(desc(auditLogs.createdAt)).limit(1000),
      ]);

    await logAdminAction({
      actorEmail: req.adminProfile!.email,
      actorRole: req.adminProfile!.role,
      action: 'EXPORT_BACKUP',
      entityType: 'system',
    });

    res.setHeader('Content-Type', 'application/json');
    res.setHeader('Content-Disposition', 'attachment; filename="mcan-osun-backup.json"');
    res.json({
      exportedAt: new Date().toISOString(),
      appSettings: settingsRows,
      posts: postRows,
      questionBank: questionRows,
      applicants: applicantRows,
      assessments: assessmentRows,
      adminUsers: adminRows,
      auditLogs: auditRows,
    });
  } catch (err) {
    console.error('Backup export error:', err);
    res.status(500).json({ error: 'Unable to generate database backup.' });
  }
});

// ---- Question Bank Management ----
app.get('/api/admin/questions', async (req: AuthRequest, res) => {
  try {
    const admin = req.adminProfile!;
    const rows = await db.select().from(questionBank).orderBy(questionBank.category, questionBank.id);

    const category = req.query.category as string | undefined;
    const department = req.query.department as string | undefined;
    const approvedFilter = req.query.approved as string | undefined;

    const filtered = rows.filter((q) => {
      if (admin.role === 'department_reviewer' && q.category === 'role' && q.department !== admin.department) {
        return false;
      }
      if (category && q.category !== category) return false;
      if (department && q.department !== department) return false;
      if (approvedFilter === 'true' && !q.isApproved) return false;
      if (approvedFilter === 'false' && q.isApproved) return false;
      return true;
    });

    res.json({ questions: filtered });
  } catch (err) {
    console.error('Error fetching questions:', err);
    res.status(500).json({ error: 'Unable to load question bank.' });
  }
});

const questionCreateSchema = z.object({
  category: z.enum(['deen', 'ethics', 'role', 'written', 'experience']),
  department: z.enum(['ICT', 'DAW', 'CMP', 'WLF']).optional().nullable(),
  postCode: z.string().trim().max(30).optional().nullable(),
  prompt: z.string().trim().min(10, 'Question text is too short.').max(1000),
  options: z.array(z.string().trim().min(1).max(400)).min(2).max(6).optional().nullable(),
  correctIndex: z.number().int().min(0).max(5).optional().nullable(),
  sourceCitation: z.string().trim().max(300).optional().nullable(),
  isApproved: z.boolean().optional(),
});

app.post('/api/admin/questions', requireSuperAdmin, async (req: AuthRequest, res) => {
  try {
    const parsed = questionCreateSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid question details.' });
      return;
    }

    const d = parsed.data;
    if (d.category === 'deen' && !d.sourceCitation?.trim()) {
      res.status(400).json({ error: 'Deen questions must include an authentic source citation.' });
      return;
    }

    const isMcq = d.category === 'deen' || d.category === 'ethics' || d.category === 'role';
    if (isMcq && (!d.options || d.options.length < 2 || d.correctIndex == null || d.correctIndex >= d.options.length)) {
      res.status(400).json({ error: 'Multiple choice questions require options and a valid correct answer.' });
      return;
    }

    const [created] = await db
      .insert(questionBank)
      .values({
        category: d.category,
        department: d.department ?? null,
        postCode: d.postCode ?? null,
        prompt: d.prompt,
        options: isMcq ? d.options ?? null : null,
        correctIndex: isMcq ? d.correctIndex ?? null : null,
        sourceCitation: d.sourceCitation || null,
        isApproved: false,
      })
      .returning();

    await logAdminAction({
      actorEmail: req.adminProfile!.email,
      actorRole: req.adminProfile!.role,
      action: 'CREATE_QUESTION',
      entityType: 'question',
      entityId: created.id,
      details: { category: created.category },
    });

    res.status(201).json({ question: created });
  } catch (err) {
    console.error('Error creating question:', err);
    res.status(500).json({ error: 'Unable to add question.' });
  }
});

app.patch('/api/admin/questions/:id', requireSuperAdmin, async (req: AuthRequest, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id)) {
      res.status(400).json({ error: 'Invalid question ID.' });
      return;
    }
    const existingRows = await db.select().from(questionBank).where(eq(questionBank.id, id)).limit(1);
    const existing = existingRows[0];
    if (!existing) {
      res.status(404).json({ error: 'Question not found.' });
      return;
    }

    const patchSchema = questionCreateSchema.partial();
    const parsed = patchSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid update.' });
      return;
    }
    const d = parsed.data;
    const nextCategory = d.category ?? existing.category;
    const nextSource = d.sourceCitation !== undefined ? d.sourceCitation : existing.sourceCitation;
    if (nextCategory === 'deen' && d.isApproved === true && !nextSource?.trim()) {
      res.status(400).json({ error: 'Deen questions require a source citation before approval.' });
      return;
    }

    const [updated] = await db
      .update(questionBank)
      .set({
        prompt: d.prompt ?? existing.prompt,
        options: d.options !== undefined ? d.options : existing.options,
        correctIndex: d.correctIndex !== undefined ? d.correctIndex : existing.correctIndex,
        sourceCitation: nextSource,
        isApproved: d.isApproved !== undefined ? d.isApproved : existing.isApproved,
        approvedBy:
          d.isApproved === true
            ? req.adminProfile!.email
            : d.isApproved === false
              ? null
              : existing.approvedBy,
        approvedAt:
          d.isApproved === true ? new Date() : d.isApproved === false ? null : existing.approvedAt,
      })
      .where(eq(questionBank.id, id))
      .returning();

    await logAdminAction({
      actorEmail: req.adminProfile!.email,
      actorRole: req.adminProfile!.role,
      action: d.isApproved === true ? 'APPROVE_QUESTION' : 'UPDATE_QUESTION',
      entityType: 'question',
      entityId: id,
      details: { isApproved: updated.isApproved },
    });

    res.json({ question: updated });
  } catch (err) {
    console.error('Error updating question:', err);
    res.status(500).json({ error: 'Unable to update question.' });
  }
});

app.post('/api/admin/questions/approve-all', requireSuperAdmin, async (req: AuthRequest, res) => {
  try {
    const category = typeof req.body?.category === 'string' ? req.body.category : null;
    const condition = category
      ? and(eq(questionBank.isApproved, false), eq(questionBank.category, category))
      : eq(questionBank.isApproved, false);

    const updated = await db
      .update(questionBank)
      .set({
        isApproved: true,
        approvedBy: req.adminProfile!.email,
        approvedAt: new Date(),
      })
      .where(condition)
      .returning({ id: questionBank.id });

    await logAdminAction({
      actorEmail: req.adminProfile!.email,
      actorRole: req.adminProfile!.role,
      action: 'APPROVE_ALL_QUESTIONS',
      entityType: 'question_bank',
      details: { category: category ?? 'all', count: updated.length },
    });

    res.json({ approvedCount: updated.length });
  } catch (err) {
    console.error('Bulk approve error:', err);
    res.status(500).json({ error: 'Unable to approve draft questions.' });
  }
});

app.delete('/api/admin/questions/:id', requireSuperAdmin, async (req: AuthRequest, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id)) {
      res.status(400).json({ error: 'Invalid question ID.' });
      return;
    }
    await db.delete(questionBank).where(eq(questionBank.id, id));
    await logAdminAction({
      actorEmail: req.adminProfile!.email,
      actorRole: req.adminProfile!.role,
      action: 'DELETE_QUESTION',
      entityType: 'question',
      entityId: id,
    });
    res.json({ deleted: true });
  } catch (err) {
    console.error('Delete question error:', err);
    res.status(500).json({ error: 'Unable to delete question.' });
  }
});

// ---- Settings & Post Controls (Super Admin) ----
app.get('/api/admin/settings', requireSuperAdmin, async (_req, res) => {
  try {
    const [settingsRows, postRows] = await Promise.all([
      db.select().from(appSettings).where(eq(appSettings.id, 1)).limit(1),
      db.select().from(posts).orderBy(posts.sortOrder),
    ]);
    res.json({
      settings: settingsRows[0],
      posts: postRows.filter((p) => !REMOVED_POST_CODES.has(p.code)),
    });
  } catch (err) {
    console.error('Error fetching admin settings:', err);
    res.status(500).json({ error: 'Unable to load settings.' });
  }
});

const settingsSchema = z.object({
  closingDate: z.string().datetime({ offset: true }).or(z.string().min(10)),
  isRegistrationOpen: z.boolean(),
  welcomeNote: z.string().trim().min(10).max(600),
  assessmentDurationMinutes: z.number().int().min(5).max(120),
});

app.patch('/api/admin/settings', requireSuperAdmin, async (req: AuthRequest, res) => {
  try {
    const parsed = settingsSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid settings.' });
      return;
    }
    const closing = new Date(parsed.data.closingDate);
    if (Number.isNaN(closing.getTime())) {
      res.status(400).json({ error: 'Please select a valid closing date.' });
      return;
    }

    const [updated] = await db
      .update(appSettings)
      .set({
        closingDate: closing,
        isRegistrationOpen: parsed.data.isRegistrationOpen,
        welcomeNote: parsed.data.welcomeNote,
        assessmentDurationMinutes: parsed.data.assessmentDurationMinutes,
        updatedBy: req.adminProfile!.email,
        updatedAt: new Date(),
      })
      .where(eq(appSettings.id, 1))
      .returning();

    await logAdminAction({
      actorEmail: req.adminProfile!.email,
      actorRole: req.adminProfile!.role,
      action: 'UPDATE_SETTINGS',
      entityType: 'app_settings',
      entityId: 1,
      details: { closingDate: closing.toISOString(), isRegistrationOpen: parsed.data.isRegistrationOpen },
    });

    res.json({ settings: updated });
  } catch (err) {
    console.error('Error updating settings:', err);
    res.status(500).json({ error: 'Unable to save settings.' });
  }
});

const postUpdateSchema = z.object({
  isOpen: z.boolean(),
  applicationLimit: z.number().int().min(1).max(10000).nullable(),
});

// ---- Automated Acceptance Templates per Position ----
app.get('/api/admin/acceptance/posts', async (req: AuthRequest, res) => {
  try {
    const admin = req.adminProfile!;
    const allPosts = await db.select().from(posts).orderBy(posts.sortOrder, posts.id);
    const activePosts = allPosts.filter((p) => !REMOVED_POST_CODES.has(p.code));
    const scoped =
      admin.role === 'department_reviewer' && admin.department
        ? activePosts.filter((p) => p.department === admin.department)
        : activePosts;

    res.json({
      posts: scoped.map((p) => ({
        id: p.id,
        code: p.code,
        name: p.name,
        department: p.department,
        acceptanceTemplate: p.acceptanceTemplate,
        defaultTemplate: getDefaultAcceptanceTemplate(p.code),
        onboardingWhatsappLink: p.onboardingWhatsappLink ?? '',
      })),
    });
  } catch (err) {
    console.error('Error loading acceptance templates:', err);
    res.status(500).json({ error: 'Unable to load acceptance templates.' });
  }
});

const acceptanceTemplateUpdateSchema = z.object({
  acceptanceTemplate: z.string().trim().max(5000).nullable().optional(),
  onboardingWhatsappLink: z
    .string()
    .trim()
    .max(500)
    .refine((v) => !v || isValidHttpUrl(v), {
      message: 'WhatsApp group link must start with https:// or http://',
    })
    .nullable()
    .optional(),
});

app.patch('/api/admin/posts/:id/acceptance-template', async (req: AuthRequest, res) => {
  try {
    const admin = req.adminProfile!;
    if (admin.role === 'zone_coordinator') {
      res.status(403).json({ error: 'Zone Coordinators cannot edit acceptance templates.' });
      return;
    }

    const id = Number(req.params.id);
    const parsed = acceptanceTemplateUpdateSchema.safeParse(req.body);
    if (!Number.isInteger(id) || id <= 0 || !parsed.success) {
      res.status(400).json({
        error: parsed.error?.issues[0]?.message || 'Invalid acceptance template payload.',
      });
      return;
    }

    const existingRows = await db.select().from(posts).where(eq(posts.id, id)).limit(1);
    const existing = existingRows[0];
    if (!existing) {
      res.status(404).json({ error: 'Position not found.' });
      return;
    }
    if (admin.role === 'department_reviewer' && admin.department !== existing.department) {
      res.status(403).json({ error: 'You can only edit templates for your assigned department.' });
      return;
    }

    const [updated] = await db
      .update(posts)
      .set({
        acceptanceTemplate:
          parsed.data.acceptanceTemplate !== undefined
            ? parsed.data.acceptanceTemplate || null
            : existing.acceptanceTemplate,
        onboardingWhatsappLink:
          parsed.data.onboardingWhatsappLink !== undefined
            ? parsed.data.onboardingWhatsappLink || null
            : existing.onboardingWhatsappLink,
      })
      .where(eq(posts.id, id))
      .returning();

    const row = updated ?? existing;

    await logAdminAction({
      actorEmail: admin.email,
      actorRole: admin.role,
      action: 'UPDATE_ACCEPTANCE_TEMPLATE',
      entityType: 'post',
      entityId: row.code,
      details: {
        hasCustomTemplate: Boolean(row.acceptanceTemplate),
        hasWhatsappGroup: Boolean(row.onboardingWhatsappLink),
      },
    });

    res.json({
      post: {
        id: row.id,
        code: row.code,
        name: row.name,
        department: row.department,
        acceptanceTemplate: row.acceptanceTemplate,
        defaultTemplate: getDefaultAcceptanceTemplate(row.code),
        onboardingWhatsappLink: row.onboardingWhatsappLink ?? '',
      },
    });
  } catch (err) {
    console.error('Error saving acceptance template:', err);
    res.status(500).json({ error: 'Unable to save acceptance template.' });
  }
});

app.patch('/api/admin/posts/:id', requireSuperAdmin, async (req: AuthRequest, res) => {
  try {
    const id = Number(req.params.id);
    const parsed = postUpdateSchema.safeParse(req.body);
    if (!Number.isInteger(id) || !parsed.success) {
      res.status(400).json({ error: 'Invalid post settings.' });
      return;
    }

    const [updated] = await db
      .update(posts)
      .set({
        isOpen: parsed.data.isOpen,
        applicationLimit: parsed.data.applicationLimit,
      })
      .where(eq(posts.id, id))
      .returning();

    if (!updated) {
      res.status(404).json({ error: 'Post not found.' });
      return;
    }

    await logAdminAction({
      actorEmail: req.adminProfile!.email,
      actorRole: req.adminProfile!.role,
      action: 'UPDATE_POST',
      entityType: 'post',
      entityId: updated.code,
      details: { isOpen: updated.isOpen, applicationLimit: updated.applicationLimit },
    });

    res.json({ post: updated });
  } catch (err) {
    console.error('Error updating post:', err);
    res.status(500).json({ error: 'Unable to update post settings.' });
  }
});

// ---- Team & Audit Log (Super Admin) ----
app.get('/api/admin/team', requireSuperAdmin, async (_req, res) => {
  try {
    const members = await db.select().from(adminUsers).orderBy(adminUsers.createdAt);
    res.json({ members });
  } catch (err) {
    console.error('Error loading admin team:', err);
    res.status(500).json({ error: 'Unable to load admin team.' });
  }
});

const teamCreateSchema = z.object({
  email: z.string().trim().email(),
  fullName: z.string().trim().min(2).max(120),
  role: z.enum(['super_admin', 'department_reviewer', 'zone_coordinator']),
  department: z.enum(['ICT', 'DAW', 'CMP', 'WLF']).optional().nullable(),
  zoneCode: z.enum(['A', 'B', 'C', 'D', 'E']).optional().nullable(),
});

app.post('/api/admin/team', requireSuperAdmin, async (req: AuthRequest, res) => {
  try {
    const parsed = teamCreateSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid team member details.' });
      return;
    }
    const d = parsed.data;
    if (d.role === 'department_reviewer' && !d.department) {
      res.status(400).json({ error: 'Department Reviewers must have an assigned department.' });
      return;
    }
    if (d.role === 'zone_coordinator' && !d.zoneCode) {
      res.status(400).json({ error: 'Zone Coordinators must have an assigned zone.' });
      return;
    }

    const email = d.email.toLowerCase();
    const [created] = await db
      .insert(adminUsers)
      .values({
        email,
        fullName: d.fullName,
        role: d.role,
        department: d.role === 'department_reviewer' ? d.department ?? null : null,
        zoneCode: d.role === 'zone_coordinator' ? d.zoneCode ?? null : null,
        isActive: true,
      })
      .onConflictDoUpdate({
        target: adminUsers.email,
        set: {
          fullName: d.fullName,
          role: d.role,
          department: d.role === 'department_reviewer' ? d.department ?? null : null,
          zoneCode: d.role === 'zone_coordinator' ? d.zoneCode ?? null : null,
          isActive: true,
        },
      })
      .returning();

    await logAdminAction({
      actorEmail: req.adminProfile!.email,
      actorRole: req.adminProfile!.role,
      action: 'UPSERT_ADMIN_USER',
      entityType: 'admin_user',
      entityId: email,
      details: { role: d.role, department: d.department, zoneCode: d.zoneCode },
    });

    res.status(201).json({ member: created });
  } catch (err) {
    console.error('Error adding team member:', err);
    res.status(500).json({ error: 'Unable to save admin account.' });
  }
});

app.patch('/api/admin/team/:id', requireSuperAdmin, async (req: AuthRequest, res) => {
  try {
    const id = Number(req.params.id);
    const isActive = Boolean(req.body?.isActive);
    if (!Number.isInteger(id)) {
      res.status(400).json({ error: 'Invalid admin ID.' });
      return;
    }
    if (req.adminProfile!.id === id && !isActive) {
      res.status(400).json({ error: 'You cannot deactivate your own Super Admin account.' });
      return;
    }
    const [updated] = await db
      .update(adminUsers)
      .set({ isActive })
      .where(eq(adminUsers.id, id))
      .returning();
    if (!updated) {
      res.status(404).json({ error: 'Admin account not found.' });
      return;
    }
    await logAdminAction({
      actorEmail: req.adminProfile!.email,
      actorRole: req.adminProfile!.role,
      action: 'TOGGLE_ADMIN_USER',
      entityType: 'admin_user',
      entityId: updated.email,
      details: { isActive },
    });
    res.json({ member: updated });
  } catch (err) {
    console.error('Error toggling admin user:', err);
    res.status(500).json({ error: 'Unable to update admin account.' });
  }
});

app.get('/api/admin/audit-logs', requireSuperAdmin, async (_req, res) => {
  try {
    const logs = await db
      .select()
      .from(auditLogs)
      .orderBy(desc(auditLogs.createdAt))
      .limit(200);
    res.json({ logs });
  } catch (err) {
    console.error('Error fetching audit logs:', err);
    res.status(500).json({ error: 'Unable to load audit log.' });
  }
});

// =========================================================================
// VITE DEV MIDDLEWARE / PRODUCTION STATIC FILES
// =========================================================================

async function startServer() {
  const isProd = process.env['NODE_ENV'] === 'production';

  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'API endpoint not found.' });
  });

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const serverDir = path.dirname(fileURLToPath(import.meta.url));
    const distDir = path.resolve(serverDir, 'dist');
    app.use(
      express.static(distDir, {
        setHeaders: (res, filePath) => {
          if (filePath.endsWith('index.html')) {
            res.setHeader('Cache-Control', 'no-cache, must-revalidate');
          }
        },
      }),
    );
    app.get('*', (_req, res) => {
      const indexFile = path.join(distDir, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.setHeader('Cache-Control', 'no-cache, must-revalidate');
        res.sendFile(indexFile);
      } else {
        res.status(404).send('Build not found.');
      }
    });
  }

  const port = Number(process.env['PORT'] || 3000);
  app.listen(port, '0.0.0.0', () => {
    console.log(`MCAN Osun Volunteer Portal running on http://0.0.0.0:${port}`);
  });
}

startServer().catch((err) => {
  console.error('Fatal server error:', err);
  process.exit(1);
});
