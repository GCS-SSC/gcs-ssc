import { defineEventHandler } from 'h3'
import { createProponentRelationship } from '~~/server/utils/proponent-relationships'

// eslint-disable-next-line local/require-authorize
export default defineEventHandler(createProponentRelationship)
