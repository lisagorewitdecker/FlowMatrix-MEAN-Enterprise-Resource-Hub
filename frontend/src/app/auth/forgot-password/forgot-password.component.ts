import { Component, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { AuthService } from '../../services/auth.service';

@Component({
  selector: 'app-forgot-password',
  standalone: true,
  imports: [CommonModule, ReactiveFormsModule, RouterLink],
  template: `
    <div class="mx-auto max-w-md p-6">
      <h1 class="text-2xl font-semibold mb-2">Forgot Password</h1>
      <p class="text-sm text-gray-600 mb-6">
        Enter your account email and we will send a single-use reset link valid for 1 hour.
      </p>

      @if (submittedMessage()) {
        <div role="status" class="rounded border border-green-300 bg-green-50 p-4 text-sm text-green-900 mb-4">
          {{ submittedMessage() }}
        </div>
      }

      @if (errorMessage()) {
        <div role="alert" class="rounded border border-red-300 bg-red-50 p-4 text-sm text-red-900 mb-4">
          {{ errorMessage() }}
        </div>
      }

      <form [formGroup]="form" (ngSubmit)="onSubmit()" class="space-y-4">
        <div>
          <label for="email" class="block text-sm font-medium mb-1">Email address</label>
          <input
            id="email"
            type="email"
            formControlName="email"
            autocomplete="email"
            class="w-full rounded border px-3 py-2"
            placeholder="you@example.com"
          />
        </div>

        <button
          type="submit"
          [disabled]="form.invalid || loading()"
          class="w-full rounded bg-blue-600 px-4 py-2 text-white disabled:opacity-50"
        >
          {{ loading() ? 'Sending link...' : 'Send reset link' }}
        </button>
      </form>

      <div class="mt-4 text-sm">
        <a routerLink="/login" class="text-blue-600 hover:underline">Back to sign in</a>
      </div>
    </div>
  `,
})
export class ForgotPasswordComponent {
  private readonly fb = inject(FormBuilder);
  private readonly authService = inject(AuthService);

  readonly loading = signal(false);
  readonly submittedMessage = signal<string | null>(null);
  readonly errorMessage = signal<string | null>(null);

  readonly form = this.fb.nonNullable.group({
    email: ['', [Validators.required, Validators.email]],
  });

  onSubmit(): void {
    if (this.form.invalid || this.loading()) return;

    this.loading.set(true);
    this.errorMessage.set(null);

    const email = this.form.getRawValue().email;
    this.authService.forgotPassword(email).subscribe({
      next: (res) => {
        this.submittedMessage.set(
          res.message || 'If an account matches that email, a password reset link has been sent.'
        );
        this.loading.set(false);
      },
      error: (err: { error?: { message?: string } }) => {
        this.errorMessage.set(err?.error?.message || 'Unable to process request right now.');
        this.loading.set(false);
      },
    });
  }
}
