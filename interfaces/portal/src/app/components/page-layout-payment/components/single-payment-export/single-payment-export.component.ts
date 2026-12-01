import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  viewChild,
} from '@angular/core';

import { injectMutation } from '@tanstack/angular-query-experimental';
import { MenuItem } from 'primeng/api';

import { ExportType } from '@121-service/src/metrics/enum/export-type.enum';
import { PermissionEnum } from '@121-service/src/user/enum/permission.enum';

import { ButtonMenuComponent } from '~/components/button-menu/button-menu.component';
import { FormDialogComponent } from '~/components/form-dialog/form-dialog.component';
import { AuthService } from '~/services/auth.service';
import { ExportService } from '~/services/export.service';
import { ToastService } from '~/services/toast.service';
import {
  TrackingAction,
  TrackingCategory,
} from '~/services/tracking/tracking.enums';
import { TrackingService } from '~/services/tracking/tracking.service';
import { sanitizeFilename } from '~/utils/sanitize-filename/sanitize-filename';

@Component({
  selector: 'app-single-payment-export',
  imports: [FormDialogComponent, ButtonMenuComponent],
  templateUrl: './single-payment-export.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SinglePaymentExportComponent {
  readonly programId = input.required<string>();
  readonly paymentId = input.required<string>();
  readonly hasExportFileIntegration = input(false);
  readonly paymentTitle = input.required<string>();

  private authService = inject(AuthService);
  private exportService = inject(ExportService);
  private toastService = inject(ToastService);
  private trackingService = inject(TrackingService);

  readonly exportFspPaymentListDialog = viewChild.required<FormDialogComponent>(
    'exportFspPaymentListDialog',
  );
  readonly paymentReportDialog = viewChild.required<FormDialogComponent>(
    'paymentReportDialog',
  );

  ExportType = ExportType;

  readonly fspPaymentListLabel = computed(
    () => $localize`:@@export-fsp-payment-list:Export FSP payment list`,
  );

  readonly exportFspPaymentListMutationData = computed(() => ({
    paymentId: this.paymentId(),
  }));

  exportFspPaymentListMutation = injectMutation(() =>
    this.exportService.getExportFspInstructionsMutation({
      programId: this.programId,
      toastService: this.toastService,
      paymentTitle: this.paymentTitle,
    }),
  );

  readonly paymentReportMutationData = computed(() => ({
    type: 'payments' as const,
    paymentId: this.paymentId(),
    filename: `payments-${sanitizeFilename({ name: this.paymentTitle() })}`,
  }));

  readonly paymentReportLabel = computed(
    () => $localize`:@@payment-report:Payment report`,
  );

  exportByTypeMutation = injectMutation(() =>
    this.exportService.getExportByTypeMutation(
      this.programId,
      this.toastService,
    ),
  );

  readonly canExportPaymentInstructions = computed(() =>
    this.authService.hasPermission({
      programId: this.programId(),
      requiredPermission: PermissionEnum.PaymentFspInstructionREAD,
    }),
  );

  readonly exportOptions = computed<MenuItem[]>(() => [
    {
      label: this.fspPaymentListLabel(),
      visible:
        this.canExportPaymentInstructions() && this.hasExportFileIntegration(),
      command: () => {
        this.trackingService.trackEvent({
          category: TrackingCategory.export,
          action: TrackingAction.selectDropdownOption,
          name: 'fsp-payment-list',
        });
        this.exportFspPaymentListDialog().show({
          trackingEvent: {
            category: TrackingCategory.export,
            action: TrackingAction.clickProceedButton,
            name: 'fsp-payment-list',
          },
        });
      },
    },
    {
      label: this.paymentReportLabel(),
      visible: this.authService.hasAllPermissions({
        programId: this.programId(),
        requiredPermissions: [
          PermissionEnum.PaymentREAD,
          PermissionEnum.PaymentTransactionREAD,
          PermissionEnum.RegistrationPaymentExport,
        ],
      }),
      command: () => {
        this.trackingService.trackEvent({
          category: TrackingCategory.export,
          action: TrackingAction.selectDropdownOption,
          name: 'payment-report',
        });
        this.paymentReportDialog().show({
          trackingEvent: {
            category: TrackingCategory.export,
            action: TrackingAction.clickProceedButton,
            name: 'payment-report',
          },
        });
      },
    },
  ]);
}
