import { classifyExtensionAuditInputs } from './audit-request'
import { withAuditExecution } from '@gcs-ssc-portal-portail/audit/kysely'
import { lockSystemExtension } from './system-extension-enablement'
import { getRouterParam, type H3Event } from 'h3'
import { getMethod, getQuery, isError } from 'h3'
import {
  isGcsExtensionUserError,
  type GcsExtensionAgreementAccess,
  type GcsExtensionWriteAuthorization,
  type GcsPortalAdminAgencySnapshotV1,
  type GcsPortalAgencyContextOptionsV1,
  type GcsPortalAgencyContextPageRequestV1,
  type GcsPortalAgencyContextPageV1
} from '@gcs-ssc/extensions/server'
import {
  canAccessExtensionEntity,
  getExtensionConfigurationForEntity,
  getExtensionAgencyConfiguration,
  getExtensionStreamConfiguration,
  isExtensionEnabledForAgency,
  lockExtensionLifecycleScope,
  resolveExtensionEntityContext,
  resolveExtensionServerHandler,
  resolveExtensionStreamContext,
  resolveExtensionUserErrorDetails,
  resolveExtensionUserErrorMessage
} from '~~/server/utils/extensions'
import { throwApiError } from '~~/server/utils/api-errors'
import {
  authorizeFreshAssignedItem,
  authorizeWithFreshAuthContext,
  requireFreshAuthContext,
  type AuthContext
} from '~~/server/utils/authorize'
import type { Database } from '~~/shared/types/database'
import type { AuthorizationSubject } from '~~/shared/utils/abilities'
import { isAuthorizationSubject } from '~~/shared/utils/abilities'
import type { Kysely, Transaction } from 'kysely'
import { isPositivePostgresBigintText } from '~~/shared/utils/database-id'
import {
  authorizeAgreementResource,
  canAccessAgreement,
  listVisibleAgreementOptions,
  resolveAgreementScopeContext
} from '~~/server/utils/agreement'
import { createAgreementClaimAggregate } from '~~/server/utils/agreement-claim'
import {
  createExternalFundingCaseIntake,
  receiveFundingCaseIntake,
  projectFundingOpportunityForPortal
} from '~~/server/utils/funding-case-exchange'
import { createAgreementForecastAggregate } from '~~/server/utils/agreement-forecast-import'
import { throwIfAgreementFinancialBudgetError } from '~~/server/utils/agreement-financial-budget-errors'
import { resolveAssignmentCommonUserId } from '~~/server/utils/entity-assignment'
import { lockTransferPaymentStreams } from '~~/server/utils/transfer-payment-stream-lock'
import { assertBusinessStatusMutationAllowed } from '~~/server/utils/business-status-runtime'
import { assertAgreementCloseoutWriteAllowed } from '~~/server/utils/agreement-write-transaction'
import { createExtensionAgreementFinancials } from './extension-agreement-financials'
import { projectPortalAgencyContextV1 } from './portal-agency-context'
import { listApplicantRecipientContributionAgencies } from '~~/server/utils/applicant-recipient-auth'

class ExtensionDispatchError extends Error {
  readonly data: { code: string }

  constructor(readonly statusCode: number, readonly code: string, readonly key: string) {
    super(code)
    this.data = { code }
  }
}

const throwExtensionDispatchError = (
  statusCode: number,
  code: string,
  key: string
): never => {
  throw new ExtensionDispatchError(statusCode, code, key)
}

const resolveExtensionAuthorizationSubject = (subject: string): AuthorizationSubject => {
  if (isAuthorizationSubject(subject)) return subject
  return throwExtensionDispatchError(500, 'EXTENSION_RBAC_SUBJECT_INVALID', 'common.unknown_error')
}

const resolveExtensionRouteIdentifiers = (event: H3Event) => {
  const extensionKey = getRouterParam(event, 'extensionKey')
  const route = getRouterParam(event, 'route')

  if (!extensionKey || !route) {
    throwExtensionDispatchError(400, 'MISSING_IDS', 'apiErrors.request.missing_ids')
  }

  const resolvedExtensionKey = extensionKey as string
  const resolvedRoute = route as string

  return {
    extensionKey: resolvedExtensionKey,
    route: resolvedRoute,
    routePath: Array.isArray(route) ? `/${route.join('/')}` : `/${resolvedRoute}`
  }
}

