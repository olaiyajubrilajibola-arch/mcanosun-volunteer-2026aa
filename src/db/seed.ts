import { sql } from 'drizzle-orm';
import { db } from './index.ts';
import { appSettings, posts, questionBank, adminUsers } from './schema.ts';
import { ALL_QUESTION_SEEDS } from './questionSeeds.ts';
import { INITIAL_POSTS, INITIAL_SUPER_ADMIN_EMAIL } from '../shared/constants.ts';

/**
 * Idempotent database bootstrap & seed routine.
 * Safe to invoke on demand from CLI or server startup (never drops data).
 */
export async function ensureSequenceAndSeeds(): Promise<void> {
  // 1. Singleton app settings (volunteer_number_seq is declared in src/db/schema.ts)
  const existingSettings = await db.select().from(appSettings).limit(1);
  if (existingSettings.length === 0) {
    const defaultClose = new Date();
    defaultClose.setDate(defaultClose.getDate() + 30);
    await db
      .insert(appSettings)
      .values({
        id: 1,
        closingDate: defaultClose,
        isRegistrationOpen: true,
        welcomeNote:
          'Serve Allah, strengthen brotherhood and sisterhood, and build lasting impact across all 30 Local Government Areas and 5 Zones of Osun State during your service year.',
        assessmentDurationMinutes: 20,
      })
      .onConflictDoNothing();
  }

  // 3. Posts catalog (single batched idempotent insert by unique code)
  await db
    .insert(posts)
    .values(
      INITIAL_POSTS.map((post) => ({
        code: post.code,
        name: post.name,
        department: post.department,
        requiresZone: post.requiresZone,
        requiresLga: post.requiresLga,
        genderRestriction: post.genderRestriction,
        isOpen: true,
        sortOrder: post.sortOrder,
      })),
    )
    .onConflictDoNothing({ target: posts.code });

  // 4. Seed initial Super Admin email (uid binds on first verified Google Sign-In)
  const ownerEmail = (process.env['INITIAL_SUPER_ADMIN_EMAIL'] || INITIAL_SUPER_ADMIN_EMAIL)
    .trim()
    .toLowerCase();
  if (ownerEmail) {
    await db
      .insert(adminUsers)
      .values({
        email: ownerEmail,
        fullName: 'MCAN Osun Super Admin',
        role: 'super_admin',
        isActive: true,
      })
      .onConflictDoNothing({ target: adminUsers.email });
  }

  // 5. Draft question banks (only seed when table is empty so admin edits/approvals are preserved)
  const existingQuestions = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(questionBank);
  const count = existingQuestions[0]?.count ?? 0;

  if (count === 0) {
    await db.insert(questionBank).values(
      ALL_QUESTION_SEEDS.map((q) => ({
        category: q.category,
        postCode: q.postCode ?? null,
        department: q.department ?? null,
        prompt: q.prompt,
        options: q.options ?? null,
        correctIndex: q.correctIndex ?? null,
        sourceCitation: q.sourceCitation ?? null,
        // Strictly unapproved until reviewed and approved by an admin!
        isApproved: false,
      })),
    );
  }
}

// Allow direct CLI execution via `npx tsx src/db/seed.ts`
const isDirectRun = process.argv[1]?.endsWith('seed.ts');
if (isDirectRun) {
  import('dotenv').then(async (dotenv) => {
    dotenv.config();
    try {
      await ensureSequenceAndSeeds();
      console.log('Seed completed cleanly.');
      process.exit(0);
    } catch (err) {
      console.error('Seed failed:', err);
      process.exit(1);
    }
  });
}
