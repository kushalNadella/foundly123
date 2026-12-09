export type UserRole = 'visitor' | 'student' | 'coordinator';

export type ItemType = 'lost' | 'found';

export type ItemCategory =
  | 'id_card'
  | 'electronics'
  | 'wallet_bag'
  | 'clothing'
  | 'books'
  | 'keys'
  | 'other';

export type ItemStatus =
  | 'open'
  | 'potential_match'
  | 'verification_pending'
  | 'ready_for_pickup'
  | 'returned'
  | 'closed';

export type CustodyStatus =
  | 'with_finder'
  | 'campus_office'
  | 'security_desk'
  | 'other';

export type ConfidenceBand = 'strong' | 'possible' | 'low';

export type ClaimStatus =
  | 'needs_coordinator_review'
  | 'answers_reviewed'
  | 'verified'
  | 'rejected'
  | 'cancelled';

export interface CampusBuilding {
  id: string;
  name: string;
  areaLabel: string;
  lat: number;
  lng: number;
  isDemo: boolean;
}

export interface PickupPoint {
  id: string;
  name: string;
  building: string;
  hours: string;
  instructions: string;
  lat: number;
  lng: number;
}

export interface AppSettings {
  productName: string;
  institutionName: string;
  campusCenterLat: number;
  campusCenterLng: number;
  campusRadiusKm: number;
  mapTileUrl: string;
  mapAttribution: string;
  retentionDays: number;
  authMode: 'demo' | 'production';
  buildings: CampusBuilding[];
  pickupPoints: PickupPoint[];
}

export interface LostFoundItemRecord {
  id: string;
  reportCode: string;
  type: ItemType;
  category: ItemCategory;
  title: string;
  description: string;
  eventDateTime: string; // ISO string
  locationName: string;
  areaDetail: string; // e.g. district/state/village or demo campus zone
  lat: number;
  lng: number;
  publicLat: number;
  publicLng: number;
  imageUrl?: string;
  imageName?: string;
  imageVisualTags?: string[];
  status: ItemStatus;
  custodyStatus?: CustodyStatus;
  handoffPreference?: string;
  // Private fields — stripped from public API responses!
  privateDetails?: string;
  verificationPrompts: string[];
  contactPreference: 'in_app' | 'campus_desk' | 'phone_masked' | 'email_masked';
  contactInfo?: string;
  coordinatorNotes?: string;
  flagged?: boolean;
  flagReason?: string;
  reporterId: string;
  reporterName: string;
  reporterRole: UserRole;
  isDemo: boolean;
  createdAt: string;
  updatedAt: string;
  originalLanguage?: string;
}

export interface PublicLostFoundItem {
  id: string;
  reportCode: string;
  type: ItemType;
  category: ItemCategory;
  title: string;
  description: string;
  eventDateTime: string;
  locationName: string;
  areaDetail: string;
  publicLat: number;
  publicLng: number;
  imageUrl?: string;
  imageName?: string;
  status: ItemStatus;
  custodyStatus?: CustodyStatus;
  handoffPreference?: string;
  verificationPrompts: string[];
  hasPrivateVerification: boolean;
  contactPreference: 'in_app' | 'campus_desk' | 'phone_masked' | 'email_masked';
  flagged?: boolean;
  reporterId: string;
  reporterName: string;
  isDemo: boolean;
  createdAt: string;
  updatedAt: string;
  originalLanguage?: string;
}

export interface AgentStepTrace {
  agentKey:
    | 'intake'
    | 'image_description'
    | 'time_location'
    | 'match_ranking'
    | 'verification'
    | 'coordinator';
  agentName: string;
  status: 'completed' | 'simulated' | 'pending_human';
  isSimulated: boolean;
  summary: string;
  signals: string[];
}

export interface MatchScoreBreakdown {
  categoryPoints: number;
  keywordPoints: number;
  timePoints: number;
  locationPoints: number;
  visualPoints: number;
  totalScore: number;
  band: ConfidenceBand;
  reasons: string[];
  sharedKeywords: string[];
  distanceKm: number | null;
  hoursApart: number | null;
  chronologyPlausible: boolean;
  isSimulatedVisual: boolean;
}

export interface MatchSuggestion {
  id: string;
  lostItemId: string;
  foundItemId: string;
  score: number;
  band: ConfidenceBand;
  reasons: string[];
  breakdown: MatchScoreBreakdown;
  agentTrace: AgentStepTrace[];
  status: 'suggested' | 'approved' | 'rejected';
  reviewedBy?: string;
  reviewedAt?: string;
  coordinatorNote?: string;
  createdAt: string;
  isDemo: boolean;
}

export interface VerificationClaim {
  id: string;
  itemId: string;
  linkedMatchId?: string;
  claimantId: string;
  claimantName: string;
  prompts: string[];
  // Answers are private and stripped for non-owners/non-coordinators
  answers?: string[];
  hasAnswers?: boolean;
  additionalNote?: string;
  status: ClaimStatus;
  requiresCoordinatorReview: boolean;
  coordinatorDecisionNote?: string;
  pickupId?: string;
  createdAt: string;
  updatedAt: string;
  isDemo: boolean;
}

export interface PickupArrangement {
  id: string;
  itemId: string;
  claimId?: string;
  pickupPointId: string;
  pickupPointName: string;
  windowLabel: string;
  scheduledDate: string;
  instructions: string;
  status: 'scheduled' | 'completed' | 'rescheduled' | 'cancelled';
  scheduledBy: string;
  confirmedAt?: string;
  createdAt: string;
  updatedAt: string;
  isDemo: boolean;
}

export interface AppNotification {
  id: string;
  recipientId: string; // 'all' | 'coordinator' | specific userId
  type: 'match_found' | 'verification_requested' | 'pickup_scheduled' | 'item_returned' | 'system';
  title: string;
  message: string;
  itemId?: string;
  matchId?: string;
  read: boolean;
  deliveryChannel: 'in_app_local';
  createdAt: string;
}

export interface AuditEvent {
  id: string;
  itemId: string;
  actorId: string;
  actorName: string;
  actorRole: UserRole;
  action: string;
  fromStatus?: ItemStatus;
  toStatus?: ItemStatus;
  summary: string;
  createdAt: string;
}

export interface DemoUserProfile {
  id: string;
  name: string;
  role: UserRole;
  affiliation: string;
  identifier?: string;
  identifierType?: 'email' | 'phone';
}

export interface GeocodeResult {
  id: string;
  displayName: string;
  shortName: string;
  areaDetail: string;
  lat: number;
  lng: number;
  type: string;
  source: 'nominatim' | 'campus_directory' | 'india_village_index';
}
