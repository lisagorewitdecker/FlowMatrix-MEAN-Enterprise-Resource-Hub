import { HttpInterceptorFn, HttpErrorResponse } from '@angular/common/http';
import { catchError, throwError } from 'rxjs';

const API_UNAVAILABLE_MESSAGE = 'The API server is unavailable. Please try again later.';
const API_NETWORK_ERROR_MESSAGE = 'Unable to reach the API server. Please check your network connection and try again.';

function isApiRequest(url: string): boolean {
  try {
    const pathname = new URL(url, 'http://localhost').pathname;
    return pathname === '/api' || pathname.startsWith('/api/');
  } catch {
    return false;
  }
}

function isHtmlError(error: HttpErrorResponse): boolean {
  const contentType = error.headers.get('content-type') || '';
  const body = typeof error.error === 'string'
    ? error.error
    : typeof error.error?.text === 'string'
      ? error.error.text
      : '';

  return /text\/html/i.test(contentType) || /<\s*(?:!doctype\s+html|html\b|head\b|body\b)/i.test(body);
}

export const errorInterceptor: HttpInterceptorFn = (req, next) => {
  return next(req).pipe(
    catchError((error: HttpErrorResponse) => {
      let errorMsg = 'An unexpected error occurred.';

      if (error.error?.message) {
        errorMsg = error.error.message;
      } else if (isApiRequest(req.url) && error.status === 0) {
        errorMsg = API_NETWORK_ERROR_MESSAGE;
        error = new HttpErrorResponse({
          error: { message: errorMsg },
          headers: error.headers,
          status: error.status,
          statusText: error.statusText,
          url: error.url ?? undefined
        });
      } else if (
        isApiRequest(req.url) &&
        ([404, 502, 503, 504].includes(error.status) || isHtmlError(error))
      ) {
        errorMsg = API_UNAVAILABLE_MESSAGE;
        error = new HttpErrorResponse({
          error: { message: errorMsg },
          headers: error.headers,
          status: error.status,
          statusText: error.statusText,
          url: error.url ?? undefined
        });
      } else if (error.status === 0) {
        errorMsg = 'Unable to connect to the server. Please check your network connection.';
      } else if (error.status === 500) {
        errorMsg = 'Internal server error. Please try again later.';
      }

      // Here you can trigger a global toast notification service (e.g., Angular Material Snackbar or Tailwind Toast)
      console.error(`[Global Error Interceptor]:`, errorMsg);

      // Preserve response metadata while giving API callers a message they can display directly
      return throwError(() => error);
    })
  );
};
