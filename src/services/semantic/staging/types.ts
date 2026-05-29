export type SemanticStatus = 'local' | 'resolved' | 'enriched';

export interface SemanticCandidate {
  rawName: string;
  fingerprint: string;
  categoryId: string;
  source: 'manual_parse';
  createdAt: number;
}

export interface StagingResult {
  items: ParsedItemWithStatus[];
  semanticCandidates: SemanticCandidate[];
}

export interface ParsedItemWithStatus {
  name: string;
  qty: number;
  categoryId: string;
  price?: number;
  totalPrice?: number;
  rawPrices?: number[];
  financialConfidence?: string;
  financialIntegrity?: {
    corrected: boolean;
    reason: string;
    originalUnitPrice?: number;
    originalTotalPrice?: number;
    invariantApplied: boolean;
  };
  semantic?: {
    status: SemanticStatus;
    fingerprint: string;
    rawName: string;
    source: 'manual_parse';
  };
}

export interface HydrationJob {
  rawName: string;
  fingerprint: string;
  categoryId: string;
  eligibleAt: number;
}

export interface HydrationBatch {
  jobs: HydrationJob[];
  createdAt: number;
}

export interface HydrationSchedulerState {
  pendingBatches: number;
  activeJobs: number;
  totalScheduled: number;
  totalSkipped: number;
  totalRejected: number;
}
