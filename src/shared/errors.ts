export type ErrorStatus = 400 | 401 | 404 | 409 | 422 | 502

export class AppError extends Error {
  constructor(
    readonly status: ErrorStatus,
    readonly code: string,
    message: string
  ) {
    super(message)
    this.name = "AppError"
  }
}

export const notFound = (what: string) => new AppError(404, "not_found", `${what} was not found.`)
