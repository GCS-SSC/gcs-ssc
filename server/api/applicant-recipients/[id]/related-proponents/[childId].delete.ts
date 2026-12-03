import { defineEventHandler } from 'h3'
import { mutateProponentRelationship } from '~~/server/utils/proponent-relationships'

// eslint-disable-next-line local/require-authorize
export default defineEventHandler(event => mutateProponentRelationship(event, 'remove'))
