/* eslint-disable jsdoc/require-jsdoc -- These predicates describe the exact accepted route syntax. */

import { dirname, relative, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createAuthorizationGuard } from '@gcs-ssc-portal-portail/eslint-plugin'

const root = fileURLToPath(new URL('../', import.meta.url))
const routePath = filename => relative(root, filename).split(sep).join('/')
const modulePath = (filename, specifier) => {
  if (!specifier.startsWith('~~/') && !specifier.startsWith('.')) {
    return specifier.startsWith('server/') || specifier.startsWith('shared/') ? undefined : specifier
  }
  const path = specifier.startsWith('~~/') ? specifier.slice(3) : routePath(resolve(dirname(filename), specifier))
  return path.replace(/\.(?:[cm]?[jt]s|[jt]sx)$/, '')
}

const guards = {
  'server/auth/authorize': ['authorize', 'authorizeWithFreshAuthContext', 'authorizeFresh', 'authorizeAssignedItem', 'authorizeAssignedTarget'],
  'server/utils/account-receivable': ['authorizeAccountReceivable', 'authorizeAccountReceivableAgreement'],
  'server/utils/account-receivable-credit-memo': ['authorizeAccountReceivableCreditMemo'],
  'server/utils/agency-auth': ['authorizeActiveAgencySubentity', 'authorizeActiveAgencyCostCategory', 'authorizeActiveAgencyLineItem'],
  'server/utils/agency-workflow-authorization': ['authorizeAgencyWorkflowSetup', 'authorizeAgencyWorkflowCatalog'],
  'server/utils/additional-reviewer-runtime': ['authorizeAdditionalReviewerLookup'],
  'server/utils/approval-template-scope': ['authorizeApprovalTemplateById', 'authorizeApprovalTemplateScope'],
  'server/utils/agreement': ['authorizeAgreementResource'],
  'server/utils/funding-case-access': ['requireFundingCaseAccess', 'requireFundingOpportunityAccess'],
  'server/utils/extension-lifecycle-runtime': ['authorizeExtensionLifecycleRead'],
  'server/utils/workflow-runtime-authorization': ['authorizeApprovalWorkflowRead', 'authorizeWorkflowOwnerCandidateLookup', 'authorizeWorkflowOwnerResume'],
  'server/utils/review-route-authorization': ['authorizeReviewRouteTarget'],
  'server/utils/recommendation-read-authorization': ['authorizeRecommendationRead'],
  'server/utils/review-group-claim-authorization': ['authorizeReviewGroupClaim'],
  'server/auth/group-claims': ['authorizeApprovalGroupClaim', 'authorizeFundingIntakeGroupClaim'],
  'server/utils/extension-entity-assignment': ['authorizeExtensionEntityAssignmentRead'],
  'server/utils/agreement-claim': ['prepareAgreementClaimRoute'],
  'server/utils/claim-reconciliation-authorization': ['authorizeClaimReconcileOwnerRead'],
  'server/utils/agreement-commitment': ['prepareAgreementCommitmentRoute'],
  'server/utils/agreement-forecast': ['prepareAgreementForecastRoute'],
  'server/utils/agreement-monitor': ['prepareAgreementMonitorRoute'],
  'server/utils/agreement-payment': ['prepareAgreementPaymentRoute'],
  'server/utils/agreement-request-files': ['authorizeAgreementRequestAttachment'],
  'server/utils/agreement-requests': ['authorizeAgreementRequests', 'authorizeIntakeRequests'],
  'server/utils/amendment-document-generation': ['authorizeAmendmentDocumentResource'],
  'server/utils/attachment-target': ['authorizeAttachmentTarget', 'authorizeFreshAttachmentTarget', 'executeFreshAuthorizedAttachmentWrite'],
  'server/utils/correction': ['authorizeCorrection', 'authorizeCorrectionAgreement'],
  'server/utils/entity-team': ['authorizeEntityTeamResource'],
  'server/utils/funding-source-configuration': ['requireFundingAgency'],
  'server/utils/groups': ['authorizeGroup', 'authorizeGroupLookup'],
  'server/utils/journal-voucher': ['authorizeJournalVoucher'],
  'server/utils/review-runtime-access': ['authorizeReviewRuntimeAction', 'authorizeWorkflowOwnerRead'],
  'server/utils/status-administration': ['authorizeStatusDefinition'],
  'server/utils/transfer-payment-outcome-routes': ['prepareTransferPaymentOutcomeIndicatorRoute', 'executeFreshAuthorizedTransferPaymentOutcomeIndicatorWrite'],
  'server/utils/transfer-payment-route-authorization': [
    'authorizeTransferPaymentCostCategoryLineItemResource', 'authorizeTransferPaymentStreamBudgetResource', 'authorizeTransferPaymentBudgetResource', 'authorizeTransferPaymentEligibleRecipientResource',
    'authorizeTransferPaymentObjectiveResource', 'authorizeTransferPaymentOutcomeResource',
    'authorizeTransferPaymentProfileResource', 'authorizeTransferPaymentStreamResource'
  ]
}

const handlerDelegates = {
  'server/utils/account-receivable-proponent': ['listProponentCreditMemoAgencyLookup'],
  'server/utils/account-receivable-credit-memo-lookups': ['listCreditMemoCharts', 'listCreditMemoReceivables'],
  'server/utils/data-collection-agency-routes': [
    'createAgencyDataCollection', 'deleteAgencyDataCollection', 'getAgencyDataCollection',
    'listAgencyDataCollections', 'patchAgencyDataCollection', 'publishAgencyDataCollection', 'retireAgencyDataCollection'
  ],
  'server/utils/agreement-notes': ['createAgreementNote', 'deleteAgreementNote', 'listAgreementNotes', 'updateAgreementNote'],
  'server/utils/proponent-notes': ['createProponentNote', 'deleteProponentNote', 'listProponentNotes', 'updateProponentNote'],
  'server/utils/proponent-relationships': ['createProponentRelationship', 'listProponentRelationships', 'lookupRelatedProponents']
}

