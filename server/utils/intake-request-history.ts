import type { H3Event } from 'h3'
import { z } from 'zod'
import type { IntakeHistory, IntakeHistoryEvent } from '~~/shared/types/intake-correspondence'
import { listIntakeRequestEvents, type PreparedIntake } from './agreement-requests'
import { notFound } from './api-errors'

const timestamp = z.iso.datetime({ offset: true })
const sourceTimestamp = z.object({ submittedAt: timestamp })
const wrappedSourceTimestamp = z.object({ payload: sourceTimestamp })
const returnSnapshot = z.object({ revision: z.number().int().positive(), returnedAt: timestamp, reason: z.string() })
const returnEvent = (snapshot: z.output<typeof returnSnapshot>): IntakeHistoryEvent => ({
  kind: 'returned', id: String(snapshot.revision), revision: snapshot.revision, status: 'draft',
  occurredAt: snapshot.returnedAt, description: snapshot.reason
})
const revisionSnapshot = z.object({
  sourceExport: z.record(z.string(), z.json()),
  receivedAt: timestamp,
  previousReturn: returnSnapshot.nullable()
})
const lifecycleEvidence = z.object({
  egcs_fi_submissionhistory: z.record(z.string().regex(/^[1-9][0-9]{0,9}$/), revisionSnapshot).default({}),
  egcs_fi_return: returnSnapshot.nullish()
})

const readIntakeLifecycleEvidence = async ({ db, target }: PreparedIntake) => {
  const intake = await db.selectFrom('Funding_Case_Intake_Profile').selectAll()
    .where('id', '=', target.entityId).where('_deleted', '=', false).executeTakeFirstOrThrow()
  const evidence = lifecycleEvidence.parse(intake)
  const revisions = new Map(Object.entries(evidence.egcs_fi_submissionhistory)
    .map(([key, value]) => [Number(key), value] as const).sort(([left], [right]) => left - right))
  return { intake, revisions, currentReturn: evidence.egcs_fi_return }
}

const sourceDate = (source: unknown) => {
  const parsed = sourceTimestamp.safeParse(source).data?.submittedAt
    ?? wrappedSourceTimestamp.safeParse(source).data?.payload.submittedAt
  return parsed ? new Date(parsed).toISOString() : undefined
}

const listIntakeStatusTransitions = async ({ db, target, scope }: PreparedIntake) =>
  await db.selectFrom('Common_Workflow_Status_Transition as transition')
    .innerJoin('Common_Runtime as runtime', 'runtime.id', 'transition.egcs_cn_workflowrun')
    .innerJoin('Common_Status as previous', 'previous.id', 'transition.egcs_cn_previousstatus')
    .innerJoin('Common_Status as next', 'next.id', 'transition.egcs_cn_newstatus')
    .where('runtime.egcs_cn_kind', '=', 'workflow')
    .where('runtime.egcs_cn_entitytype', '=', target.entityType)
    .where('runtime.egcs_cn_entityid', '=', target.entityId)
    .where('previous.egcs_cn_agency', '=', scope.agencyId)
    .where('next.egcs_cn_agency', '=', scope.agencyId)
    .whereRef('previous.id', '!=', 'next.id')
    .select([
      'transition.id', 'transition.egcs_cn_createdat as occurredAt',
      'previous.id as previousId', 'previous.egcs_cn_name_en as previousNameEn', 'previous.egcs_cn_name_fr as previousNameFr',
      'next.id as nextId', 'next.egcs_cn_name_en as nextNameEn', 'next.egcs_cn_name_fr as nextNameFr'
    ])
    .orderBy('transition.id', 'desc')
    .execute()

export const listIntakeRequestHistory = async (prepared: PreparedIntake): Promise<IntakeHistory> => {
  const [{ intake, revisions, currentReturn }, requests, transitions] = await Promise.all([
    readIntakeLifecycleEvidence(prepared), listIntakeRequestEvents(prepared), listIntakeStatusTransitions(prepared)
  ])
  const events: IntakeHistoryEvent[] = requests.map(entry => ({
    kind: entry.egcs_fc_kind,
    threadId: String(entry.egcs_fc_thread),
    entryId: String(entry.id),
    occurredAt: new Date(entry.egcs_fc_loggedat).toISOString()
  }))
  for (const transition of transitions) {
    events.push({
      kind: 'status_changed', id: String(transition.id), occurredAt: new Date(transition.occurredAt).toISOString(),
      previousStatus: { id: String(transition.previousId), nameEn: transition.previousNameEn, nameFr: transition.previousNameFr },
      nextStatus: { id: String(transition.nextId), nameEn: transition.nextNameEn, nameFr: transition.nextNameFr }
    })
  }
  const sourceSubmissionId = intake.egcs_fi_externalsourceid
  if (sourceSubmissionId) {
    const originalRevision = revisions.keys().next().value ?? null
    const original = originalRevision === null ? undefined : revisions.get(originalRevision)
    events.push({
      kind: 'submission', sourceSubmissionId, revision: originalRevision, status: originalRevision === null ? 'draft' : 'submitted',
      occurredAt: sourceDate(intake.egcs_fi_sourceexport) ?? original?.receivedAt ?? null
    })
    for (const [revision, snapshot] of revisions) {
      if (revision === originalRevision) continue
      events.push({
        kind: 'resubmission', sourceSubmissionId, revision, status: 'submitted', occurredAt: snapshot.receivedAt
      })
      if (snapshot.previousReturn) {
        events.push(returnEvent(snapshot.previousReturn))
      }
    }
    if (currentReturn) events.push(returnEvent(currentReturn))
  }
  events.sort((left, right) => (right.occurredAt ?? '').localeCompare(left.occurredAt ?? ''))
  return { currentStatusId: String(intake.egcs_fi_status), events }
}

export const readIntakeHistoryRevision = async (event: H3Event, prepared: PreparedIntake, revision: string) => {
  const { revisions } = await readIntakeLifecycleEvidence(prepared)
  const snapshot = /^[1-9][0-9]{0,9}$/.test(revision) ? revisions.get(Number(revision)) : undefined
  if (!snapshot) return await notFound(event, 'FUNDING_CASE_INTAKE_REVISION_NOT_FOUND', 'apiErrors.admin_common.not_found')
  return { revision: Number(revision), sourceExport: snapshot.sourceExport }
}
