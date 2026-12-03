import { customAlphabet } from 'nanoid'

const generateSuffix = customAlphabet('abcdefghijklmnopqrstuvwxyz0123456789', 12)

export const createLanguageIndependentCode = (prefix: string) => `${prefix}_${generateSuffix()}`
