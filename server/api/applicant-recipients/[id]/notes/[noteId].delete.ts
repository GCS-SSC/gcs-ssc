import { defineEventHandler } from 'h3'
import { deleteProponentNote } from '~~/server/utils/proponent-notes'

// eslint-disable-next-line local/require-authorize
export default defineEventHandler(deleteProponentNote)
