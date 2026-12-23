import crypto from 'node:crypto';
import { and, eq, inArray, isNull } from 'drizzle-orm';
import { db } from '../db/index.ts';
import { applicants, assessments, auditLogs, questionBank } from '../db/schema.ts';

export function shuffleArray<T>(items: T[]): T[] {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = crypto.randomInt(0, i + 1);
    const tmp = copy[i];
    copy[i] = copy[j];
    copy[j] = tmp;
  }
  return copy;
}

export async function logAdminAction(params: {
  actorEmail: string;
  actorRole: string;
  action: string;
  entityType: string;
  entityId?: string | number | null;
  details?: Record<string, unknown>;
}): Promise<void> {
  try {
    await db.insert(auditLogs).values({
      actorEmail: params.actorEmail,
      actorRole: params.actorRole,
      action: params.action,
      entityType: params.entityType,
      entityId: params.entityId != null ? String(params.entityId) : null,
      details: params.details ?? null,
    });
  } catch (error) {
    console.error('Failed to write audit log:', error);
  }
}

export interface FinalizeResult {
  alreadySubmitted: boolean;
  assessment: typeof assessments.$inferSelect;
}

/**
 * Atomically scores and submits an assessment attempt.
 * Safe against simultaneous duplicate submissions via conditional WHERE submitted_at IS NULL.
 * Scoring weights:
 * - Deen: 5 questions x 5 marks = 25
 * - Work ethics: 5 questions x 4 marks = 20
 * - Role knowledge: 5 questions x 5 marks = 25
 * - Objective total = 70 (written 30 scored later by admin rubric)
 */
export async function finalizeAssessment(
  assessmentId: number,
  autoSubmitted: boolean,
): Promise<FinalizeResult | null> {
  return db.transaction(async (tx) => {
    const currentRows = await tx
      .select()
      .from(assessments)
      .where(eq(assessments.id, assessmentId))
      .for('update');

    const current = currentRows[0];
    if (!current) return null;

    if (current.submittedAt) {
      return { alreadySubmitted: true, assessment: current };
    }

    const objectiveIds = [
      ...current.deenQuestionIds,
      ...current.ethicsQuestionIds,
      ...current.roleQuestionIds,
    ];

    const questions =
      objectiveIds.length > 0
        ? await tx
            .select({
              id: questionBank.id,
              correctIndex: questionBank.correctIndex,
            })
            .from(questionBank)
            .where(inArray(questionBank.id, objectiveIds))
        : [];

    const correctMap = new Map<number, number | null>();
    for (const q of questions) {
      correctMap.set(q.id, q.correctIndex);
    }

    const answers = current.answers ?? {};

    let deenCorrect = 0;
    for (const qId of current.deenQuestionIds) {
      const selected = answers[String(qId)];
      if (typeof selected === 'number' && selected === correctMap.get(qId)) {
        deenCorrect += 1;
      }
    }

    let ethicsCorrect = 0;
    for (const qId of current.ethicsQuestionIds) {
      const selected = answers[String(qId)];
      if (typeof selected === 'number' && selected === correctMap.get(qId)) {
        ethicsCorrect += 1;
      }
    }

    let roleCorrect = 0;
    for (const qId of current.roleQuestionIds) {
      const selected = answers[String(qId)];
      if (typeof selected === 'number' && selected === correctMap.get(qId)) {
        roleCorrect += 1;
      }
    }

    const deenScore = deenCorrect * 5;
    const ethicsScore = ethicsCorrect * 4;
    const roleScore = roleCorrect * 5;
    const objectiveTotal = deenScore + ethicsScore + roleScore;
    const now = new Date();

    const updatedRows = await tx
      .update(assessments)
      .set({
        submittedAt: now,
        autoSubmitted,
        deenScore,
        ethicsScore,
        roleScore,
        objectiveTotal,
        updatedAt: now,
      })
      .where(and(eq(assessments.id, assessmentId), isNull(assessments.submittedAt)))
      .returning();

    const finalized = updatedRows[0] ?? current;

    await tx
      .update(applicants)
      .set({
        status: 'submitted',
        submittedAt: now,
        updatedAt: now,
      })
      .where(eq(applicants.id, finalized.applicantId));

    return { alreadySubmitted: false, assessment: finalized };
  });
}

export function isExpiredWithGrace(expiresAt: Date, graceMs = 15_000): boolean {
  return Date.now() > expiresAt.getTime() + graceMs;
}
