import { defineEventHandler } from 'h3'
import { deleteAgencyDataCollection } from '~~/server/utils/data-collection-agency-routes'

export default defineEventHandler(deleteAgencyDataCollection)
