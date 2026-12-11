import { defineEventHandler } from 'h3'
import { listAssignmentManagement } from '~~/server/utils/assignment-management-queries'

export default defineEventHandler(async event => await listAssignmentManagement(event))