const callDelegates = {
  'server/utils/agency-clause-routes': ['agencyClauseRoute'],
  'server/utils/agency-review-clause-rules': ['agencyReviewClauseRuleRoute'],
  'server/utils/agency-review-schema-routes': ['agencyReviewSchemaRoute'],
  'server/utils/account-receivable-proponent': ['listProponentAccountBalances', 'listProponentAccountReceivables', 'listProponentCreditMemos'],
  'server/utils/guided-help': [
    'adoptGuidedHelp', 'cloneGuidedHelp', 'createGuidedHelp', 'deleteGuidedHelp', 'discoverCollectionGuidedHelp', 'discoverGuidedHelp', 'launchGuidedHelp', 'listGuidedHelp',
    'listGuidedHelpCatalog', 'listGuidedHelpContexts', 'listGuidedHelpRoles', 'listSharedGuidedHelp', 'publishGuidedHelp',
    'publishGuidedHelpCatalog', 'readGuidedHelp', 'readGuidedHelpCatalog', 'retireGuidedHelp', 'unpublishGuidedHelpCatalog',
    'updateGuidedHelp', 'updateGuidedHelpCatalog'
  ],
  'server/utils/stream-clause-routes': ['streamClauseRoute'],
  'server/utils/stream-custom-field-routes': ['streamCustomFieldSectionRoute'],
  'server/utils/stream-definition-lookups': ['streamDefinitionLookup'],
  'server/utils/stream-field-assignment-routes': ['streamFieldAssignmentRoute'],
  'server/utils/stream-reference-definition-lookups': ['streamReferenceDefinitionLookup'],
  'server/utils/stream-review-set-routes': ['streamReviewSetRoute'],
  'server/utils/stream-workflow-routes': ['streamWorkflowRoute'],
  'server/utils/agreement-submissions': ['commandAgreementSubmission', 'getAgreementSubmission', 'listAgreementSubmissions', 'receiveAgreementSubmission'],
  'server/utils/approval-attachments': ['addApprovalAttachment', 'deleteApprovalAttachment', 'downloadApprovalAttachment', 'listApprovalAttachments'],
  'server/utils/field-tooltip': ['deleteFieldTooltip', 'listFieldTooltips', 'readRuntimeFieldTooltips'],
  'server/utils/agreement-claim': [
    'patchAgreementClaimReconcile', 'patchAgreementClaimReconcileLineItem', 'reconcileAllAgreementClaimAmounts', 'saveAgreementClaimReconcileLineItemsBulk'
  ],
  'server/utils/journal-voucher': ['createJournalVoucher'],
  'server/utils/proponent-relationships': ['mutateProponentRelationship'],
  'server/utils/group-work-query': ['queryGroupWorkForRequest'],
  'server/utils/assigned-work-request': ['queryAssignedWorkForRequest'],
  'server/utils/submission-work-query': ['querySubmissionWorkForRequest'],
  'server/utils/search-query': ['querySearchForRequest']
}

const routeMethod = filename => /\.(get|post|patch|delete)\.(?:[cm]?[jt]s|[jt]sx)$/.exec(filename)?.[1]
const namedDelegatePrefixes = {
  get: /^(get|read|list|lookup|discover|query|download)[A-Z]/,
  post: /^(create|publish|unpublish|retire|launch|adopt|clone|command|receive|add|reconcile)[A-Z]/,
  patch: /^(patch|update|save)[A-Z]/,
  delete: /^delete[A-Z]/
}
const namedDelegateMethod = (binding, filename) => namedDelegatePrefixes[routeMethod(filename)]?.test(binding.name) === true

const operationMethods = {
  read: 'get', list: 'get', lookup: 'get', lookups: 'get',
  create: 'post', publish: 'post', retire: 'post',
  update: 'patch', delete: 'delete', disable: 'delete', remove: 'delete'
}
const operationDelegates = new Set([
  'agencyClauseRoute', 'agencyReviewClauseRuleRoute', 'agencyReviewSchemaRoute',
  'mutateProponentRelationship', 'streamClauseRoute', 'streamCustomFieldSectionRoute',
  'streamFieldAssignmentRoute', 'streamReviewSetRoute', 'streamWorkflowRoute'
])
const correctDelegateOperation = (call, filename, helpers) => {
  const binding = helpers.importDefinition(call.callee)
  const method = routeMethod(filename)
  if (!binding || !method) return false
  if (binding.name === 'streamDefinitionLookup' || binding.name === 'streamReferenceDefinitionLookup') {
    const lookup = /\/lookups\/([^/]+)\.get\.(?:[cm]?[jt]s|[jt]sx)$/.exec(routePath(filename))?.[1]
    return Boolean(lookup) && call.arguments.length === 2
      && call.arguments[1].type === 'Literal' && call.arguments[1].value === lookup
  }
  if (!operationDelegates.has(binding.name)) return namedDelegateMethod(binding, filename)
  const operation = call.arguments[1]
  if (operation?.type !== 'Literal' || typeof operation.value !== 'string'
    || operationMethods[operation.value] !== method) return false
  if (binding.name === 'streamFieldAssignmentRoute') {
    const kind = /\/(activity|claim|forecast)-custom-fields\//.exec(routePath(filename))?.[1]
    if (kind) return call.arguments.length === 3 && call.arguments[2].type === 'Literal' && call.arguments[2].value === kind
  }
  return call.arguments.length === 2
}

const guardedCallbacks = {
  'server/utils/entity-assignment-write': ['executeEntityAssignmentManagement'],
  'server/utils/agreement-write-transaction': ['executeFreshAuthorizedAgreementWrite'],
  'server/utils/agreement-claim': ['executeAgreementClaimMutation'],
  'server/utils/review-runtime-access': ['executeFreshAuthorizedReviewRuntimeWrite', 'executeFreshAuthorizedRuntimeGroupClaim', 'executeFreshAuthorizedCurrentRecommendationWrite'],
  'server/utils/transfer-payment-write-transaction': [
    'executeFreshAuthorizedTransferPaymentStreamRead', 'executeFreshAuthorizedTransferPaymentStreamWrite', 'executeFreshAuthorizedTransferPaymentWrite'
  ],
  'server/utils/attachment-target': ['executeFreshAuthorizedAttachmentWrite']
}

