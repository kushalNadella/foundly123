import type { User } from 'firebase/auth';
import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  where,
  writeBatch,
  type Unsubscribe,
} from 'firebase/firestore';
import {
  buildMatchSuggestion,
  obfuscatePublicCoords,
  SENSITIVE_CATEGORIES,
} from '../shared/matching.ts';
import type {
  AppNotification,
  AppSettings,
  AuditEvent,
  DemoUserProfile,
  ItemStatus,
  LostFoundItemRecord,
  MatchSuggestion,
  PickupArrangement,
  PublicLostFoundItem,
  UserRole,
  VerificationClaim,
} from '../shared/types.ts';
import {
  BOOTSTRAP_ADMIN_EMAIL,
  db,
  handleFirestoreError,
  OperationType,
} from './firebase.ts';

function toIso(val: unknown): string {
  if (val instanceof Timestamp) {
    return val.toDate().toISOString();
  }
  if (typeof val === 'string' && val.length > 0) {
    return val;
  }
  return new Date().toISOString();
}

function stripUndefined<T extends Record<string, unknown>>(obj: T): T {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(obj)) {
    if (v !== undefined) {
      out[k] = v;
    }
  }
  return out as T;
}

function makeSafeId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 8);
  return `${prefix}_${Date.now()}_${rand}`.replace(/[^a-zA-Z0-9_-]/g, '');
}

export interface CloudUserSession {
  profile: DemoUserProfile;
  isCoordinator: boolean;
  email: string;
}

