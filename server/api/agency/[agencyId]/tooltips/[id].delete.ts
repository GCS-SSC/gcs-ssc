import { defineEventHandler, getRouterParam } from 'h3'
import { deleteFieldTooltip } from '~~/server/utils/field-tooltip'

export default defineEventHandler(event => deleteFieldTooltip(event, getRouterParam(event, 'agencyId') ?? '', getRouterParam(event, 'id') ?? ''))
