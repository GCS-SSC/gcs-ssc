import { defineEventHandler } from 'h3'
import { publishAgencyDataCollection } from '~~/server/utils/data-collection-agency-routes'

export default defineEventHandler(publishAgencyDataCollection)
