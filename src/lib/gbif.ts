// GBIF Species API integration (https://techdocs.gbif.org/en/openapi/v1/species).
// We search the GBIF Backbone Taxonomy and turn each hit into the fields our
// Species table stores. GBIF aggregates thousands of publishers, so results
// are cleaned before they reach the form (see normalizeResults).

import type { AnimalGroup } from './types';

const GBIF_SEARCH = 'https://api.gbif.org/v1/species/search';
/** GBIF Backbone Taxonomy dataset: one accepted record per species. */
const BACKBONE_DATASET = 'd7dddbf4-2cf0-4f39-9b2a-bb099caae36c';
/** Phylum Chordata in the backbone: keeps "hawk" from matching hawkmoths. */
const CHORDATA_KEY = 44;

export interface GbifSpecies {
  gbifKey: number;
  scientificName: string;
  commonName: string | null;
  animalGroup: AnimalGroup;
  taxonPath: string;
}

/** Raw subset of a GBIF search result that we rely on. */
export interface GbifRawResult {
  key?: number;
  nubKey?: number;
  canonicalName?: string;
  scientificName?: string;
  rank?: string;
  taxonomicStatus?: string;
  class?: string;
  order?: string;
  family?: string;
  vernacularNames?: { vernacularName?: string; language?: string }[];
}

const REPTILE_TAXA = new Set(['Reptilia', 'Squamata', 'Testudines', 'Crocodylia', 'Sphenodontia']);
const FISH_CLASSES = new Set([
  'Actinopterygii', 'Chondrichthyes', 'Elasmobranchii', 'Holocephali',
  'Sarcopterygii', 'Myxini', 'Petromyzonti', 'Cephalaspidomorphi',
]);

/**
 * Map GBIF's taxonomy onto our AnimalGroup check constraint. GBIF's backbone
 * is inconsistent here (turtles come back with class "Testudines", some fish
 * have no class at all), so we look at class first and then order.
 */
export function toAnimalGroup(cls?: string | null, order?: string | null): AnimalGroup {
  if (cls === 'Aves') return 'Bird';
  if (cls === 'Mammalia') return 'Mammal';
  if (cls === 'Amphibia') return 'Amphibian';
  if (cls && REPTILE_TAXA.has(cls)) return 'Reptile';
  if (cls && FISH_CLASSES.has(cls)) return 'Fish';
  if (order && REPTILE_TAXA.has(order)) return 'Reptile';
  if (order && ['Anura', 'Caudata', 'Gymnophiona'].includes(order)) return 'Amphibian';
  return 'Other';
}

/** "red-tailed hawk" -> "Red-tailed Hawk"; names that already have capitals are kept. */
export function tidyCommonName(name: string): string {
  const trimmed = name.trim().replace(/\s+/g, ' ');
  if (trimmed !== trimmed.toLowerCase()) return trimmed;
  return trimmed.split(' ').map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join(' ');
}

/** Choose an English common name, preferring the most frequently listed spelling. */
export function pickCommonName(names: GbifRawResult['vernacularNames']): string | null {
  const english = (names ?? [])
    .filter((n) => n.vernacularName && (n.language === 'eng' || n.language === 'en'))
    .map((n) => tidyCommonName(n.vernacularName!));
  if (english.length === 0) return null;
  const counts = new Map<string, number>();
  for (const n of english) counts.set(n, (counts.get(n) ?? 0) + 1);
  return [...counts.entries()].sort((a, b) => b[1] - a[1])[0][0];
}

/**
 * Clean raw GBIF hits: drop records without a canonical name (hybrids such as
 * "Gadwall x Mallard"), drop non-species and duplicates, and trim values to
 * the column sizes of the Species table.
 */
export function normalizeResults(raw: GbifRawResult[]): GbifSpecies[] {
  const seen = new Set<string>();
  const out: GbifSpecies[] = [];
  for (const r of raw) {
    const name = r.canonicalName?.trim();
    const key = r.nubKey ?? r.key;
    if (!name || !key || key <= 0) continue;
    if (r.rank && r.rank !== 'SPECIES') continue;
    if (seen.has(name.toLowerCase())) continue;
    seen.add(name.toLowerCase());
    const common = pickCommonName(r.vernacularNames);
    out.push({
      gbifKey: key,
      scientificName: name.slice(0, 120),
      commonName: common ? common.slice(0, 100) : null,
      animalGroup: toAnimalGroup(r.class, r.order),
      taxonPath: [r.class, r.order, r.family].filter(Boolean).join(' › '),
    });
  }
  return out;
}

export async function searchGbifSpecies(query: string, signal?: AbortSignal): Promise<GbifSpecies[]> {
  const q = query.trim();
  if (q.length < 3) return [];
  const params = new URLSearchParams({
    q,
    rank: 'SPECIES',
    status: 'ACCEPTED',
    datasetKey: BACKBONE_DATASET,
    highertaxonKey: String(CHORDATA_KEY),
    limit: '12',
  });
  const res = await fetch(`${GBIF_SEARCH}?${params}`, { signal });
  if (!res.ok) throw new Error(`GBIF returned ${res.status}`);
  const body = (await res.json()) as { results?: GbifRawResult[] };
  return normalizeResults(body.results ?? []);
}
