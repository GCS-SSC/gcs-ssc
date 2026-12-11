import { defineEventHandler } from 'h3'
import { createAgencyDataCollection } from '~~/server/utils/data-collection-agency-routes'

export default defineEventHandler(createAgencyDataCollection)
