import { defineEventHandler } from 'h3'
import { streamReferenceDefinitionLookup } from '~~/server/utils/stream-reference-definition-lookups'

export default defineEventHandler(async event => await streamReferenceDefinitionLookup(event, 'cost-category-line-items'))
