import { defineEventHandler, getRouterParam } from 'h3'
import { listFieldTooltips } from '~~/server/utils/field-tooltip'

export default defineEventHandler(event => listFieldTooltips(event, getRouterParam(event, 'agencyId') ?? ''))
