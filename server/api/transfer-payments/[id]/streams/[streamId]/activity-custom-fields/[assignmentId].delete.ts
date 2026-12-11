import { defineEventHandler } from 'h3'
import { streamFieldAssignmentRoute } from '~~/server/utils/stream-field-assignment-routes'

export default defineEventHandler(async event => await streamFieldAssignmentRoute(event, 'delete', 'activity'))
