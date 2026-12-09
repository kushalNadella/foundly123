import test from 'node:test';
import assert from 'node:assert/strict';
import {
  calculateMatchScore,
  generateAgentWorkflow,
  haversineDistanceKm,
  obfuscatePublicCoords,
  sanitizePublicItem,
  validateReportInput,
} from './matching.ts';
import type { LostFoundItemRecord } from './types.ts';

function makeItem(overrides: Partial<LostFoundItemRecord>): LostFoundItemRecord {
  return {
    id: 'item_1',
    reportCode: 'FND-1001',
    type: 'lost',
    category: 'electronics',
    title: 'Matte Silver Wireless Headphones',
    description: 'Over-ear wireless headphones inside a dark charcoal hard carrying case.',
    eventDateTime: '2026-12-07T14:00:00.000Z',
    locationName: 'Willow Library (Demo)',
    areaDetail: 'Oakridge Demo Campus',
    lat: 17.445,
    lng: 78.349,
    publicLat: 17.4455,
    publicLng: 78.3495,
    status: 'open',
    privateDetails: 'Owl sticker inside the zip mesh pocket',
    verificationPrompts: ['What sticker is inside the carrying case mesh pocket?'],
    contactPreference: 'in_app',
    contactInfo: 'student@demo.invalid',
    coordinatorNotes: 'Verify serial ending 44B',
    reporterId: 'user_student_1',
    reporterName: 'Aarav Menon (Demo)',
    reporterRole: 'student',
    isDemo: true,
    createdAt: '2026-12-07T15:00:00.000Z',
    updatedAt: '2026-12-07T15:00:00.000Z',
    ...overrides,
  };
}

test('strong match yields high confidence band with explainable reasons', () => {
  const lost = makeItem({
    id: 'lost_hp',
    type: 'lost',
    imageVisualTags: ['silver', 'charcoal', 'headphones'],
  });
  const found = makeItem({
    id: 'found_hp',
    reportCode: 'FND-1002',
    type: 'found',
    title: 'Wireless Headphones in Charcoal Case',
    description: 'Found silver over-ear headphones in a charcoal carrying case on 2nd floor table.',
    eventDateTime: '2026-12-07T16:30:00.000Z',
    lat: 17.4453,
    lng: 78.3492,
    imageVisualTags: ['silver', 'charcoal'],
  });

  const breakdown = calculateMatchScore(lost, found);
  assert.equal(breakdown.band, 'strong');
  assert.ok(breakdown.totalScore >= 70);
  assert.equal(breakdown.chronologyPlausible, true);
  assert.ok(breakdown.reasons.includes('Same category'));
  assert.equal(breakdown.isSimulatedVisual, true);

  const trace = generateAgentWorkflow(lost, found, breakdown);
  assert.equal(trace.length, 6);
  assert.equal(trace[1].isSimulated, true);
});

test('non-match across different categories, times, and locations yields low score', () => {
  const lostKeys = makeItem({
    id: 'lost_keys',
    category: 'keys',
    title: 'Brass Room Keys on Blue Lanyard',
    description: 'Three brass keys with a wooden room tag',
    eventDateTime: '2026-12-01T09:00:00.000Z',
    locationName: 'Science Block (Demo)',
    lat: 17.441,
    lng: 78.342,
  });
  const foundCalc = makeItem({
    id: 'found_calc',
    type: 'found',
    category: 'books',
    title: 'Scientific Calculator and Notebook',
    description: 'Black graphing calculator with college ruled spiral notebook',
    eventDateTime: '2026-12-08T17:00:00.000Z',
    locationName: 'Chandapur Village Bus Stand (Demo)',
    lat: 17.515,
    lng: 78.41,
  });

  const breakdown = calculateMatchScore(lostKeys, foundCalc);
  assert.equal(breakdown.band, 'low');
  assert.ok(breakdown.totalScore < 45);
});

test('sanitizePublicItem strips all private details, contact info, and coordinator notes', () => {
  const fullRecord = makeItem({});
  const pub = sanitizePublicItem(fullRecord) as unknown as Record<string, unknown>;

  assert.equal('privateDetails' in pub, false);
  assert.equal('contactInfo' in pub, false);
  assert.equal('coordinatorNotes' in pub, false);
  assert.equal(pub.hasPrivateVerification, true);
  assert.deepEqual(pub.verificationPrompts, fullRecord.verificationPrompts);
});

test('obfuscatePublicCoords shifts coordinates away from exact spot', () => {
  const exactLat = 17.445;
  const exactLng = 78.349;
  const { publicLat, publicLng } = obfuscatePublicCoords(exactLat, exactLng, 'item_1');
  const distKm = haversineDistanceKm(exactLat, exactLng, publicLat, publicLng);
  assert.ok(distKm > 0.04 && distKm < 0.25);
});

test('validateReportInput enforces required fields and rejects oversized/invalid image data', () => {
  const bad = validateReportInput({
    type: 'lost',
    title: 'ab',
    description: 'short',
  });
  assert.equal(bad.valid, false);
  assert.ok(bad.errors.category);
  assert.ok(bad.errors.title);
  assert.ok(bad.errors.description);
  assert.ok(bad.errors.locationName);

  const badImg = validateReportInput({
    type: 'found',
    category: 'keys',
    title: 'Silver keyring with two keys',
    description: 'Found near the campus canteen entrance table around noon.',
    eventDateTime: '2026-12-08T12:00:00.000Z',
    locationName: 'Central Canteen (Demo)',
    lat: 17.445,
    lng: 78.349,
    imageUrl: 'data:text/html;base64,PHNjcmlwdD4=',
  });
  assert.equal(badImg.valid, false);
  assert.ok(badImg.errors.imageUrl);
});
