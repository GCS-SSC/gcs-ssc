import type { H3Event } from 'h3'
import type { Kysely, Transaction } from 'kysely'
import { authorize, authorizeWithFreshAuthContext, requireFreshAuthContext, type AuthContext } from '~~/server/auth/authorize'
import type { AuthorizationResolution } from '~~/server/auth/decisions'
import {
  canAccessExtensionEntity,
  getExtensionConfigurationForEntity,
  getRegisteredExtensions,
  resolveExtensionEntityContext,
  type ExtensionEntityContext
} from '~~/server/utils/extensions'
import type { Database } from '~~/shared/types/database'
import type {
  ExtensionCreateActionItem,
  ExtensionCreateActionsResponse,
  ExtensionPaymentAmountCalculatorItem,
  ExtensionPaymentAmountCalculatorsResponse
} from '~~/shared/types/schemas/extensions'
import type {
  GcsExtensionCreateOperation,
  GcsExtensionJsonConfig,
  GcsExtensionRbacRequirement
} from '~~/shared/utils/extensions'

const authorizeExtensionAgreementDiscovery = async (
  event: H3Event,
  agreementId: string | undefined,
  transaction?: Transaction<Database>
) => {
  if (!agreementId) return null
  const db = transaction ?? event.context.$db
  const source = transaction
    ? { kind: 'snapshot' as const, auth: await requireFreshAuthContext(event, transaction) }
    : { kind: 'request' as const }
  const entityContext = await resolveExtensionEntityContext(db, 'agreement', agreementId)
  if (!entityContext?.agreementId || !entityContext.streamId) return null

  const resolveAccess = async ({ context }: { context: AuthContext }): Promise<AuthorizationResolution> => {
    const canAccess = await canAccessExtensionEntity(context, { subject: 'agreement', action: 'read' }, entityContext, db)
    return canAccess ? { bypass: true } : { scope: entityContext.scope }
  }
  const auth = source.kind === 'snapshot'
    ? await authorizeWithFreshAuthContext(event, source.auth, 'agreement', 'read', resolveAccess)
    : await authorize(event, 'agreement', 'read', resolveAccess)
  return { auth, entityContext }
}

interface ExtensionAgreementOperationContext<Operation extends GcsExtensionCreateOperation> {
  operation: Operation
  agencyId: string
  streamId: string
  agreementId: string
  scope: ExtensionEntityContext['scope']
}

const buildExtensionAgreementOperationContext = <Operation extends GcsExtensionCreateOperation>(
  operation: Operation,
  entityContext: ExtensionEntityContext
): ExtensionAgreementOperationContext<Operation> => ({
  operation,
  agencyId: entityContext.agencyId,
  streamId: entityContext.streamId ?? '',
  agreementId: entityContext.agreementId ?? '',
  scope: entityContext.scope
})

const resolveComponentName = (definition: { componentName?: unknown }) => {
  if (!('componentName' in definition)) {
    return ''
  }

  return String(definition.componentName)
}

const canAccessExtensionOperation = async (
  authContext: AuthContext,
  db: Kysely<Database>,
  entityContext: ExtensionEntityContext,
  rbac: GcsExtensionRbacRequirement
) => await canAccessExtensionEntity(authContext, rbac, entityContext, db)

const listExtensionCreateActionItems = async (
  db: Kysely<Database>,
  authContext: AuthContext,
  operation: GcsExtensionCreateOperation,
  entityContext: ExtensionEntityContext
): Promise<ExtensionCreateActionItem[]> => {
  const extensions = await getRegisteredExtensions()
  const items: ExtensionCreateActionItem[] = []

  for (const extension of extensions) {
    const config = await getExtensionConfigurationForEntity(db, extension.key, entityContext)
    if (!config) continue

    const createActions = (extension.client.createActions ?? []).filter(action => action.operation === operation)
    for (const createAction of createActions) {
      const componentName = resolveComponentName(createAction)
      if (!componentName) continue

      const canAccessAction = createAction.rbac.subject === 'agreement'
        && authContext.userAbilities.authorize('agreement', createAction.rbac.action, entityContext.scope)
      if (!canAccessAction) continue

      items.push({
        extensionKey: extension.key,
        actionId: createAction.id,
        operation: createAction.operation,
        mode: createAction.mode,
        value: createAction.value ?? `extension:${extension.key}:${createAction.operation}:${createAction.id}`,
        label: createAction.label,
        icon: createAction.icon,
        componentName,
        config: config as GcsExtensionJsonConfig,
        context: buildExtensionAgreementOperationContext(operation, entityContext),
        rbac: createAction.rbac
      })
    }
  }

  return items
}

const listExtensionPaymentAmountCalculatorItems = async (
  db: Kysely<Database>,
  authContext: AuthContext,
  operation: 'agreement.payments.create',
  entityContext: ExtensionEntityContext
): Promise<ExtensionPaymentAmountCalculatorItem[]> => {
  const extensions = await getRegisteredExtensions()
  const items: ExtensionPaymentAmountCalculatorItem[] = []

  for (const extension of extensions) {
    const config = await getExtensionConfigurationForEntity(db, extension.key, entityContext)
    if (!config) continue

    const calculators = (extension.client.paymentAmountCalculators ?? [])
      .filter(calculator => calculator.operation === operation)

    for (const calculator of calculators) {
      const componentName = resolveComponentName(calculator)
      if (!componentName) continue

      const canAccessAction = await canAccessExtensionOperation(authContext, db, entityContext, calculator.rbac)
      if (!canAccessAction) continue

      items.push({
        extensionKey: extension.key,
        calculatorId: calculator.id,
        operation: calculator.operation,
        value: calculator.value ?? `extension:${extension.key}:${calculator.operation}:${calculator.id}`,
        label: calculator.label,
        componentName,
        config: config as GcsExtensionJsonConfig,
        context: buildExtensionAgreementOperationContext(operation, entityContext),
        rbac: calculator.rbac
      })
    }
  }

  return items
}

export const discoverExtensionCreateActions = async (
  event: H3Event,
  { operation, agreementId }: { operation: GcsExtensionCreateOperation; agreementId?: string }
): Promise<ExtensionCreateActionsResponse> => {
  const access = await authorizeExtensionAgreementDiscovery(event, agreementId)
  const items = access
    ? await listExtensionCreateActionItems(event.context.$db, access.auth, operation, access.entityContext)
    : []
  const conflict = items.filter(item => item.mode === 'replace').length > 1
  return {
    operation,
    items,
    conflict,
    ...(conflict ? { conflictCode: 'EXTENSION_CREATE_OPERATION_CONFLICT' } : {})
  }
}

export const discoverExtensionPaymentAmountCalculators = async (
  event: H3Event,
  { operation, agreementId }: { operation: ExtensionPaymentAmountCalculatorsResponse['operation']; agreementId?: string }
): Promise<ExtensionPaymentAmountCalculatorsResponse> => {
  if (!agreementId) return { operation, items: [], conflict: false }
  return await event.context.$db.transaction().setIsolationLevel('repeatable read').execute(async trx => {
    const access = await authorizeExtensionAgreementDiscovery(event, agreementId, trx)
    if (!access) return { operation, items: [], conflict: false }
    const items = await listExtensionPaymentAmountCalculatorItems(trx, access.auth, operation, access.entityContext)
    const conflict = items.length > 1
    return {
      operation,
      items,
      conflict,
      ...(conflict ? { conflictCode: 'EXTENSION_PAYMENT_AMOUNT_CALCULATOR_CONFLICT' } : {})
    }
  })
}