const responseDelegates = {
  'server/api/assignment-management/index.get.ts': ['assignment-management-queries', 'listAssignmentManagement', 1],
  'server/api/funding-case-intakes/index.get.ts': ['funding-opportunity-queries', 'listFundingCaseIntakes', 1],
  'server/api/funding-opportunities/index.get.ts': ['funding-opportunity-queries', 'listFundingOpportunities', 1],
  'server/api/journal-vouchers/index.get.ts': ['journal-voucher-queries', 'listJournalVouchers', 1],
  'server/api/journal-vouchers/lookups/payments.get.ts': ['journal-voucher-queries', 'listJournalVoucherPaymentOptions', 1],
  'server/api/funding-case-intakes/lookups/opportunities.get.ts': ['funding-opportunity-queries', 'listIntakeOpportunityOptions', 1],
  'server/api/funding-opportunities/lookups/streams.get.ts': ['funding-opportunity-queries', 'listOpportunityStreamOptions', 1],
  'server/api/extensions/create-actions/index.get.ts': ['extension-agreement-operation-routes', 'discoverExtensionCreateActions', 2],
  'server/api/extensions/payment-amount-calculators/index.get.ts': ['extension-agreement-operation-routes', 'discoverExtensionPaymentAmountCalculators', 2],
  'server/api/extensions/entity-tabs/index.get.ts': ['extension-entity-tab-discovery', 'discoverExtensionEntityTabs', 2],
  'server/api/transfer-payments/lookups/agencies/index.get.ts': [
    'transfer-payment-agency-lookups', 'listAuthorizedTransferPaymentAgencyLookups', 2
  ],
  'server/api/transfer-payments/lookups/agencies/[id].get.ts': [
    'transfer-payment-agency-lookups', 'getAuthorizedTransferPaymentAgencyLookup', 3
  ]
}

const identityRoutes = new Set(['server/api/statuses/index.get.ts', 'server/api/catalog-versions.get.ts',
  'server/api/me/table-preferences.get.ts', 'server/api/me/table-preferences.put.ts'])
const publicRoutes = new Set(['server/api/health.get.ts', 'server/api/metadata/enums.get.ts'])

const preparation = {
  'h3': ['getRouterParam', 'getRouterParams', 'getQuery', 'getHeader', 'getRequestHeader'],
  'server/utils/api-validate': ['getValidatedQueryI18n', 'parseI18n', 'readValidatedBodyI18n'],
  'server/utils/agreement-monitor-validation': ['readAgreementMonitorBody'],
  'server/utils/agreement-requests': ['requireAgreementRequestId'],
  'server/auth/authorize': ['requireAuthContext', 'requireFreshAuthContext', 'requireFreshReadAuthContext', 'resolveAnyAgency',
    'resolveRoleScope', 'resolveTransferPaymentVisibility', 'resolveUserScopes'],
  'server/utils/additional-reviewer-runtime': ['readAdditionalReviewerId', 'resolveAdditionalReviewerExecutableContextFromReview',
    'resolveAdditionalReviewerRowContext', 'resolveCurrentCommonUser'],
  'server/utils/agreement': ['resolveAgreementScopeContext', 'resolveAgreementStreamScopeContext'],
  'server/utils/agreement-stream-lookup-routes': ['prepareAgreementStreamLookupRoute'],
  'server/utils/agreement-claim': ['resolveAgreementClaimReconcileRuntimeContext'],
  'server/utils/claim-reconciliation-authorization': ['resolveClaimReconcileLineMatch'],
  'server/utils/applicant-recipient-auth': ['authorizeAnyProponentCreate'],
  'server/utils/sql-like': ['escapeLikePattern'],
  'server/utils/review-approval-runtime': ['resolveApprovalActionContext'],
  'server/utils/role-routes': ['normalizeRolePermissions', 'normalizeRoleTransferPaymentIds', 'resolveRoleScopeInput'],
  'server/utils/transfer-payment-stream-setup-routes': [
    'isTransferPaymentStreamSetupPatchRouteContext', 'prepareTransferPaymentStreamSetupPatchRoute', 'requireTransferPaymentStreamSetupRouteContext'
  ],
  'server/utils/approval-attachments': ['requireApprovalAttachmentId'],
  'server/utils/approval-runtime': ['assertDirectApprovalRuntimeEntitySupported', 'resolveApprovalRuntimeAgencyProjection', 'resolveApprovalRuntimeEntityFromEntity'],
  'server/utils/entity-assignment': ['resolveAssignmentActor', 'resolveEntityAssignmentOwner'],
  'server/utils/entity-type-registry': ['resolveEntityTypeLifecycleDefinition'],
  'server/utils/review-runtime-access': [
    'assertDirectReviewRuntimeEntitySupported', 'resolveReviewRuntimeEntityFromDataCollection', 'resolveReviewRuntimeEntityFromEntity',
    'resolveReviewRuntimeEntityFromRecommendation', 'resolveReviewRuntimeEntityFromReview', 'resolveReviewRuntimeEntityFromReviewSet'
  ],
  'server/utils/transfer-payment-agreement-subtypes': ['resolveTransferPaymentAgreementSubtypeStreamScopeContext'],
  'server/utils/agreement-assignment-target': [
    'resolveClaimLineAssignmentTarget', 'resolveCommitmentLineAssignmentTarget', 'resolvePaymentLineAssignmentTarget'
  ],
  'server/utils/completion-runtime': ['resolveCompletionRuntimeEntityFromEntity', 'respondCompletionRuntimeEntityNotFound', 'assertDirectCompletionRuntimeEntitySupported'],
  'server/utils/extension-lifecycle-runtime': ['resolveExtensionLifecycleRuntime'],
  'server/utils/funding-case': ['resolveFundingOpportunityScope'],
  'server/utils/funding-history-id': ['isValidFundingHistoryId'],
  'server/utils/funding-opportunity-links': ['resolveFundingOpportunityStreams'],
  'server/utils/transfer-payment-route-authorization': ['createTransferPaymentScopedAuthorizeHandler'],
  'nanoid': ['nanoid'],
  'server/utils/attachment-route': ['getAttachmentRouteTarget'],
  'server/auth/group-claims': ['prepareApprovalGroupClaim'],
  'server/utils/extension-entity-assignment': ['resolveExtensionEntityAssignmentRuntime', 'resolveExtensionEntityAssignmentOwner'],
  'server/utils/extensions': ['getRegisteredExtensions', 'resolveExtensionStreamContext'],
  'shared/utils/database-id': ['isDecimalDatabaseId', 'isPositivePostgresBigintText'],
  'server/utils/database-id': ['isDecimalDatabaseId', 'isPositivePostgresBigintText'],
  'shared/utils/decimal': ['parseSafeDecimal'],
  'zod': ['z']
}

