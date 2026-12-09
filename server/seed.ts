import type {
  AppNotification,
  AppSettings,
  AuditEvent,
  LostFoundItemRecord,
  MatchSuggestion,
  PickupArrangement,
  VerificationClaim,
} from '../src/shared/types.ts';
import type { StoredUserAccount } from './auth.ts';

export function createDefaultSettings(): AppSettings {
  return {
    productName: 'Foundly',
    institutionName: 'Community & Campus Lost and Found',
    campusCenterLat: 17.385,
    campusCenterLng: 78.4867,
    campusRadiusKm: 25,
    mapTileUrl:
      process.env.FOUNDLY_MAP_TILE_URL ||
      'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
    mapAttribution: '© OpenStreetMap contributors',
    retentionDays: 90,
    authMode: 'production',
    buildings: [],
    pickupPoints: [
      {
        id: 'pickup_main_desk',
        name: 'Central Lost & Found Help Desk',
        building: 'Main Help Counter',
        hours: 'Mon–Sat · 9:00 AM – 6:00 PM',
        instructions:
          'Present your Report ID or QR Pickup Pass and complete ownership verification at the counter.',
        lat: 17.385,
        lng: 78.4867,
      },
    ],
  };
}

export interface CleanInitialBundle {
  settings: AppSettings;
  users: StoredUserAccount[];
  items: LostFoundItemRecord[];
  matches: MatchSuggestion[];
  claims: VerificationClaim[];
  pickups: PickupArrangement[];
  notifications: AppNotification[];
  auditEvents: AuditEvent[];
}

export function createCleanInitialBundle(): CleanInitialBundle {
  return {
    settings: createDefaultSettings(),
    users: [],
    items: [],
    matches: [],
    claims: [],
    pickups: [],
    notifications: [],
    auditEvents: [],
  };
}
