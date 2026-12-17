// field: el campo del formulario que causa el error, para marcarlo y llevar el foco allí.
export type FailureDetail = { message: string; field?: string }
export type Failure = { data: null; error: FailureDetail }
export type Result<T> = { data: T; error: null } | Failure

export const failure = (message: string, field?: string): Failure => ({
  data: null,
  error: field ? { message, field } : { message },
})
export const success = <T>(data: T): Result<T> => ({ data, error: null })
