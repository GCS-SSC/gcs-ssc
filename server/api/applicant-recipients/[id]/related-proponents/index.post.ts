import { defineEventHandler } from 'h3'
import { createProponentRelationship } from '~~/server/utils/proponent-relationships'

export default defineEventHandler(createProponentRelationship)
