import { isPositivePostgresBigintText } from '~~/shared/utils/database-id'

export const isDecimalDatabaseId = (value: string | undefined): value is string =>
  typeof value === 'string' && isPositivePostgresBigintText(value)
