import { defineEventHandler } from 'h3'
import { streamWorkflowRoute } from '~~/server/utils/stream-workflow-routes'

export default defineEventHandler(async event => await streamWorkflowRoute(event, 'create'))
