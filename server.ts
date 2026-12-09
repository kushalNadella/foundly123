import 'dotenv/config';
import express from 'express';
import path from 'path';
import fs from 'fs';
import { GoogleGenAI, Type } from '@google/genai';
import { createServer as createViteServer } from 'vite';
import { db } from './server/db.ts';
import { reverseGeocodeIndia, searchIndiaLocations } from './server/geocode.ts';
import {
  hashPassword,
  normalizeIdentifier,
  signAuthToken,
  toPublicSessionUser,
  verifyCoordinatorPasscode,
  verifyPassword,
  type StoredUserAccount,
} from './server/auth.ts';
import {
  requireAuthenticated,
  requireCoordinator,
  requireSubmitter,
  resolveRequestActor,
  sanitizeClaimForActor,
} from './server/rbac.ts';
import {
  obfuscatePublicCoords,
  sanitizePublicItem,
  SENSITIVE_CATEGORIES,
  validateReportInput,
} from './src/shared/matching.ts';
import type {
  ItemStatus,
  LostFoundItemRecord,
  PickupArrangement,
  UserRole,
  VerificationClaim,
} from './src/shared/types.ts';

const PORT = Number(process.env.PORT || 3000);
const isProduction = process.env.NODE_ENV === 'production';

function hasLiveGeminiKey(): boolean {
  const key = process.env.GEMINI_API_KEY?.trim();
  return Boolean(key && key !== 'MY_GEMINI_API_KEY' && key.length > 10);
}

function getAllowedCorsOrigins(): Set<string> {
  const origins = new Set<string>([
    'http://localhost:3000',
    'http://localhost:5173',
    'http://127.0.0.1:3000',
    'http://127.0.0.1:5173',
  ]);
  const envValues = [
    process.env.FRONTEND_URL,
    process.env.APP_URL,
    ...(process.env.ALLOWED_ORIGINS ? process.env.ALLOWED_ORIGINS.split(',') : []),
  ];
  for (const val of envValues) {
    const clean = (val || '').trim().replace(/\/+$/, '');
    if (clean && clean !== 'MY_APP_URL' && /^https?:\/\//i.test(clean)) {
      origins.add(clean);
    }
  }
  return origins;
}

function isOriginAllowed(origin: string | undefined, hostHeader: string | undefined): boolean {
  if (!origin) return false;
  const cleanOrigin = origin.replace(/\/+$/, '');
  const configured = getAllowedCorsOrigins();
  if (configured.has(cleanOrigin)) return true;
  // Same-origin / preview host match
  if (hostHeader && (cleanOrigin === `https://${hostHeader}` || cleanOrigin === `http://${hostHeader}`)) {
    return true;
  }
  return false;
}

function buildGuideAssistantReply(message: string, language: string): string {
  const q = message.toLowerCase();
  if (q.includes('lost') || q.includes('report')) {
    return (
      `To report a lost item, sign in with your mobile number or email and open "Report Lost". ` +
      `Step 1 lets you choose a category, Step 2 lets you describe the item or attach a photo, and Step 3 lets you use your live GPS location or pick any place across India on the map. ` +
      `Always add a private distinguishing detail in Step 2 so only the real owner can pass verification.`
    );
  }
  if (q.includes('found')) {
    return (
      `To report a found item, open "Report Found". Avoid publishing serial numbers, card digits, or personal ID details in the public description. ` +
      `Mark whether the item is still with you or handed in to a desk, and Foundly will suggest matching lost reports.`
    );
  }
  if (q.includes('verify') || q.includes('claim') || q.includes('mine') || q.includes('match')) {
    return (
      `Confidence bands (Strong, Possible, Low) are advisory suggestions only—they never prove ownership. ` +
      `When you click "I think this is mine", you answer private questions prepared from hidden details. A coordinator reviews your response before scheduling pickup.`
    );
  }
  if (q.includes('pickup') || q.includes('coordinator') || q.includes('desk') || q.includes('help')) {
    return (
      `Once a coordinator verifies your claim, the item moves to "Ready for pickup" with a scheduled pickup window and QR receipt. ` +
      `Visit the Help page for desk hours, retention policy, and step-by-step guidance.`
    );
  }
  return (
    `[Foundly Guide (${language.toUpperCase()})] I can help you submit a lost or found report, use live GPS location, understand match confidence bands, or arrange a verified pickup. ` +
    `For privacy, I never access private distinguishing details, verification answers, or personal contact info.`
  );
}

