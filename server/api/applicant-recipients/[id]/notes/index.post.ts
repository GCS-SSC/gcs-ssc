import { defineEventHandler } from 'h3'
import { createProponentNote } from '~~/server/utils/proponent-notes'

export default defineEventHandler(createProponentNote)
