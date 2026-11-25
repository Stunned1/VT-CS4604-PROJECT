import { describe, expect, it } from 'vitest';
import { normalizeResults, pickCommonName, tidyCommonName, toAnimalGroup } from './gbif';

describe('toAnimalGroup', () => {
  it('maps standard classes', () => {
    expect(toAnimalGroup('Aves')).toBe('Bird');
    expect(toAnimalGroup('Mammalia')).toBe('Mammal');
    expect(toAnimalGroup('Amphibia')).toBe('Amphibian');
    expect(toAnimalGroup('Actinopterygii')).toBe('Fish');
  });
  it('handles GBIF backbone quirks (turtles listed with class Testudines)', () => {
    expect(toAnimalGroup('Testudines')).toBe('Reptile');
    expect(toAnimalGroup(undefined, 'Squamata')).toBe('Reptile');
  });
  it('falls back to Other', () => {
    expect(toAnimalGroup('Insecta')).toBe('Other');
    expect(toAnimalGroup(undefined, undefined)).toBe('Other');
  });
});

describe('common names', () => {
  it('title-cases all-lowercase names only', () => {
    expect(tidyCommonName('red-tailed hawk')).toBe('Red-tailed Hawk');
    expect(tidyCommonName('Eastern Box Turtle')).toBe('Eastern Box Turtle');
  });
  it('prefers the most common English spelling', () => {
    expect(
      pickCommonName([
        { vernacularName: 'Macou', language: 'fra' },
        { vernacularName: 'Red-tailed Hawk', language: 'eng' },
        { vernacularName: 'red-tailed hawk', language: 'eng' },
        { vernacularName: 'Redtail', language: 'eng' },
      ]),
    ).toBe('Red-tailed Hawk');
    expect(pickCommonName([])).toBeNull();
  });
});

describe('normalizeResults', () => {
  it('drops hybrids without a canonical name, duplicates and bad keys', () => {
    const out = normalizeResults([
      { key: 10853972, class: 'Aves', vernacularNames: [{ vernacularName: 'Gadwall x Mallard', language: 'eng' }] },
      { key: 2480542, canonicalName: 'Buteo jamaicensis', rank: 'SPECIES', class: 'Aves', order: 'Accipitriformes' },
      { key: 999, nubKey: 2480542, canonicalName: 'Buteo jamaicensis', rank: 'SPECIES', class: 'Aves' },
      { key: -1, canonicalName: 'Badus keyus', rank: 'SPECIES' },
      { key: 5, canonicalName: 'Buteo', rank: 'GENUS' },
    ]);
    expect(out).toHaveLength(1);
    expect(out[0]).toMatchObject({ gbifKey: 2480542, scientificName: 'Buteo jamaicensis', animalGroup: 'Bird' });
  });
  it('trims values to the Species column sizes', () => {
    const [s] = normalizeResults([{ key: 1, canonicalName: 'X'.repeat(200), rank: 'SPECIES' }]);
    expect(s.scientificName).toHaveLength(120);
  });
});
