import { createHash } from 'node:crypto'
import type { GcsExtensionPortalFinancialFollowUpCommandV1, GcsExtensionPortalFinancialFollowUpResultV1 } from '@gcs-ssc/extensions/server'
import type { Selectable, Transaction } from 'kysely'
import { z } from 'zod'
import type { AgreementSubmissionTable } from '~~/shared/types/agreement-submission-database'
import type { Database } from '~~/shared/types/database'
import { PositivePostgresBigintIdSchema } from '~~/shared/types/schemas/common'
import { submittingProponentDisplayName } from './agreement-submitting-proponent'
import { projectAgreementSubmissionFollowUps } from './extension-agreement-submission-follow-up-projection'

type Submission = Selectable<AgreementSubmissionTable>

const evidenceFields = {
  submissionId: z.string().min(1).max(128),
  revision: z.number().int().positive().max(2147483647),
  nativeId: PositivePostgresBigintIdSchema,
  nativeSubmissionId: PositivePostgresBigintIdSchema,
  commandId: z.string().regex(/^[a-zA-Z0-9][a-zA-Z0-9_-]{0,127}$/)
}
const evidenceSchema = z.discriminatedUnion('action', [
  z.object({ ...evidenceFields, action: z.literal('return-pickup'), returnId: z.string().regex(/^return-[0-9]+$/),
    nativeRevision: z.number().int().positive().max(2147483646) }),
  z.object({ ...evidenceFields, action: z.literal('information-reply'), threadId: PositivePostgresBigintIdSchema,
    requestId: PositivePostgresBigintIdSchema, nativeRevision: z.null(),
    message: z.string().trim().min(1).max(5000).refine(value => !value.includes('\u0000')) })
])

export const applyAgreementSubmissionFollowUp = async (
  trx: Transaction<Database>, submission: Submission, proponentId: string, command: GcsExtensionPortalFinancialFollowUpCommandV1
): Promise<GcsExtensionPortalFinancialFollowUpResultV1> => {
  const parsed = evidenceSchema.safeParse(command.evidence)
  if (!parsed.success || parsed.data.submissionId !== command.source.submissionId || parsed.data.revision !== command.source.revision) {
    return { status: 'blocked', reason: 'invalid-financial-follow-up' }
  }
  const evidence = parsed.data
  if (evidence.action === 'return-pickup') {
    const returns = await projectAgreementSubmissionFollowUps(trx, submission)
    const latest = returns.findLast(event => event.action === 'return-offered' || event.action === 'return-withdrawn')
    if (latest?.action !== 'return-offered' || latest.returnId !== evidence.returnId || latest.nativeRevision !== evidence.nativeRevision) {
      return { status: 'blocked', reason: 'return-changed' }
    }
    if (submission.egcs_fc_state === 'proponent_editing') return { status: 'applied', nativeRevision: latest.nativeRevision + 1 }
    if (submission.egcs_fc_state !== 'returned') return { status: 'blocked', reason: 'return-changed' }
    await trx.updateTable('Funding_Case_Agreement_Submission').set({
      egcs_fc_state: 'proponent_editing',
      egcs_fc_revision: submission.egcs_fc_revision + 1,
      egcs_fc_updatedat: new Date(),
      egcs_fc_updatedby: null
    }).where('id', '=', submission.id).executeTakeFirstOrThrow()
    await trx.insertInto('Funding_Case_Agreement_Submission_Event').values({
      egcs_fc_submission: submission.id,
      egcs_fc_kind: 'return_picked_up',
      egcs_fc_sourcerevision: submission.egcs_fc_sourcerevision,
      egcs_fc_formatversion: submission.egcs_fc_formatversion,
      egcs_fc_payload: null,
      egcs_fc_actor: null
    }).execute()
    return { status: 'applied', nativeRevision: latest.nativeRevision + 1 }
  }

  const target = submission.egcs_fc_target === 'claim' ? 'fundingcaseagreementclaim' : 'fundingcaseforecast'
  const thread = await trx.selectFrom('Funding_Case_Agreement_Request_Thread').select('egcs_fc_status')
    .where('id', '=', evidence.threadId).where('egcs_fc_entitytype', '=', target)
    .where('egcs_fc_entityid', '=', evidence.nativeId).where('egcs_fc_internal', '=', false)
    .where('_deleted', '=', false).forUpdate().executeTakeFirst()
  if (!thread) return { status: 'blocked', reason: 'request-unavailable' }
  const digest = createHash('sha256').update(JSON.stringify([command.source.connectionId, command.source.submissionId, evidence.commandId])).digest('hex')
  const requestKey = [digest.slice(0, 8), digest.slice(8, 12), digest.slice(12, 16), digest.slice(16, 20), digest.slice(20, 32)].join('-')
  const hash = createHash('sha256').update(JSON.stringify(evidence)).digest('hex')
  const replay = await trx.selectFrom('Funding_Case_Agreement_Request_Entry').select('egcs_fc_requesthash')
    .where('egcs_fc_thread', '=', evidence.threadId).where('egcs_fc_requestkey', '=', requestKey).executeTakeFirst()
  if (replay) return replay.egcs_fc_requesthash === hash
    ? { status: 'applied', nativeRevision: submission.egcs_fc_revision }
    : { status: 'blocked', reason: 'follow-up-command-conflict' }
  if (thread.egcs_fc_status !== 'open' || submission.egcs_fc_state === 'accepted') {
    return { status: 'blocked', reason: 'request-closed' }
  }
  const question = await trx.selectFrom('Funding_Case_Agreement_Request_Entry').select('egcs_fc_correspondenceat')
    .where('id', '=', evidence.requestId).where('egcs_fc_thread', '=', evidence.threadId)
    .where('egcs_fc_kind', '=', 'question').where('_deleted', '=', false).executeTakeFirst()
  const projected = (await projectAgreementSubmissionFollowUps(trx, submission)).findLast(event =>
    'requestId' in event && event.requestId === evidence.requestId && event.threadId === evidence.threadId)
  if (!question || projected?.action !== 'information-requested') return { status: 'blocked', reason: 'request-unavailable' }
  const runtime = await trx.selectFrom('Common_Runtime').select('egcs_cn_state')
    .where('egcs_cn_entityid', '=', evidence.nativeId).where('egcs_cn_entitytype', '=', target)
    .where('egcs_cn_kind', '=', 'workflow').orderBy('id', 'desc').executeTakeFirst()
  if (runtime?.egcs_cn_state === 'cancelled') return { status: 'blocked', reason: 'request-read-only' }

  const profile = await trx.selectFrom('Applicant_Recipient_Profile as profile')
    .select(submittingProponentDisplayName('profile', 'en').as('name'))
    .where('profile.id', '=', proponentId).executeTakeFirstOrThrow()
  await trx.insertInto('Funding_Case_Agreement_Request_Entry').values({
    egcs_fc_thread: evidence.threadId,
    egcs_fc_kind: 'reply',
    egcs_fc_question: evidence.requestId,
    egcs_fc_body: evidence.message,
    egcs_fc_correspondenceat: new Date(Math.max(Date.now(), question.egcs_fc_correspondenceat.getTime())),
    egcs_fc_loggedby: null,
    egcs_fc_contactname: Array.from(profile.name || 'Portal applicant').slice(0, 255).join(''),
    egcs_fc_contactemail: null,
    egcs_fc_requestkey: requestKey,
    egcs_fc_requesthash: hash
  }).execute()
  return { status: 'applied', nativeRevision: submission.egcs_fc_revision }
}