const assertExtensionStreamEnabled = async (
  event: H3Event,
  extensionKey: string,
  streamId: string | undefined
): Promise<void> => {
  if (!streamId) {
    return
  }

  const streamContext = await resolveExtensionStreamContext(event.context.$db, streamId)
  if (!streamContext) {
    throwExtensionDispatchError(404, 'TRANSFER_PAYMENT_STREAM_NOT_FOUND', 'apiErrors.transfer_payment.stream_not_found')
  }

  const resolvedStreamContext = streamContext as NonNullable<typeof streamContext>
  const isAgencyEnabled = await isExtensionEnabledForAgency(event.context.$db, extensionKey, resolvedStreamContext.agencyId)
  if (!isAgencyEnabled) {
    throwExtensionDispatchError(403, 'EXTENSION_AGENCY_DISABLED', 'apiErrors.extensions.agency_disabled')
  }
}

const assertExtensionAgencyEnabled = async (
  event: H3Event,
  extensionKey: string,
  agencyId: string | undefined
): Promise<void> => {
  if (!agencyId) {
    return
  }

  if (!isPositivePostgresBigintText(agencyId)) {
    throwExtensionDispatchError(404, 'AGENCY_NOT_FOUND', 'apiErrors.agency.not_found')
  }

  const agency = await event.context.$db
    .selectFrom('Agency_Profile')
    .select('id')
    .where('id', '=', agencyId)
    .where('_deleted', '=', false)
    .executeTakeFirst()
  if (!agency) {
    throwExtensionDispatchError(404, 'AGENCY_NOT_FOUND', 'apiErrors.agency.not_found')
  }

  const isAgencyEnabled = await isExtensionEnabledForAgency(event.context.$db, extensionKey, agencyId)
  if (!isAgencyEnabled) {
    throwExtensionDispatchError(403, 'EXTENSION_AGENCY_DISABLED', 'apiErrors.extensions.agency_disabled')
  }
}

