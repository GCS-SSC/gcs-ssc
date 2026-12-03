import type { AssessmentCalculationExpression } from '~~/shared/types/schemas/assessment/calculation'

export const createDefaultAssessmentCalculationExpression = (
  kind: AssessmentCalculationExpression['kind'],
  options: {
    depth: number
    defaultHelperField: string
  }
): AssessmentCalculationExpression => {
  if (options.depth === 0 || kind === 'operation') {
    return {
      kind: 'operation',
      operator: 'sum',
      args: [{ kind: 'number', value: 0 }]
    }
  }

  if (kind === 'number') {
    return { kind: 'number', value: 0 }
  }

  if (kind === 'boolean') {
    return { kind: 'boolean', value: false }
  }

  if (kind === 'answer') {
    return {
      kind: 'answer',
      section: '',
      subsection: '',
      question: ''
    }
  }

  if (kind === 'helper') {
    return {
      kind: 'helper',
      field: options.defaultHelperField
    }
  }

  return {
    kind: 'operation',
    operator: 'sum',
    args: [{ kind: 'number', value: 0 }]
  }
}