const denialNames = new Set(['badRequest', 'notFound', 'forbidden', 'unauthorized', 'throwApiError'])
const safeAutoImports = new Set(['getRouterParam', 'getQuery', 'getValidatedQueryI18n', 'readValidatedBodyI18n', ...denialNames])
const preludeMethods = new Set(['every', 'some', 'map', 'includes', 'split', 'trim', 'toLowerCase', 'toUpperCase', 'toString', 'omit', 'extend', 'partial', 'optional', 'and', 'default', 'array', 'object', 'string', 'enum', 'parse', 'safeParse', 'safeExtend', 'int', 'min', 'max', 'nullable', 'regex', 'literal', 'union', 'coerce', 'number', 'boolean'])
const plainOperators = new Set(['typeof', '!', '+', '-', '~', 'void'])
const prims = new Set(['String', 'Number', 'Boolean', 'BigInt'])
const block = node => node?.type === 'BlockStatement' ? node.body : node ? [node] : []
const withoutAwait = node => node?.type === 'AwaitExpression' ? node.argument : node
const expression = statement => {
  if (statement?.type === 'ExpressionStatement') return statement.expression
  if (statement?.type === 'ReturnStatement' || statement?.type === 'ThrowStatement') return statement.argument
  if (statement?.type === 'VariableDeclaration' && statement.kind === 'const' && statement.declarations.length === 1) return statement.declarations[0].init
}

const bindingIs = (binding, filename, table) => binding && Object.hasOwn(table, modulePath(filename, binding.source))
  && table[modulePath(filename, binding.source)].includes(binding.name)

const scopedVariable = (node, { sourceCode }) => {
  if (node?.type !== 'Identifier') return
  for (let scope = sourceCode.getScope(node); scope; scope = scope.upper) {
    const variable = scope.set.get(node.name)
    if (variable) return variable
  }
}
const globalIdentifier = (node, helpers) => node?.type === 'Identifier' && !scopedVariable(node, helpers)?.defs.length
const constDeclarator = (node, helpers) => {
  const variable = scopedVariable(node, helpers)
  const definition = variable?.defs.length === 1 && variable.defs[0]
  return definition?.type === 'Variable' && definition.parent.kind === 'const' ? definition.node : undefined
}

const rootValue = node => node.type === 'MemberExpression'
  ? rootValue(node.object)
  : node.type === 'CallExpression' ? rootValue(node.callee) : node.type === 'AwaitExpression' ? rootValue(node.argument) : node

const requestValues = {
  'h3': ['getRouterParam', 'getRouterParams', 'getQuery', 'getHeader', 'getRequestHeader'],
  'server/utils/api-validate': ['getValidatedQueryI18n', 'parseI18n', 'readValidatedBodyI18n']
}

const dataBuiltins = new Set(['Array:isArray', 'Object:keys', 'Number:isFinite', 'Promise:all'])
const checkedMethod = (target, args, filename, helpers) => {
  if (target.type !== 'MemberExpression' || target.computed) return false
  const { object, property } = target
  const method = property.name
  if (globalIdentifier(object, helpers) && dataBuiltins.has(`${object.name}:${method}`)) return true
  if (!preludeMethods.has(method)) return false
  const root = rootValue(object)
  const binding = helpers.importDefinition(root)
  const source = binding && modulePath(filename, binding.source)
  const initializer = withoutAwait(constDeclarator(root, helpers)?.init)
  const schemaRoot = initializer && rootValue(initializer)
  const localZod = schemaRoot && bindingIs(helpers.importDefinition(schemaRoot), filename, { zod: ['z'] })
  const schema = (source === 'zod' && binding.name === 'z')
    || source?.startsWith('shared/types/schemas/') || source === 'shared/types/schemas' || localZod
  if (schema) return safeValue(object, filename, helpers)
  const inputCall = initializer?.type === 'CallExpression' && (
    bindingIs(helpers.importDefinition(initializer.callee), filename, requestValues)
    || (globalIdentifier(initializer.callee, helpers) && safeAutoImports.has(initializer.callee.name) && !denialNames.has(initializer.callee.name))
  )
  const splitCall = initializer?.type === 'CallExpression' && exactMember(initializer.callee, 'split')
    && initializer.callee.object.type === 'Identifier' && initializer.callee.object.name !== root.name
    && checkedMethod(initializer.callee, initializer.arguments, filename, helpers)
    && initializer.arguments.every(argument => argument.type === 'Literal')
  if (['every', 'map', 'some'].includes(method) && args.some(arg =>
    arg.type === 'Identifier' && !bindingIs(helpers.importDefinition(arg), filename, preparation)
    && !(globalIdentifier(arg, helpers) && prims.has(arg.name)))) return false
  if (method === 'map' && object.type === 'ConditionalExpression' && object.consequent.type === 'Identifier'
    && object.alternate.type === 'ArrayExpression' && object.alternate.elements.length === 1) {
    const test = object.test
    const item = object.alternate.elements[0]
    return test.type === 'CallExpression' && !test.optional && exactMember(test.callee, 'isArray')
      && globalIdentifier(test.callee.object, helpers) && test.callee.object.name === 'Array'
      && test.arguments.length === 1 && test.arguments[0].type === 'Identifier' && item?.type === 'Identifier'
      && scopedVariable(item, helpers) !== undefined
      && scopedVariable(item, helpers) === scopedVariable(object.consequent, helpers)
      && scopedVariable(item, helpers) === scopedVariable(test.arguments[0], helpers)
      && checkedMethod({ type: 'MemberExpression', object: item, property, computed: false }, args, filename, helpers)
  }
  return (root.type === 'ArrayExpression' || root.type === 'Literal' || inputCall || splitCall
    || initializer?.type === 'ArrayExpression' || initializer?.type === 'Literal')
  && safeValue(object, filename, helpers)
}

const safePreparationCall = (node, filename, helpers) => {
  const target = node.callee
  const binding = helpers.importDefinition(target)
  const resolver = constDeclarator(target, helpers)?.init
  const deferredResolver = resolver?.type === 'ArrowFunctionExpression' && ['ArrowFunctionExpression', 'FunctionExpression'].includes(resolver.body.type) && callbackValue(resolver)
  return !node.optional && (deferredResolver || bindingIs(binding, filename, preparation)
    || (globalIdentifier(target, helpers) && (prims.has(target.name) || safeAutoImports.has(target.name)))
    || checkedMethod(target, node.arguments, filename, helpers) || catalogSessionCall(node, filename, helpers))
}