const prepareExtensionRbacContext = async (
  event: H3Event,
  authContext: AuthContext,
  extensionKey: string,
  resolvedHandler: NonNullable<Awaited<ReturnType<typeof resolveExtensionServerHandler>>>
): Promise<void> => {
  const rbac = resolvedHandler.routeDefinition.rbac
  if (!rbac) {
    return
  }
  const subject = resolveExtensionAuthorizationSubject(rbac.subject)

  if ('global' in rbac) return

  if ('stream' in rbac) {
    const streamId = resolvedHandler.params[rbac.stream.param]
    if (!streamId) {
      throwExtensionDispatchError(400, 'EXTENSION_RBAC_STREAM_PARAM_MISSING', 'apiErrors.request.missing_id')
    }
    const resolvedStreamId = String(streamId)

    const streamContext = await resolveExtensionStreamContext(event.context.$db, resolvedStreamId)
    if (!streamContext) {
      throwExtensionDispatchError(404, 'TRANSFER_PAYMENT_STREAM_NOT_FOUND', 'apiErrors.transfer_payment.stream_not_found')
    }
    const resolvedStreamContext = streamContext as NonNullable<typeof streamContext>
    const streamConfiguration = await getExtensionStreamConfiguration(event.context.$db, extensionKey, resolvedStreamId)
    if (!streamConfiguration.enabled) {
      throwExtensionDispatchError(403, 'EXTENSION_STREAM_DISABLED', 'apiErrors.extensions.stream_disabled')
    }

    const canAccess = authContext.userAbilities.authorize(
      subject,
      rbac.action,
      resolvedStreamContext.scope
    )
    if (!canAccess) {
      throwExtensionDispatchError(403, 'EXTENSION_RBAC_FORBIDDEN', 'apiErrors.auth.forbidden')
    }

    event.context.gcsExtension = {
      extensionKey,
      config: streamConfiguration.config,
      agencyConfig: (await getExtensionAgencyConfiguration(event.context.$db, extensionKey, resolvedStreamContext.agencyId)).config,
      stream: {
        streamId: resolvedStreamId,
        agencyId: resolvedStreamContext.agencyId,
        scope: resolvedStreamContext.scope,
        rbac: {
          subject: rbac.subject,
          action: rbac.action
        }
      }
    }
    return
  }

  if ('agency' in rbac) {
    const agencyId = resolvedHandler.params[rbac.agency.param]
    if (!agencyId) {
      throwExtensionDispatchError(400, 'EXTENSION_RBAC_AGENCY_PARAM_MISSING', 'apiErrors.request.missing_id')
    }
    const resolvedAgencyId = String(agencyId)

    const isAgencyEnabled = await isExtensionEnabledForAgency(event.context.$db, extensionKey, resolvedAgencyId)
    if (!isAgencyEnabled) {
      throwExtensionDispatchError(403, 'EXTENSION_AGENCY_DISABLED', 'apiErrors.extensions.agency_disabled')
    }

    const scope = { type: 'agency' as const, agencyId: resolvedAgencyId }
    if (!authContext.userAbilities.authorize(subject, rbac.action, scope)) {
      throwExtensionDispatchError(403, 'EXTENSION_RBAC_FORBIDDEN', 'apiErrors.auth.forbidden')
    }

    event.context.gcsExtension = {
      extensionKey,
      config: {},
      agencyConfig: (await getExtensionAgencyConfiguration(event.context.$db, extensionKey, resolvedAgencyId)).config,
      agency: {
        agencyId: resolvedAgencyId,
        scope,
        rbac: {
          subject: rbac.subject,
          action: rbac.action
        }
      }
    }
    return
  }

  const entityId = resolvedHandler.params[rbac.entity.param]
  if (!entityId) {
    throwExtensionDispatchError(400, 'EXTENSION_RBAC_ENTITY_PARAM_MISSING', 'apiErrors.request.missing_id')
  }
  const resolvedEntityId = entityId as string

  const requestedAgencyId = rbac.entity.target === 'proponent'
    ? resolvedHandler.params.agencyId ?? getQuery(event).agencyId
    : undefined
  let entityContext = await resolveExtensionEntityContext(event.context.$db, rbac.entity.target, resolvedEntityId,
    typeof requestedAgencyId === 'string' ? requestedAgencyId : undefined)
  if (!entityContext && rbac.entity.target === 'proponent' && requestedAgencyId === undefined
    && rbac.action === 'read') {
    const agencies = await listApplicantRecipientContributionAgencies(authContext, 'read', event.context.$db)
    for (const agency of agencies) {
      const candidate = await resolveExtensionEntityContext(event.context.$db, 'proponent', resolvedEntityId, agency.id)
      if (!candidate) continue
      const config = await getExtensionConfigurationForEntity(event.context.$db, extensionKey, candidate)
      if (!config || !await canAccessExtensionEntity(authContext, rbac, candidate, event.context.$db)) continue
      entityContext = candidate
      break
    }
  }
  if (entityContext === null) {
    throwExtensionDispatchError(404, 'EXTENSION_RBAC_ENTITY_NOT_FOUND', 'apiErrors.request.not_found')
  }
  const resolvedEntityContext = entityContext as NonNullable<typeof entityContext>

  const config = await getExtensionConfigurationForEntity(event.context.$db, extensionKey, resolvedEntityContext)
  if (!config) {
    throwExtensionDispatchError(403, 'EXTENSION_ENTITY_DISABLED', 'apiErrors.extensions.entity_disabled')
  }

  const canAccess = await canAccessExtensionEntity(authContext, rbac, resolvedEntityContext, event.context.$db)
  if (!canAccess) {
    throwExtensionDispatchError(403, 'EXTENSION_RBAC_FORBIDDEN', 'apiErrors.auth.forbidden')
  }

  event.context.gcsExtension = {
    extensionKey,
    config,
    agencyConfig: (await getExtensionAgencyConfiguration(event.context.$db, extensionKey, resolvedEntityContext.agencyId)).config,
    entity: {
      ...resolvedEntityContext,
      rbac: {
        subject: rbac.subject,
        action: rbac.action
      }
    }
  }
}

