import { ERROR_STATUS } from './validation.ts';

/** An error that is safe to show to the client (machine-readable `code`). */
export class HttpError extends Error {
  readonly status: number;
  readonly code: string;
  constructor(status: number, code: string, message: string = code) {
    super(message);
    this.name = 'HttpError';
    this.status = status;
    this.code = code;
  }

  static fromCode(code: string): HttpError {
    return new HttpError(ERROR_STATUS[code] ?? 500, code);
  }
}
