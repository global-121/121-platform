import { DatePipe } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  signal,
  viewChild,
} from '@angular/core';
import { Router } from '@angular/router';

import {
  Accordion,
  AccordionContent,
  AccordionHeader,
  AccordionPanel,
} from '@openng/optimus-ui/accordion';
import { MenuItem } from '@openng/optimus-ui/api';
import { Button } from '@openng/optimus-ui/button';
import { Dialog } from '@openng/optimus-ui/dialog';
import {
  injectMutation,
  injectQuery,
} from '@tanstack/angular-query-experimental';

import { KoboValidationError } from '@121-service/src/kobo/interfaces/kobo-validation-error.interface';
import { PermissionEnum } from '@121-service/src/user/enum/permission.enum';

import { AppRoutes, ProgramSettingsRoutes } from '~/app-routes.const';
import { CardWithLinkComponent } from '~/components/card-with-link/card-with-link.component';
import { buildKoboFormUrl } from '~/domains/kobo/kobo.helpers';
import { KoboApiService } from '~/domains/kobo/kobo-api.service';
import { KoboConfigurationDialogComponent } from '~/pages/program-settings-registration-data/components/kobo-configuration-dialog/kobo-configuration-dialog.component';
import { KoboImportExistingRegistrationsDialogComponent } from '~/pages/program-settings-registration-data/components/kobo-import-existing-registrations-dialog/kobo-import-existing-registration-dialog.component';
import { KoboIntegrationErrorDialogComponent } from '~/pages/program-settings-registration-data/components/kobo-integration-error-dialog/kobo-integration-error-dialog.component';
import { RequiredAttributesComponent } from '~/pages/program-settings-registration-data/components/required-attributes/required-attributes.component';
import { AuthService } from '~/services/auth.service';
import { ToastService } from '~/services/toast.service';
import { ColorVariant } from '~/utils/color-variant.enum';

@Component({
  selector: 'app-kobo-integration-card',
  imports: [
    CardWithLinkComponent,
    DatePipe,
    KoboConfigurationDialogComponent,
    KoboImportExistingRegistrationsDialogComponent,
    KoboIntegrationErrorDialogComponent,
    Button,
    Accordion,
    AccordionPanel,
    AccordionHeader,
    AccordionContent,
    RequiredAttributesComponent,
    Dialog,
  ],
  templateUrl: './kobo-integration-card.component.html',
  styles: ``,
  providers: [ToastService],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class KoboIntegrationCardComponent {
  readonly programId = input.required<number | string>();
  readonly fspConfigurationCount = input.required<null | number>();
  readonly isKoboIntegrated = input.required<boolean>();

  readonly router = inject(Router);

  private readonly koboApiService = inject(KoboApiService);
  private readonly authService = inject(AuthService);
  private readonly toastService = inject(ToastService);

  readonly koboRefreshErrors = signal<KoboValidationError[]>([]);
  readonly noFspConfiguredDialogVisible = signal(false);

  readonly ColorVariant = ColorVariant;

  readonly koboIntegrationErrorDialog =
    viewChild.required<KoboIntegrationErrorDialogComponent>(
      'koboIntegrationErrorDialog',
    );

  readonly koboConfigurationDialog =
    viewChild.required<KoboConfigurationDialogComponent>(
      'koboConfigurationDialog',
    );

  readonly koboImportExistingDialog =
    viewChild.required<KoboImportExistingRegistrationsDialogComponent>(
      'koboImportExistingDialog',
    );

  readonly koboIntegration = injectQuery(() => ({
    ...this.koboApiService.getKoboIntegration(this.programId)(),
    enabled: !!this.programId(),
  }));

  readonly titleColoredChipLabel = computed(() =>
    this.isKoboIntegrated() ? $localize`Linked` : undefined,
  );

  readonly canUpdateKoboIntegration = computed(() =>
    this.authService.hasPermission({
      programId: this.programId(),
      requiredPermission: PermissionEnum.ProgramKoboUPDATE,
    }),
  );

  readonly canSelectFsps = computed(() =>
    this.authService.hasPermission({
      programId: this.programId(),
      requiredPermission: PermissionEnum.ProgramUPDATE,
    }),
  );

  readonly externalFormUrl = computed<null | string>(() => {
    const koboIntegrationData = this.koboIntegration.data();
    if (!koboIntegrationData) {
      return null;
    }

    return buildKoboFormUrl({
      serverUrl: koboIntegrationData.url,
      assetUid: koboIntegrationData.assetUid,
    });
  });

  readonly refreshKoboFormMutation = injectMutation(() => ({
    mutationFn: () => this.koboApiService.refreshKoboForm(this.programId),
    onSuccess: (result) => {
      if (result.updated) {
        this.toastService.showToast({
          detail: $localize`Integration updated successfully.`,
        });
        return;
      }
      this.toastService.showToast({
        severity: 'info',
        summary: $localize`:@@generic-info:Info`,
        detail: $localize`Integration is already up to date.`,
      });
    },
    onError: (errorResponse: Error) => {
      const cause = errorResponse.cause as {
        error?: { errors?: KoboValidationError[] };
      };
      const errors = cause.error?.errors;

      // If the error contains Kobo validation errors, we want to show them in the KoboIntegrationErrorDialog.
      if (Array.isArray(errors) && errors.length > 0) {
        this.koboRefreshErrors.set(errors);
        this.koboIntegrationErrorDialog().show();
      }

      this.toastService.showToast({
        severity: 'error',
        detail: $localize`Integration update unsuccessful. Please try again.`,
      });
    },
  }));

  readonly menuItems = computed<MenuItem[]>(() => [
    {
      label: $localize`Reconfigure`,
      command: () => {
        this.koboConfigurationDialog().show();
      },
    },
    {
      label: $localize`Refresh link`,
      command: () => {
        this.refreshKoboFormMutation.mutate();
      },
    },
    {
      label: $localize`Import existing reg.`,
      command: () => {
        this.koboImportExistingDialog().show();
      },
    },
  ]);

  readonly writableMenuItems = computed<MenuItem[]>(() =>
    this.canUpdateKoboIntegration() ? this.menuItems() : [],
  );

  public openConfigurationDialog(): void {
    this.koboConfigurationDialog().show();
  }

  public handleCardClicked(): void {
    if (this.isKoboIntegrated()) {
      return;
    }

    const fspConfigurationCount = this.fspConfigurationCount();

    // Do not act while the FSP configuration count is unknown (loading or failed).
    if (fspConfigurationCount === null) {
      return;
    }

    if (fspConfigurationCount === 0) {
      this.noFspConfiguredDialogVisible.set(true);
      return;
    }

    if (!this.canUpdateKoboIntegration()) {
      this.toastService.showToast({
        severity: 'warn',
        detail: $localize`You do not have permission to configure Kobo integration`,
      });
      return;
    }

    this.openConfigurationDialog();
  }

  async handleOnSelectFspsClick(): Promise<void> {
    this.noFspConfiguredDialogVisible.set(false);
    await this.router.navigate([
      '/',
      AppRoutes.program,
      this.programId(),
      AppRoutes.programSettings,
      ProgramSettingsRoutes.Fsp,
    ]);
  }
}