const safeValue = (node, filename, helpers) => {
  if (!node) return true
  switch (node.type) {
    case 'Identifier':
    case 'Literal': return true
    case 'AwaitExpression':
    case 'SpreadElement':
    case 'TSAsExpression':
    case 'TSNonNullExpression':
    case 'TSSatisfiesExpression': return safeValue(node.argument ?? node.expression, filename, helpers)
    case 'ArrayExpression': return node.elements.every(element => safeValue(element, filename, helpers))
    case 'ObjectExpression': return node.properties.every(property => property.type === 'SpreadElement'
      ? safeValue(property.argument, filename, helpers)
      : property.kind === 'init' && !property.method && (!property.computed || safeValue(property.key, filename, helpers))
        && safeValue(property.value, filename, helpers))
    case 'MemberExpression': return safeValue(node.object, filename, helpers) && (!node.computed || safeValue(node.property, filename, helpers))
    case 'ChainExpression':
    case 'TSInstantiationExpression': return safeValue(node.expression, filename, helpers)
    case 'UnaryExpression': return plainOperators.has(node.operator) && safeValue(node.argument, filename, helpers)
    case 'BinaryExpression':
    case 'LogicalExpression': return safeValue(node.left, filename, helpers) && safeValue(node.right, filename, helpers)
    case 'ConditionalExpression': return [node.test, node.consequent, node.alternate].every(child => safeValue(child, filename, helpers))
    case 'TemplateLiteral': return node.expressions.every(child => safeValue(child, filename, helpers))
    case 'ArrowFunctionExpression': return !node.params.some(param => param.type !== 'Identifier')
      && node.body.type !== 'BlockStatement' && safeValue(node.body, filename, helpers)
    case 'CallExpression': return safePreparationCall(node, filename, helpers)
      && node.arguments.every(arg => safeValue(arg, filename, helpers))
  }
  return false
}

const knownDenials = {
  'server/utils/api-errors': [...denialNames],
  'server/utils/completion-runtime': ['respondCompletionRuntimeEntityNotFound'],
  'server/utils/approval-runtime': ['respondApprovalRuntimeEntityNotFound'],
  'server/utils/review-runtime-access': ['respondReviewRuntimeEntityNotFound']
}
const denial = (statement, handler, filename, helpers) => {
  if (!['ReturnStatement', 'ThrowStatement', 'ExpressionStatement'].includes(statement.type)) return false
  const call = withoutAwait(expression(statement))
  if (call?.type !== 'CallExpression' || call.optional || !helpers.isHandlerEvent(call.arguments[0], handler)) return false
  const binding = helpers.importDefinition(call.callee)
  if (!bindingIs(binding, filename, knownDenials)
    && !(globalIdentifier(call.callee, helpers) && denialNames.has(call.callee.name))) return false
  if (statement.type === 'ExpressionStatement' && (statement.expression.type !== 'AwaitExpression'
    || (binding?.name ?? call.callee.name) !== 'throwApiError')) return false
  return call.arguments.every(argument => safeValue(argument, filename, helpers))
}

const plainBinding = (node, filename, helpers) => {
  if (!node) return true
  if (node.type === 'Identifier') return true
  if (node.type === 'RestElement') return node.argument.type === 'Identifier'
  if (node.type === 'ArrayPattern') return node.elements.every(item => plainBinding(item, filename, helpers))
  if (node.type === 'AssignmentPattern') return plainBinding(node.left, filename, helpers) && safeValue(node.right, filename, helpers)
  if (node.type === 'ObjectPattern') return node.properties.every(property => property.type === 'RestElement'
    ? plainBinding(property, filename, helpers)
    : property.type === 'Property' && !property.computed && plainBinding(property.value, filename, helpers))
  return false
}

const catalogSessionCall = (call, filename, helpers) => {
  if (routePath(filename) !== 'server/api/catalog-versions.get.ts') return false
  const { callee, arguments: args } = call
  if (!exactMember(callee, 'getSession') || !exactMember(callee.object, 'api')
    || !bindingIs(helpers.importDefinition(callee.object.object), filename, { 'server/utils/auth': ['auth'] })
    || args.length !== 1 || args[0].type !== 'ObjectExpression' || args[0].properties.length !== 1) return false
  const property = args[0].properties[0]
  return property.type === 'Property' && property.kind === 'init' && !property.computed && property.key.name === 'headers'
    && exactMember(property.value, 'headers') && helpers.isHandlerEvent(property.value.object)
}

const denialOrNullPreparations = {
  'server/utils/approval-runtime': ['assertDirectApprovalRuntimeEntitySupported'],
  'server/utils/completion-runtime': ['assertDirectCompletionRuntimeEntitySupported'],
  'server/utils/review-runtime-access': ['assertDirectReviewRuntimeEntitySupported']
}

const safeLocalAssignment = (assignment, handler, filename, helpers) => {
  if (assignment?.type !== 'AssignmentExpression' || assignment.operator !== '=' || assignment.left.type !== 'Identifier') return false
  const defs = scopedVariable(assignment.left, helpers)?.defs
  const def = defs?.length === 1 && defs[0]
  return def?.type === 'Variable' && def.parent.kind === 'let' && (!def.node.init || safeValue(def.node.init, filename, helpers))
    && helpers.sourceCode.getAncestors(def.node).includes(handler) && safeValue(assignment.right, filename, helpers)
}

const onlyPreparationBranch = (statement, handler, filename, helpers) => {
  const statements = block(statement.consequent)
  if (statements.length !== 1) return false
  if (denial(statements[0], handler, filename, helpers)) return true
  if (statements[0].type === 'ExpressionStatement' && safeLocalAssignment(statements[0].expression, handler, filename, helpers)) return true
  const result = statements[0].type === 'ReturnStatement' && statements[0].argument
  if (result?.type !== 'Identifier') return false
  const prepare = withoutAwait(constDeclarator(result, helpers)?.init)
  const test = statement.test
  if (test.type === 'Identifier') {
    return test.name === result.name && exactCall(prepare, filename, helpers, denialOrNullPreparations)
  }
  if (test.type === 'BinaryExpression') {
    return test.operator === 'in' && test.left.type === 'Literal' && test.left.value === 'statusCode'
      && test.right.type === 'Identifier' && test.right.name === result.name
      && exactCall(prepare, filename, helpers, { 'server/utils/agreement-stream-lookup-routes': ['prepareAgreementStreamLookupRoute'] })
  }
  return test.type === 'UnaryExpression' && test.operator === '!' && exactCall(test.argument, filename, helpers, {
    'server/utils/transfer-payment-stream-setup-routes': ['isTransferPaymentStreamSetupPatchRouteContext']
  }) && test.argument.arguments.length === 1 && test.argument.arguments[0].type === 'Identifier'
  && test.argument.arguments[0].name === result.name
  && exactCall(prepare, filename, helpers, { 'server/utils/transfer-payment-stream-setup-routes': ['prepareTransferPaymentStreamSetupPatchRoute'] })
}