export async function ensureCloudUserProfile(user: User): Promise<CloudUserSession> {
  const uid = user.uid;
  const email = user.email || '';
  let isAdminDoc = false;

  try {
    const adminSnap = await getDoc(doc(db, 'admins', uid));
    isAdminDoc = adminSnap.exists();
  } catch {
    isAdminDoc = false;
  }

  const isCoordinator =
    Boolean(user.emailVerified && email === BOOTSTRAP_ADMIN_EMAIL) || isAdminDoc;
  const role: UserRole = isCoordinator ? 'coordinator' : 'student';
  const displayName = (user.displayName || email.split('@')[0] || 'Foundly Member').slice(0, 80);
  const affiliation = isCoordinator
    ? 'Verified Campus & Community Coordinator'
    : 'Verified Google Account';

  const userRef = doc(db, 'users', uid);
  try {
    const existingSnap = await getDoc(userRef);
    if (!existingSnap.exists()) {
      await setDoc(userRef, {
        uid,
        email: email.slice(0, 160),
        displayName,
        role,
        affiliation,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      const existingData = existingSnap.data();
      if (existingData.displayName !== displayName || (isCoordinator && existingData.role !== role)) {
        await setDoc(
          userRef,
          {
            displayName,
            role: isCoordinator ? role : existingData.role,
            affiliation,
            updatedAt: serverTimestamp(),
          },
          { merge: true }
        );
      }
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `users/${uid}`);
  }

  return {
    profile: {
      id: uid,
      name: displayName,
      role,
      affiliation,
    },
    isCoordinator,
    email,
  };
}

export async function fetchCloudSettings(fallback: AppSettings): Promise<AppSettings> {
  try {
    const snap = await getDoc(doc(db, 'settings', 'global'));
    if (!snap.exists()) return fallback;
    const d = snap.data();
    return {
      productName: String(d.productName || fallback.productName),
      institutionName: String(d.institutionName || fallback.institutionName),
      campusCenterLat: Number(d.campusCenterLat ?? fallback.campusCenterLat),
      campusCenterLng: Number(d.campusCenterLng ?? fallback.campusCenterLng),
      campusRadiusKm: Number(d.campusRadiusKm ?? fallback.campusRadiusKm),
      mapTileUrl: String(d.mapTileUrl || fallback.mapTileUrl),
      mapAttribution: String(d.mapAttribution || fallback.mapAttribution),
      retentionDays: Number(d.retentionDays ?? fallback.retentionDays),
      authMode: 'production',
      buildings: Array.isArray(d.buildings) ? d.buildings : fallback.buildings,
      pickupPoints: Array.isArray(d.pickupPoints) ? d.pickupPoints : fallback.pickupPoints,
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, 'settings/global');
  }
}

function docToPublicItem(d: Record<string, unknown>): PublicLostFoundItem {
  return {
    id: String(d.id),
    reportCode: String(d.reportCode),
    type: d.type as 'lost' | 'found',
    category: d.category as PublicLostFoundItem['category'],
    title: String(d.title),
    description: String(d.description),
    eventDateTime: String(d.eventDateTime),
    locationName: String(d.locationName),
    areaDetail: String(d.areaDetail),
    publicLat: Number(d.publicLat),
    publicLng: Number(d.publicLng),
    imageUrl: typeof d.imageUrl === 'string' ? d.imageUrl : undefined,
    imageName: typeof d.imageName === 'string' ? d.imageName : undefined,
    status: d.status as ItemStatus,
    custodyStatus: d.custodyStatus as PublicLostFoundItem['custodyStatus'],
    handoffPreference: typeof d.handoffPreference === 'string' ? d.handoffPreference : undefined,
    verificationPrompts: Array.isArray(d.verificationPrompts)
      ? d.verificationPrompts.map(String)
      : [],
    hasPrivateVerification: Boolean(d.hasPrivateVerification),
    contactPreference: (d.contactPreference as PublicLostFoundItem['contactPreference']) || 'in_app',
    flagged: Boolean(d.flagged),
    reporterId: String(d.reporterId),
    reporterName: String(d.reporterName),
    isDemo: Boolean(d.isDemo),
    createdAt: toIso(d.createdAt),
    updatedAt: toIso(d.updatedAt),
    originalLanguage: typeof d.originalLanguage === 'string' ? d.originalLanguage : 'en',
  };
}

function enrichMatchSuggestion(
  d: Record<string, unknown>,
  itemById: Map<string, PublicLostFoundItem>
): MatchSuggestion {
  const lostItemId = String(d.lostItemId);
  const foundItemId = String(d.foundItemId);
  const lost = itemById.get(lostItemId);
  const found = itemById.get(foundItemId);

  const meta: MatchSuggestion = {
    id: String(d.id),
    lostItemId,
    foundItemId,
    score: Number(d.score || 0),
    band: (d.band as MatchSuggestion['band']) || 'low',
    reasons: Array.isArray(d.reasons) ? d.reasons.map(String) : [],
    status: (d.status as MatchSuggestion['status']) || 'suggested',
    reviewedBy: typeof d.reviewedBy === 'string' ? d.reviewedBy : undefined,
    reviewedAt: typeof d.reviewedAt === 'string' ? d.reviewedAt : undefined,
    coordinatorNote: typeof d.coordinatorNote === 'string' ? d.coordinatorNote : undefined,
    createdAt: toIso(d.createdAt),
    isDemo: Boolean(d.isDemo),
    breakdown: {
      categoryPoints: 0,
      keywordPoints: 0,
      timePoints: 0,
      locationPoints: 0,
      visualPoints: 0,
      totalScore: Number(d.score || 0),
      band: (d.band as MatchSuggestion['band']) || 'low',
      reasons: Array.isArray(d.reasons) ? d.reasons.map(String) : [],
      sharedKeywords: [],
      distanceKm: null,
      hoursApart: null,
      chronologyPlausible: true,
      isSimulatedVisual: true,
    },
    agentTrace: [],
  };

  if (lost && found) {
    return buildMatchSuggestion(lost, found, meta);
  }
  return meta;
}

function docToClaim(d: Record<string, unknown>): VerificationClaim {
  return {
    id: String(d.id),
    itemId: String(d.itemId),
    linkedMatchId: typeof d.linkedMatchId === 'string' ? d.linkedMatchId : undefined,
    claimantId: String(d.claimantId),
    claimantName: String(d.claimantName),
    prompts: Array.isArray(d.prompts) ? d.prompts.map(String) : [],
    answers: Array.isArray(d.answers) ? d.answers.map(String) : undefined,
    hasAnswers: Array.isArray(d.answers) && d.answers.length > 0,
    additionalNote: typeof d.additionalNote === 'string' ? d.additionalNote : undefined,
    status: d.status as VerificationClaim['status'],
    requiresCoordinatorReview: Boolean(d.requiresCoordinatorReview),
    coordinatorDecisionNote:
      typeof d.coordinatorDecisionNote === 'string' ? d.coordinatorDecisionNote : undefined,
    pickupId: typeof d.pickupId === 'string' ? d.pickupId : undefined,
    createdAt: toIso(d.createdAt),
    updatedAt: toIso(d.updatedAt),
    isDemo: Boolean(d.isDemo),
  };
}

function docToPickup(d: Record<string, unknown>): PickupArrangement {
  return {
    id: String(d.id),
    itemId: String(d.itemId),
    claimId: typeof d.claimId === 'string' ? d.claimId : undefined,
    pickupPointId: String(d.pickupPointId),
    pickupPointName: String(d.pickupPointName),
    windowLabel: String(d.windowLabel),
    scheduledDate: String(d.scheduledDate),
    instructions: String(d.instructions || ''),
    status: d.status as PickupArrangement['status'],
    scheduledBy: String(d.scheduledBy),
    confirmedAt: typeof d.confirmedAt === 'string' ? d.confirmedAt : undefined,
    createdAt: toIso(d.createdAt),
    updatedAt: toIso(d.updatedAt),
    isDemo: Boolean(d.isDemo),
  };
}

function docToNotification(d: Record<string, unknown>): AppNotification {
  return {
    id: String(d.id),
    recipientId: String(d.recipientId),
    type: d.type as AppNotification['type'],
    title: String(d.title),
    message: String(d.message),
    itemId: typeof d.itemId === 'string' ? d.itemId : undefined,
    matchId: typeof d.matchId === 'string' ? d.matchId : undefined,
    read: Boolean(d.read),
    deliveryChannel: 'in_app_local',
    createdAt: toIso(d.createdAt),
  };
}

function docToAudit(d: Record<string, unknown>): AuditEvent {
  return {
    id: String(d.id),
    itemId: String(d.itemId),
    actorId: String(d.actorId),
    actorName: String(d.actorName),
    actorRole: d.actorRole as UserRole,
    action: String(d.action),
    fromStatus: d.fromStatus as ItemStatus | undefined,
    toStatus: d.toStatus as ItemStatus | undefined,
    summary: String(d.summary),
    createdAt: toIso(d.createdAt),
  };
}

export async function fetchCloudBundle(user: User, isCoordinator: boolean) {
  const uid = user.uid;

  let itemsSnap;
  try {
    itemsSnap = await getDocs(
      query(collection(db, 'items'), where('isPublic', '==', true), limit(50))
    );
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'items');
  }
  const items = itemsSnap.docs
    .map((docSnap) => docToPublicItem(docSnap.data()))
    .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));

  const itemById = new Map(items.map((i) => [i.id, i]));

  let matchesSnap;
  try {
    matchesSnap = await getDocs(
      query(collection(db, 'matches'), where('isPublic', '==', true), limit(50))
    );
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'matches');
  }
  const matches = matchesSnap.docs
    .map((docSnap) => enrichMatchSuggestion(docSnap.data(), itemById))
    .sort((a, b) => b.score - a.score);

  let claimsSnap;
  try {
    const claimsQ = isCoordinator
      ? query(collection(db, 'claims'), limit(50))
      : query(collection(db, 'claims'), where('claimantId', '==', uid), limit(50));
    claimsSnap = await getDocs(claimsQ);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'claims');
  }
  const claims = claimsSnap.docs
    .map((docSnap) => docToClaim(docSnap.data()))
    .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));

  const pickupMap = new Map<string, PickupArrangement>();
  try {
    if (isCoordinator) {
      const pSnap = await getDocs(query(collection(db, 'pickups'), limit(50)));
      pSnap.docs.forEach((docSnap) => {
        const p = docToPickup(docSnap.data());
        pickupMap.set(p.id, p);
      });
    } else {
      const [p1, p2] = await Promise.all([
        getDocs(query(collection(db, 'pickups'), where('claimantId', '==', uid), limit(50))),
        getDocs(query(collection(db, 'pickups'), where('reporterId', '==', uid), limit(50))),
      ]);
      [...p1.docs, ...p2.docs].forEach((docSnap) => {
        const p = docToPickup(docSnap.data());
        pickupMap.set(p.id, p);
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'pickups');
  }
  const pickups = Array.from(pickupMap.values()).sort(
    (a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt)
  );

  let notifSnap;
  try {
    const notifQ = isCoordinator
      ? query(collection(db, 'notifications'), limit(50))
      : query(collection(db, 'notifications'), where('recipientId', 'in', ['all', uid]), limit(50));
    notifSnap = await getDocs(notifQ);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'notifications');
  }
  const notifications = notifSnap.docs
    .map((docSnap) => docToNotification(docSnap.data()))
    .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));

  let auditSnap;
  try {
    const auditQ = isCoordinator
      ? query(collection(db, 'auditEvents'), limit(50))
      : query(collection(db, 'auditEvents'), where('actorId', '==', uid), limit(50));
    auditSnap = await getDocs(auditQ);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'auditEvents');
  }
  const auditEvents = auditSnap.docs
    .map((docSnap) => docToAudit(docSnap.data()))
    .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));

  return {
    items,
    matches,
    claims,
    pickups,
    notifications,
    auditEvents,
  };
}

