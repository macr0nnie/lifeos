/** Every API error has this shape, so the web app (and later the phone) handles them one way. */
export type ApiErrorCode =
  | 'bad_request'
  | 'unauthorized'
  | 'forbidden'
  | 'not_found'
  | 'conflict'
  | 'rate_limited'
  | 'upstream'
  | 'internal';

export interface ApiError {
  error: { code: ApiErrorCode; message: string; details?: unknown };
}

export const apiError = (code: ApiErrorCode, message: string, details?: unknown): ApiError => ({
  error: details === undefined ? { code, message } : { code, message, details },
});