const checkBeforeGuard = (statement, handler, filename, helpers) => {
  if (statement.type === 'VariableDeclaration' && (statement.kind === 'const' || statement.kind === 'let')) {
    return statement.declarations.every(decl => plainBinding(decl.id, filename, helpers) && (callbackValue(decl.init) || safeValue(decl.init, filename, helpers)))
  }
  if (statement.type === 'ExpressionStatement') {
    const call = withoutAwait(statement.expression)
    if (exactCall(call, filename, helpers, { 'server/auth/authorize': ['requireAuthContext'] })) {
      return statement.expression.type === 'AwaitExpression' && call.arguments.length === 1 && helpers.isHandlerEvent(call.arguments[0], handler)
    }
    if (exactCall(call, filename, helpers, {
      'server/utils/transfer-payment-stream-setup-routes': [
        'requireTransferPaymentStreamChartOfAccountLink', 'requireTransferPaymentStreamCommitmentTypeLink'
      ]
    })) {
      return statement.expression.type === 'AwaitExpression' && call.arguments.length === 3
        && helpers.isHandlerEvent(call.arguments[0], handler)
        && call.arguments.slice(1).every(argument => safeValue(argument, filename, helpers))
    }
    if (exactCall(call, filename, helpers, { h3: ['setResponseHeader'] })) {
      return call.arguments.length === 3 && helpers.isHandlerEvent(call.arguments[0], handler)
        && call.arguments[1].type === 'Literal' && typeof call.arguments[1].value === 'string'
        && call.arguments[1].value.toLowerCase() === 'cache-control'
        && call.arguments[2].type === 'Literal' && ['private, no-store', 'no-store'].includes(call.arguments[2].value)
    }
    const assignment = statement.expression
    if (safeLocalAssignment(assignment, handler, filename, helpers)) return true
    return assignment.type === 'AssignmentExpression' && assignment.operator === '=' && assignment.right.type === 'Literal'
      && assignment.right.value === true && exactEventContext(assignment.left, 'auditRequestInputsRestricted', handler, helpers)
  }
  if (statement.type === 'IfStatement' && !statement.alternate && safeValue(statement.test, filename, helpers)) {
    return onlyPreparationBranch(statement, handler, filename, helpers)
  }
  return false
}

const ordinaryPolicy = filename => ({
  guard: 'an approved host guard',
  matchesGuard: binding => bindingIs(binding, filename, guards) || (identityRoutes.has(routePath(filename))
    && bindingIs(binding, filename, { 'server/auth/authorize': ['requireAuthContext'] })),
  checkBeforeGuard: (statement, handler, helpers) => checkBeforeGuard(statement, handler, filename, helpers),
  checkGuardArgument: (node, handler, helpers) => safeValue(node, filename, helpers)
})

const exactCall = (node, filename, helpers, allowed) => node?.type === 'CallExpression' && !node.optional
  && bindingIs(helpers.importDefinition(node.callee), filename, allowed)

const checkBetterAuth = (handler, filename, helpers) => {
  const statements = block(handler.body)
  const dispatch = withoutAwait(expression(statements[0]))
  if (statements.length !== 1 || statements[0].type !== 'ReturnStatement' || !exactCall(dispatch, filename, helpers, {
    '@gcs-ssc-portal-portail/audit/kysely': ['withAnonymousAudit']
  }) || dispatch.arguments.length !== 3) return false

  const action = dispatch.arguments[1]
  const delegation = withoutAwait(action?.body)
  if (action?.type !== 'ArrowFunctionExpression' || action.params.length || delegation?.type !== 'CallExpression' || delegation.optional) return false
  const callee = delegation.callee
  const request = delegation.arguments[0]
  return callee.type === 'MemberExpression' && !callee.optional && !callee.computed && callee.property.name === 'handler'
    && bindingIs(helpers.importDefinition(callee.object), filename, { 'server/utils/auth': ['auth'] })
    && delegation.arguments.length === 1 && exactCall(request, filename, helpers, { h3: ['toWebRequest'] })
    && request.arguments.length === 1 && helpers.isHandlerEvent(request.arguments[0], handler)
    && safeValue(dispatch.arguments[0], filename, helpers) && safeValue(dispatch.arguments[2], filename, helpers)
}

const exactMember = (node, property) => node?.type === 'MemberExpression' && !node.optional && !node.computed
  && node.property.name === property
const exactEventContext = (node, property, handler, helpers) => exactMember(node, property)
  && exactMember(node.object, 'context') && helpers.isHandlerEvent(node.object.object, handler)

const transactionCallback = (call, handler, helpers) => {
  if (call?.type !== 'CallExpression' || call.optional || !exactMember(call.callee, 'execute') || call.arguments.length !== 1) return
  const builder = call.callee.object
  if (builder.type !== 'CallExpression' || builder.optional) return
  const takeSnapshot = exactMember(builder.callee, 'setIsolationLevel')
    && builder.arguments.length === 1 && builder.arguments[0].type === 'Literal' && builder.arguments[0].value === 'repeatable read'
  const transaction = takeSnapshot ? builder.callee.object : builder
  if (transaction.type !== 'CallExpression' || transaction.optional || transaction.arguments.length || !exactMember(transaction.callee, 'transaction')) return
  const receiver = transaction.callee.object
  const database = receiver.type === 'Identifier' ? constDeclarator(receiver, helpers)?.init : receiver
  if (exactEventContext(database, '$db', handler, helpers)) return call.arguments[0]
}

const checkSnapshot = (callback, handler, filename, helpers, policy) => {
  if (!callbackValue(callback)) return false
  if (checkStatements(block(callback.body), handler, filename, helpers, policy, callback.body.type !== 'BlockStatement')) return true
  const statements = block(callback?.body)
  const call = withoutAwait(expression(statements[0]) ?? (callback?.body?.type !== 'BlockStatement' ? statements[0] : undefined))
  if (statements.length !== 1 || (statements[0].type === 'ExpressionStatement' && statements[0].expression.type !== 'AwaitExpression')
    || call?.type !== 'CallExpression' || call.optional || !call.arguments.length
    || !helpers.isHandlerEvent(call.arguments[0], handler) || !call.arguments.slice(1).every(argument => safeValue(argument, filename, helpers))) return false
  const delegate = constDeclarator(call.callee, helpers)?.init
  const wrapped = exactCall(delegate, filename, helpers, { h3: ['defineEventHandler', 'eventHandler'] })
  if (wrapped && delegate.arguments.length !== 1) return false
  const localHandler = wrapped ? delegate.arguments[0] : delegate
  return callbackValue(localHandler) && helpers.checkGuard(localHandler, policy, localHandler)
}

const callbackValue = node => ['ArrowFunctionExpression', 'FunctionExpression'].includes(node?.type) && !node.generator
  && node.params.every(param => param.type === 'Identifier')
