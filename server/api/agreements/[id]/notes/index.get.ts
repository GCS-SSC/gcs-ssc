import { defineEventHandler } from 'h3'
import { listAgreementNotes } from '~~/server/utils/agreement-notes'

// eslint-disable-next-line local/require-authorize
export default defineEventHandler(listAgreementNotes)
