import type {
  AgentStepTrace,
  AppSettings,
  ConfidenceBand,
  ItemCategory,
  LostFoundItemRecord,
  MatchScoreBreakdown,
  MatchSuggestion,
  PublicLostFoundItem,
} from './types.ts';

const STOP_WORDS = new Set([
  'the', 'and', 'for', 'with', 'near', 'from', 'that', 'this', 'have', 'been',
  'lost', 'found', 'item', 'inside', 'outside', 'around', 'left', 'dropped',
  'very', 'small', 'large', 'some', 'into', 'onto', 'over', 'under', 'there',
]);

export const SENSITIVE_CATEGORIES: ReadonlySet<ItemCategory> = new Set([
  'id_card',
  'electronics',
  'wallet_bag',
  'keys',
]);

export function tokenizeText(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .map((w) => w.trim())
    .filter((w) => w.length >= 3 && !STOP_WORDS.has(w));
}

export function haversineDistanceKm(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number
): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) *
      Math.cos(toRad(lat2)) *
      Math.sin(dLng / 2) *
      Math.sin(dLng / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Math.round(R * c * 100) / 100;
}

/**
 * Deterministic approximate coordinate offset (~70-120m) so public views
 * never reveal exact street/home coordinates while preserving neighborhood accuracy.
 */
export function obfuscatePublicCoords(
  lat: number,
  lng: number,
  seedId: string
): { publicLat: number; publicLng: number } {
  let hash = 0;
  for (let i = 0; i < seedId.length; i++) {
    hash = (hash * 31 + seedId.charCodeAt(i)) | 0;
  }
  const angle = ((Math.abs(hash) % 360) * Math.PI) / 180;
  const offsetDeg = 0.00075; // ~83 meters
  return {
    publicLat: Number((lat + Math.sin(angle) * offsetDeg).toFixed(5)),
    publicLng: Number((lng + Math.cos(angle) * offsetDeg).toFixed(5)),
  };
}

export function sanitizePublicItem(record: LostFoundItemRecord): PublicLostFoundItem {
  return {
    id: record.id,
    reportCode: record.reportCode,
    type: record.type,
    category: record.category,
    title: record.title,
    description: record.description,
    eventDateTime: record.eventDateTime,
    locationName: record.locationName,
    areaDetail: record.areaDetail,
    publicLat: record.publicLat,
    publicLng: record.publicLng,
    imageUrl: record.imageUrl,
    imageName: record.imageName,
    status: record.status,
    custodyStatus: record.custodyStatus,
    handoffPreference: record.handoffPreference,
    verificationPrompts: record.verificationPrompts,
    hasPrivateVerification: Boolean(
      (record.privateDetails && record.privateDetails.trim().length > 0) ||
        record.verificationPrompts.length > 0
    ),
    contactPreference: record.contactPreference,
    flagged: record.flagged,
    reporterId: record.reporterId,
    reporterName: record.reporterName,
    isDemo: record.isDemo,
    createdAt: record.createdAt,
    updatedAt: record.updatedAt,
    originalLanguage: record.originalLanguage,
  };
}

export function getConfidenceBand(score: number): ConfidenceBand {
  if (score >= 70) return 'strong';
  if (score >= 45) return 'possible';
  return 'low';
}

export type MatchableItem = Pick<
  LostFoundItemRecord,
  | 'id'
  | 'reportCode'
  | 'type'
  | 'category'
  | 'title'
  | 'description'
  | 'eventDateTime'
  | 'locationName'
  | 'imageUrl'
  | 'imageVisualTags'
  | 'verificationPrompts'
  | 'custodyStatus'
  | 'isDemo'
> & {
  lat?: number;
  lng?: number;
  publicLat?: number;
  publicLng?: number;
};

