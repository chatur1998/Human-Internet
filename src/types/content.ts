/**
 * Content and rights types.
 *
 * Every content item carries a rights record. Only items whose rights record
 * is `approved` may appear in the public catalogue. These types mirror the
 * database schema planned for Milestone 6 (Supabase/PostgreSQL).
 */

export type ContentType = 'book' | 'track' | 'artwork' | 'video';

/** How we are allowed to use the item. Never assume "freely accessible" means reusable. */
export type RightsBasis =
  | 'public-domain'
  | 'creative-commons'
  | 'direct-licence'
  | 'creator-owned'
  | 'external-embed';

export type ApprovalStatus = 'draft' | 'pending-review' | 'approved' | 'rejected' | 'withdrawn';

export interface RightsRecord {
  contentId: string;
  basis: RightsBasis;
  licenceName: string;
  licenceUrl: string | null;
  commercialUsePermitted: boolean;
  redistributionPermitted: boolean;
  hostingPermitted: boolean;
  streamingPermitted: boolean;
  attributionRequired: boolean;
  attributionText: string | null;
  /**
   * ISO 3166-1 alpha-2 codes where the item may NOT be shown, e.g. a book that
   * is public domain in the US but not in the EU. Empty = no known restriction.
   */
  territoryRestrictions: readonly string[];
  /** Link or note pointing at the evidence (licence page snapshot, signed agreement…). */
  permissionEvidence: string | null;
  approvalStatus: ApprovalStatus;
  reviewedBy: string | null;
  reviewedAt: string | null;
}

export interface ContentItem {
  id: string;
  type: ContentType;
  title: string;
  creator: string;
  description: string;
  sourceUrl: string | null;
  originalFileUrl: string | null;
  /** URL we actually serve from (e.g. Cloudflare R2), if we host the file. */
  mediaUrl: string | null;
  thumbnailUrl: string | null;
  /** True for clearly labelled placeholder/demo items whose licences are not yet verified. */
  isPlaceholder: boolean;
  dateAdded: string;
  rights: RightsRecord;
}