const createExtensionWriteAuthorization = async (
  event: H3Event,
  extensionKey: string,
  resolvedHandler: NonNullable<Awaited<ReturnType<typeof resolveExtensionServerHandler>>>
): Promise<GcsExtensionWriteAuthorization | undefined> => {
  const rbac = resolvedHandler.routeDefinition.rbac
  if (!rbac || 'global' in rbac) {
    return undefined
  }
  const subject = resolveExtensionAuthorizationSubject(rbac.subject)

  let lockedDb: Kysely<Database> | undefined
  let lockedAuthContext: AuthContext | undefined
  const routeScope = {
    agencyId: 'agency' in rbac ? resolvedHandler.params[rbac.agency.param] : undefined,
    streamId: 'stream' in rbac ? resolvedHandler.params[rbac.stream.param] : undefined
  }

  const writeAuthorization: GcsExtensionWriteAuthorization = {
    lockAuthState: async (rawDb: unknown): Promise<void> => {
      const db = rawDb as Kysely<Database>
      lockedAuthContext = await requireFreshAuthContext(event, db)
      lockedDb = db
    },
    authorizeCurrentEntity: async (rawDb: unknown): Promise<void> => {
      const db = rawDb as Kysely<Database>
      if (lockedDb !== db || !lockedAuthContext) {
        throw new Error('Extension write authorization requires auth-state locking on the same transaction first.')
      }

      if ('agency' in rbac) {
        const agencyId = resolvedHandler.params[rbac.agency.param]
        if (!agencyId) {
          throwExtensionDispatchError(400, 'EXTENSION_RBAC_AGENCY_PARAM_MISSING', 'apiErrors.request.missing_id')
        }
        const resolvedAgencyId = String(agencyId)
        await lockExtensionLifecycleScope(db as Transaction<Database>, extensionKey, resolvedAgencyId)
        const agency = await db
          .selectFrom('Agency_Profile')
          .select('id')
          .where('id', '=', resolvedAgencyId)
          .where('_deleted', '=', false)
          .forUpdate()
          .executeTakeFirst()
        if (!agency) {
          throwExtensionDispatchError(404, 'EXTENSION_RBAC_ENTITY_NOT_FOUND', 'apiErrors.request.not_found')
        }
        const enabled = await isExtensionEnabledForAgency(db, extensionKey, resolvedAgencyId)
        if (!enabled) {
          throwExtensionDispatchError(403, 'EXTENSION_AGENCY_DISABLED', 'apiErrors.extensions.agency_disabled')
        }
        await authorizeWithFreshAuthContext(
          event,
          lockedAuthContext,
          subject,
          rbac.action,
          { type: 'agency', agencyId: resolvedAgencyId }
        )
        return
      }

      if ('stream' in rbac) {
        const streamId = resolvedHandler.params[rbac.stream.param]
        if (!streamId) {
          throwExtensionDispatchError(400, 'EXTENSION_RBAC_STREAM_PARAM_MISSING', 'apiErrors.request.missing_id')
        }
        const resolvedStreamId = String(streamId)
        const streamContext = await resolveExtensionStreamContext(db, resolvedStreamId)
        if (!streamContext) {
          throwExtensionDispatchError(404, 'TRANSFER_PAYMENT_STREAM_NOT_FOUND', 'apiErrors.transfer_payment.stream_not_found')
        }
        const currentStreamContext = streamContext as NonNullable<typeof streamContext>
        await lockExtensionLifecycleScope(
          db as Transaction<Database>,
          extensionKey,
          currentStreamContext.agencyId,
          resolvedStreamId
        )
        const agencyEnabled = await isExtensionEnabledForAgency(db, extensionKey, currentStreamContext.agencyId)
        if (!agencyEnabled) {
          throwExtensionDispatchError(403, 'EXTENSION_AGENCY_DISABLED', 'apiErrors.extensions.agency_disabled')
        }
        const streamConfiguration = await getExtensionStreamConfiguration(db, extensionKey, resolvedStreamId)
        if (!streamConfiguration.enabled) {
          throwExtensionDispatchError(403, 'EXTENSION_STREAM_DISABLED', 'apiErrors.extensions.stream_disabled')
        }
        await authorizeWithFreshAuthContext(event, lockedAuthContext, subject, rbac.action, async ({ context }) => {
          const canAccess = context.userAbilities.authorize(
            subject,
            rbac.action,
            currentStreamContext.scope
          )
          if (canAccess) return { bypass: true }
          return { scope: currentStreamContext.scope }
        })
        return
      }

      const entityId = resolvedHandler.params[rbac.entity.param]
      if (!entityId) {
        throwExtensionDispatchError(400, 'EXTENSION_RBAC_ENTITY_PARAM_MISSING', 'apiErrors.request.missing_id')
      }
      await authorizeWithFreshAuthContext(event, lockedAuthContext, subject, rbac.action, async ({ context }) => {
        const entityContext = await resolveExtensionEntityContext(
          db,
          rbac.entity.target,
          String(entityId),
          rbac.entity.target === 'proponent'
            ? typeof (resolvedHandler.params.agencyId ?? getQuery(event).agencyId) === 'string'
              ? String(resolvedHandler.params.agencyId ?? getQuery(event).agencyId)
              : undefined
            : undefined
        )
        if (!entityContext) {
          throwExtensionDispatchError(404, 'EXTENSION_RBAC_ENTITY_NOT_FOUND', 'apiErrors.request.not_found')
        }
        const currentEntityContext = entityContext as NonNullable<typeof entityContext>
        await lockExtensionLifecycleScope(
          db as Transaction<Database>,
          extensionKey,
          currentEntityContext.agencyId,
          currentEntityContext.streamId
        )
        const config = await getExtensionConfigurationForEntity(db, extensionKey, currentEntityContext)
        if (!config) {
          throwExtensionDispatchError(403, 'EXTENSION_ENTITY_DISABLED', 'apiErrors.extensions.entity_disabled')
        }

        const canAccess = await canAccessExtensionEntity(context, rbac, currentEntityContext, db)
        if (canAccess) return { bypass: true }
        return { denied: true }
      })
    },
    lockAndAuthorizeAgreement: async (rawDb, input): Promise<boolean> => {
      const db = rawDb as Kysely<Database>
      if (lockedDb !== db || !lockedAuthContext) {
        throw new Error('Extension agreement authorization requires auth-state locking on the same transaction first.')
      }
      const agreement = await db
        .selectFrom('Funding_Case_Agreement_Profile')
        .select('id')
        .where('id', '=', input.agreementId)
        .where('_deleted', '=', false)
        .forUpdate('Funding_Case_Agreement_Profile')
        .executeTakeFirst()
      if (!agreement) return false
      const agreementContext = await resolveAgreementScopeContext(input.agreementId, db)
      if (!agreementContext || agreementContext.streamId !== input.streamId) return false
      await authorizeWithFreshAuthContext(event, lockedAuthContext, 'agreement', input.action, async ({ context }) => {
        const canAccess = await canAccessAgreement(context, input.action, agreementContext.scope, db)
        if (canAccess) return { bypass: true }
        return { denied: true }
      })
      return true
    },
    createAgreementForecast: async (rawDb, input) => {
      const db = rawDb as Transaction<Database>
      if (lockedDb !== db || !lockedAuthContext) {
        throw new Error('Extension Forecast creation requires auth-state locking on the same transaction first.')
      }
      await writeAuthorization.authorizeCurrentEntity(db)
      if (resolvedHandler.params.streamId && resolvedHandler.params.streamId !== input.streamId) {
        return { status: 'agreement_unavailable' }
      }
      const lockedStreams = await lockTransferPaymentStreams(db, [input.streamId])
      if (!lockedStreams.has(input.streamId)) return { status: 'agreement_unavailable' }
      const agreement = await db.selectFrom('Funding_Case_Agreement_Profile')
        .select(['id', 'egcs_fc_status'])
        .where('id', '=', input.agreementId)
        .where('_deleted', '=', false)
        .forUpdate('Funding_Case_Agreement_Profile')
        .executeTakeFirst()
      if (!agreement) return { status: 'agreement_unavailable' }
      const agreementContext = await resolveAgreementScopeContext(input.agreementId, db)
      if (!agreementContext || agreementContext.streamId !== input.streamId) {
        return { status: 'agreement_unavailable' }
      }
      if ('agency' in rbac && agreementContext.agencyId !== resolvedHandler.params[rbac.agency.param]) {
        return { status: 'agreement_unavailable' }
      }
      if ('entity' in rbac && rbac.entity.target === 'agreement'
        && input.agreementId !== resolvedHandler.params[rbac.entity.param]) {
        return { status: 'agreement_unavailable' }
      }
      await assertAgreementCloseoutWriteAllowed(event, db, input.agreementId, agreement.egcs_fc_status)
      await assertBusinessStatusMutationAllowed(event, db, 'fundingcaseagreement', input.agreementId)
      await authorizeFreshAssignedItem(event, db, lockedAuthContext,
        'fundingcaseagreement', input.agreementId, 'create')
      const creatorId = await resolveAssignmentCommonUserId(db, lockedAuthContext.userId)
      if (!creatorId) {
        throw new Error('Extension Forecast creation requires an active Common User for the authenticated actor.')
      }
      return await createAgreementForecastAggregate(db, input, agreementContext.agencyId, creatorId, undefined, event)
    },
    createAgreementClaim: async (rawDb, input) => {
      const db = rawDb as Transaction<Database>
      if (lockedDb !== db || !lockedAuthContext) {
        throw new Error('Extension Claim creation requires auth-state locking on the same transaction first.')
      }
      await writeAuthorization.authorizeCurrentEntity(db)
      if (resolvedHandler.params.streamId && resolvedHandler.params.streamId !== input.streamId) {
        return { status: 'agreement_unavailable' }
      }

      const lockedStreams = await lockTransferPaymentStreams(db, [input.streamId])
      if (!lockedStreams.has(input.streamId)) return { status: 'agreement_unavailable' }
      const agreement = await db.selectFrom('Funding_Case_Agreement_Profile')
        .select(['id', 'egcs_fc_status'])
        .where('id', '=', input.agreementId)
        .where('_deleted', '=', false)
        .forUpdate('Funding_Case_Agreement_Profile')
        .executeTakeFirst()
      if (!agreement) return { status: 'agreement_unavailable' }

      const agreementContext = await resolveAgreementScopeContext(input.agreementId, db)
      if (!agreementContext || agreementContext.streamId !== input.streamId) {
        return { status: 'agreement_unavailable' }
      }
      if ('agency' in rbac && agreementContext.agencyId !== resolvedHandler.params[rbac.agency.param]) {
        return { status: 'agreement_unavailable' }
      }
      if ('entity' in rbac && rbac.entity.target === 'agreement'
        && input.agreementId !== resolvedHandler.params[rbac.entity.param]) {
        return { status: 'agreement_unavailable' }
      }
      await assertAgreementCloseoutWriteAllowed(
        event,
        db,
        input.agreementId,
        agreement.egcs_fc_status
      )
      await assertBusinessStatusMutationAllowed(
        event,
        db,
        'fundingcaseagreement',
        input.agreementId
      )
      await authorizeFreshAssignedItem(
        event,
        db,
        lockedAuthContext,
        'fundingcaseagreement',
        input.agreementId,
        'create'
      )
      const creatorId = await resolveAssignmentCommonUserId(db, lockedAuthContext.userId)
      if (!creatorId) {
        throw new Error('Extension Claim creation requires an active Common User for the authenticated actor.')
      }
      const result = await createAgreementClaimAggregate(
        db,
        input,
        agreementContext.agencyId,
        creatorId,
        undefined,
        event
      )
      if (result.status !== 'created') return result
      return {
        status: result.status,
        claimId: result.claimId,
        lineItemIds: result.lineItemIds,
        draftStatusId: result.draftStatusId
      }
    },
    createFundingCaseIntake: async (rawDb, input) => {
      const db = rawDb as Transaction<Database>
      if (lockedDb !== db || !lockedAuthContext) {
        throw new Error('Extension Intake creation requires auth-state locking on the same transaction first.')
      }
      await writeAuthorization.authorizeCurrentEntity(db)
      if (!routeScope.agencyId && !routeScope.streamId) return { status: 'opportunity_unavailable' }
      return await createExternalFundingCaseIntake(db, lockedAuthContext, input, routeScope)
    },
    projectFundingOpportunity: async (rawDb, opportunityId) => {
      const db = rawDb as Transaction<Database>
      if (lockedDb !== db || !lockedAuthContext) {
        throw new Error('Extension Opportunity publication requires auth-state locking on the same transaction first.')
      }
      await writeAuthorization.authorizeCurrentEntity(db)
      const boundOpportunityId = 'entity' in rbac && rbac.entity.target === 'opportunity'
        ? resolvedHandler.params[rbac.entity.param]
        : undefined
      if (!routeScope.agencyId && !routeScope.streamId && !boundOpportunityId) return null
      if (boundOpportunityId && boundOpportunityId !== opportunityId) return null
      return await projectFundingOpportunityForPortal(db, lockedAuthContext, opportunityId, routeScope,
        { includeInactive: true })
    }
  }
  if (routeScope.agencyId && resolvedHandler.extension.requiredHostCapabilities.includes('agreement-submission-receipt')) {
    const { createExtensionAgreementSubmissionReceipt } = await import('./extension-agreement-submission-receipt')
    const agencyId = routeScope.agencyId
    writeAuthorization.portalAgreementSubmissionsV1 = createExtensionAgreementSubmissionReceipt(extensionKey, async rawDb => {
      if (!lockedAuthContext || !lockedDb?.isTransaction || lockedDb !== rawDb) {
        throw new Error('Extension submission receipt requires auth-state locking on the same transaction first.')
      }
      const auth = lockedAuthContext
      const trx = lockedDb as Transaction<Database>
      await writeAuthorization.authorizeCurrentEntity(trx)
      return { trx, agencyId, staff: { event, auth } }
    })
  }
  if (resolvedHandler.extension.requiredHostCapabilities?.includes('funding-case-intake-receipt')) {
    writeAuthorization.receiveFundingCaseIntake = async (rawDb, input) => {
      const db = rawDb as Transaction<Database>
      if (!db?.isTransaction || lockedDb !== db || !lockedAuthContext) {
        throw new Error('Extension Intake receipt requires auth-state locking on the same transaction first.')
      }
      await writeAuthorization.authorizeCurrentEntity(db)
      if (!routeScope.agencyId && !routeScope.streamId) return { status: 'opportunity_unavailable' }
      return await receiveFundingCaseIntake(db, { kind: 'actor', auth: lockedAuthContext }, input, routeScope)
    }
  }
  writeAuthorization.authorizeCurrentScope = writeAuthorization.authorizeCurrentEntity
  if ('agency' in rbac && subject === 'agency' && rbac.action === 'delete'
    && resolvedHandler.extension.requiredHostCapabilities.includes('portal-agency-context-v1')) {
    async function project(rawDb: unknown, agencyId: string, page?: undefined, options?: GcsPortalAgencyContextOptionsV1): Promise<GcsPortalAdminAgencySnapshotV1>
    async function project(rawDb: unknown, agencyId: string, page: GcsPortalAgencyContextPageRequestV1, options?: GcsPortalAgencyContextOptionsV1): Promise<GcsPortalAgencyContextPageV1>
    // eslint-disable-next-line prefer-arrow/prefer-arrow-functions
    async function project(rawDb: unknown, agencyId: string, page?: GcsPortalAgencyContextPageRequestV1, options?: GcsPortalAgencyContextOptionsV1) {
      const db = rawDb as Transaction<Database>
      if (!db?.isTransaction || lockedDb !== db || !lockedAuthContext) {
        throw new Error('Portal agency projection requires auth-state locking on the same transaction first.')
      }
      if (routeScope.agencyId !== agencyId) {
        throwExtensionDispatchError(403, 'EXTENSION_RBAC_FORBIDDEN', 'apiErrors.auth.forbidden')
      }
      await writeAuthorization.authorizeCurrentEntity(db)
      return page === undefined
        ? await projectPortalAgencyContextV1(db, lockedAuthContext, agencyId, undefined, options)
        : await projectPortalAgencyContextV1(db, lockedAuthContext, agencyId, page, options)
    }
    writeAuthorization.projectPortalAgencyContextV1 = project
    writeAuthorization.validatePortalStatusVisibilityIds = async (rawDb, statusIds) => {
      if (!lockedDb?.isTransaction || lockedDb !== rawDb || !lockedAuthContext) {
        throw new Error('Portal status validation requires auth-state locking on the same transaction first.')
      }
      const agencyId = routeScope.agencyId
      if (!agencyId) return false
      await writeAuthorization.authorizeCurrentEntity(lockedDb)
      const ids = [...new Set(statusIds)]
      if (ids.some(id => !isPositivePostgresBigintText(id))) return false
      if (ids.length === 0) return true
      const statuses = await lockedDb.selectFrom('Common_Status').select('id')
        .where('egcs_cn_agency', '=', agencyId).where('_deleted', '=', false)
        .where('id', 'in', ids).orderBy('id').forShare().execute()
      return statuses.length === ids.length
    }
  }
  return writeAuthorization
}

