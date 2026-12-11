import { defineEventHandler } from 'h3'
import { retireAgencyDataCollection } from '~~/server/utils/data-collection-agency-routes'

export default defineEventHandler(retireAgencyDataCollection)
