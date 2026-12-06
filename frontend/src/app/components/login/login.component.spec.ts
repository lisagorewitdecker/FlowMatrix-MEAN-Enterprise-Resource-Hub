import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { throwError } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';
import { AuthService } from '../../services/auth.service';
import { LoginComponent } from './login.component';

describe('LoginComponent', () => {
  it('displays the API login message without attempting navigation', async () => {
    const authService = {
      login: vi.fn().mockReturnValue(throwError(() => ({
        error: { message: 'Invalid credentials' }
      })))
    };

    await TestBed.configureTestingModule({
      imports: [LoginComponent],
      providers: [
        provideRouter([]),
        { provide: AuthService, useValue: authService }
      ]
    }).compileComponents();

    const router = TestBed.inject(Router);
    const navigateSpy = vi.spyOn(router, 'navigate');

    const fixture = TestBed.createComponent(LoginComponent);
    const component = fixture.componentInstance;
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('label[for="email"]')?.textContent.trim()).toBe('Email Address');
    component.loginForm.setValue({ email: 'prod@TaktGrid.net', password: 'Password123!' });
    component.onSubmit();

    expect(authService.login).toHaveBeenCalledWith({ email: 'prod@TaktGrid.net', password: 'Password123!' });
    expect(component.errorMessage()).toBe('Invalid credentials');
    expect(navigateSpy).not.toHaveBeenCalled();
  });
});