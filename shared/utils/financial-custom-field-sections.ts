import type { AssignedAgencyCustomFieldDefinition } from '../types/schemas/agreement-custom-fields'

export const financialCustomFieldSectionKey = (field: AssignedAgencyCustomFieldDefinition) => field.section?.id ?? 'unsectioned'
