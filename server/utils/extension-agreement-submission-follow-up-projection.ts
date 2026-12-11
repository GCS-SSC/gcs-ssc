import type { GcsExtensionPortalFinancialFollowUpEventV1 } from '@gcs-ssc/extensions/server'
import type { Selectable, Transaction } from 'kysely'
import { z } from 'zod'
import type { AgreementSubmissionTable } from '~~/shared/types/agreement-submission-database'
import type { Database } from '~~/shared/types/database'

type ProjectionTarget = Pick<Selectable<AgreementSubmissionTable>,
  'id' | 'egcs_fc_target' | 'egcs_fc_result' | 'egcs_fc_sourcerevision'
>

const reviewerDisplayName = z.string().trim().min(1).max(200)
  .refine(name => !/@|^\d+$/.test(name))

export const projectAgreementSubmissionFollowUps = async (
  trx: Transaction<Database>, submission: ProjectionTarget
): Promise<GcsExtensionPortalFinancialFollowUpEventV1[]> => {
  if (!submission.egcs_fc_result) return []

  const history = await trx.selectFrom('Funding_Case_Agreement_Submission_Event as entry')
    .leftJoin('Common_User as reviewer', join => join
      .onRef('reviewer.id', '=', 'entry.egcs_fc_actor').on('reviewer._deleted', '=', false))
    .select(['entry.id', 'egcs_fc_kind', 'egcs_fc_description', 'egcs_fc_createdat',
      'reviewer.egcs_cn_name as reviewerName'])
    .where('egcs_fc_submission', '=', submission.id)
    .where('egcs_fc_sourcerevision', '=', submission.egcs_fc_sourcerevision)
    .where('egcs_fc_kind', 'in', ['received', 'returned', 'return_withdrawn'])
    .where('entry._deleted', '=', false)
    .orderBy('entry.id')
    .execute()
  const received = history.find(event => event.egcs_fc_kind === 'received')
  if (!received) return []

  const events: { date: Date; event: GcsExtensionPortalFinancialFollowUpEventV1 }[] = []
  let returnId: string | undefined
  let nativeRevision = 0
  let returnTime = received.egcs_fc_createdat.getTime()
  for (const entry of history) {
    returnTime = Math.max(returnTime, entry.egcs_fc_createdat.getTime())
    if (entry.egcs_fc_kind === 'returned') {
      if (entry.egcs_fc_description === null) throw new Error('Returned submission event has no description.')
      returnId = `return-${entry.id}`
      nativeRevision++
      const reviewerName = reviewerDisplayName.safeParse(entry.reviewerName).data
      events.push({ date: new Date(returnTime), event: {
        eventId: returnId, action: 'return-offered', returnId, nativeRevision, message: entry.egcs_fc_description,
        ...(reviewerName === undefined ? {} : { reviewerName })
      } })
    } else if (entry.egcs_fc_kind === 'return_withdrawn' && returnId) {
      nativeRevision++
      events.push({ date: new Date(returnTime), event: {
        eventId: `withdraw-${entry.id}`, action: 'return-withdrawn', returnId, nativeRevision
      } })
      returnId = undefined
    }
  }

  const target = submission.egcs_fc_target === 'claim' ? 'fundingcaseagreementclaim' : 'fundingcaseforecast'
  const questions = await trx.selectFrom('Funding_Case_Agreement_Request_Thread as thread')
    .innerJoin('Funding_Case_Agreement_Request_Entry as question', 'question.egcs_fc_thread', 'thread.id')
    .leftJoin('Common_User as reviewer', join => join
      .onRef('reviewer.id', '=', 'question.egcs_fc_loggedby').on('reviewer._deleted', '=', false))
    .select(['thread.id as threadId', 'thread.egcs_fc_status as status', 'question.id as requestId',
      'question.egcs_fc_body as message', 'question.egcs_fc_loggedat as loggedAt', 'reviewer.egcs_cn_name as reviewerName'])
    .select(eb => eb.exists(eb.selectFrom('Funding_Case_Agreement_Request_Entry as reply').select('reply.id')
      .whereRef('reply.egcs_fc_question', '=', 'question.id')
      .whereRef('reply.egcs_fc_thread', '=', 'thread.id')
      .where('reply.egcs_fc_kind', '=', 'reply').where('reply._deleted', '=', false)).as('answered'))
    .where('thread.egcs_fc_entitytype', '=', target)
    .where('thread.egcs_fc_entityid', '=', submission.egcs_fc_result)
    .where('thread.egcs_fc_internal', '=', false).where('thread._deleted', '=', false)
    .where('question.egcs_fc_kind', '=', 'question').where('question._deleted', '=', false)
    .where('question.egcs_fc_loggedat', '>=', received.egcs_fc_createdat)
    .orderBy('question.egcs_fc_loggedat').orderBy('question.id')
    .execute()

  const closures: GcsExtensionPortalFinancialFollowUpEventV1[] = []
  for (const question of questions) {
    const { threadId, requestId } = question
    const reviewerName = reviewerDisplayName.safeParse(question.reviewerName).data
    events.push({ date: question.loggedAt, event: {
      eventId: `question-${requestId}`, action: 'information-requested', threadId, requestId, message: question.message,
      ...(reviewerName === undefined ? {} : { reviewerName })
    } })
    if (question.status === 'resolved' || question.answered) {
      closures.push({ eventId: `close-${requestId}`, action: 'information-closed', threadId, requestId })
    }
  }
  return [...events.sort((left, right) => left.date.getTime() - right.date.getTime()).map(entry => entry.event), ...closures]
}
