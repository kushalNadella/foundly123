import type { AppSettings, GeocodeResult } from '../src/shared/types.ts';

/**
 * Curated India-wide rural, town, and metro fallback index so users can still
 * find regions, mandals, towns, and villages across India even if external
 * Nominatim geocoding is unreachable or rate-limited.
 */
const INDIA_LOCALITY_FALLBACK: Array<{
  name: string;
  areaDetail: string;
  lat: number;
  lng: number;
  type: string;
}> = [
  { name: 'Chandapur Village, Telangana', areaDetail: 'Sangareddy District, Telangana', lat: 17.4625, lng: 78.3345, type: 'village' },
  { name: 'Shankarpally Mandal, Telangana', areaDetail: 'Ranga Reddy District, Telangana', lat: 17.4561, lng: 78.1332, type: 'town' },
  { name: 'Adilabad Rural, Telangana', areaDetail: 'Adilabad District, Telangana', lat: 19.6641, lng: 78.5320, type: 'town' },
  { name: 'Araku Valley Village, Andhra Pradesh', areaDetail: 'Alluri Sitharama Raju District, Andhra Pradesh', lat: 18.3273, lng: 82.8775, type: 'village' },
  { name: 'Paderu Gram Panchayat, Andhra Pradesh', areaDetail: 'Alluri Sitharama Raju District, Andhra Pradesh', lat: 18.0833, lng: 82.6667, type: 'village' },
  { name: 'Tenali Town, Andhra Pradesh', areaDetail: 'Guntur District, Andhra Pradesh', lat: 16.2430, lng: 80.6400, type: 'town' },
  { name: 'Pollachi Taluk, Tamil Nadu', areaDetail: 'Coimbatore District, Tamil Nadu', lat: 10.6609, lng: 77.0048, type: 'town' },
  { name: 'Kumbakonam Town, Tamil Nadu', areaDetail: 'Thanjavur District, Tamil Nadu', lat: 10.9617, lng: 79.3881, type: 'town' },
  { name: 'Pudukkottai Village Area, Tamil Nadu', areaDetail: 'Pudukkottai District, Tamil Nadu', lat: 10.3797, lng: 78.8208, type: 'town' },
  { name: 'Wayanad Kalpetta, Kerala', areaDetail: 'Wayanad District, Kerala', lat: 11.6103, lng: 76.0828, type: 'town' },
  { name: 'Kumarakom Village, Kerala', areaDetail: 'Kottayam District, Kerala', lat: 9.6175, lng: 76.4301, type: 'village' },
  { name: 'Nilambur Town, Kerala', areaDetail: 'Malappuram District, Kerala', lat: 11.2794, lng: 76.2398, type: 'town' },
  { name: 'Malegaon Village, Maharashtra', areaDetail: 'Nashik District, Maharashtra', lat: 20.5579, lng: 74.5089, type: 'town' },
  { name: 'Ralegan Siddhi Village, Maharashtra', areaDetail: 'Ahilyanagar District, Maharashtra', lat: 18.9207, lng: 74.4609, type: 'village' },
  { name: 'Hampi Village, Karnataka', areaDetail: 'Vijayanagara District, Karnataka', lat: 15.3350, lng: 76.4600, type: 'village' },
  { name: 'Sringeri Town, Karnataka', areaDetail: 'Chikkamagaluru District, Karnataka', lat: 13.4150, lng: 75.2544, type: 'town' },
  { name: 'Shantiniketan Bolpur, West Bengal', areaDetail: 'Birbhum District, West Bengal', lat: 23.6795, lng: 87.6852, type: 'town' },
  { name: 'Sundarbans Gosaba Village, West Bengal', areaDetail: 'South 24 Parganas, West Bengal', lat: 22.1645, lng: 88.7985, type: 'village' },
  { name: 'Chaukori Village, Uttarakhand', areaDetail: 'Pithoragarh District, Uttarakhand', lat: 29.8396, lng: 80.0243, type: 'village' },
  { name: 'Mawlynnong Village, Meghalaya', areaDetail: 'East Khasi Hills, Meghalaya', lat: 25.2016, lng: 91.9163, type: 'village' },
  { name: 'Majuli River Island Village, Assam', areaDetail: 'Majuli District, Assam', lat: 26.9540, lng: 94.1656, type: 'village' },
  { name: 'Mandawa Village, Rajasthan', areaDetail: 'Jhunjhunu District, Rajasthan', lat: 28.0532, lng: 75.1462, type: 'village' },
  { name: 'Bodh Gaya Town, Bihar', areaDetail: 'Gaya District, Bihar', lat: 24.6961, lng: 84.9869, type: 'town' },
  { name: 'Hyderabad Central, Telangana', areaDetail: 'Hyderabad District, Telangana', lat: 17.3850, lng: 78.4867, type: 'city' },
  { name: 'Chennai Central, Tamil Nadu', areaDetail: 'Chennai District, Tamil Nadu', lat: 13.0827, lng: 80.2707, type: 'city' },
  { name: 'Kochi Ernakulam, Kerala', areaDetail: 'Ernakulam District, Kerala', lat: 9.9312, lng: 76.2673, type: 'city' },
  { name: 'Bengaluru Majestic, Karnataka', areaDetail: 'Bengaluru Urban, Karnataka', lat: 12.9716, lng: 77.5946, type: 'city' },
  { name: 'New Delhi Connaught Place', areaDetail: 'New Delhi, Delhi', lat: 28.6315, lng: 77.2167, type: 'city' },
  { name: 'Mumbai Dadar, Maharashtra', areaDetail: 'Mumbai District, Maharashtra', lat: 19.0178, lng: 72.8478, type: 'city' },
  { name: 'Kolkata Howrah, West Bengal', areaDetail: 'Howrah District, West Bengal', lat: 22.5958, lng: 88.2636, type: 'city' },
];