export function calculateMatchScore(
  lost: MatchableItem,
  found: MatchableItem
): MatchScoreBreakdown {
  const reasons: string[] = [];

  // 1. Category agreement (0 - 30 pts)
  let categoryPoints = 0;
  if (lost.category === found.category) {
    categoryPoints = 30;
    reasons.push('Same category');
  } else if (
    (lost.category === 'wallet_bag' && found.category === 'id_card') ||
    (lost.category === 'id_card' && found.category === 'wallet_bag')
  ) {
    categoryPoints = 12;
    reasons.push('Related category (ID card & wallet/bag)');
  }

  // 2. Keyword overlap (0 - 30 pts)
  const lostTokens = new Set(tokenizeText(`${lost.title} ${lost.description}`));
  const foundTokens = new Set(tokenizeText(`${found.title} ${found.description}`));
  const sharedKeywords = [...lostTokens].filter((t) => foundTokens.has(t));
  const unionSize = new Set([...lostTokens, ...foundTokens]).size || 1;
  const jaccard = sharedKeywords.length / unionSize;
  const keywordPoints = Math.min(30, Math.round(sharedKeywords.length * 8 + jaccard * 20));
  if (sharedKeywords.length > 0) {
    reasons.push(`Shared keywords: ${sharedKeywords.slice(0, 4).join(', ')}`);
  }

  // 3. Time proximity & chronology check (0 - 20 pts)
  const lostTime = new Date(lost.eventDateTime).getTime();
  const foundTime = new Date(found.eventDateTime).getTime();
  const diffHours = (foundTime - lostTime) / (1000 * 60 * 60);
  const absHours = Math.abs(diffHours);
  const chronologyPlausible = diffHours >= -12; // allow minor 12h clock/memory variance
  let timePoints = 0;

  if (Number.isFinite(absHours)) {
    if (absHours <= 12) {
      timePoints = 20;
      reasons.push('Reported within 12 hours');
    } else if (absHours <= 48) {
      timePoints = 16;
      reasons.push('Reported within two days');
    } else if (absHours <= 168) {
      timePoints = 10;
      reasons.push('Reported within the same week');
    } else if (absHours <= 336) {
      timePoints = 4;
    }
    if (!chronologyPlausible) {
      timePoints = Math.max(0, timePoints - 10);
      reasons.push('Found time precedes lost time by >12 hours');
    }
  }

  // 4. Location proximity (0 - 20 pts)
  const lostLat = lost.lat ?? lost.publicLat ?? 0;
  const lostLng = lost.lng ?? lost.publicLng ?? 0;
  const foundLat = found.lat ?? found.publicLat ?? 0;
  const foundLng = found.lng ?? found.publicLng ?? 0;
  const distanceKm = haversineDistanceKm(lostLat, lostLng, foundLat, foundLng);
  const sameLocationName =
    lost.locationName.trim().toLowerCase() === found.locationName.trim().toLowerCase();
  let locationPoints = 0;
  if (sameLocationName || distanceKm <= 0.35) {
    locationPoints = 20;
    reasons.push(`Reported nearby (${distanceKm.toFixed(2)} km)`);
  } else if (distanceKm <= 1.2) {
    locationPoints = 15;
    reasons.push(`Same campus/neighborhood zone (${distanceKm.toFixed(2)} km)`);
  } else if (distanceKm <= 5) {
    locationPoints = 8;
    reasons.push(`Within ${distanceKm.toFixed(1)} km`);
  } else if (distanceKm <= 20) {
    locationPoints = 3;
  }

  // 5. Optional visual signal (0 - 10 bonus, capped total at 100) — clearly labeled simulated!
  let visualPoints = 0;
  const lostTags = new Set((lost.imageVisualTags || []).map((t) => t.toLowerCase()));
  const foundTags = new Set((found.imageVisualTags || []).map((t) => t.toLowerCase()));
  const sharedVisual = [...lostTags].filter((t) => foundTags.has(t));
  if (sharedVisual.length > 0) {
    visualPoints = Math.min(10, sharedVisual.length * 5);
    reasons.push(`Demo visual color/style signal (${sharedVisual.join(', ')})`);
  } else if (lost.imageUrl && found.imageUrl && categoryPoints >= 30) {
    visualPoints = 4;
    reasons.push('Both reports include photos for coordinator visual check');
  }

  const totalScore = Math.min(
    100,
    categoryPoints + keywordPoints + timePoints + locationPoints + visualPoints
  );
  const band = getConfidenceBand(totalScore);

  return {
    categoryPoints,
    keywordPoints,
    timePoints,
    locationPoints,
    visualPoints,
    totalScore,
    band,
    reasons,
    sharedKeywords,
    distanceKm,
    hoursApart: Number.isFinite(absHours) ? Math.round(absHours * 10) / 10 : null,
    chronologyPlausible,
    isSimulatedVisual: true,
  };
}