export function subscribeCloudLive(
  user: User,
  isCoordinator: boolean,
  onChange: () => void
): Unsubscribe {
  const unsubItems = onSnapshot(
    query(collection(db, 'items'), where('isPublic', '==', true), limit(50)),
    () => onChange(),
    (error) => handleFirestoreError(error, OperationType.LIST, 'items')
  );

  const notifQ = isCoordinator
    ? query(collection(db, 'notifications'), limit(50))
    : query(collection(db, 'notifications'), where('recipientId', 'in', ['all', user.uid]), limit(50));

  const unsubNotifs = onSnapshot(
    notifQ,
    () => onChange(),
    (error) => handleFirestoreError(error, OperationType.LIST, 'notifications')
  );

  return () => {
    unsubItems();
    unsubNotifs();
  };
}

export async function getCloudItemDetail(
  itemId: string,
  allItems: PublicLostFoundItem[],
  matches: MatchSuggestion[],
  claims: VerificationClaim[],
  pickups: PickupArrangement[],
  auditEvents: AuditEvent[],
  user: User | null,
  isCoordinator: boolean
) {
  let itemSnap;
  try {
    itemSnap = await getDoc(doc(db, 'items', itemId));
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, `items/${itemId}`);
  }
  if (!itemSnap.exists()) {
    throw new Error('Report not found');
  }
  const item = docToPublicItem(itemSnap.data());

  let ownerPrivateDetails: string | undefined;
  if (user && (isCoordinator || item.reporterId === user.uid)) {
    try {
      const secretSnap = await getDoc(doc(db, 'items', itemId, 'private', 'secrets'));
      if (secretSnap.exists()) {
        const s = secretSnap.data();
        ownerPrivateDetails = typeof s.privateDetails === 'string' ? s.privateDetails : undefined;
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.GET, `items/${itemId}/private/secrets`);
    }
  }

  return {
    item,
    ownerPrivateDetails,
    matches: matches.filter((m) => m.lostItemId === itemId || m.foundItemId === itemId),
    claims: claims.filter((c) => c.itemId === itemId),
    pickups: pickups.filter((p) => p.itemId === itemId),
    auditEvents: auditEvents.filter((a) => a.itemId === itemId),
  };
}

