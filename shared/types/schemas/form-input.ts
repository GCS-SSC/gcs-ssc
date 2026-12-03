import { z } from 'zod'

export const RequiredDateSchema = z.preprocess(
  value => value === null || value === '' ? undefined : value,
  z.coerce.date({ error: 'validation.required' })
).meta({ formRequired: true })
