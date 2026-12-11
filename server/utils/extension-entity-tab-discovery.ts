import type { H3Event } from 'h3'
import type { Kysely } from 'kysely'
import { z } from 'zod'
import { authorize, type AuthContext } from '~~/server/auth/authorize'
import { canAccessApplicantRecipient, listApplicantRecipientContributionAgencies } from '~~/server/utils/applicant-recipient-auth'
import { badRequest } from '~~/server/utils/api-errors'
import {
  canAccessExtensionEntity,
  getExtensionConfigurationForEntity,
  getRegisteredExtensions,
  resolveExtensionEntityContext,
  type ExtensionEntityContext
} from '~~/server/utils/extensions'
import type { Database } from '~~/shared/types/database'
import type { ExtensionEntityTabItem, ExtensionEntityTabsResponse } from '~~/shared/types/schemas/extensions'
import { getExtensionEntityAuthorizationSubject, type GcsExtensionJsonConfig } from '~~/shared/utils/extensions'

export const EntityTabQuerySchema = z.object({
  target: z.enum(['agreement', 'proponent', 'claim', 'monitor', 'opportunity', 'payment']),
  agreementId: z.string().optional(),
  applicantRecipientId: z.string().optional(),
  agencyId: z.string().optional(),
  claimId: z.string().optional(),
  monitorId: z.string().optional(),
  paymentId: z.string().optional(),
  opportunityId: z.string().optional()
})

const entityIdForQuery = (query: z.infer<typeof EntityTabQuerySchema>): string | null => {
  if (query.target === 'agreement') return query.agreementId ?? null
  if (query.target === 'proponent') return query.applicantRecipientId ?? null
  if (query.target === 'claim') return query.claimId ?? null
  if (query.target === 'payment') return query.paymentId ?? null
  if (query.target === 'opportunity') return query.opportunityId ?? null
  return query.monitorId ?? null
}

type EntityTabQuery = z.infer<typeof EntityTabQuerySchema>

const emptyEntityTabsResponse = (target: EntityTabQuery['target']): ExtensionEntityTabsResponse => ({
  target,
  items: []
})

const collectProponentTabs = async (
  db: Kysely<Database>,
  context: AuthContext,
  applicantRecipientId: string
): Promise<ExtensionEntityTabItem[]> => {
  const extensions = await getRegisteredExtensions()
  const items: ExtensionEntityTabItem[] = []
  for (const extension of extensions) {
    for (const tab of (extension.client.tabs ?? []).filter(item => item.target === 'proponent')) {
      if (!await canAccessApplicantRecipient(context, applicantRecipientId, tab.rbac.action, db)) continue
      const candidates = await listApplicantRecipientContributionAgencies(context, tab.rbac.action, db)
      const agencies = [] as NonNullable<Extract<ExtensionEntityTabItem['context'], { target: 'proponent' }>['agencies']>
      for (const agency of candidates) {
        if (tab.agencyReadRequired && !context.userAbilities.authorize('agency', 'read', {
          type: 'agency', agencyId: agency.id
        })) continue
        const row = await db.selectFrom('extensions.agency_enablement')
          .select('config')
          .where('extension_key', '=', extension.key)
          .where('agency_id', '=', agency.id)
          .where('enabled', '=', true)
          .where('_deleted', '=', false)
          .executeTakeFirst()
        if (!row) continue
        const config = row.config && typeof row.config === 'object' && !Array.isArray(row.config)
          ? row.config as GcsExtensionJsonConfig
          : {}
        if (tab.agencyConfigVisibility && !tab.agencyConfigVisibility.values.includes(
          String(config[tab.agencyConfigVisibility.key] ?? '')
        )) continue
        agencies.push({ agencyId: agency.id, nameEn: agency.nameEn, nameFr: agency.nameFr, config })
      }
      if (agencies.length === 0 || !('componentName' in tab) || !tab.componentName) continue
      items.push({
        extensionKey: extension.key,
        tabId: tab.id,
        value: tab.value ?? `extension:${extension.key}:proponent:${tab.id}`,
        label: tab.label,
        icon: tab.icon,
        componentName: String(tab.componentName),
        config: {},
        context: {
          target: 'proponent', applicantRecipientId, ownerType: 'applicantrecipient',
          ownerId: applicantRecipientId, agencies
        },
        rbac: tab.rbac
      })
    }
  }
  return items
}