const searchCache = new Map<string, { expiresAt: number; results: GeocodeResult[] }>();
let lastNominatimRequestAt = 0;

function getUserAgent(): string {
  const email = process.env.FOUNDLY_NOMINATIM_EMAIL?.trim();
  return email
    ? `FoundlyLostAndFound/1.0 (${email})`
    : 'FoundlyLostAndFound/1.0 (campus-community-app)';
}

export async function searchIndiaLocations(
  query: string,
  settings: AppSettings
): Promise<{ results: GeocodeResult[]; providerStatus: 'live_nominatim' | 'local_fallback' }> {
  const clean = query.trim();
  if (clean.length < 2) {
    return {
      results: settings.buildings.map((b) => ({
        id: b.id,
        displayName: b.name,
        shortName: b.name,
        areaDetail: b.areaLabel,
        lat: b.lat,
        lng: b.lng,
        type: 'campus_building',
        source: 'campus_directory',
      })),
      providerStatus: 'local_fallback',
    };
  }

  const lower = clean.toLowerCase();

  // Include matching local directory locations first if configured
  const campusMatches: GeocodeResult[] = settings.buildings
    .filter(
      (b) =>
        b.name.toLowerCase().includes(lower) ||
        b.areaLabel.toLowerCase().includes(lower)
    )
    .map((b) => ({
      id: b.id,
      displayName: b.name,
      shortName: b.name,
      areaDetail: b.areaLabel,
      lat: b.lat,
      lng: b.lng,
      type: 'campus_building',
      source: 'campus_directory',
    }));

  const cacheKey = lower;
  const cached = searchCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return {
      results: [...campusMatches, ...cached.results].slice(0, 12),
      providerStatus: 'live_nominatim',
    };
  }

  // Respect OpenStreetMap Nominatim 1 req/sec usage policy
  const now = Date.now();
  const waitMs = Math.max(0, 1050 - (now - lastNominatimRequestAt));
  if (waitMs > 0) {
    await new Promise((resolve) => setTimeout(resolve, waitMs));
  }
  lastNominatimRequestAt = Date.now();

  try {
    const url = new URL('https://nominatim.openstreetmap.org/search');
    url.searchParams.set('q', clean);
    url.searchParams.set('countrycodes', 'in');
    url.searchParams.set('format', 'jsonv2');
    url.searchParams.set('addressdetails', '1');
    url.searchParams.set('limit', '8');
    url.searchParams.set('accept-language', 'en');

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 4500);
    const resp = await fetch(url.toString(), {
      headers: {
        'User-Agent': getUserAgent(),
        Accept: 'application/json',
      },
      signal: controller.signal,
    });
    clearTimeout(timer);

    if (resp.ok) {
      const json = (await resp.json()) as Array<{
        place_id: number;
        display_name: string;
        name?: string;
        lat: string;
        lon: string;
        type?: string;
        address?: Record<string, string>;
      }>;

      const nominatimResults: GeocodeResult[] = json.map((item) => {
        const addr = item.address || {};
        const shortName =
          item.name ||
          addr.village ||
          addr.hamlet ||
          addr.suburb ||
          addr.town ||
          addr.city ||
          item.display_name.split(',')[0];
        const areaParts = [
          addr.county || addr.state_district || addr.city,
          addr.state,
          addr.postcode,
        ].filter(Boolean);
        return {
          id: `nom_${item.place_id}`,
          displayName: item.display_name,
          shortName: shortName || item.display_name,
          areaDetail: areaParts.join(', ') || 'India',
          lat: Number(item.lat),
          lng: Number(item.lon),
          type: item.type || 'place',
          source: 'nominatim',
        };
      });

      searchCache.set(cacheKey, {
        expiresAt: Date.now() + 1000 * 60 * 15,
        results: nominatimResults,
      });

      if (nominatimResults.length > 0 || campusMatches.length > 0) {
        return {
          results: [...campusMatches, ...nominatimResults].slice(0, 12),
          providerStatus: 'live_nominatim',
        };
      }
    }
  } catch {
    // Graceful fallback below when offline or Nominatim unreachable
  }

  const localFallback: GeocodeResult[] = INDIA_LOCALITY_FALLBACK.filter(
    (entry) =>
      entry.name.toLowerCase().includes(lower) ||
      entry.areaDetail.toLowerCase().includes(lower)
  ).map((entry, idx) => ({
    id: `in_fallback_${idx}`,
    displayName: `${entry.name} (${entry.areaDetail})`,
    shortName: entry.name,
    areaDetail: entry.areaDetail,
    lat: entry.lat,
    lng: entry.lng,
    type: entry.type,
    source: 'india_village_index',
  }));

  return {
    results: [...campusMatches, ...localFallback].slice(0, 12),
    providerStatus: 'local_fallback',
  };
}

