import { defineEventHandler } from 'h3'
import { listProponentNotes } from '~~/server/utils/proponent-notes'

export default defineEventHandler(listProponentNotes)