export function generateAgentWorkflow(
  lost: MatchableItem,
  found: MatchableItem,
  breakdown: MatchScoreBreakdown
): AgentStepTrace[] {
  const needsHuman =
    SENSITIVE_CATEGORIES.has(lost.category) || SENSITIVE_CATEGORIES.has(found.category);

  return [
    {
      agentKey: 'intake',
      agentName: 'Intake Agent',
      status: 'completed',
      isSimulated: false,
      summary: `Normalized category (${lost.category}) and validated location and timestamp fields for ${lost.reportCode} and ${found.reportCode}.`,
      signals: [
        `Lost report ${lost.reportCode} · ${lost.locationName}`,
        `Found report ${found.reportCode} · ${found.locationName}`,
      ],
    },
    {
      agentKey: 'image_description',
      agentName: 'Image and Description Agent',
      status: 'simulated',
      isSimulated: true,
      summary:
        breakdown.sharedKeywords.length > 0
          ? `Matched ${breakdown.sharedKeywords.length} text keyword(s). Visual similarity uses a clearly labeled demo heuristic (${breakdown.visualPoints} pts) rather than a live computer-vision embedding model.`
          : 'Compared public descriptions via token overlap. No live image-embedding model is configured; photo check is a demo simulation.',
      signals: [
        `Keyword overlap: ${breakdown.keywordPoints}/30 pts`,
        `Demo visual signal: ${breakdown.visualPoints}/10 pts`,
      ],
    },
    {
      agentKey: 'time_location',
      agentName: 'Time and Location Agent',
      status: 'completed',
      isSimulated: false,
      summary: breakdown.chronologyPlausible
        ? `Chronology is plausible (${breakdown.hoursApart ?? '?'}h apart) and reports are ${breakdown.distanceKm?.toFixed(2) ?? '?'} km apart.`
        : `Caution: found timestamp is more than 12h earlier than lost timestamp (${breakdown.hoursApart ?? '?'}h gap); review carefully.`,
      signals: [
        `Distance: ${breakdown.distanceKm?.toFixed(2) ?? '?'} km (${breakdown.locationPoints}/20 pts)`,
        `Time gap: ${breakdown.hoursApart ?? '?'} hrs (${breakdown.timePoints}/20 pts)`,
      ],
    },
    {
      agentKey: 'match_ranking',
      agentName: 'Match Ranking Agent',
      status: 'completed',
      isSimulated: false,
      summary: `Combined weighted signals into a ${breakdown.band.toUpperCase()} suggestion (${breakdown.totalScore}/100). Scores are advisory only and never prove ownership.`,
      signals: breakdown.reasons.length > 0 ? breakdown.reasons : ['Low signal overlap'],
    },
    {
      agentKey: 'verification',
      agentName: 'Verification Agent',
      status: lost.verificationPrompts.length > 0 ? 'completed' : 'simulated',
      isSimulated: lost.verificationPrompts.length === 0,
      summary:
        lost.verificationPrompts.length > 0
          ? `Prepared ${lost.verificationPrompts.length} private ownership question(s) from the owner's hidden distinguishing notes.`
          : 'Prepared standard category ownership prompt (no custom private note supplied by reporter).',
      signals: [
        `${Math.max(1, lost.verificationPrompts.length)} private prompt(s) ready`,
        'Expected answers stay hidden from claimants',
      ],
    },
    {
      agentKey: 'coordinator',
      agentName: 'Coordinator Agent',
      status: 'pending_human',
      isSimulated: true,
      summary: needsHuman
        ? 'Recommends human coordinator verification before releasing this item due to category sensitivity.'
        : 'Recommends private verification confirmation and scheduling a desk handoff window.',
      signals: [
        needsHuman ? 'Mandatory human coordinator review' : 'Standard coordinator confirmation',
        found.custodyStatus === 'campus_office'
          ? 'Item held at campus office'
          : 'Coordinate safe campus desk handoff',
      ],
    },
  ];
}

