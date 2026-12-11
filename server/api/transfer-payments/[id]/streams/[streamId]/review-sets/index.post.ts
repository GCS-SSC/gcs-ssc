import { defineEventHandler } from 'h3'
import { streamReviewSetRoute } from '~~/server/utils/stream-review-set-routes'

export default defineEventHandler(async event => await streamReviewSetRoute(event, 'create'))
