import type { z } from 'zod'
import { FORM_VALIDATOR_SCHEMA } from '~~/shared/utils/form-requirements'
import { en, frCA } from 'zod/locales'
import { localizeBilingualIssueParams, translateZodIssueMessage } from '~~/shared/utils/zod-i18n'

export const LOCALIZED_VALIDATION_ISSUE = Symbol('localized-validation-issue')

export type LocalizedValidationError = {
  name: string
  message: string
  [LOCALIZED_VALIDATION_ISSUE]?: z.ZodIssue
}

export const useZodI18n = () => {
  const { locale, t } = useI18n()

  const translateMessage = (message: string, issue: z.ZodIssue): string => {
    return translateZodIssueMessage(message, issue, (key, params) => t(
      key,
      localizeBilingualIssueParams(params ?? {}, locale.value === 'fr' ? 'fr' : 'en')
    ))
  }

  const createValidator = <T extends z.ZodType<unknown, unknown>>(schema: T) => {
    const validate = async (state: unknown): Promise<LocalizedValidationError[]> => {
      const localeError = (locale.value === 'fr' ? frCA() : en()).localeError
      const result = await schema.safeParseAsync(state, { error: localeError })

      if (result.success) return []

      return result.error.issues.map(issue => ({
        name: issue.path.join('.'),
        message: translateMessage(issue.message, issue),
        [LOCALIZED_VALIDATION_ISSUE]: issue
      }))
    }
    return Object.assign(validate, { [FORM_VALIDATOR_SCHEMA]: schema })
  }

  return { createValidator, translateMessage }
}
