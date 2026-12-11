import { defineEventHandler } from 'h3'
import { updateProponentNote } from '~~/server/utils/proponent-notes'

export default defineEventHandler(updateProponentNote)
