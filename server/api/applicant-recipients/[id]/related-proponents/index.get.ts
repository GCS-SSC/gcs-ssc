import { defineEventHandler } from 'h3'
import { listProponentRelationships } from '~~/server/utils/proponent-relationships'

export default defineEventHandler(listProponentRelationships)