export async function createCloudReport(
  payload: Partial<LostFoundItemRecord>,
  existingItems: PublicLostFoundItem[],
  user: User,
  session: CloudUserSession
): Promise<{ item: PublicLostFoundItem; matches: MatchSuggestion[] }> {
  const id = makeSafeId('item');
  const codeSuffix = String(Math.floor(3000 + (Date.now() % 900000)));
  const reportCode = `FND-${codeSuffix}`;
  const lat = Number(payload.lat ?? 17.4455);
  const lng = Number(payload.lng ?? 78.3492);
  const { publicLat, publicLng } = obfuscatePublicCoords(lat, lng, id);

  const prompts = Array.isArray(payload.verificationPrompts)
    ? payload.verificationPrompts.map((p) => String(p).trim()).filter(Boolean).slice(0, 3)
    : [];
  if (prompts.length === 0 && payload.privateDetails && payload.privateDetails.trim().length > 0) {
    prompts.push(
      'Describe a private distinguishing detail, sticker, engraving, or unlisted item inside.'
    );
  }

  const trimmedImage =
    typeof payload.imageUrl === 'string' && payload.imageUrl.length <= 350000
      ? payload.imageUrl
      : undefined;

  const publicDocData = stripUndefined({
    id,
    reportCode,
    type: payload.type || 'lost',
    category: payload.category || 'other',
    title: (payload.title || '').trim().slice(0, 100),
    description: (payload.description || '').trim().slice(0, 1200),
    eventDateTime: payload.eventDateTime || new Date().toISOString(),
    locationName: (payload.locationName || '').trim().slice(0, 120),
    areaDetail: (payload.areaDetail || 'India').trim().slice(0, 140),
    publicLat,
    publicLng,
    imageUrl: trimmedImage,
    imageName: payload.imageName?.slice(0, 120),
    status: 'open' as ItemStatus,
    custodyStatus: payload.type === 'found' ? payload.custodyStatus || 'with_finder' : undefined,
    handoffPreference:
      payload.type === 'found' && payload.handoffPreference
        ? payload.handoffPreference.trim().slice(0, 180)
        : undefined,
    verificationPrompts: prompts,
    hasPrivateVerification: Boolean(payload.privateDetails?.trim() || prompts.length > 0),
    contactPreference: payload.contactPreference || 'in_app',
    flagged: false,
    reporterId: user.uid,
    reporterName: session.profile.name.slice(0, 80),
    isDemo: false,
    isPublic: true,
    originalLanguage: (payload.originalLanguage || 'en').slice(0, 12),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  const secretsDocData = stripUndefined({
    itemId: id,
    reporterId: user.uid,
    privateDetails: payload.privateDetails?.trim() ? payload.privateDetails.trim().slice(0, 500) : undefined,
    exactLat: lat,
    exactLng: lng,
    contactInfo: payload.contactInfo?.trim() ? payload.contactInfo.trim().slice(0, 120) : undefined,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  const auditId = makeSafeId('audit');
  const auditDocData = {
    id: auditId,
    itemId: id,
    actorId: user.uid,
    actorName: session.profile.name.slice(0, 80),
    actorRole: session.profile.role,
    action: 'report_submitted',
    toStatus: 'open',
    summary: `Submitted ${publicDocData.type} report ${reportCode} (${publicDocData.locationName}).`.slice(0, 320),
    createdAt: serverTimestamp(),
  };

  const batch = writeBatch(db);
  batch.set(doc(db, 'items', id), publicDocData);
  batch.set(doc(db, 'items', id, 'private', 'secrets'), secretsDocData);
  batch.set(doc(db, 'auditEvents', auditId), auditDocData);

  const createdPublicItem: PublicLostFoundItem = {
    ...publicDocData,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  } as PublicLostFoundItem;

  // Compute explainable matches against existing opposite items
  const oppositeType = createdPublicItem.type === 'lost' ? 'found' : 'lost';
  const candidates = existingItems.filter(
    (i) => i.type === oppositeType && i.status !== 'returned' && i.status !== 'closed'
  );
  const generatedMatches: MatchSuggestion[] = [];

  for (const candidate of candidates.slice(0, 20)) {
    const lost = createdPublicItem.type === 'lost' ? createdPublicItem : candidate;
    const found = createdPublicItem.type === 'found' ? createdPublicItem : candidate;
    const computed = buildMatchSuggestion(lost, found);
    if (computed.score >= 30) {
      generatedMatches.push(computed);
      batch.set(doc(db, 'matches', computed.id), {
        id: computed.id,
        lostItemId: computed.lostItemId,
        foundItemId: computed.foundItemId,
        score: computed.score,
        band: computed.band,
        reasons: computed.reasons.slice(0, 10).map((r) => r.slice(0, 240)),
        status: 'suggested',
        isDemo: false,
        isPublic: true,
        createdAt: serverTimestamp(),
      });
      if (computed.band === 'strong' || computed.band === 'possible') {
        const notifId = makeSafeId('notif');
        batch.set(doc(db, 'notifications', notifId), {
          id: notifId,
          recipientId: 'all',
          actorId: user.uid,
          type: 'match_found',
          title: `${computed.band === 'strong' ? 'Strong' : 'Possible'} match suggested for ${lost.title}`.slice(0, 160),
          message: `${lost.reportCode} matched ${found.reportCode} (${computed.reasons.slice(0, 2).join(', ') || 'similar attributes'}).`.slice(0, 500),
          itemId: createdPublicItem.id,
          matchId: computed.id,
          read: false,
          deliveryChannel: 'in_app_local',
          createdAt: serverTimestamp(),
        });
      }
    }
  }

  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `items/${id}`);
  }

  return { item: createdPublicItem, matches: generatedMatches };
}

export async function updateCloudReport(
  itemId: string,
  payload: Partial<LostFoundItemRecord>,
  session: CloudUserSession
): Promise<void> {
  const batch = writeBatch(db);
  const itemUpdate: Record<string, unknown> = { updatedAt: serverTimestamp() };

  if (typeof payload.title === 'string' && payload.title.trim().length >= 3) {
    itemUpdate.title = payload.title.trim().slice(0, 100);
  }
  if (typeof payload.description === 'string' && payload.description.trim().length >= 10) {
    itemUpdate.description = payload.description.trim().slice(0, 1200);
  }
  if (typeof payload.handoffPreference === 'string') {
    itemUpdate.handoffPreference = payload.handoffPreference.trim().slice(0, 180);
  }
  if (payload.status === 'closed') {
    itemUpdate.status = 'closed';
    const auditId = makeSafeId('audit');
    batch.set(doc(db, 'auditEvents', auditId), {
      id: auditId,
      itemId,
      actorId: session.profile.id,
      actorName: session.profile.name.slice(0, 80),
      actorRole: session.profile.role,
      action: 'report_withdrawn',
      toStatus: 'closed',
      summary: `Report withdrawn/closed by ${session.profile.name}.`.slice(0, 320),
      createdAt: serverTimestamp(),
    });
  }

  batch.update(doc(db, 'items', itemId), itemUpdate);

  if (typeof payload.privateDetails === 'string') {
    batch.update(doc(db, 'items', itemId, 'private', 'secrets'), {
      privateDetails: payload.privateDetails.trim().slice(0, 500),
      updatedAt: serverTimestamp(),
    });
  }

  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `items/${itemId}`);
  }
}

