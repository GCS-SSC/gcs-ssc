import type { AssignableEntityType } from '~~/shared/types/database'
import {
  ENTITY_AUTHORIZATION_POLICIES,
  type AssignableEntityMetadata
} from '~~/shared/utils/entity-assignments'

export type EntityAuthorizationPolicy = AssignableEntityMetadata
export const getEntityAuthorizationPolicy = (entityType: AssignableEntityType): EntityAuthorizationPolicy =>
  ENTITY_AUTHORIZATION_POLICIES[entityType]
