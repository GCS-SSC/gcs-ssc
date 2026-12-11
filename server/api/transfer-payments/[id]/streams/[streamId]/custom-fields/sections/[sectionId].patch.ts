import { defineEventHandler } from 'h3'
import { streamCustomFieldSectionRoute } from '~~/server/utils/stream-custom-field-routes'

export default defineEventHandler(async event => await streamCustomFieldSectionRoute(event, 'update'))
