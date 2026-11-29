// Animals they adopted (they stay on the desktop for good). Visitors are not stored.
import type { Species } from '../pixel/animals';

export interface PetRecord {
  id: string;
  species: Species;
  name: string;
  /** The one it follows (character id). */
  ownerId: string | null;
  adoptedAt: number;
}

export const ANIMAL_LABEL: Record<Species, { en: string; eg: string; emoji: string }> = {
  dog: { en: 'dog', eg: 'الكلب', emoji: '🐶' },
  cat: { en: 'cat', eg: 'القطة', emoji: '🐱' },
  pigeon: { en: 'pigeon', eg: 'الحمامة', emoji: '🕊️' },
  penguin: { en: 'penguin', eg: 'البطريق', emoji: '🐧' },
  squirrel: { en: 'squirrel', eg: 'السنجاب', emoji: '🐿️' },
};

/** Who can be adopted (pigeons fly off, penguins and squirrels are wild). */
export const ADOPTABLE: Species[] = ['dog', 'cat'];
