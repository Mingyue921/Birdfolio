import { catalogSpeciesImage } from './BirdImageMap.generated';

// Reviewed field photographs eligible for species covers.
const COVER_IDS: Set<string> = new Set(['grey-heron', 'chinese-pond-heron', 'little-grebe', 'mandarin-duck', 'hoopoe', 'great-spotted-woodpecker', 'grey-capped-pygmy-woodpecker', 'hawfinch', 'kingfisher', 'swallow', 'mallard', 'spotted-dove', 'common-kestrel', 'large-billed-crow', 'great-tit', 'white-wagtail', 'common-blackbird', 'long-tailed-tit']);

export function guideCover(id: string): Resource | undefined {
  return COVER_IDS.has(id) ? catalogSpeciesImage(id) : undefined;
}
