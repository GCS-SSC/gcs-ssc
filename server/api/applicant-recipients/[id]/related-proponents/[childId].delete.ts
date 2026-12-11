import { defineEventHandler } from 'h3'
import { mutateProponentRelationship } from '~~/server/utils/proponent-relationships'

export default defineEventHandler(event => mutateProponentRelationship(event, 'remove'))