const collectExtensionEntityTabItems = async (
  db: Kysely<Database>,
  authResult: AuthContext,
  target: EntityTabQuery['target'],
  entityContext: ExtensionEntityContext
): Promise<ExtensionEntityTabItem[]> => {
  const extensions = await getRegisteredExtensions()
  const items: ExtensionEntityTabItem[] = []

  for (const extension of extensions) {
    const config = await getExtensionConfigurationForEntity(db, extension.key, entityContext)
    if (!config) {
      continue
    }

    const tabs = extension.client.tabs.filter(tab => tab.target === target)
    for (const tab of tabs) {
      if (tab.agencyConfigVisibility) {
        const agencySetting = await db.selectFrom('extensions.agency_enablement')
          .select('config')
          .where('extension_key', '=', extension.key)
          .where('agency_id', '=', entityContext.agencyId)
          .where('enabled', '=', true)
          .where('_deleted', '=', false).executeTakeFirst()
        const agencyConfig = agencySetting?.config
        const value = agencyConfig && typeof agencyConfig === 'object' && !Array.isArray(agencyConfig)
          ? agencyConfig[tab.agencyConfigVisibility.key]
          : undefined
        if (typeof value !== 'string' || !tab.agencyConfigVisibility.values.includes(value)) continue
      }
      const componentName = 'componentName' in tab ? String(tab.componentName) : ''
      if (!componentName) {
        continue
      }

      const canAccessTab = await canAccessExtensionEntity(authResult, tab.rbac, entityContext, db)
      if (!canAccessTab) {
        continue
      }

      const detailComponentName = tab.target === 'agreement' ? tab.detailPage?.componentName : undefined
      const permissions = detailComponentName
        ? {
            canUpdate: authResult.userAbilities.authorize('agreement', 'update', entityContext.scope),
            canDelete: authResult.userAbilities.authorize('agreement', 'delete', entityContext.scope),
            canWork: await canAccessExtensionEntity(authResult, { subject: 'agreement', action: 'update' }, entityContext, db)
          }
        : undefined
      items.push({
        extensionKey: extension.key,
        tabId: tab.id,
        value: tab.value ?? `extension:${extension.key}:${tab.target}:${tab.id}`,
        label: tab.label,
        icon: tab.icon,
        componentName,
        ...(detailComponentName ? { detailComponentName, permissions } : {}),
        config,
        context: { ...entityContext, target: entityContext.target as 'agreement' | 'claim' | 'monitor' | 'opportunity' | 'payment' },
        rbac: tab.rbac
      })
    }
  }

  return items
}

export const discoverExtensionEntityTabs = async (event: H3Event, query: EntityTabQuery): Promise<ExtensionEntityTabsResponse> => {
  const entityId = entityIdForQuery(query)
  if (!entityId) return emptyEntityTabsResponse(query.target)
  const db = event.context.$db
  if (query.target === 'proponent') {
    if (query.agencyId !== undefined) return await badRequest(event, 'INVALID_EXTENSION_CONTEXT', 'apiErrors.request.invalid_id')
    const access = await authorize(event, 'applicant_recipient', 'read', async ({ context }) =>
      await canAccessApplicantRecipient(context, entityId, 'read', db)
        ? { bypass: true }
        : { denied: true })
    return { target: 'proponent', items: await collectProponentTabs(db, access, entityId) }
  }

  const entityContext = await resolveExtensionEntityContext(db, query.target, entityId, query.agencyId)
  if (!entityContext) return emptyEntityTabsResponse(query.target)
  const subject = getExtensionEntityAuthorizationSubject(entityContext.target)
  const auth = await authorize(event, subject, 'read', async ({ context }) => {
    const canAccess = await canAccessExtensionEntity(context, { subject, action: 'read' }, entityContext, db)
    return canAccess ? { bypass: true } : { scope: entityContext.scope }
  })
  const items = await collectExtensionEntityTabItems(db, auth, query.target, entityContext)
  if (query.target === 'agreement' && items.some(item => item.detailComponentName)) {
    const agreement = await db.selectFrom('Funding_Case_Agreement_Profile')
      .select(['egcs_fc_title_en', 'egcs_fc_title_fr', 'egcs_fc_agreementnumber'])
      .where('id', '=', entityId).where('_deleted', '=', false).executeTakeFirst()
    if (agreement) {
      for (const item of items) {
        if (!item.detailComponentName) continue
        item.agreementContext = {
          titleEn: agreement.egcs_fc_title_en,
          titleFr: agreement.egcs_fc_title_fr,
          agreementNumber: agreement.egcs_fc_agreementnumber
        }
      }
    }
  }

  const response: ExtensionEntityTabsResponse = {
    target: query.target,
    items
  }
  return response
}
