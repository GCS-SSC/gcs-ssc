import { defineEventHandler } from 'h3'
import { agencyReviewSchemaRoute } from '~~/server/utils/agency-review-schema-routes'

export default defineEventHandler(async event => await agencyReviewSchemaRoute(event, 'publish'))
