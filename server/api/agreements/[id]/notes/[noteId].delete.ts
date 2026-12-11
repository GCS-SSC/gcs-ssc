import { defineEventHandler } from 'h3'
import { deleteAgreementNote } from '~~/server/utils/agreement-notes'

export default defineEventHandler(deleteAgreementNote)