export async function submitCloudClaim(
  payload: {
    item: PublicLostFoundItem;
    linkedMatchId?: string;
    answers: string[];
    additionalNote?: string;
  },
  user: User,
  session: CloudUserSession
): Promise<VerificationClaim> {
  const cleanAnswers = payload.answers.map((a) => a.trim().slice(0, 500)).filter(Boolean).slice(0, 3);
  if (cleanAnswers.length === 0) {
    throw new Error('Please answer at least one verification question.');
  }

  const prompts =
    payload.item.verificationPrompts.length > 0
      ? payload.item.verificationPrompts.slice(0, 3).map((p) => p.slice(0, 240))
      : ['Describe one distinguishing mark, accessory, or detail inside this item.'];

  const claimId = makeSafeId('claim');
  const notifId = makeSafeId('notif');
  const auditId = makeSafeId('audit');

  const claimData = stripUndefined({
    id: claimId,
    itemId: payload.item.id,
    linkedMatchId: payload.linkedMatchId,
    claimantId: user.uid,
    claimantName: session.profile.name.slice(0, 80),
    prompts,
    answers: cleanAnswers,
    additionalNote: payload.additionalNote?.trim()
      ? payload.additionalNote.trim().slice(0, 400)
      : undefined,
    status: 'needs_coordinator_review' as const,
    requiresCoordinatorReview:
      SENSITIVE_CATEGORIES.has(payload.item.category) || payload.item.hasPrivateVerification,
    isDemo: false,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  const batch = writeBatch(db);
  batch.set(doc(db, 'claims', claimId), claimData);
  batch.update(doc(db, 'items', payload.item.id), {
    status: 'verification_pending',
    lastClaimId: claimId,
    updatedAt: serverTimestamp(),
  });
  batch.set(doc(db, 'notifications', notifId), {
    id: notifId,
    recipientId: 'coordinator',
    actorId: user.uid,
    type: 'verification_requested',
    title: `Verification submitted for ${payload.item.title}`.slice(0, 160),
    message: `${session.profile.name} submitted private ownership details for ${payload.item.reportCode}. Needs coordinator review.`.slice(0, 500),
    itemId: payload.item.id,
    read: false,
    deliveryChannel: 'in_app_local',
    createdAt: serverTimestamp(),
  });
  batch.set(doc(db, 'auditEvents', auditId), {
    id: auditId,
    itemId: payload.item.id,
    actorId: user.uid,
    actorName: session.profile.name.slice(0, 80),
    actorRole: session.profile.role,
    action: 'verification_submitted',
    fromStatus: payload.item.status,
    toStatus: 'verification_pending',
    summary: `Ownership verification submitted by ${session.profile.name} (private answers stored securely).`.slice(0, 320),
    createdAt: serverTimestamp(),
  });

  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `claims/${claimId}`);
  }

  return {
    ...claimData,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };
}

