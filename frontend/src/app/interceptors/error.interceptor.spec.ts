import { HttpClient, HttpHeaders, provideHttpClient, withInterceptors } from '@angular/common/http';
import { provideHttpClientTesting, HttpTestingController } from '@angular/common/http/testing';
import { HttpErrorResponse } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { errorInterceptor } from './error.interceptor';

describe('errorInterceptor', () => {
  let http: HttpClient;
  let httpTesting: HttpTestingController;
  let consoleError: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(withInterceptors([errorInterceptor])),
        provideHttpClientTesting()
      ]
    });
    http = TestBed.inject(HttpClient);
    httpTesting = TestBed.inject(HttpTestingController);
    consoleError = vi.spyOn(console, 'error').mockImplementation(() => undefined);
  });

  afterEach(() => {
    httpTesting.verify();
    consoleError.mockRestore();
  });

  it('replaces an HTML API 404 with a user-facing message and preserves response metadata', () => {
    let responseError: HttpErrorResponse | undefined;

    http.post('/api/auth/signup', {}).subscribe({ error: (error: HttpErrorResponse) => responseError = error });
    httpTesting.expectOne('/api/auth/signup').flush('<!doctype html><html><body>Not Found</body></html>', {
      status: 404,
      statusText: 'Not Found',
      headers: new HttpHeaders({ 'content-type': 'text/html' })
    });

    expect(responseError).toBeInstanceOf(HttpErrorResponse);
    expect(responseError?.status).toBe(404);
    expect(responseError?.statusText).toBe('Not Found');
    expect(responseError?.url).toBe('/api/auth/signup');
    expect(responseError?.headers.get('content-type')).toBe('text/html');
    expect(responseError?.error.message).toBe('The API server is unavailable. Please try again later.');
    expect(consoleError).toHaveBeenCalledWith(
      '[Global Error Interceptor]:',
      'The API server is unavailable. Please try again later.'
    );
  });

  it('passes through an API error that already has a server message', () => {
    const serverError = { success: false, message: 'Invalid credentials' };
    let responseError: HttpErrorResponse | undefined;

    http.post('/api/auth/login', {}).subscribe({ error: (error: HttpErrorResponse) => responseError = error });
    httpTesting.expectOne('/api/auth/login').flush(serverError, {
      status: 400,
      statusText: 'Bad Request'
    });

    expect(responseError?.status).toBe(400);
    expect(responseError?.error).toBe(serverError);
    expect(responseError?.error.message).toBe('Invalid credentials');
    expect(consoleError).toHaveBeenCalledWith('[Global Error Interceptor]:', 'Invalid credentials');
  });

  it('wraps API network errors with a readable server connection message', () => {
    let responseError: HttpErrorResponse | undefined;

    http.get('/api/projects').subscribe({ error: (error: HttpErrorResponse) => responseError = error });
    httpTesting.expectOne('/api/projects').error(new ProgressEvent('error'));

    expect(responseError?.status).toBe(0);
    expect(responseError?.url).toBe('/api/projects');
    expect(responseError?.error.message).toBe(
      'Unable to reach the API server. Please check your network connection and try again.'
    );
  });
});