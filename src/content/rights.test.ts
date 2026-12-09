import { describe, expect, it } from 'vitest';
import type { ContentItem, RightsRecord } from '@/types/content';
import { attributionFor, isPubliclyVisible } from './rights';

function item(rights: Partial<RightsRecord> = {}): ContentItem {
  return {
    id: 'demo-1',
    type: 'book',
    title: 'Demo Book',
    creator: 'Jane Author',
    description: '',
    sourceUrl: null,
    originalFileUrl: null,
    mediaUrl: null,
    thumbnailUrl: null,
    isPlaceholder: true,
    dateAdded: '2026-12-09',
    rights: {
      contentId: 'demo-1',
      basis: 'public-domain',
      licenceName: 'Public Domain',
      licenceUrl: null,
      commercialUsePermitted: true,
      redistributionPermitted: true,
      hostingPermitted: true,
      streamingPermitted: true,
      attributionRequired: false,
      attributionText: null,
      territoryRestrictions: [],
      permissionEvidence: null,
      approvalStatus: 'approved',
      reviewedBy: null,
      reviewedAt: null,
      ...rights,
    },
  };
}

describe('isPubliclyVisible', () => {
  it('shows approved, hostable items', () => {
    expect(isPubliclyVisible(item(), 'IN')).toBe(true);
  });

  it('hides anything not approved', () => {
    for (const approvalStatus of ['draft', 'pending-review', 'rejected', 'withdrawn'] as const) {
      expect(isPubliclyVisible(item({ approvalStatus }), 'IN')).toBe(false);
    }
  });

  it('hides items we may neither host nor stream', () => {
    expect(isPubliclyVisible(item({ hostingPermitted: false, streamingPermitted: false }), 'IN')).toBe(false);
    expect(
      isPubliclyVisible(item({ basis: 'external-embed', hostingPermitted: false, streamingPermitted: false }), 'IN'),
    ).toBe(true);
  });

  it('respects territory restrictions and fails closed when territory is unknown', () => {
    const restricted = item({ territoryRestrictions: ['DE'] });
    expect(isPubliclyVisible(restricted, 'de')).toBe(false);
    expect(isPubliclyVisible(restricted, 'IN')).toBe(true);
    expect(isPubliclyVisible(restricted, null)).toBe(false);
  });
});

describe('attributionFor', () => {
  it('returns null when attribution is not required', () => {
    expect(attributionFor(item())).toBeNull();
  });

  it('uses explicit text or builds a default line', () => {
    expect(attributionFor(item({ attributionRequired: true, attributionText: 'Photo by X, CC BY 4.0' }))).toBe(
      'Photo by X, CC BY 4.0',
    );
    expect(attributionFor(item({ attributionRequired: true, licenceName: 'CC BY 4.0' }))).toBe(
      'Demo Book by Jane Author (CC BY 4.0)',
    );
  });
});
