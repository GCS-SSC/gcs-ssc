import type { ComputedRef, InjectionKey } from 'vue'
import type { FormFieldRequirement } from '~~/shared/utils/form-requirements'

export interface FormRequirementContext {
  state: ComputedRef<unknown>
  disabled: ComputedRef<boolean>
  resolve: (path: string) => FormFieldRequirement
}

export const fieldRequirementKey: InjectionKey<ComputedRef<boolean>> = Symbol('field-requirement')
export const formRequirementKey: InjectionKey<FormRequirementContext> = Symbol('form-requirements')

export const fieldLabelKey: InjectionKey<ComputedRef<string | undefined>> = Symbol('field-label')
