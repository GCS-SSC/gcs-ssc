import { defineEventHandler } from 'h3'
import { listAgencyDataCollections } from '~~/server/utils/data-collection-agency-routes'

export default defineEventHandler(listAgencyDataCollections)