export async function cancelCloudClaim(
  claimId: string,
  item: PublicLostFoundItem | undefined,
  user: User,
  session: CloudUserSession
): Promise<void> {
  const batch = writeBatch(db);
  batch.update(doc(db, 'claims', claimId), {
    status: 'cancelled',
    updatedAt: serverTimestamp(),
  });

  if (item && item.status === 'verification_pending') {
    const itemSnap = await getDoc(doc(db, 'items', item.id));
    if (itemSnap.exists() && itemSnap.data().lastClaimId === claimId) {
      batch.update(doc(db, 'items', item.id), {
        status: 'open',
        updatedAt: serverTimestamp(),
      });
    }
  }

  if (item) {
    const auditId = makeSafeId('audit');
    batch.set(doc(db, 'auditEvents', auditId), {
      id: auditId,
      itemId: item.id,
      actorId: user.uid,
      actorName: session.profile.name.slice(0, 80),
      actorRole: session.profile.role,
      action: 'claim_cancelled',
      toStatus: 'open',
      summary: `Verification claim cancelled by ${session.profile.name}.`.slice(0, 320),
      createdAt: serverTimestamp(),
    });
  }

  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `claims/${claimId}`);
  }
}

export async function markCloudNotificationRead(
  notifications: AppNotification[],
  id?: string
): Promise<void> {
  const targets = notifications.filter((n) => !n.read && (!id || n.id === id));
  if (targets.length === 0) return;

  const batch = writeBatch(db);
  for (const n of targets.slice(0, 25)) {
    batch.update(doc(db, 'notifications', n.id), { read: true });
  }
  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, 'notifications');
  }
}

// ==================== COORDINATOR CLOUD ACTIONS ====================

export async function getCloudCoordinatorOverview(
  settings: AppSettings,
  user: User
) {
  const bundle = await fetchCloudBundle(user, true);

  // Fetch private secrets for up to 20 active items (respects quota)
  const fullItems: LostFoundItemRecord[] = await Promise.all(
    bundle.items.slice(0, 20).map(async (item) => {
      try {
        const sSnap = await getDoc(doc(db, 'items', item.id, 'private', 'secrets'));
        const s = sSnap.exists() ? sSnap.data() : {};
        return {
          ...item,
          reporterRole: 'student' as UserRole,
          lat: Number(s.exactLat ?? item.publicLat),
          lng: Number(s.exactLng ?? item.publicLng),
          privateDetails: typeof s.privateDetails === 'string' ? s.privateDetails : undefined,
          contactInfo: typeof s.contactInfo === 'string' ? s.contactInfo : undefined,
          coordinatorNotes: typeof s.coordinatorNotes === 'string' ? s.coordinatorNotes : undefined,
          flagReason: typeof s.flagReason === 'string' ? s.flagReason : undefined,
        };
      } catch {
        return {
          ...item,
          reporterRole: 'student' as UserRole,
          lat: item.publicLat,
          lng: item.publicLng,
        };
      }
    })
  );

  return {
    items: fullItems,
    matches: bundle.matches,
    claims: bundle.claims,
    pickups: bundle.pickups,
    auditEvents: bundle.auditEvents,
    settings,
  };
}

