export class ServiceError extends Error {
  readonly status: number;
  readonly details?: unknown;

  constructor(status: number, message: string, details?: unknown) {
    super(message);
    this.name = 'ServiceError';
    this.status = status;
    this.details = details;
    Object.setPrototypeOf(this, ServiceError.prototype);
  }
}

/**
 * Maps any error caught at a Route Handler boundary to a structured JSON response.
 * Preserves `{ success: false, error: string, details?: unknown }` envelope.
 */
export function handleRouteError(err: unknown) {
  if (err instanceof ServiceError) {
    return {
      status: err.status,
      body: {
        success: false,
        error: err.message,
        ...(err.details !== undefined ? { details: err.details } : {}),
      },
    };
  }

  // Handle SyntaxError (malformed JSON payload)
  if (err instanceof SyntaxError) {
    return {
      status: 400,
      body: {
        success: false,
        error: 'Format data JSON tidak valid',
      },
    };
  }

  // Check for common error shapes or Supabase PostgREST error codes
  if (err && typeof err === 'object') {
    const errorObj = err as Record<string, unknown>;
    if (errorObj.code === '23505') {
      return {
        status: 409,
        body: {
          success: false,
          error: 'Data sudah ada atau terjadi duplikasi (konflik unik)',
        },
      };
    }
  }

  // Log unexpected errors on server
  console.error('[Route Handler Error]:', err);

  return {
    status: 500,
    body: {
      success: false,
      error: 'Terjadi kesalahan internal pada server',
    },
  };
}
