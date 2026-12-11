import { defineEventHandler } from 'h3'
import { listAgreementNotes } from '~~/server/utils/agreement-notes'

export default defineEventHandler(listAgreementNotes)