export async function decideCloudMatch(
  match: MatchSuggestion,
  items: PublicLostFoundItem[],
  decision: 'approved' | 'rejected',
  note: string | undefined,
  session: CloudUserSession
): Promise<void> {
  const batch = writeBatch(db);
  const nowIso = new Date().toISOString();

  batch.update(doc(db, 'matches', match.id), stripUndefined({
    status: decision,
    reviewedBy: session.profile.name.slice(0, 80),
    reviewedAt: nowIso,
    coordinatorNote: note?.trim().slice(0, 300),
  }));

  const lost = items.find((i) => i.id === match.lostItemId);
  const found = items.find((i) => i.id === match.foundItemId);

  if (decision === 'approved') {
    if (lost && lost.status === 'open') {
      batch.update(doc(db, 'items', lost.id), {
        status: 'potential_match',
        updatedAt: serverTimestamp(),
      });
    }
    if (found && found.status === 'open') {
      batch.update(doc(db, 'items', found.id), {
        status: 'potential_match',
        updatedAt: serverTimestamp(),
      });
    }
    const notifId = makeSafeId('notif');
    batch.set(doc(db, 'notifications', notifId), {
      id: notifId,
      recipientId: 'all',
      actorId: session.profile.id,
      type: 'match_found',
      title: `Coordinator approved match (${lost?.reportCode || ''} ↔ ${found?.reportCode || ''})`.slice(0, 160),
      message: 'Match approved for review. Complete private ownership verification to arrange pickup.',
      itemId: found?.id || lost?.id || match.foundItemId,
      matchId: match.id,
      read: false,
      deliveryChannel: 'in_app_local',
      createdAt: serverTimestamp(),
    });
  }

  const auditId = makeSafeId('audit');
  batch.set(doc(db, 'auditEvents', auditId), {
    id: auditId,
    itemId: match.foundItemId,
    actorId: session.profile.id,
    actorName: session.profile.name.slice(0, 80),
    actorRole: 'coordinator',
    action: `match_${decision}`,
    summary: `Coordinator ${decision} match ${match.lostItemId} ↔ ${match.foundItemId}${note ? `: ${note}` : ''}.`.slice(0, 320),
    createdAt: serverTimestamp(),
  });

  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `matches/${match.id}`);
  }
}

export async function reviewCloudClaim(
  claim: VerificationClaim,
  item: LostFoundItemRecord | PublicLostFoundItem,
  settings: AppSettings,
  payload: {
    decision: 'verified' | 'answers_reviewed' | 'rejected';
    note?: string;
    pickupPointId?: string;
    windowLabel?: string;
    scheduledDate?: string;
    instructions?: string;
  },
  session: CloudUserSession
): Promise<PickupArrangement | undefined> {
  const batch = writeBatch(db);
  let createdPickup: PickupArrangement | undefined;

  batch.update(doc(db, 'claims', claim.id), stripUndefined({
    status: payload.decision,
    coordinatorDecisionNote: payload.note?.trim().slice(0, 400),
    updatedAt: serverTimestamp(),
  }));

  let nextItemStatus: ItemStatus = 'open';
  if (payload.decision === 'verified') {
    nextItemStatus = 'ready_for_pickup';
    const point =
      settings.pickupPoints.find((p) => p.id === payload.pickupPointId) ||
      settings.pickupPoints[0];

    const pickupId = makeSafeId('pickup');
    const scheduledDate =
      payload.scheduledDate || new Date(Date.now() + 86400000).toISOString().slice(0, 10);
    const windowLabel = (payload.windowLabel || '2:00 PM – 5:00 PM').trim().slice(0, 80);
    const instructions = (payload.instructions || point.instructions).trim().slice(0, 300);

    batch.set(doc(db, 'pickups', pickupId), {
      id: pickupId,
      itemId: item.id,
      claimId: claim.id,
      claimantId: claim.claimantId,
      reporterId: item.reporterId,
      pickupPointId: point.id.slice(0, 64),
      pickupPointName: point.name.slice(0, 120),
      windowLabel,
      scheduledDate,
      instructions,
      status: 'scheduled',
      scheduledBy: session.profile.name.slice(0, 80),
      isDemo: false,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    batch.update(doc(db, 'claims', claim.id), {
      pickupId,
      updatedAt: serverTimestamp(),
    });

    const notifId = makeSafeId('notif');
    batch.set(doc(db, 'notifications', notifId), {
      id: notifId,
      recipientId: claim.claimantId,
      actorId: session.profile.id,
      type: 'pickup_scheduled',
      title: `Ready for pickup: ${item.title}`.slice(0, 160),
      message: `Verified! Scheduled at ${point.name} (${scheduledDate}, ${windowLabel}).`.slice(0, 500),
      itemId: item.id,
      read: false,
      deliveryChannel: 'in_app_local',
      createdAt: serverTimestamp(),
    });

    createdPickup = {
      id: pickupId,
      itemId: item.id,
      claimId: claim.id,
      pickupPointId: point.id,
      pickupPointName: point.name,
      windowLabel,
      scheduledDate,
      instructions,
      status: 'scheduled',
      scheduledBy: session.profile.name,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      isDemo: false,
    };
  } else if (payload.decision === 'answers_reviewed') {
    nextItemStatus = 'verification_pending';
    const notifId = makeSafeId('notif');
    batch.set(doc(db, 'notifications', notifId), {
      id: notifId,
      recipientId: claim.claimantId,
      actorId: session.profile.id,
      type: 'verification_requested',
      title: `More information requested for ${item.reportCode}`.slice(0, 160),
      message: (payload.note || 'Coordinator requested an additional distinguishing detail.').slice(0, 500),
      itemId: item.id,
      read: false,
      deliveryChannel: 'in_app_local',
      createdAt: serverTimestamp(),
    });
  }

  batch.update(doc(db, 'items', item.id), {
    status: nextItemStatus,
    updatedAt: serverTimestamp(),
  });

  const auditId = makeSafeId('audit');
  batch.set(doc(db, 'auditEvents', auditId), {
    id: auditId,
    itemId: item.id,
    actorId: session.profile.id,
    actorName: session.profile.name.slice(0, 80),
    actorRole: 'coordinator',
    action: `claim_${payload.decision}`,
    fromStatus: item.status,
    toStatus: nextItemStatus,
    summary: `Coordinator marked claim ${payload.decision}${createdPickup ? ` and scheduled pickup at ${createdPickup.pickupPointName}` : ''}.`.slice(0, 320),
    createdAt: serverTimestamp(),
  });

  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `claims/${claim.id}`);
  }

  return createdPickup;
}

