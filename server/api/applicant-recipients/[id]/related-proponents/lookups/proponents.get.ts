import { defineEventHandler } from 'h3'
import { lookupRelatedProponents } from '~~/server/utils/proponent-relationships'

export default defineEventHandler(lookupRelatedProponents)