const isGuardedCallback = (node, filename, handler, helpers) => exactCall(node, filename, helpers, guardedCallbacks)
  && helpers.isHandlerEvent(node.arguments[0], handler)
  && node.arguments.slice(1).every(arg => callbackValue(arg) || safeValue(arg, filename, helpers))

const rethrowMappers = {
  'server/utils/agreement-unique-constraint-errors': ['throwIfAgreementUniqueConstraintError']
}

const metadataCompensation = (statement, handler, filename, helpers) => {
  if (routePath(filename) !== 'server/api/attachments/[entityType]/[entityId]/[attachmentId]/index.patch.ts'
    || statement.type !== 'IfStatement' || statement.alternate || statement.test.type !== 'Identifier') return false
  const branch = block(statement.consequent)
  const work = branch.length === 1 && expression(branch[0])
  const call = withoutAwait(work)
  if (work?.type !== 'AwaitExpression' || !exactCall(call, filename, helpers, {
    'server/utils/storage-metadata-settlement': ['releaseStorageMetadataAfterSettlement']
  }) || call.arguments.length !== 2 || call.arguments[0].type !== 'Identifier') return false
  const retry = call.arguments[1]
  const release = withoutAwait(retry?.body)
  return callbackValue(retry) && !retry.params.length && retry.body.type === 'AwaitExpression'
    && exactCall(release, filename, helpers, { 'server/utils/storage-cleanup-outbox': ['releaseReservedStorageCleanup'] })
    && release.arguments.length === 3 && exactEventContext(release.arguments[0], '$db', handler, helpers)
    && release.arguments[1].type === 'Identifier' && scopedVariable(release.arguments[1], helpers) === scopedVariable(statement.test, helpers)
    && release.arguments[2].type === 'Identifier'
}

const catchOnlyDenies = (catcher, handler, filename, helpers) => catcher?.param?.type === 'Identifier'
  && catcher.body.body.every(statement => {
    if (metadataCompensation(statement, handler, filename, helpers)) return true
    if (statement.type === 'VariableDeclaration') return checkBeforeGuard(statement, handler, filename, helpers)
    if (statement.type === 'ExpressionStatement' && statement.expression.type === 'AwaitExpression') {
      const call = statement.expression.argument
      return exactCall(call, filename, helpers, rethrowMappers) && call.arguments.length === 2
        && helpers.isHandlerEvent(call.arguments[0], handler) && scopedVariable(call.arguments[1], helpers)?.defs[0]?.node === catcher
    }
    if (statement.type === 'ThrowStatement' && statement.argument.type === 'Identifier') {
      return scopedVariable(statement.argument, helpers)?.defs[0]?.node === catcher
    }
    return statement.type === 'IfStatement' && !statement.alternate && safeValue(statement.test, filename, helpers)
      && block(statement.consequent).length === 1 && denial(block(statement.consequent)[0], handler, filename, helpers)
  })
  && catcher.body.body.at(-1)?.type === 'ThrowStatement'

const responseDelegate = (call, handler, filename, helpers) => {
  const contract = responseDelegates[routePath(filename)]
  if (!contract) return false
  const [module, name, argumentCount] = contract
  const source = 'server/utils/' + module
  return exactCall(call, filename, helpers, { [source]: [name] })
    && call.arguments.length === argumentCount && helpers.isHandlerEvent(call.arguments[0], handler)
    && call.arguments.slice(1).every(argument => safeValue(argument, filename, helpers))
}

const awaitedAuthority = (value, policy, helpers) => value?.type === 'AwaitExpression'
  && helpers.checkGuard({ type: 'ArrowFunctionExpression', params: [], body: value }, policy)

const conditionalAuthority = (condition, filename, helpers, policy) => condition?.type === 'ConditionalExpression'
  && safeValue(condition.test, filename, helpers)
  && awaitedAuthority(condition.consequent, policy, helpers)
  && awaitedAuthority(condition.alternate, policy, helpers)

const preliminaryAuthority = (statement, handler, filename, helpers, policy) => {
  const branch = block(statement.consequent)
  if (safeValue(statement.test, filename, helpers) && branch.length === 2) {
    const declaration = branch[0]
    const test = branch[1]
    return declaration.type === 'VariableDeclaration' && declaration.declarations.length === 1
      && declaration.declarations[0].id.type === 'Identifier' && test.type === 'IfStatement' && !test.alternate
      && test.test.type === 'UnaryExpression' && test.test.operator === '!' && test.test.argument.type === 'Identifier'
      && scopedVariable(test.test.argument, helpers)?.defs[0]?.node === declaration.declarations[0]
      && block(test.consequent).length === 1 && denial(block(test.consequent)[0], handler, filename, helpers)
      && awaitedAuthority(declaration.declarations[0].init, policy, helpers)
  }
  let condition = statement.test
  while (condition.type === 'LogicalExpression' && condition.operator === '&&' && safeValue(condition.left, filename, helpers)) {
    condition = condition.right
  }
  return condition !== statement.test && condition.type === 'UnaryExpression' && condition.operator === '!'
    && awaitedAuthority(condition.argument, policy, helpers) && branch.length === 1 && denial(branch[0], handler, filename, helpers)
}

const assignmentPredicates = {
  'server/utils/entity-assignment': ['canManageEntityAssignments', 'canReadEntityAssignments'],
  'server/utils/extension-entity-assignment': ['canManageExtensionEntityAssignments']
}
const isAssignmentPredicate = (value, filename, handler, helpers) => value?.type === 'AwaitExpression'
  && exactCall(value.argument, filename, helpers, assignmentPredicates)
  && helpers.isHandlerEvent(value.argument.arguments[0], handler)
  && value.argument.arguments.slice(1).every(argument => safeValue(argument, filename, helpers))

const predicateDecision = (statement, handler, filename, helpers) => {
  if (statement.type !== 'IfStatement' || statement.alternate) return false
  const test = statement.test
  const branch = block(statement.consequent)
  if (branch.length !== 1 || !denial(branch[0], handler, filename, helpers)
    || test.type !== 'UnaryExpression' || test.operator !== '!') return false
  if (isAssignmentPredicate(test.argument, filename, handler, helpers)) return true
  const initializer = constDeclarator(test.argument, helpers)?.init
  return initializer?.type === 'ConditionalExpression' && safeValue(initializer.test, filename, helpers)
    && isAssignmentPredicate(initializer.consequent, filename, handler, helpers)
    && isAssignmentPredicate(initializer.alternate, filename, handler, helpers)
}

