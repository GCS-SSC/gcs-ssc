import { defineEventHandler } from 'h3'
import { createAgreementNote } from '~~/server/utils/agreement-notes'

export default defineEventHandler(createAgreementNote)
