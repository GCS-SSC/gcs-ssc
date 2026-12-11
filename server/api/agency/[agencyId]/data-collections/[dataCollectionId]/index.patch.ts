import { defineEventHandler } from 'h3'
import { patchAgencyDataCollection } from '~~/server/utils/data-collection-agency-routes'

export default defineEventHandler(patchAgencyDataCollection)
