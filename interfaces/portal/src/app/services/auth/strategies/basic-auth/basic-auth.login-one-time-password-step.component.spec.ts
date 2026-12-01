import { LOCALE_ID } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import {
  provideTanStackQuery,
  QueryClient,
} from '@tanstack/angular-query-experimental';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  ONE_TIME_PASSWORD_EXPIRATION_MS,
  ONE_TIME_PASSWORD_REISSUE_COOLDOWN_MS,
} from '@121-service/src/user/user-one-time-password/user-one-time-password.const';

import { UserApiService } from '~/domains/user/user.api.service';
import { AuthService } from '~/services/auth.service';
import { BasicAuthLoginOneTimePasswordStepComponent } from '~/services/auth/strategies/basic-auth/basic-auth.login-one-time-password-step.component';
import {
  getOneTimePasswordRequestFromSessionStorage,
  setOneTimePasswordRequestInSessionStorage,
} from '~/services/auth/strategies/basic-auth/one-time-password-request-storage';
import { ToastService } from '~/services/toast.service';
import { TrackingService } from '~/services/tracking/tracking.service';

describe('Logging in with a one-time code', () => {
  const email = 'test@example.com';
  const now = new Date('2026-01-01T12:00:00.000Z').getTime();
  let mockAuthService: { login: ReturnType<typeof vi.fn> };
  let mockUserApiService: {
    createLoginOneTimePassword: ReturnType<typeof vi.fn>;
  };
  let mockToastService: { showToast: ReturnType<typeof vi.fn> };

  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(now);
    mockAuthService = { login: vi.fn() };
    mockUserApiService = { createLoginOneTimePassword: vi.fn() };
    mockToastService = { showToast: vi.fn() };

    TestBed.configureTestingModule({
      providers: [
        provideTanStackQuery(new QueryClient()),
        { provide: AuthService, useValue: mockAuthService },
        { provide: UserApiService, useValue: mockUserApiService },
        { provide: ToastService, useValue: mockToastService },
        { provide: TrackingService, useValue: { trackEvent: vi.fn() } },
        { provide: LOCALE_ID, useValue: 'en' },
      ],
    });
  });

  afterEach(() => {
    vi.useRealTimers();
    sessionStorage.clear();
  });

  const createComponent = () => {
    const fixture = TestBed.createComponent(
      BasicAuthLoginOneTimePasswordStepComponent,
    );
    fixture.componentRef.setInput('email', email);
    fixture.componentRef.setInput('oneTimePasswordRequestedAt', now);
    // Runs the effects through which the mutations report their state
    fixture.detectChanges();
    return fixture.componentInstance;
  };

  // Mutations report state changes to their signals on a timer, so let those run
  const flushMutation = () => vi.advanceTimersByTimeAsync(0);

  const renderComponent = async () => {
    const fixture = TestBed.createComponent(
      BasicAuthLoginOneTimePasswordStepComponent,
    );
    fixture.componentRef.setInput('email', email);
    fixture.componentRef.setInput('oneTimePasswordRequestedAt', now);
    fixture.detectChanges();
    // Lets PrimeNG's autofocus run first, like it has long before a user pastes
    await vi.advanceTimersByTimeAsync(0);
    const inputs = (
      fixture.nativeElement as HTMLElement
    ).querySelectorAll<HTMLInputElement>('p-inputotp input');
    return { fixture, inputs };
  };

  const paste = ({
    input,
    text,
  }: {
    input: HTMLInputElement;
    text: string;
  }) => {
    // jsdom has no DataTransfer, and PrimeNG only reads the pasted text
    const pasteEvent = new Event('paste', { bubbles: true, cancelable: true });
    Object.defineProperty(pasteEvent, 'clipboardData', {
      value: { getData: () => text },
    });
    input.focus();
    input.dispatchEvent(pasteEvent);
  };

  it('should count down the remaining time and stop at zero once the code has expired', async () => {
    // Arrange
    const component = createComponent();

    // Act & Assert
    await vi.advanceTimersByTimeAsync(ONE_TIME_PASSWORD_EXPIRATION_MS - 1_000);
    expect(component.oneTimePasswordRemainingMs()).toBe(1_000);

    await vi.advanceTimersByTimeAsync(2_000);
    expect(component.oneTimePasswordRemainingMs()).toBe(0);
  });

  it('should count down the seconds until a new code can be requested', async () => {
    // Arrange
    const component = createComponent();

    // Act & Assert
    expect(component.cooldownRemainingSeconds()).toBe(
      ONE_TIME_PASSWORD_REISSUE_COOLDOWN_MS / 1_000,
    );

    await vi.advanceTimersByTimeAsync(
      ONE_TIME_PASSWORD_REISSUE_COOLDOWN_MS - 1_000,
    );
    expect(component.cooldownRemainingSeconds()).toBe(1);

    await vi.advanceTimersByTimeAsync(1_000);
    expect(component.cooldownRemainingSeconds()).toBe(0);
  });

  it('should keep the expiry and the cooldown countdowns in step when the code was requested part-way through a second', () => {
    // Arrange
    const fixture = TestBed.createComponent(
      BasicAuthLoginOneTimePasswordStepComponent,
    );
    fixture.componentRef.setInput('email', email);

    // Act
    fixture.componentRef.setInput('oneTimePasswordRequestedAt', now - 400);
    fixture.detectChanges();

    // Assert
    const component = fixture.componentInstance;
    expect(component.oneTimePasswordRemainingMs()).toBe(
      ONE_TIME_PASSWORD_EXPIRATION_MS,
    );
    expect(component.cooldownRemainingSeconds()).toBe(
      ONE_TIME_PASSWORD_REISSUE_COOLDOWN_MS / 1_000,
    );
  });

  it('should clear the code and the login error, confirm with a toast, and report the request, when a new code is requested', async () => {
    // Arrange
    mockAuthService.login.mockRejectedValue(new Error('Invalid code'));
    mockUserApiService.createLoginOneTimePassword.mockResolvedValue(undefined);
    const component = createComponent();
    const oneTimePasswordRequested = vi.fn();
    component.oneTimePasswordRequested.subscribe(oneTimePasswordRequested);
    component.formGroup.setValue({ oneTimePassword: 'ABC123' });
    component.loginMutation.mutate({ oneTimePassword: 'ABC123' });
    await flushMutation();

    // Act
    component.requestNewOneTimePasswordMutation.mutate();
    await flushMutation();

    // Assert
    expect(component.formGroup.getRawValue()).toEqual({ oneTimePassword: '' });
    expect(component.loginMutation.isError()).toBe(false);
    expect(mockToastService.showToast).toHaveBeenCalledWith({
      detail: `We've sent a new code to ${email}.`,
    });
    expect(oneTimePasswordRequested).toHaveBeenCalledWith({ email });
  });

  it('should forget the request time once the code is used to log in', async () => {
    // Arrange
    mockAuthService.login.mockResolvedValue(undefined);
    setOneTimePasswordRequestInSessionStorage({ email, requestedAt: now });
    const component = createComponent();

    // Act
    component.loginMutation.mutate({ oneTimePassword: 'ABC123' });
    await flushMutation();

    // Assert
    expect(getOneTimePasswordRequestFromSessionStorage()).toBeUndefined();
  });

  it('should clear the login error once the code is edited', async () => {
    // Arrange
    mockAuthService.login.mockRejectedValue(new Error('Invalid code'));
    const component = createComponent();
    component.loginMutation.mutate({ oneTimePassword: 'ABC123' });
    await flushMutation();
    expect(component.loginMutation.isError()).toBe(true);

    // Act
    component.onOneTimePasswordChange({
      originalEvent: new Event('input'),
      value: 'ABC12',
    });
    await flushMutation();

    // Assert
    expect(component.loginMutation.isError()).toBe(false);
  });

  it.each([
    { description: 'a complete code', text: 'ABC123' },
    // PrimeNG keeps one character more than the boxes hold
    {
      description: 'a complete code with a trailing newline',
      text: 'ABC123\n',
    },
  ])(
    'should log in exactly once when $description is pasted',
    async ({ text }) => {
      // Arrange
      mockAuthService.login.mockResolvedValue(undefined);
      const { fixture, inputs } = await renderComponent();

      // Act
      paste({ input: inputs[0], text });
      fixture.detectChanges();
      await flushMutation();

      // Assert
      expect(fixture.componentInstance.formGroup.getRawValue()).toEqual({
        oneTimePassword: text,
      });
      expect(document.activeElement).toBe(inputs[5]);
      expect(mockAuthService.login).toHaveBeenCalledExactlyOnceWith(
        expect.objectContaining({ oneTimePassword: text }),
        undefined,
      );
    },
  );

  it('should move the focus to the next empty box without logging in when part of a code is pasted', async () => {
    // Arrange
    const { fixture, inputs } = await renderComponent();

    // Act
    paste({ input: inputs[0], text: 'ABC' });
    fixture.detectChanges();
    await flushMutation();

    // Assert
    expect(fixture.componentInstance.formGroup.getRawValue()).toEqual({
      oneTimePassword: 'ABC',
    });
    expect(document.activeElement).toBe(inputs[3]);
    expect(mockAuthService.login).not.toHaveBeenCalled();
  });

  it('should keep the code from being edited while logging in', async () => {
    // Arrange
    mockAuthService.login.mockReturnValue(new Promise(() => undefined));
    const fixture = TestBed.createComponent(
      BasicAuthLoginOneTimePasswordStepComponent,
    );
    fixture.componentRef.setInput('email', email);
    fixture.componentRef.setInput('oneTimePasswordRequestedAt', now);
    fixture.detectChanges();

    // Act
    fixture.componentInstance.loginMutation.mutate({
      oneTimePassword: 'ABC123',
    });
    await flushMutation();
    fixture.detectChanges();

    // Assert
    const inputs = (
      fixture.nativeElement as HTMLElement
    ).querySelectorAll<HTMLInputElement>('p-inputotp input');
    expect(inputs).toHaveLength(6);
    inputs.forEach((input) => {
      expect(input.readOnly).toBe(true);
    });
  });

  it.each([
    { shortcut: 'Enter', modifier: {} },
    { shortcut: 'Ctrl+Enter', modifier: { ctrlKey: true } },
    { shortcut: 'Cmd+Enter', modifier: { metaKey: true } },
  ])(
    'should not log in twice when $shortcut is pressed while already logging in',
    async ({ modifier }) => {
      // Arrange
      mockAuthService.login.mockReturnValue(new Promise(() => undefined));
      const { fixture, inputs } = await renderComponent();
      paste({ input: inputs[0], text: 'ABC123' });
      fixture.detectChanges();
      await flushMutation();

      // Act
      // PrimeNG only blocks Enter in a box without selected text, unlike the
      // last box, which the focus move selected
      inputs[0].dispatchEvent(
        new KeyboardEvent('keydown', {
          key: 'Enter',
          bubbles: true,
          cancelable: true,
          ...modifier,
        }),
      );
      await flushMutation();

      // Assert
      expect(mockAuthService.login).toHaveBeenCalledOnce();
    },
  );
});