export function buildMatchSuggestion(
  lost: MatchableItem,
  found: MatchableItem,
  existing?: MatchSuggestion
): MatchSuggestion {
  const breakdown = calculateMatchScore(lost, found);
  const agentTrace = generateAgentWorkflow(lost, found, breakdown);
  const id = existing?.id || `match_${lost.id}_${found.id}`;
  return {
    id,
    lostItemId: lost.id,
    foundItemId: found.id,
    score: breakdown.totalScore,
    band: breakdown.band,
    reasons: breakdown.reasons,
    breakdown,
    agentTrace,
    status: existing?.status || 'suggested',
    reviewedBy: existing?.reviewedBy,
    reviewedAt: existing?.reviewedAt,
    coordinatorNote: existing?.coordinatorNote,
    createdAt: existing?.createdAt || new Date().toISOString(),
    isDemo: lost.isDemo || found.isDemo,
  };
}

export interface ValidationResult {
  valid: boolean;
  errors: Record<string, string>;
}

export function validateReportInput(
  input: Partial<LostFoundItemRecord>
): ValidationResult {
  const errors: Record<string, string> = {};

  if (!input.type || (input.type !== 'lost' && input.type !== 'found')) {
    errors.type = 'Please select whether this is a lost or found report.';
  }
  const validCategories: ItemCategory[] = [
    'id_card',
    'electronics',
    'wallet_bag',
    'clothing',
    'books',
    'keys',
    'other',
  ];
  if (!input.category || !validCategories.includes(input.category)) {
    errors.category = 'Please choose an item category.';
  }
  if (!input.title || input.title.trim().length < 3 || input.title.trim().length > 100) {
    errors.title = 'Title must be between 3 and 100 characters.';
  }
  if (
    !input.description ||
    input.description.trim().length < 10 ||
    input.description.trim().length > 1200
  ) {
    errors.description = 'Description must be between 10 and 1200 characters.';
  }
  if (!input.eventDateTime || Number.isNaN(Date.parse(input.eventDateTime))) {
    errors.eventDateTime = 'Please provide a valid date and approximate time.';
  }
  if (!input.locationName || input.locationName.trim().length < 2) {
    errors.locationName = 'Please enter or select a building, area, or village name.';
  }
  if (
    typeof input.lat !== 'number' ||
    typeof input.lng !== 'number' ||
    Number.isNaN(input.lat) ||
    Number.isNaN(input.lng) ||
    input.lat < -90 ||
    input.lat > 90 ||
    input.lng < -180 ||
    input.lng > 180
  ) {
    errors.locationCoords = 'Please pick a valid location on the map or directory.';
  }
  if (input.imageUrl && input.imageUrl.startsWith('data:')) {
    const allowedPrefixes = [
      'data:image/jpeg;base64,',
      'data:image/png;base64,',
      'data:image/webp;base64,',
    ];
    if (!allowedPrefixes.some((p) => input.imageUrl!.startsWith(p))) {
      errors.imageUrl = 'Only JPEG, PNG, or WebP images are supported.';
    } else if (input.imageUrl.length > 2_800_000) {
      errors.imageUrl = 'Image file is too large (maximum 2 MB).';
    }
  }

  return {
    valid: Object.keys(errors).length === 0,
    errors,
  };
}

export function formatRetentionLabel(settings: AppSettings): string {
  return `${settings.retentionDays} days`;
}
