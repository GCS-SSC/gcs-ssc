import { defineEventHandler } from 'h3'
import { deleteAgreementNote } from '~~/server/utils/agreement-notes'

// eslint-disable-next-line local/require-authorize
export default defineEventHandler(deleteAgreementNote)