const createExtensionAgreementAccess = (authContext: AuthContext): GcsExtensionAgreementAccess => ({
  listVisibleOptions: async (rawDb, input) => await listVisibleAgreementOptions(
    authContext,
    input.action,
    input.streamId,
    rawDb as Kysely<Database>
  )
})

const handleExtensionDispatchError = async (
  event: H3Event,
  error: unknown
) => {
  await throwIfAgreementFinancialBudgetError(event, error)
  if (isGcsExtensionUserError(error)) {
    return await throwApiError(event, {
      statusCode: error.statusCode,
      code: error.code,
      message: resolveExtensionUserErrorMessage(event, error),
      details: resolveExtensionUserErrorDetails(event, error.details)
    })
  }

  throw error
}

const invokeExtensionHandler = async (
  event: H3Event,
  authContext: AuthContext,
  extensionKey: string,
  route: string,
  handler: NonNullable<Awaited<ReturnType<typeof resolveExtensionServerHandler>>>
) => {
  const originalParams = event.context.params ?? {}
  const originalAuthContext = event.context.$authContext
  event.context.params = {
    ...originalParams,
    extensionKey,
    route,
    ...handler.params
  }
  event.context.$authContext = authContext

  try {
    return await withAuditExecution((event.context.gcsExtension?.stream?.agencyId ?? event.context.gcsExtension?.agency?.agencyId)
      ? { type: 'agency', agencyId: (event.context.gcsExtension?.stream?.agencyId ?? event.context.gcsExtension?.agency?.agencyId)! }
      : { type: 'global' }, async () => await handler.handler(event))
  } catch (error: unknown) {
    return await handleExtensionDispatchError(event, error)
  } finally {
    event.context.params = originalParams
    event.context.$authContext = originalAuthContext
  }
}

