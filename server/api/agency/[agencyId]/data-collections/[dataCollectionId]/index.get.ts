import { defineEventHandler } from 'h3'
import { getAgencyDataCollection } from '~~/server/utils/data-collection-agency-routes'

export default defineEventHandler(getAgencyDataCollection)