export async function reverseGeocodeIndia(
  lat: number,
  lng: number
): Promise<GeocodeResult> {
  const now = Date.now();
  if (now - lastNominatimRequestAt < 1050) {
    await new Promise((resolve) => setTimeout(resolve, 1050));
  }
  lastNominatimRequestAt = Date.now();

  try {
    const url = new URL('https://nominatim.openstreetmap.org/reverse');
    url.searchParams.set('lat', String(lat));
    url.searchParams.set('lon', String(lng));
    url.searchParams.set('format', 'jsonv2');
    url.searchParams.set('addressdetails', '1');
    url.searchParams.set('zoom', '16');

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 4000);
    const resp = await fetch(url.toString(), {
      headers: {
        'User-Agent': getUserAgent(),
        Accept: 'application/json',
      },
      signal: controller.signal,
    });
    clearTimeout(timer);

    if (resp.ok) {
      const data = (await resp.json()) as {
        display_name?: string;
        name?: string;
        address?: Record<string, string>;
      };
      const addr = data.address || {};
      const shortName =
        data.name ||
        addr.village ||
        addr.hamlet ||
        addr.suburb ||
        addr.town ||
        addr.city ||
        addr.road ||
        `Pinned Area (${lat.toFixed(3)}, ${lng.toFixed(3)})`;
      const areaDetail =
        [addr.state_district || addr.county, addr.state].filter(Boolean).join(', ') ||
        'India';
      return {
        id: `rev_${lat.toFixed(4)}_${lng.toFixed(4)}`,
        displayName: data.display_name || shortName,
        shortName,
        areaDetail,
        lat,
        lng,
        type: 'pin',
        source: 'nominatim',
      };
    }
  } catch {
    // Offline fallback
  }

  return {
    id: `rev_${lat.toFixed(4)}_${lng.toFixed(4)}`,
    displayName: `Selected Map Area (${lat.toFixed(4)}, ${lng.toFixed(4)})`,
    shortName: `Area near ${lat.toFixed(3)}°N, ${lng.toFixed(3)}°E`,
    areaDetail: 'Manual Map Pin',
    lat,
    lng,
    type: 'pin',
    source: 'india_village_index',
  };
}
