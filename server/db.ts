import fs from 'node:fs';
import path from 'node:path';
import type { Response } from 'express';
import { buildMatchSuggestion } from '../src/shared/matching.ts';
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
import { createCleanInitialBundle, createDefaultSettings } from './seed.ts';

export interface FoundlyDatabaseState {
  settings: AppSettings;
  users: StoredUserAccount[];
  items: LostFoundItemRecord[];
  matches: MatchSuggestion[];
  claims: VerificationClaim[];
  pickups: PickupArrangement[];
  notifications: AppNotification[];
  auditEvents: AuditEvent[];
  nextReportSequence: number;
}

const DATA_DIR = path.resolve(process.cwd(), process.env.FOUNDLY_DATA_DIR || 'data');
const DB_FILE = path.join(DATA_DIR, 'foundly-db.json');

class FoundlyStore {
  private state: FoundlyDatabaseState;
  private sseClients = new Set<Response>();

  constructor() {
    this.state = this.loadInitialState();
  }

  private loadInitialState(): FoundlyDatabaseState {
    try {
      if (fs.existsSync(DB_FILE)) {
        const raw = fs.readFileSync(DB_FILE, 'utf-8');
        const parsed = JSON.parse(raw) as FoundlyDatabaseState;
        if (parsed && Array.isArray(parsed.items) && parsed.settings) {
          // Strip legacy seeded demo entries so old temporary sample data never reappears
          const realItems = parsed.items.filter((i) => !i.isDemo);
          const realItemIds = new Set(realItems.map((i) => i.id));
          const hadLegacyDemo = realItems.length !== parsed.items.length || !Array.isArray(parsed.users);
          const cleanSettings =
            parsed.settings.institutionName?.includes('Oakridge') ||
            parsed.settings.authMode === 'demo'
              ? createDefaultSettings()
              : parsed.settings;

          const migrated: FoundlyDatabaseState = {
            settings: cleanSettings,
            users: Array.isArray(parsed.users) ? parsed.users : [],
            items: realItems,
            matches: (parsed.matches || []).filter(
              (m) => !m.isDemo && realItemIds.has(m.lostItemId) && realItemIds.has(m.foundItemId)
            ),
            claims: (parsed.claims || []).filter((c) => !c.isDemo && realItemIds.has(c.itemId)),
            pickups: (parsed.pickups || []).filter((p) => !p.isDemo && realItemIds.has(p.itemId)),
            notifications: (parsed.notifications || []).filter(
              (n) => !n.id.startsWith('notif_demo_')
            ),
            auditEvents: (parsed.auditEvents || []).filter(
              (a) => !a.id.startsWith('audit_demo_') && realItemIds.has(a.itemId)
            ),
            nextReportSequence:
              realItems.length === 0 ? 1000 : Math.max(parsed.nextReportSequence || 1000, 1000),
          };
          if (hadLegacyDemo) {
            this.persist(migrated);
          }
          return migrated;
        }
      }
    } catch {
      // Fall back to fresh empty store if corrupted
    }
    const clean = createCleanInitialBundle();
    const initial: FoundlyDatabaseState = {
      ...clean,
      nextReportSequence: 1000,
    };
    this.persist(initial);
    return initial;
  }

  private persist(nextState: FoundlyDatabaseState): void {
    try {
      if (!fs.existsSync(DATA_DIR)) {
        fs.mkdirSync(DATA_DIR, { recursive: true });
      }
      const tempFile = `${DB_FILE}.tmp`;
      fs.writeFileSync(tempFile, JSON.stringify(nextState, null, 2), 'utf-8');
      fs.renameSync(tempFile, DB_FILE);
    } catch (err) {
      console.error('Failed to persist Foundly store:', err);
    }
  }

  getState(): FoundlyDatabaseState {
    return this.state;
  }

  saveState(mutator: (draft: FoundlyDatabaseState) => void, eventType = 'state_updated'): void {
    mutator(this.state);
    this.persist(this.state);
    this.broadcast(eventType);
  }

  recomputeMatchesForItem(itemId: string): MatchSuggestion[] {
    const target = this.state.items.find((i) => i.id === itemId);
    if (!target) return [];

    const oppositeType = target.type === 'lost' ? 'found' : 'lost';
    const candidates = this.state.items.filter(
      (i) => i.type === oppositeType && i.status !== 'returned' && i.status !== 'closed'
    );

    const createdOrUpdated: MatchSuggestion[] = [];
    for (const candidate of candidates) {
      const lost = target.type === 'lost' ? target : candidate;
      const found = target.type === 'found' ? target : candidate;
      const existing = this.state.matches.find(
        (m) => m.lostItemId === lost.id && m.foundItemId === found.id
      );
      const computed = buildMatchSuggestion(lost, found, existing);

      if (computed.score >= 30 || existing) {
        if (existing) {
          Object.assign(existing, computed);
          createdOrUpdated.push(existing);
        } else {
          this.state.matches.unshift(computed);
          createdOrUpdated.push(computed);
          if (computed.band === 'strong' || computed.band === 'possible') {
            this.state.notifications.unshift({
              id: `notif_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
              recipientId: 'all',
              type: 'match_found',
              title: `${computed.band === 'strong' ? 'Strong' : 'Possible'} match suggested for ${lost.title}`,
              message: `${lost.reportCode} matched ${found.reportCode} (${computed.reasons.slice(0, 2).join(', ') || 'similar attributes'}).`,
              itemId: target.id,
              matchId: computed.id,
              read: false,
              deliveryChannel: 'in_app_local',
              createdAt: new Date().toISOString(),
            });
            if (target.status === 'open' && computed.band === 'strong') {
              target.status = 'potential_match';
            }
          }
        }
      }
    }
    this.persist(this.state);
    this.broadcast('matches_updated');
    return createdOrUpdated;
  }

  registerSseClient(res: Response): () => void {
    this.sseClients.add(res);
    return () => {
      this.sseClients.delete(res);
    };
  }

  broadcast(eventType: string): void {
    const payload = JSON.stringify({ eventType, timestamp: new Date().toISOString() });
    for (const client of this.sseClients) {
      try {
        client.write(`event: update\ndata: ${payload}\n\n`);
      } catch {
        this.sseClients.delete(client);
      }
    }
  }
}

export const db = new FoundlyStore();
