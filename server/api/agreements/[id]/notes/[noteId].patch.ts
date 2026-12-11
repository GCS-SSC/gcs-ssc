import { defineEventHandler } from 'h3'
import { updateAgreementNote } from '~~/server/utils/agreement-notes'

export default defineEventHandler(updateAgreementNote)
