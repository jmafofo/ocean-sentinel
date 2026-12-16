/**
 * Species list, kept in step with uaeangler.com/species (161 UAE species, December 2026).
 * Entries marked `legacy` are older, mostly non-UAE fish kept only so catches
 * saved under them still show a name. They are not counted or listed.
 */
import all from './fishSpecies.json';

export const uaeSpecies = all.filter(s => !s.legacy);

const byId = new Map();
for (const s of all) {
  byId.set(s.id, s);
  for (const old of s.formerIds ?? []) byId.set(old, s);
}

export function findSpecies(id) {
  return byId.get(id) ?? null;
}
