import { defineEventHandler } from 'h3'
import { listProponentNotes } from '~~/server/utils/proponent-notes'

// eslint-disable-next-line local/require-authorize
export default defineEventHandler(listProponentNotes)
