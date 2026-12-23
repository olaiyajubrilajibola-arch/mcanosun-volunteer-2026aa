import type { Request, Response, NextFunction } from 'express';
import type { DecodedIdToken } from 'firebase-admin/auth';
import { eq } from 'drizzle-orm';
import { adminAuth } from '../lib/firebase-admin.ts';
import { db } from '../db/index.ts';
import { adminUsers } from '../db/schema.ts';
import { INITIAL_SUPER_ADMIN_EMAIL, type AdminRole } from '../shared/constants.ts';

export interface AdminProfile {
  id: number;
  uid: string | null;
  email: string;
  fullName: string;
  role: AdminRole;
  department: string | null;
  zoneCode: string | null;
  isActive: boolean;
}

export interface AuthRequest extends Request {
  user?: DecodedIdToken;
  adminProfile?: AdminProfile;
}

export const requireAuth = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Unauthorized: Missing authentication token.' });
    return;
  }

  const token = authHeader.slice('Bearer '.length).trim();
  if (!token) {
    res.status(401).json({ error: 'Unauthorized: Empty authentication token.' });
    return;
  }

  try {
    req.user = await adminAuth.verifyIdToken(token);
    next();
  } catch (error) {
    console.error('Error verifying Firebase ID token:', error);
    res.status(401).json({ error: 'Unauthorized: Invalid or expired sign-in session.' });
  }
};

export const requireAdmin = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  await requireAuth(req, res, async () => {
    try {
      const email = (req.user?.email ?? '').toLowerCase();
      const uid = req.user?.uid ?? '';
      if (!email) {
        res.status(403).json({ error: 'Your Google account must provide a verified email address.' });
        return;
      }

      const bootstrapEmail = (
        process.env['INITIAL_SUPER_ADMIN_EMAIL'] || INITIAL_SUPER_ADMIN_EMAIL
      )
        .trim()
        .toLowerCase();

      let rows = await db
        .select()
        .from(adminUsers)
        .where(eq(adminUsers.email, email))
        .limit(1);

      let profile = rows[0];

      // Auto-provision the initial owner account as Super Admin on first sign-in
      if (!profile && email === bootstrapEmail) {
        const inserted = await db
          .insert(adminUsers)
          .values({
            uid,
            email,
            fullName: req.user?.name || 'MCAN Osun Super Admin',
            role: 'super_admin',
            isActive: true,
          })
          .onConflictDoUpdate({
            target: adminUsers.email,
            set: { uid },
          })
          .returning();
        profile = inserted[0];
      } else if (profile && !profile.uid && uid) {
        const updated = await db
          .update(adminUsers)
          .set({ uid })
          .where(eq(adminUsers.id, profile.id))
          .returning();
        profile = updated[0];
      }

      if (!profile || !profile.isActive) {
        res.status(403).json({
          error:
            'This account does not have admin access yet. Please contact the MCAN Osun Super Admin to be added.',
        });
        return;
      }

      req.adminProfile = {
        id: profile.id,
        uid: profile.uid,
        email: profile.email,
        fullName: profile.fullName,
        role: profile.role as AdminRole,
        department: profile.department,
        zoneCode: profile.zoneCode,
        isActive: profile.isActive,
      };
      next();
    } catch (error) {
      console.error('Error loading admin profile:', error);
      res.status(500).json({ error: 'Unable to verify administrator access. Please try again.' });
    }
  });
};

export const requireSuperAdmin = (req: AuthRequest, res: Response, next: NextFunction): void => {
  if (req.adminProfile?.role !== 'super_admin') {
    res.status(403).json({ error: 'This action requires Super Admin privileges.' });
    return;
  }
  next();
};