export async function coordinatorCloudItemAction(
  item: LostFoundItemRecord,
  pickups: PickupArrangement[],
  payload: {
    status?: ItemStatus;
    custodyStatus?: LostFoundItemRecord['custodyStatus'];
    coordinatorNotes?: string;
    flagged?: boolean;
    flagReason?: string;
  },
  session: CloudUserSession
): Promise<void> {
  const batch = writeBatch(db);
  const itemUpdate: Record<string, unknown> = { updatedAt: serverTimestamp() };
  if (payload.status) itemUpdate.status = payload.status;
  if (payload.custodyStatus) itemUpdate.custodyStatus = payload.custodyStatus;
  if (typeof payload.flagged === 'boolean') itemUpdate.flagged = payload.flagged;

  batch.update(doc(db, 'items', item.id), itemUpdate);

  if (typeof payload.coordinatorNotes === 'string' || typeof payload.flagReason === 'string') {
    const secretUpdate: Record<string, unknown> = { updatedAt: serverTimestamp() };
    if (typeof payload.coordinatorNotes === 'string') {
      secretUpdate.coordinatorNotes = payload.coordinatorNotes.trim().slice(0, 600);
    }
    if (typeof payload.flagReason === 'string') {
      secretUpdate.flagReason = payload.flagReason.trim().slice(0, 200);
    }
    batch.update(doc(db, 'items', item.id, 'private', 'secrets'), secretUpdate);
  }

  if (payload.status === 'returned') {
    const nowIso = new Date().toISOString();
    for (const p of pickups) {
      if (p.itemId === item.id && p.status === 'scheduled') {
        batch.update(doc(db, 'pickups', p.id), {
          status: 'completed',
          confirmedAt: nowIso,
          updatedAt: serverTimestamp(),
        });
      }
    }
    const notifId = makeSafeId('notif');
    batch.set(doc(db, 'notifications', notifId), {
      id: notifId,
      recipientId: 'all',
      actorId: session.profile.id,
      type: 'item_returned',
      title: `Item marked returned: ${item.title}`.slice(0, 160),
      message: `${item.reportCode} was safely returned and confirmed by ${session.profile.name}.`.slice(0, 500),
      itemId: item.id,
      read: false,
      deliveryChannel: 'in_app_local',
      createdAt: serverTimestamp(),
    });
  }

  const auditId = makeSafeId('audit');
  batch.set(doc(db, 'auditEvents', auditId), {
    id: auditId,
    itemId: item.id,
    actorId: session.profile.id,
    actorName: session.profile.name.slice(0, 80),
    actorRole: 'coordinator',
    action: payload.status ? `status_${payload.status}` : 'coordinator_updated',
    fromStatus: item.status,
    toStatus: payload.status || item.status,
    summary: `Coordinator updated ${item.reportCode}: status=${payload.status || item.status}${payload.custodyStatus ? `, custody=${payload.custodyStatus}` : ''}${payload.flagged ? ', flagged' : ''}.`.slice(0, 320),
    createdAt: serverTimestamp(),
  });

  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `items/${item.id}`);
  }
}

export async function updateCloudSettings(
  nextSettings: AppSettings
): Promise<void> {
  try {
    await setDoc(doc(db, 'settings', 'global'), {
      productName: nextSettings.productName.trim().slice(0, 40),
      institutionName: nextSettings.institutionName.trim().slice(0, 100),
      campusCenterLat: nextSettings.campusCenterLat,
      campusCenterLng: nextSettings.campusCenterLng,
      campusRadiusKm: Math.min(500, Math.max(1, nextSettings.campusRadiusKm)),
      mapTileUrl: nextSettings.mapTileUrl.trim().slice(0, 250),
      mapAttribution: nextSettings.mapAttribution.trim().slice(0, 160),
      retentionDays: Math.min(365, Math.max(7, nextSettings.retentionDays)),
      authMode: 'production',
      buildings: nextSettings.buildings.slice(0, 20),
      pickupPoints: nextSettings.pickupPoints.slice(0, 20),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'settings/global');
  }
}