const runExtensionServerRoute = async (
  event: H3Event,
  authContext: AuthContext
) => {
  const { extensionKey, route, routePath } = resolveExtensionRouteIdentifiers(event)
  const resolvedHandler = await resolveExtensionServerHandler(extensionKey, getMethod(event), routePath)
  if (!resolvedHandler) {
    throwExtensionDispatchError(404, 'EXTENSION_ROUTE_NOT_FOUND', 'apiErrors.request.not_found')
  }
  const handler = resolvedHandler as NonNullable<typeof resolvedHandler>
  classifyExtensionAuditInputs(event, handler.extension)

  if (handler.extension.configurationScope === 'system') {
    const db = event.context.$db
    return await db.transaction().execute(async trx => {
      const auth = await requireFreshAuthContext(event, trx)
      const scope = { type: 'global' } as const
      const { rbac } = handler.routeDefinition
      if (rbac) {
        await authorizeWithFreshAuthContext(event, auth, resolveExtensionAuthorizationSubject(rbac.subject), rbac.action, scope)
      }
      await lockSystemExtension(trx, extensionKey, 'shared')
      const enabled = await trx.selectFrom('extensions.system_enablement')
        .select('extension_key')
        .where('extension_key', '=', extensionKey)
        .where('enabled', '=', true)
        .executeTakeFirst()
      if (!enabled) throwExtensionDispatchError(403, 'EXTENSION_SYSTEM_DISABLED', 'apiErrors.extensions.system_disabled')

      const originalExtensionContext = event.context.gcsExtension
      event.context.$db = trx
      event.context.gcsExtension = { extensionKey, config: {}, agencyConfig: {}, ...(rbac ? { authorizedScope: scope } : {}) }
      try {
        return await invokeExtensionHandler(event, auth, extensionKey, route, handler)
      } finally {
        event.context.$db = db
        event.context.gcsExtension = originalExtensionContext
      }
    })
  }

  await assertExtensionStreamEnabled(event, extensionKey, handler.params.streamId)
  if (!handler.params.streamId) {
    await assertExtensionAgencyEnabled(event, extensionKey, handler.params.agencyId)
  }
  await prepareExtensionRbacContext(event, authContext, extensionKey, handler)
  const writeAuthorization = await createExtensionWriteAuthorization(event, extensionKey, handler)
  if (event.context.gcsExtension) {
    event.context.gcsExtension.agreementAccess = createExtensionAgreementAccess(authContext)
    const entity = event.context.gcsExtension.entity
    if (handler.extension.requiredHostCapabilities.includes('agreement-payment-capacity')
      && entity?.target === 'agreement') {
      const agreementId = String(entity.agreementId)
      event.context.gcsExtension.agreementFinancials = createExtensionAgreementFinancials(
        event.context.$db, agreementId, async readDb => {
          const current = await authorizeAgreementResource(event, 'read', agreementId, readDb, { freshAuth: true })
          if (!current) throwExtensionDispatchError(404, 'AGREEMENT_NOT_FOUND', 'apiErrors.agreement.not_found')
          const currentEntity = await resolveExtensionEntityContext(readDb, 'agreement', agreementId)
          if (!currentEntity || !await getExtensionConfigurationForEntity(readDb, extensionKey, currentEntity)) {
            throwExtensionDispatchError(403, 'EXTENSION_ENTITY_DISABLED', 'apiErrors.extensions.entity_disabled')
          }
        }
      )
    }
    if (writeAuthorization) {
      event.context.gcsExtension.writeAuthorization = writeAuthorization
    }
  }

  return await invokeExtensionHandler(event, authContext, extensionKey, route, handler)
}

export const dispatchExtensionServerRoute = async (event: H3Event, authContext: AuthContext) => {
  try {
    return await runExtensionServerRoute(event, authContext)
  } catch (error: unknown) {
    if (error instanceof ExtensionDispatchError) {
      return await throwApiError(event, { statusCode: error.statusCode, code: error.code, key: error.key })
    }
    const serviceCode = isError(error) && typeof error.data === 'object' && error.data !== null && 'code' in error.data
      ? error.data.code
      : undefined
    if (serviceCode === 'FUNDING_CASE_EXCHANGE_FORBIDDEN') {
      return await throwApiError(event, { statusCode: 403, code: 'FUNDING_CASE_EXCHANGE_FORBIDDEN', key: 'apiErrors.auth.forbidden' })
    }
    if (serviceCode === 'EXTENSION_NOT_FOUND') {
      return await throwApiError(event, { statusCode: 404, code: 'EXTENSION_NOT_FOUND', key: 'apiErrors.extensions.not_found' })
    }
    throw error
  }
}
