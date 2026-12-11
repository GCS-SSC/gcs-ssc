import { defineEventHandler } from 'h3'
import { deleteProponentNote } from '~~/server/utils/proponent-notes'

export default defineEventHandler(deleteProponentNote)
