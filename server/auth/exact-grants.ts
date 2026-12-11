import type { AuthorizationAction } from '~~/shared/auth/actions'

export type ExactAuthorizationGrantSource = 'assignment' | 'approval'

export type ExactEntityTarget<EntityType extends string = string> = {
  entityType: EntityType
  entityId: string
}

export type ExactEntityGrant<EntityType extends string = string> = {
  source: ExactAuthorizationGrantSource
  entityType: EntityType
  entityId: string
  actions: ReadonlySet<AuthorizationAction>
}

export const exactEntityGrantAllows = <EntityType extends string>(
  grant: ExactEntityGrant<EntityType>,
  entityType: EntityType,
  entityId: string,
  action: AuthorizationAction
): boolean => grant.entityType === entityType
  && String(grant.entityId) === String(entityId)
  && grant.actions.has(action)
