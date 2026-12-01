import {
  ChangeDetectionStrategy,
  Component,
  inject,
  input,
  OnInit,
  output,
} from '@angular/core';
import {
  FormControl,
  FormGroup,
  ReactiveFormsModule,
  Validators,
} from '@angular/forms';

import { AutoFocus } from '@openng/optimus-ui/autofocus';
import { ButtonModule } from '@openng/optimus-ui/button';
import { InputTextModule } from '@openng/optimus-ui/inputtext';
import { injectMutation } from '@tanstack/angular-query-experimental';

import { FormDefaultComponent } from '~/components/form-default/form-default.component';
import { FormFieldWrapperComponent } from '~/components/form-field-wrapper/form-field-wrapper.component';
import { UserApiService } from '~/domains/user/user.api.service';
import { generateFieldErrors } from '~/utils/form-validation';

type LoginEmailStepFormGroup =
  (typeof BasicAuthLoginEmailStepComponent)['prototype']['formGroup'];

@Component({
  selector: 'app-basic-auth-login-email-step',
  imports: [
    InputTextModule,
    ButtonModule,
    AutoFocus,
    FormDefaultComponent,
    ReactiveFormsModule,
    FormFieldWrapperComponent,
  ],
  templateUrl: './basic-auth.login-email-step.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class BasicAuthLoginEmailStepComponent implements OnInit {
  private userApiService = inject(UserApiService);
  readonly email = input.required<string>();
  readonly oneTimePasswordRequested = output<{ email: string }>();
  readonly passwordInstead = output<{ email: string }>();

  formGroup = new FormGroup({
    email: new FormControl('', {
      nonNullable: true,
      // eslint-disable-next-line @typescript-eslint/unbound-method -- https://github.com/typescript-eslint/typescript-eslint/issues/1929#issuecomment-618695608
      validators: [Validators.required, Validators.email],
    }),
  });

  formFieldErrors = generateFieldErrors(this.formGroup);

  requestOneTimePasswordMutation = injectMutation(() => ({
    mutationFn: ({
      email,
    }: ReturnType<LoginEmailStepFormGroup['getRawValue']>) =>
      this.userApiService.createLoginOneTimePassword({ username: email }),
    onSuccess: (_, { email }) => {
      this.oneTimePasswordRequested.emit({ email });
    },
  }));

  ngOnInit(): void {
    this.formGroup.patchValue({ email: this.email() });
  }
}