const preparesPredicate = (statement, handler, filename, helpers) => {
  const value = expression(statement)
  return statement.type === 'VariableDeclaration' && statement.kind === 'const'
    && value?.type === 'ConditionalExpression' && safeValue(value.test, filename, helpers)
    && isAssignmentPredicate(value.consequent, filename, handler, helpers)
    && isAssignmentPredicate(value.alternate, filename, handler, helpers)
}

const checkStatements = (statements, handler, filename, helpers, policy, concise = false) => {
  const body = concise ? statements[0] : { type: 'BlockStatement', body: statements }
  if (body && helpers.checkGuard({ type: 'ArrowFunctionExpression', params: [], body }, policy)) return true
  for (const [index, statement] of statements.entries()) {
    const terminal = index === statements.length - 1
    const returned = statement.type === 'ReturnStatement' || concise
    const value = expression(statement)
    const call = withoutAwait(value ?? (returned ? statement : undefined))
    const awaitedStatement = statement.type === 'ExpressionStatement' && value?.type === 'AwaitExpression'
    const awaitedResult = statement.type === 'VariableDeclaration' && value?.type === 'AwaitExpression'
    const returnedResult = terminal && returned
    if (returnedResult && responseDelegate(call, handler, filename, helpers)) return true
    if (predicateDecision(statement, handler, filename, helpers)) return true
    if (preparesPredicate(statement, handler, filename, helpers)) continue
    if (['ExpressionStatement', 'VariableDeclaration'].includes(statement.type) && awaitedAuthority(expression(statement), policy, helpers)) return true
    if (conditionalAuthority(expression(statement), filename, helpers, policy)) return true
    if (terminal && (returned || awaitedStatement)
      && exactCall(call, filename, helpers, callDelegates) && correctDelegateOperation(call, filename, helpers)
      && helpers.isHandlerEvent(call.arguments[0], handler)
      && call.arguments.slice(1).every(argument => safeValue(argument, filename, helpers))) return true
    if ((returnedResult || awaitedResult) && exactCall(call, filename, helpers, { 'server/utils/fresh-read-snapshot': ['executeFreshReadSnapshot'] })
      && helpers.isHandlerEvent(call.arguments[0], handler) && call.arguments.length >= 2 && call.arguments.length <= 3
      && safeValue(call.arguments[2], filename, helpers)) return checkSnapshot(call.arguments[1], handler, filename, helpers, policy)
    if (isGuardedCallback(call, filename, handler, helpers)
      && (returnedResult || awaitedResult)) return true
    if (expression(statement)?.type === 'AwaitExpression' && checkLocalAuthorization(call, handler, filename, helpers, policy)) return true
    if (statement.type === 'TryStatement' && !statement.finalizer && catchOnlyDenies(statement.handler, handler, filename, helpers)
      && checkStatements(statement.block.body, handler, filename, helpers, policy)) return true
    if (statement.type === 'IfStatement' && !statement.alternate && preliminaryAuthority(statement, handler, filename, helpers, policy)) continue
    if (statement.type === 'IfStatement' && safeValue(statement.test, filename, helpers)) {
      const consequent = block(statement.consequent)
      const alternative = block(statement.alternate)
      const yes = checkStatements(consequent, handler, filename, helpers, policy)
      const no = checkStatements(alternative, handler, filename, helpers, policy)
      if (yes && no) return true
      const onlyDenials = statements => statements.every(item => denial(item, handler, filename, helpers))
      if ((yes && onlyDenials(alternative)) || (no && onlyDenials(consequent))) continue
    }
    if (terminal && returned) {
      const callback = transactionCallback(call, handler, helpers)
      if (callback) return checkFreshTransaction(callback, handler, filename, helpers, policy)
    }
    if (!checkBeforeGuard(statement, handler, filename, helpers)) return false
  }
  return false
}

const checkLocalAuthorization = (call, handler, filename, helpers, policy) => {
  if (call?.type !== 'CallExpression' || call.optional || !call.arguments.length
    || !helpers.isHandlerEvent(call.arguments[0], handler)
    || !call.arguments.slice(1).every(argument => safeValue(argument, filename, helpers))) return false
  const local = constDeclarator(call.callee, helpers)?.init
  return callbackValue(local) && helpers.checkGuard(local, policy, local)
}

const checkFreshTransaction = (callback, handler, filename, helpers, policy) => {
  if (!callbackValue(callback)) return false
  if (checkStatements(block(callback.body), handler, filename, helpers, policy, callback.body.type !== 'BlockStatement')) return true
  const call = withoutAwait(callback.body)
  if (call?.type !== 'CallExpression' || call.optional || call.arguments.length !== 2 || callback.params.length !== 1) return false
  const [database, authentication] = call.arguments
  const fresh = withoutAwait(authentication)
  const transactionBinding = scopedVariable(database, helpers)?.defs[0]
  if (transactionBinding?.type !== 'Parameter' || transactionBinding.node !== callback
    || !exactCall(fresh, filename, helpers, { 'server/auth/authorize': ['requireFreshAuthContext'] })
    || authentication.type !== 'AwaitExpression' || fresh.arguments.length !== 2
    || !helpers.isHandlerEvent(fresh.arguments[0], handler)
    || scopedVariable(fresh.arguments[1], helpers)?.defs[0] !== transactionBinding) return false
  const local = constDeclarator(call.callee, helpers)?.init
  return callbackValue(local) && helpers.checkGuard(local, policy)
}

const checkRoute = (handler, filename, helpers) => checkStatements(block(handler.body), handler, filename, helpers, ordinaryPolicy(filename), handler.body.type !== 'BlockStatement')

export default createAuthorizationGuard({
  selectPolicy: filename => {
    const path = routePath(filename)
    if (!path.startsWith('server/api/') || publicRoutes.has(path)) return
    if (path === 'server/api/auth/[...auth].ts') {
      return { checkDelegate: (handler, helpers) => checkBetterAuth(handler, filename, helpers), messageId: 'missing' }
    }
    if (path === 'server/api/[...path].ts') {
      return {
        checkDelegate: (handler, helpers) => block(handler.body).length === 1
          && denial(block(handler.body)[0], handler, filename, helpers),
        messageId: 'missing'
      }
    }
    return {
      ...ordinaryPolicy(filename),
      matchesHandlerDelegate: binding => bindingIs(binding, filename, handlerDelegates) && namedDelegateMethod(binding, filename),
      checkDelegate: (handler, helpers) => checkRoute(handler, filename, helpers),
      messageId: 'missing'
    }
  },
  messages: { missing: 'Await an imported authorization guard with the current event before protected work, or use a verified route delegate.' }
})