async function startServer() {
  const app = express();
  app.use((req, res, next) => {
    const origin = req.headers.origin;
    if (origin && isOriginAllowed(origin, req.headers.host)) {
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Vary', 'Origin');
      res.setHeader('Access-Control-Allow-Methods', 'GET,POST,PATCH,DELETE,OPTIONS');
      res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
    }
    if (req.method === 'OPTIONS') {
      res.status(204).end();
      return;
    }
    next();
  });
  app.use(express.json({ limit: '4mb' }));

  // Health & capability diagnostics
  app.get('/api/health', (_req, res) => {
    const state = db.getState();
    res.json({
      ok: true,
      service: state.settings.productName,
      authMode: 'production',
      coordinatorExists: state.users.some((u) => u.role === 'coordinator'),
      persistence: 'local_file_json',
      realtime: 'sse',
      aiConfigured: hasLiveGeminiKey(),
      mapProvider: 'openstreetmap_nominatim_with_india_fallback',
    });
  });

  // Real-time Server-Sent Events stream
  app.get('/api/events', (req, res) => {
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders();

    res.write(`event: connected\ndata: ${JSON.stringify({ ok: true })}\n\n`);
    const heartbeat = setInterval(() => {
      res.write(`event: ping\ndata: ${Date.now()}\n\n`);
    }, 25000);

    const unregister = db.registerSseClient(res);
    req.on('close', () => {
      clearInterval(heartbeat);
      unregister();
    });
  });

  // Public settings & auth status
  app.get('/api/settings', (_req, res) => {
    const state = db.getState();
    res.json({
      settings: state.settings,
      coordinatorExists: state.users.some((u) => u.role === 'coordinator'),
    });
  });

  // ==================== REAL AUTHENTICATION ROUTES ====================

  app.get('/api/auth/me', (req, res) => {
    const actor = resolveRequestActor(req);
    const state = db.getState();
    const coordinatorExists = state.users.some((u) => u.role === 'coordinator');
    if (!actor.authenticated) {
      res.json({ user: null, coordinatorExists });
      return;
    }
    const stored = state.users.find((u) => u.id === actor.id);
    res.json({
      user: stored ? toPublicSessionUser(stored) : null,
      coordinatorExists,
    });
  });

  app.post('/api/auth/register', (req, res) => {
    const { displayName, identifier, password, affiliation, claimCoordinator, coordinatorPasscode } =
      req.body as {
        displayName?: string;
        identifier?: string;
        password?: string;
        affiliation?: string;
        claimCoordinator?: boolean;
        coordinatorPasscode?: string;
      };

    const cleanName = String(displayName || '').trim().slice(0, 80);
    if (cleanName.length < 2) {
      res.status(400).json({ error: 'Please enter your full name (at least 2 characters).' });
      return;
    }

    const idCheck = normalizeIdentifier(String(identifier || ''));
    if (!idCheck.valid) {
      res.status(400).json({ error: idCheck.error });
      return;
    }

    const rawPassword = String(password || '');
    if (rawPassword.length < 6 || rawPassword.length > 128) {
      res.status(400).json({ error: 'Password must be between 6 and 128 characters.' });
      return;
    }

    const state = db.getState();
    const exists = state.users.some((u) => u.identifier === idCheck.normalized);
    if (exists) {
      res.status(409).json({
        error: 'An account with this mobile number or email already exists. Please sign in instead.',
      });
      return;
    }

    const coordinatorAlreadyExists = state.users.some((u) => u.role === 'coordinator');
    let assignedRole: UserRole = 'student';
    if (claimCoordinator) {
      if (!coordinatorAlreadyExists || verifyCoordinatorPasscode(String(coordinatorPasscode || ''))) {
        assignedRole = 'coordinator';
      } else {
        res.status(403).json({
          error:
            'A Coordinator account is already registered. Provide a valid Coordinator Passcode to register another Coordinator.',
        });
        return;
      }
    }

    const nowIso = new Date().toISOString();
    const account: StoredUserAccount = {
      id: `usr_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      displayName: cleanName,
      identifier: idCheck.normalized,
      identifierType: idCheck.type,
      email: idCheck.type === 'email' ? idCheck.normalized : undefined,
      phone: idCheck.type === 'phone' ? idCheck.normalized : undefined,
      role: assignedRole,
      affiliation:
        String(affiliation || '').trim().slice(0, 100) ||
        (assignedRole === 'coordinator' ? 'Foundly Coordinator' : 'Community & Campus Member'),
      passwordHash: hashPassword(rawPassword),
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    db.saveState((draft) => {
      draft.users.push(account);
    }, 'user_registered');

    const token = signAuthToken(account);
    res.status(201).json({
      token,
      user: toPublicSessionUser(account),
      coordinatorExists: assignedRole === 'coordinator' || coordinatorAlreadyExists,
    });
  });

  app.post('/api/auth/login', (req, res) => {
    const { identifier, password } = req.body as {
      identifier?: string;
      password?: string;
    };

    const idCheck = normalizeIdentifier(String(identifier || ''));
    const rawPassword = String(password || '');
    if (!idCheck.valid || !rawPassword) {
      res.status(400).json({ error: 'Enter your mobile number or email and password.' });
      return;
    }

    const state = db.getState();
    const account = state.users.find((u) => u.identifier === idCheck.normalized);
    if (!account || !verifyPassword(rawPassword, account.passwordHash)) {
      res.status(401).json({ error: 'Invalid mobile number/email or password.' });
      return;
    }

    const token = signAuthToken(account);
    res.json({
      token,
      user: toPublicSessionUser(account),
      coordinatorExists: state.users.some((u) => u.role === 'coordinator'),
    });
  });

  app.post('/api/auth/claim-coordinator', requireAuthenticated, (req, res) => {
    const actor = resolveRequestActor(req);
    const { passcode } = req.body as { passcode?: string };
    const state = db.getState();
    const coordinatorAlreadyExists = state.users.some(
      (u) => u.role === 'coordinator' && u.id !== actor.id
    );

    if (coordinatorAlreadyExists && !verifyCoordinatorPasscode(String(passcode || ''))) {
      res.status(403).json({
        error: 'Valid Coordinator Passcode required because a Coordinator already exists.',
      });
      return;
    }

    let updated!: StoredUserAccount;
    db.saveState((draft) => {
      const target = draft.users.find((u) => u.id === actor.id);
      if (target) {
        target.role = 'coordinator';
        target.affiliation = 'Foundly Coordinator';
        target.updatedAt = new Date().toISOString();
        updated = target;
      }
    }, 'user_role_updated');

    const token = signAuthToken(updated);
    res.json({
      token,
      user: toPublicSessionUser(updated),
      coordinatorExists: true,
    });
  });

  app.post('/api/auth/change-password', requireAuthenticated, (req, res) => {
    const actor = resolveRequestActor(req);
    const { currentPassword, newPassword } = req.body as {
      currentPassword?: string;
      newPassword?: string;
    };

    if (!newPassword || newPassword.length < 6 || newPassword.length > 128) {
      res.status(400).json({ error: 'New password must be between 6 and 128 characters.' });
      return;
    }

    const state = db.getState();
    const account = state.users.find((u) => u.id === actor.id);
    if (!account || !verifyPassword(String(currentPassword || ''), account.passwordHash)) {
      res.status(401).json({ error: 'Current password is incorrect.' });
      return;
    }

    db.saveState((draft) => {
      const target = draft.users.find((u) => u.id === actor.id);
      if (target) {
        target.passwordHash = hashPassword(newPassword);
        target.updatedAt = new Date().toISOString();
      }
    }, 'password_changed');

    res.json({ ok: true });
  });

  app.post('/api/auth/forgot-password', (req, res) => {
    const { identifier } = req.body as { identifier?: string };
    const idCheck = normalizeIdentifier(String(identifier || ''));
    if (!idCheck.valid) {
      res.status(400).json({ error: idCheck.error });
      return;
    }
    res.json({
      ok: true,
      message:
        'If an account matches this mobile number or email, contact your Coordinator Desk to reset access or create a new account with a verified Google login.',
    });
  });

  // Coordinator-only settings update
  app.patch('/api/settings', requireCoordinator, (req, res) => {
    const body = req.body as Partial<ReturnType<typeof db.getState>['settings']>;
    db.saveState((draft) => {
      if (typeof body.productName === 'string' && body.productName.trim().length >= 2) {
        draft.settings.productName = body.productName.trim().slice(0, 40);
      }
      if (typeof body.institutionName === 'string' && body.institutionName.trim().length >= 2) {
        draft.settings.institutionName = body.institutionName.trim().slice(0, 100);
      }
      if (typeof body.campusCenterLat === 'number' && typeof body.campusCenterLng === 'number') {
        draft.settings.campusCenterLat = body.campusCenterLat;
        draft.settings.campusCenterLng = body.campusCenterLng;
      }
      if (typeof body.campusRadiusKm === 'number' && body.campusRadiusKm > 0) {
        draft.settings.campusRadiusKm = Math.min(200, body.campusRadiusKm);
      }
      if (typeof body.retentionDays === 'number' && body.retentionDays >= 7) {
        draft.settings.retentionDays = Math.min(365, body.retentionDays);
      }
      if (typeof body.mapTileUrl === 'string' && body.mapTileUrl.startsWith('https://')) {
        draft.settings.mapTileUrl = body.mapTileUrl.trim();
      }
      if (Array.isArray(body.buildings)) {
        draft.settings.buildings = body.buildings;
      }
      if (Array.isArray(body.pickupPoints)) {
        draft.settings.pickupPoints = body.pickupPoints;
      }
    }, 'settings_updated');

    res.json({ settings: db.getState().settings });
  });

  // Public items list (strictly sanitized — no private details, contact info, or coordinator notes)
  app.get('/api/items', (req, res) => {
    const actor = resolveRequestActor(req);
    const state = db.getState();
    const publicItems = state.items.map(sanitizePublicItem);

    const claims = state.claims.map((c) => sanitizeClaimForActor(c, actor));
    res.json({
      items: publicItems,
      matches: state.matches,
      claims,
      pickups: state.pickups,
      auditEvents: state.auditEvents,
    });
  });

  // Public item detail
  app.get('/api/items/:id', (req, res) => {
    const actor = resolveRequestActor(req);
    const state = db.getState();
    const item = state.items.find((i) => i.id === req.params.id);
    if (!item) {
      res.status(404).json({ error: 'Report not found' });
      return;
    }

    const isOwner = actor.id === item.reporterId && actor.role !== 'visitor';
    const isCoordinator = actor.role === 'coordinator';

    const relatedMatches = state.matches.filter(
      (m) => m.lostItemId === item.id || m.foundItemId === item.id
    );
    const relatedClaims = state.claims
      .filter((c) => c.itemId === item.id)
      .map((c) => sanitizeClaimForActor(c, actor));
    const relatedPickups = state.pickups.filter((p) => p.itemId === item.id);
    const relatedAudits = state.auditEvents.filter((a) => a.itemId === item.id);

    res.json({
      item: sanitizePublicItem(item),
      ownerPrivateDetails: isOwner || isCoordinator ? item.privateDetails : undefined,
      matches: relatedMatches,
      claims: relatedClaims,
      pickups: relatedPickups,
      auditEvents: relatedAudits,
    });
  });

  // Submit new lost or found report
  app.post('/api/items', requireSubmitter, (req, res) => {
    const actor = resolveRequestActor(req);
    const body = req.body as Partial<LostFoundItemRecord>;
    const validation = validateReportInput(body);

    if (!validation.valid) {
      res.status(400).json({
        error: 'Validation failed',
        errors: validation.errors,
      });
      return;
    }

    const id = `item_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    const nowIso = new Date().toISOString();
    const lat = Number(body.lat);
    const lng = Number(body.lng);
    const { publicLat, publicLng } = obfuscatePublicCoords(lat, lng, id);

    const prompts = Array.isArray(body.verificationPrompts)
      ? body.verificationPrompts.map((p) => String(p).trim()).filter(Boolean).slice(0, 3)
      : [];

    if (prompts.length === 0 && body.privateDetails && body.privateDetails.trim().length > 0) {
      prompts.push(
        'Describe a private distinguishing detail, sticker, engraving, or unlisted item inside.'
      );
    }

    let createdRecord!: LostFoundItemRecord;
    db.saveState((draft) => {
      draft.nextReportSequence += 1;
      const reportCode = `FND-${draft.nextReportSequence}`;

      createdRecord = {
        id,
        reportCode,
        type: body.type!,
        category: body.category!,
        title: body.title!.trim().slice(0, 100),
        description: body.description!.trim().slice(0, 1200),
        eventDateTime: body.eventDateTime!,
        locationName: body.locationName!.trim().slice(0, 120),
        areaDetail: (body.areaDetail || 'India').trim().slice(0, 140),
        lat,
        lng,
        publicLat,
        publicLng,
        imageUrl: body.imageUrl,
        imageName: body.imageName?.slice(0, 120),
        imageVisualTags: Array.isArray(body.imageVisualTags)
          ? body.imageVisualTags.map((t) => String(t).slice(0, 24)).slice(0, 6)
          : [],
        status: 'open',
        custodyStatus: body.type === 'found' ? body.custodyStatus || 'with_finder' : undefined,
        handoffPreference: body.handoffPreference?.trim().slice(0, 180),
        privateDetails: body.privateDetails?.trim().slice(0, 500),
        verificationPrompts: prompts,
        contactPreference: body.contactPreference || 'in_app',
        contactInfo: body.contactInfo?.trim().slice(0, 120),
        reporterId: actor.id,
        reporterName: actor.name,
        reporterRole: actor.role,
        isDemo: false,
        createdAt: nowIso,
        updatedAt: nowIso,
        originalLanguage: body.originalLanguage || 'en',
      };

      draft.items.unshift(createdRecord);
      draft.auditEvents.unshift({
        id: `audit_${Date.now()}`,
        itemId: createdRecord.id,
        actorId: actor.id,
        actorName: actor.name,
        actorRole: actor.role,
        action: 'report_submitted',
        toStatus: 'open',
        summary: `Submitted ${createdRecord.type} report ${reportCode} (${createdRecord.locationName}).`,
        createdAt: nowIso,
      });
    }, 'item_created');

    const matches = db.recomputeMatchesForItem(createdRecord.id);

    res.status(201).json({
      item: sanitizePublicItem(createdRecord),
      matches,
    });
  });

  // Update permitted fields on own report (or coordinator)
  app.patch('/api/items/:id', requireSubmitter, (req, res) => {
    const actor = resolveRequestActor(req);
    const state = db.getState();
    const item = state.items.find((i) => i.id === req.params.id);
    if (!item) {
      res.status(404).json({ error: 'Report not found' });
      return;
    }
    if (actor.role !== 'coordinator' && item.reporterId !== actor.id) {
      res.status(403).json({ error: 'Only the report owner or a coordinator can edit this report.' });
      return;
    }

    const body = req.body as Partial<LostFoundItemRecord>;
    db.saveState((draft) => {
      const target = draft.items.find((i) => i.id === req.params.id)!;
      if (typeof body.title === 'string' && body.title.trim().length >= 3) {
        target.title = body.title.trim().slice(0, 100);
      }
      if (typeof body.description === 'string' && body.description.trim().length >= 10) {
        target.description = body.description.trim().slice(0, 1200);
      }
      if (typeof body.handoffPreference === 'string') {
        target.handoffPreference = body.handoffPreference.trim().slice(0, 180);
      }
      if (typeof body.privateDetails === 'string') {
        target.privateDetails = body.privateDetails.trim().slice(0, 500);
      }
      if (body.status === 'closed' && target.reporterId === actor.id) {
        const prev = target.status;
        target.status = 'closed';
        draft.auditEvents.unshift({
          id: `audit_${Date.now()}`,
          itemId: target.id,
          actorId: actor.id,
          actorName: actor.name,
          actorRole: actor.role,
          action: 'report_withdrawn',
          fromStatus: prev,
          toStatus: 'closed',
          summary: `Report withdrawn/closed by ${actor.name}.`,
          createdAt: new Date().toISOString(),
        });
      }
      target.updatedAt = new Date().toISOString();
    }, 'item_updated');

    res.json({ item: sanitizePublicItem(db.getState().items.find((i) => i.id === req.params.id)!) });
  });

  // Submit private ownership verification claim
  app.post('/api/claims', requireSubmitter, (req, res) => {
    const actor = resolveRequestActor(req);
    const { itemId, linkedMatchId, answers, additionalNote } = req.body as {
      itemId?: string;
      linkedMatchId?: string;
      answers?: string[];
      additionalNote?: string;
    };

    const state = db.getState();
    const item = state.items.find((i) => i.id === itemId);
    if (!item) {
      res.status(404).json({ error: 'Item not found' });
      return;
    }
    const cleanAnswers = Array.isArray(answers)
      ? answers.map((a) => String(a).trim()).filter(Boolean)
      : [];

    if (cleanAnswers.length === 0) {
      res.status(400).json({ error: 'Please answer at least one verification question.' });
      return;
    }

    const prompts =
      item.verificationPrompts.length > 0
        ? item.verificationPrompts
        : ['Describe one distinguishing mark, accessory, or detail inside this item.'];

    const nowIso = new Date().toISOString();
    let createdClaim!: VerificationClaim;

    db.saveState((draft) => {
      const targetItem = draft.items.find((i) => i.id === item.id)!;
      const prevStatus = targetItem.status;
      targetItem.status = 'verification_pending';
      targetItem.updatedAt = nowIso;

      createdClaim = {
        id: `claim_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        itemId: item.id,
        linkedMatchId,
        claimantId: actor.id,
        claimantName: actor.name,
        prompts,
        answers: cleanAnswers,
        additionalNote: additionalNote?.trim().slice(0, 400),
        status: 'needs_coordinator_review',
        requiresCoordinatorReview:
          SENSITIVE_CATEGORIES.has(item.category) || Boolean(item.privateDetails),
        createdAt: nowIso,
        updatedAt: nowIso,
        isDemo: false,
      };
      draft.claims.unshift(createdClaim);

      draft.notifications.unshift({
        id: `notif_${Date.now()}`,
        recipientId: 'coordinator',
        type: 'verification_requested',
        title: `Verification submitted for ${item.title}`,
        message: `${actor.name} submitted private ownership details for ${item.reportCode}. Needs coordinator review.`,
        itemId: item.id,
        read: false,
        deliveryChannel: 'in_app_local',
        createdAt: nowIso,
      });

      draft.auditEvents.unshift({
        id: `audit_${Date.now()}`,
        itemId: item.id,
        actorId: actor.id,
        actorName: actor.name,
        actorRole: actor.role,
        action: 'verification_submitted',
        fromStatus: prevStatus,
        toStatus: 'verification_pending',
        summary: `Ownership verification submitted by ${actor.name} (private answers stored securely).`,
        createdAt: nowIso,
      });
    }, 'claim_created');

    res.status(201).json({ claim: createdClaim });
  });

  // Cancel own claim
  app.patch('/api/claims/:id/cancel', requireSubmitter, (req, res) => {
    const actor = resolveRequestActor(req);
    const state = db.getState();
    const claim = state.claims.find((c) => c.id === req.params.id);
    if (!claim) {
      res.status(404).json({ error: 'Claim not found' });
      return;
    }
    if (claim.claimantId !== actor.id && actor.role !== 'coordinator') {
      res.status(403).json({ error: 'Only the claimant or coordinator can cancel this claim.' });
      return;
    }

    db.saveState((draft) => {
      const targetClaim = draft.claims.find((c) => c.id === req.params.id)!;
      targetClaim.status = 'cancelled';
      targetClaim.updatedAt = new Date().toISOString();

      const item = draft.items.find((i) => i.id === targetClaim.itemId);
      if (item && item.status === 'verification_pending') {
        item.status = 'open';
        item.updatedAt = new Date().toISOString();
      }
      draft.auditEvents.unshift({
        id: `audit_${Date.now()}`,
        itemId: targetClaim.itemId,
        actorId: actor.id,
        actorName: actor.name,
        actorRole: actor.role,
        action: 'claim_cancelled',
        toStatus: item?.status,
        summary: `Verification claim cancelled by ${actor.name}.`,
        createdAt: new Date().toISOString(),
      });
    }, 'claim_cancelled');

    res.json({ ok: true });
  });

  // Notifications
  app.get('/api/notifications', (req, res) => {
    const actor = resolveRequestActor(req);
    const list = db
      .getState()
      .notifications.filter(
        (n) =>
          n.recipientId === 'all' ||
          n.recipientId === actor.id ||
          (actor.role === 'coordinator' && n.recipientId === 'coordinator')
      );
    res.json({ notifications: list });
  });

  app.post('/api/notifications/read', requireAuthenticated, (req, res) => {
    const actor = resolveRequestActor(req);
    const { id } = req.body as { id?: string };
    db.saveState((draft) => {
      for (const n of draft.notifications) {
        const visibleToActor =
          n.recipientId === 'all' ||
          n.recipientId === actor.id ||
          (actor.role === 'coordinator' && n.recipientId === 'coordinator');
        if (visibleToActor && (!id || n.id === id)) {
          n.read = true;
        }
      }
    }, 'notifications_read');
    res.json({ ok: true });
  });

  // ================= COORDINATOR BACKEND RBAC ROUTES =================

  app.get('/api/coordinator/overview', requireCoordinator, (_req, res) => {
    const state = db.getState();
    res.json({
      items: state.items, // includes privateDetails, coordinatorNotes, contactInfo for coordinator ONLY
      matches: state.matches,
      claims: state.claims,
      pickups: state.pickups,
      auditEvents: state.auditEvents,
      settings: state.settings,
    });
  });

  app.post('/api/coordinator/matches/:id/decide', requireCoordinator, (req, res) => {
    const actor = resolveRequestActor(req);
    const { decision, note } = req.body as {
      decision: 'approved' | 'rejected';
      note?: string;
    };
    if (decision !== 'approved' && decision !== 'rejected') {
      res.status(400).json({ error: 'Invalid decision' });
      return;
    }

    const state = db.getState();
    const match = state.matches.find((m) => m.id === req.params.id);
    if (!match) {
      res.status(404).json({ error: 'Match not found' });
      return;
    }

    const nowIso = new Date().toISOString();
    db.saveState((draft) => {
      const m = draft.matches.find((x) => x.id === req.params.id)!;
      m.status = decision;
      m.reviewedBy = actor.name;
      m.reviewedAt = nowIso;
      m.coordinatorNote = note?.trim().slice(0, 300);

      const lost = draft.items.find((i) => i.id === m.lostItemId);
      const found = draft.items.find((i) => i.id === m.foundItemId);
      if (decision === 'approved') {
        if (lost && lost.status === 'open') lost.status = 'potential_match';
        if (found && found.status === 'open') found.status = 'potential_match';
        draft.notifications.unshift({
          id: `notif_${Date.now()}`,
          recipientId: 'all',
          type: 'match_found',
          title: `Coordinator approved match (${lost?.reportCode} ↔ ${found?.reportCode})`,
          message: `Match approved for review. Complete private ownership verification to arrange pickup.`,
          itemId: found?.id || lost?.id,
          matchId: m.id,
          read: false,
          deliveryChannel: 'in_app_local',
          createdAt: nowIso,
        });
      }

      draft.auditEvents.unshift({
        id: `audit_${Date.now()}`,
        itemId: m.foundItemId,
        actorId: actor.id,
        actorName: actor.name,
        actorRole: actor.role,
        action: `match_${decision}`,
        summary: `Coordinator ${decision} match ${m.lostItemId} ↔ ${m.foundItemId}${note ? `: ${note}` : ''}.`,
        createdAt: nowIso,
      });
    }, 'match_decided');

    res.json({ ok: true });
  });

  app.post('/api/coordinator/claims/:id/review', requireCoordinator, (req, res) => {
    const actor = resolveRequestActor(req);
    const {
      decision,
      note,
      pickupPointId,
      windowLabel,
      scheduledDate,
      instructions,
    } = req.body as {
      decision: 'verified' | 'answers_reviewed' | 'rejected';
      note?: string;
      pickupPointId?: string;
      windowLabel?: string;
      scheduledDate?: string;
      instructions?: string;
    };

    const state = db.getState();
    const claim = state.claims.find((c) => c.id === req.params.id);
    if (!claim) {
      res.status(404).json({ error: 'Claim not found' });
      return;
    }

    const nowIso = new Date().toISOString();
    let createdPickup: PickupArrangement | undefined;

    db.saveState((draft) => {
      const targetClaim = draft.claims.find((c) => c.id === req.params.id)!;
      const targetItem = draft.items.find((i) => i.id === targetClaim.itemId)!;
      const prevStatus = targetItem.status;

      targetClaim.status = decision;
      targetClaim.coordinatorDecisionNote = note?.trim().slice(0, 400);
      targetClaim.updatedAt = nowIso;

      if (decision === 'verified') {
        const point =
          draft.settings.pickupPoints.find((p) => p.id === pickupPointId) ||
          draft.settings.pickupPoints[0];

        targetItem.status = 'ready_for_pickup';
        targetItem.updatedAt = nowIso;

        createdPickup = {
          id: `pickup_${Date.now()}`,
          itemId: targetItem.id,
          claimId: targetClaim.id,
          pickupPointId: point.id,
          pickupPointName: point.name,
          windowLabel: (windowLabel || '2:00 PM – 5:00 PM').trim(),
          scheduledDate: scheduledDate || new Date(Date.now() + 86400000).toISOString().slice(0, 10),
          instructions: (instructions || point.instructions).trim().slice(0, 300),
          status: 'scheduled',
          scheduledBy: actor.name,
          createdAt: nowIso,
          updatedAt: nowIso,
          isDemo: false,
        };
        targetClaim.pickupId = createdPickup.id;
        draft.pickups.unshift(createdPickup);

        draft.notifications.unshift({
          id: `notif_${Date.now()}`,
          recipientId: 'all',
          type: 'pickup_scheduled',
          title: `Ready for pickup: ${targetItem.title}`,
          message: `Verified! Scheduled at ${point.name} (${createdPickup.scheduledDate}, ${createdPickup.windowLabel}).`,
          itemId: targetItem.id,
          read: false,
          deliveryChannel: 'in_app_local',
          createdAt: nowIso,
        });
      } else if (decision === 'answers_reviewed') {
        targetItem.status = 'verification_pending';
        draft.notifications.unshift({
          id: `notif_${Date.now()}`,
          recipientId: 'all',
          type: 'verification_requested',
          title: `More information requested for ${targetItem.reportCode}`,
          message: note || 'Coordinator requested an additional distinguishing detail.',
          itemId: targetItem.id,
          read: false,
          deliveryChannel: 'in_app_local',
          createdAt: nowIso,
        });
      } else {
        targetItem.status = 'open';
      }

      draft.auditEvents.unshift({
        id: `audit_${Date.now()}`,
        itemId: targetItem.id,
        actorId: actor.id,
        actorName: actor.name,
        actorRole: actor.role,
        action: `claim_${decision}`,
        fromStatus: prevStatus,
        toStatus: targetItem.status,
        summary: `Coordinator marked claim ${decision}${createdPickup ? ` and scheduled pickup at ${createdPickup.pickupPointName}` : ''}.`,
        createdAt: nowIso,
      });
    }, 'claim_reviewed');

    res.json({ ok: true, pickup: createdPickup });
  });

  app.post('/api/coordinator/items/:id/action', requireCoordinator, (req, res) => {
    const actor = resolveRequestActor(req);
    const {
      status,
      custodyStatus,
      coordinatorNotes,
      flagged,
      flagReason,
    } = req.body as {
      status?: ItemStatus;
      custodyStatus?: LostFoundItemRecord['custodyStatus'];
      coordinatorNotes?: string;
      flagged?: boolean;
      flagReason?: string;
    };

    const state = db.getState();
    const item = state.items.find((i) => i.id === req.params.id);
    if (!item) {
      res.status(404).json({ error: 'Item not found' });
      return;
    }

    const nowIso = new Date().toISOString();
    db.saveState((draft) => {
      const target = draft.items.find((i) => i.id === req.params.id)!;
      const prevStatus = target.status;
      if (status) target.status = status;
      if (custodyStatus) target.custodyStatus = custodyStatus;
      if (typeof coordinatorNotes === 'string') {
        target.coordinatorNotes = coordinatorNotes.trim().slice(0, 600);
      }
      if (typeof flagged === 'boolean') {
        target.flagged = flagged;
        target.flagReason = flagReason?.trim().slice(0, 200);
      }
      target.updatedAt = nowIso;

      if (status === 'returned') {
        for (const p of draft.pickups) {
          if (p.itemId === target.id && p.status === 'scheduled') {
            p.status = 'completed';
            p.confirmedAt = nowIso;
            p.updatedAt = nowIso;
          }
        }
        draft.notifications.unshift({
          id: `notif_${Date.now()}`,
          recipientId: 'all',
          type: 'item_returned',
          title: `Item marked returned: ${target.title}`,
          message: `${target.reportCode} was safely returned and confirmed by ${actor.name}.`,
          itemId: target.id,
          read: false,
          deliveryChannel: 'in_app_local',
          createdAt: nowIso,
        });
      }

      draft.auditEvents.unshift({
        id: `audit_${Date.now()}`,
        itemId: target.id,
        actorId: actor.id,
        actorName: actor.name,
        actorRole: actor.role,
        action: status ? `status_${status}` : 'coordinator_updated',
        fromStatus: prevStatus,
        toStatus: target.status,
        summary: `Coordinator updated ${target.reportCode}: status=${target.status}${custodyStatus ? `, custody=${custodyStatus}` : ''}${flagged ? ', flagged' : ''}.`,
        createdAt: nowIso,
      });
    }, 'coordinator_item_action');

    res.json({ ok: true });
  });

  // Clear empty resolved/closed notice placeholder removed — users manage real reports directly

  // India-wide Geocoding proxy (OpenStreetMap Nominatim + offline India fallback)
  app.get('/api/geocode/search', async (req, res) => {
    const q = String(req.query.q || '');
    const data = await searchIndiaLocations(q, db.getState().settings);
    res.json(data);
  });

  app.get('/api/geocode/reverse', async (req, res) => {
    const lat = Number(req.query.lat);
    const lng = Number(req.query.lng);
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
      res.status(400).json({ error: 'Valid lat and lng query parameters required' });
      return;
    }
    const result = await reverseGeocodeIndia(lat, lng);
    res.json({ result });
  });

  const createGeminiClient = () =>
    new GoogleGenAI({
      apiKey: process.env.GEMINI_API_KEY,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });

  const LANGUAGE_NAMES: Record<string, string> = {
    en: 'English',
    te: 'Telugu',
    ta: 'Tamil',
    ml: 'Malayalam',
    ur: 'Urdu',
    hi: 'Hindi',
    kn: 'Kannada',
    bn: 'Bengali',
  };

  // Server-side AI Assistant endpoint (Gemini when key present, Built-in Guide fallback otherwise)
  app.post('/api/assistant/chat', async (req, res) => {
    const {
      message,
      language = 'en',
      route = 'overview',
      history = [],
    } = req.body as {
      message?: string;
      language?: string;
      route?: string;
      history?: Array<{ sender: 'user' | 'assistant'; text: string }>;
    };
    if (!message || message.trim().length < 1) {
      res.status(400).json({ error: 'Message is required' });
      return;
    }

    if (!hasLiveGeminiKey()) {
      res.json({
        mode: 'built_in',
        reply: buildGuideAssistantReply(message, language),
      });
      return;
    }

    try {
      const ai = createGeminiClient();
      const state = db.getState();
      // Strictly public summary counts only — NEVER send private details, verification answers, or contacts!
      const publicSummary = state.items.slice(0, 12).map((item) => ({
        reportCode: item.reportCode,
        type: item.type,
        category: item.category,
        title: item.title,
        locationName: item.locationName,
        status: item.status,
      }));

      const recentHistory = Array.isArray(history)
        ? history
            .slice(-6)
            .map((h) => `${h.sender === 'user' ? 'User' : 'Assistant'}: ${String(h.text).slice(0, 300)}`)
            .join('\n')
        : '';

      const langName = LANGUAGE_NAMES[language] || 'English';
      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: `${recentHistory ? `Recent conversation:\n${recentHistory}\n\n` : ''}Current screen: ${route}\nRespond concisely in ${langName} (${language}) using warm, clear plain language suitable for both reading and voice playback (avoid heavy markdown symbols).\nUser question: ${message.trim()}`,
        config: {
          systemInstruction:
            `You are Foundly Guide, the voice-friendly assistant for the Foundly campus and community lost-and-found service. ` +
            `You help users submit lost/found reports, use photo auto-fill, navigate screens (Overview, Browse, Map, Report Lost, Report Found, Matches, My Reports, Help, Notifications, Coordinator Desk), understand public statuses, and locate supervised pickup desks. ` +
            `STRICT PRIVACY RULES: Never reveal, invent, or guess private distinguishing details, verification answers, coordinator notes, or personal contact details. ` +
            `Never declare ownership or claim a match is 100% certain—human coordinators verify ownership answers before returning items. ` +
            `Public pickup desks: ${JSON.stringify(state.settings.pickupPoints.map((p) => ({ name: p.name, hours: p.hours })))}. ` +
            `Public recent items summary: ${JSON.stringify(publicSummary)}`,
        },
      });

      const replyText = response.text?.trim();
      if (!replyText) {
        res.json({
          mode: 'built_in',
          reply: buildGuideAssistantReply(message, language),
        });
        return;
      }

      res.json({
        mode: 'gemini_live',
        reply: replyText,
      });
    } catch (err) {
      console.error('Gemini assistant error:', err);
      res.json({
        mode: 'built_in',
        errorNotice: 'Live AI service temporarily unavailable; switched to Foundly Guide.',
        reply: buildGuideAssistantReply(message, language),
      });
    }
  });

  // Server-side Multimodal Photo-to-Report Helper
  app.post('/api/assistant/analyze-photo', async (req, res) => {
    const { imageUrl, language = 'en' } = req.body as {
      imageUrl?: string;
      language?: string;
    };

    if (typeof imageUrl !== 'string') {
      res.status(400).json({ error: 'Uploaded image data is required.' });
      return;
    }

    const match = imageUrl.match(/^data:(image\/(?:jpeg|jpg|png|webp));base64,([A-Za-z0-9+/=]+)$/);
    if (!match) {
      res.status(400).json({ error: 'Only JPEG, PNG, or WebP base64 images are supported.' });
      return;
    }

    if (!hasLiveGeminiKey()) {
      res.status(503).json({
        error: 'Live AI photo analysis requires a configured Gemini API key on the server.',
      });
      return;
    }

    const mimeType = match[1] === 'image/jpg' ? 'image/jpeg' : match[1];
    const base64Data = match[2];
    const langName = LANGUAGE_NAMES[language] || 'English';

    try {
      const ai = createGeminiClient();
      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: {
          parts: [
            { inlineData: { mimeType, data: base64Data } },
            {
              text:
                `Analyze this lost-and-found item photo and suggest safe public report fields in ${langName}. ` +
                `Pick the best category strictly from: id_card, electronics, wallet_bag, clothing, books, keys, other. ` +
                `Write a concise 3-8 word public title and a neutral 1-2 sentence public description covering color, item type, material, and visible brand if non-identifying. ` +
                `CRITICAL PRIVACY RULE: Never transcribe personal names, student IDs, phone numbers, email addresses, card digits, QR codes, license numbers, or serial numbers visible in the photo. Mention in privacyNote if sensitive details were omitted.`,
            },
          ],
        },
        config: {
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              category: { type: Type.STRING },
              title: { type: Type.STRING },
              description: { type: Type.STRING },
              visualTags: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
              },
              privacyNote: { type: Type.STRING },
            },
            required: ['category', 'title', 'description', 'visualTags'],
          },
        },
      });

      const parsed = JSON.parse(response.text || '{}') as {
        category?: string;
        title?: string;
        description?: string;
        visualTags?: string[];
        privacyNote?: string;
      };

      const allowedCategories = new Set([
        'id_card',
        'electronics',
        'wallet_bag',
        'clothing',
        'books',
        'keys',
        'other',
      ]);
      const safeCategory = allowedCategories.has(String(parsed.category))
        ? String(parsed.category)
        : 'other';

      res.json({
        category: safeCategory,
        title: String(parsed.title || '').trim().slice(0, 100),
        description: String(parsed.description || '').trim().slice(0, 1000),
        visualTags: Array.isArray(parsed.visualTags)
          ? parsed.visualTags.map((t) => String(t).trim().slice(0, 24)).filter(Boolean).slice(0, 6)
          : [],
        privacyNote: parsed.privacyNote
          ? String(parsed.privacyNote).trim().slice(0, 220)
          : 'Sensitive numbers or personal identifiers were excluded from public text.',
      });
    } catch (err) {
      console.error('Gemini photo analysis error:', err);
      res.status(502).json({
        error: 'Unable to analyze this photo right now. Please enter the item details manually.',
      });
    }
  });

  // Server-side Live Report Translation endpoint
  app.post('/api/assistant/translate', async (req, res) => {
    const { texts, targetLanguage = 'en' } = req.body as {
      texts?: string[];
      targetLanguage?: string;
    };

    if (!Array.isArray(texts) || texts.length === 0 || texts.length > 10) {
      res.status(400).json({ error: 'Provide between 1 and 10 text segments to translate.' });
      return;
    }

    const sanitizedTexts = texts.map((t) => String(t ?? '').trim().slice(0, 1500));
    if (!hasLiveGeminiKey()) {
      res.status(503).json({
        error: 'Live translation requires a configured Gemini API key on the server.',
      });
      return;
    }

    const langName = LANGUAGE_NAMES[targetLanguage] || 'English';

    try {
      const ai = createGeminiClient();
      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents:
          `Translate each item in the JSON array accurately and naturally into ${langName}. ` +
          `Preserve report codes (like FND-1001), place names, and numbers intact, and return the exact same number of strings in the translations array.\n` +
          `Input texts: ${JSON.stringify(sanitizedTexts)}`,
        config: {
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              translations: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
              },
            },
            required: ['translations'],
          },
        },
      });

      const parsed = JSON.parse(response.text || '{}') as { translations?: string[] };
      if (!Array.isArray(parsed.translations) || parsed.translations.length !== sanitizedTexts.length) {
        res.status(502).json({ error: 'Translation returned an unexpected format. Please retry.' });
        return;
      }

      res.json({
        targetLanguage,
        translations: parsed.translations.map((t) => String(t)),
      });
    } catch (err) {
      console.error('Gemini translation error:', err);
      res.status(502).json({
        error: 'Live translation is temporarily unavailable. Original text remains visible.',
      });
    }
  });

  // Vite dev middleware or production static assets
  if (!isProduction) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    if (fs.existsSync(distDir)) {
      app.use(express.static(distDir));
      app.get('/{*splat}', (_req, res) => {
        res.sendFile(path.join(distDir, 'index.html'));
      });
    }
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Foundly server listening on http://localhost:${PORT} (${isProduction ? 'production' : 'dev'})`);
  });
}

startServer();
