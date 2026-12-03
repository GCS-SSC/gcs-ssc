import type { CorrespondenceOverview } from './correspondence'

export interface IntakeRequestsOverview extends CorrespondenceOverview {
  proponentId: string
  externalExchange: { enabled: false; reason: 'intake_admin_counterpart_unavailable' }
}

interface IntakeHistoryStatus {
  id: string
  nameEn: string
  nameFr: string
}

export type IntakeHistoryEvent =
  | { kind: 'submission'; sourceSubmissionId: string; revision: number | null; status: 'draft' | 'submitted'; occurredAt: string | null }
  | { kind: 'resubmission'; sourceSubmissionId: string; revision: number; status: 'submitted'; occurredAt: string }
  | { kind: 'returned'; id: string; revision: number; status: 'draft'; occurredAt: string; description: string }
  | { kind: 'status_changed'; id: string; occurredAt: string; previousStatus: IntakeHistoryStatus; nextStatus: IntakeHistoryStatus }
  | { kind: 'question' | 'reply' | 'note'; threadId: string; entryId: string; occurredAt: string }

export interface IntakeHistory {
  currentStatusId: string
  events: IntakeHistoryEvent[]
}
