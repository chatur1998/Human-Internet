import type { ContentItem, RightsRecord } from '@/types/content';

/**
 * Whether an item may be shown in the public catalogue for a viewer in
 * `territory` (ISO 3166-1 alpha-2, or null when unknown).
 *
 * Rules:
 *  - The rights record must be approved.
 *  - We must be allowed to either host or embed it.
 *  - If the viewer's territory is restricted, it is hidden. When the territory
 *    is unknown and the item has any restriction, we hide it (fail closed).
 */
export function isPubliclyVisible(item: ContentItem, territory: string | null): boolean {
  const { rights } = item;
  if (rights.approvalStatus !== 'approved') return false;
  if (!canBeServed(rights)) return false;
  if (rights.territoryRestrictions.length > 0) {
    if (territory === null) return false;
    if (rights.territoryRestrictions.includes(territory.toUpperCase())) return false;
  }
  return true;
}

function canBeServed(rights: RightsRecord): boolean {
  if (rights.basis === 'external-embed') return true;
  return rights.hostingPermitted || rights.streamingPermitted;
}

/** Attribution line to display next to the item, or null if none is needed. */
export function attributionFor(item: ContentItem): string | null {
  const { rights } = item;
  if (!rights.attributionRequired) return null;
  return rights.attributionText ?? `${item.title} by ${item.creator} (${rights.licenceName})`;
}
