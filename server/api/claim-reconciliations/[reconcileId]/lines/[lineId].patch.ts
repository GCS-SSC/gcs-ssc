import { defineEventHandler, getRouterParam } from 'h3'
import { resolveAgreementScopeContext } from '~~/server/utils/agreement'
import {
  patchAgreementClaimReconcileLineItem,
  resolveAgreementClaimReconcileRuntimeContext
} from '~~/server/utils/agreement-claim'
import { resolveClaimReconcileLineMatch } from '~~/server/utils/claim-reconciliation-authorization'
import { notFound } from '~~/server/utils/api-errors'
import { isDecimalDatabaseId } from '~~/server/utils/database-id'

export default defineEventHandler(async event => {
  const reconcileId = getRouterParam(event, 'reconcileId')
  const lineId = getRouterParam(event, 'lineId')
  if (!isDecimalDatabaseId(reconcileId) || !isDecimalDatabaseId(lineId)) return await notFound(event, 'CLAIM_RECONCILIATION_LINE_NOT_FOUND', 'apiErrors.admin_common.not_found')

  const runtime = await resolveAgreementClaimReconcileRuntimeContext(event.context.$db, reconcileId)
  const agreement = runtime
    ? await resolveAgreementScopeContext(runtime.agreementId, event.context.$db)
    : null
  if (!runtime || !agreement) return await notFound(event, 'CLAIM_RECONCILIATION_NOT_FOUND', 'apiErrors.admin_common.not_found')

  const line = await resolveClaimReconcileLineMatch(event.context.$db, reconcileId, lineId)
  if (!line) return await notFound(event, 'CLAIM_RECONCILIATION_LINE_NOT_FOUND', 'apiErrors.admin_common.not_found')

  return await patchAgreementClaimReconcileLineItem(
    event,
    event.context.$db,
    runtime.agreementId,
    agreement,
    lineId,
    reconcileId
  )
})
