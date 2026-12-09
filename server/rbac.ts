import type { NextFunction, Request, Response } from 'express';
import type { UserRole, VerificationClaim } from '../src/shared/types.ts';
import { verifyAuthToken } from './auth.ts';
import { db } from './db.ts';

export interface RequestActor {
  id: string;
  name: string;
  role: UserRole;
  authenticated: boolean;
}

export function resolveRequestActor(req: Request): RequestActor {
  const authHeader = req.header('authorization') || '';
  if (authHeader.startsWith('Bearer ')) {
    const token = authHeader.slice(7).trim();
    const verified = verifyAuthToken(token);
    if (verified) {
      // Confirm role & existence against persisted account store
      const stored = db.getState().users.find((u) => u.id === verified.sub);
      if (stored) {
        return {
          id: stored.id,
          name: stored.displayName,
          role: stored.role,
          authenticated: true,
        };
      }
    }
  }

  return {
    id: 'guest',
    name: 'Guest',
    role: 'visitor',
    authenticated: false,
  };
}

export function requireAuthenticated(
  req: Request,
  res: Response,
  next: NextFunction
): void {
  const actor = resolveRequestActor(req);
  if (!actor.authenticated || actor.role === 'visitor') {
    res.status(401).json({
      error: 'Authentication required',
      code: 'AUTH_REQUIRED',
      message: 'Please sign in with your mobile number or email and password to continue.',
    });
    return;
  }
  next();
}

export function requireSubmitter(
  req: Request,
  res: Response,
  next: NextFunction
): void {
  requireAuthenticated(req, res, next);
}

export function requireCoordinator(
  req: Request,
  res: Response,
  next: NextFunction
): void {
  const actor = resolveRequestActor(req);
  if (!actor.authenticated) {
    res.status(401).json({
      error: 'Authentication required',
      code: 'AUTH_REQUIRED',
      message: 'Sign in with a Coordinator account to access the Coordinator Desk.',
    });
    return;
  }
  if (actor.role !== 'coordinator') {
    res.status(403).json({
      error: 'Coordinator authorization required',
      code: 'FORBIDDEN_COORDINATOR_ONLY',
      message:
        'This endpoint is restricted to Lost-and-Found Coordinators.',
    });
    return;
  }
  next();
}

export function sanitizeClaimForActor(
  claim: VerificationClaim,
  actor: RequestActor
): VerificationClaim {
  if (actor.authenticated && (actor.role === 'coordinator' || actor.id === claim.claimantId)) {
    return claim;
  }
  const { answers: _hiddenAnswers, additionalNote: _hiddenNote, ...safe } = claim;
  return {
    ...safe,
    hasAnswers: Boolean(claim.answers && claim.answers.length > 0),
  };
}
