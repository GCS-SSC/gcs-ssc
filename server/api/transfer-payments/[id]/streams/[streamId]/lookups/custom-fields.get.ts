import { defineEventHandler } from 'h3'
import { streamDefinitionLookup } from '~~/server/utils/stream-definition-lookups'

export default defineEventHandler(async event => await streamDefinitionLookup(event, 'custom-fields'))
