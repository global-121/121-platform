import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
} from '@angular/core';

import { injectQuery } from '@tanstack/angular-query-experimental';

import { PermissionEnum } from '@121-service/src/user/enum/permission.enum';

import { CardGridComponent } from '~/components/card-grid/card-grid.component';
import { AppInfoCardComponent } from '~/components/info-card/info-card.component';
import {
  NotificationBannerComponent,
  NotificationBannerContent,
} from '~/components/notification-banner/notification-banner.component';
import { NotificationBannerIcon } from '~/components/notification-banner/notification-banner-icon.enum';
import { PageLayoutComponent } from '~/components/page-layout/page-layout.component';
import { PaymentApiService } from '~/domains/payment/payment.api.service';
import { CreatePaymentComponent } from '~/pages/program-payments/components/create-payment/create-payment.component';
import { ExportPaymentsComponent } from '~/pages/program-payments/components/export-payments/export-payments.component';
import { PaymentSummaryCardComponent } from '~/pages/program-payments/components/payment-summary-card/payment-summary-card.component';
import { AuthService } from '~/services/auth.service';
import { ColorVariant } from '~/utils/color-variant.enum';

@Component({
  selector: 'app-program-payments',
  imports: [
    PageLayoutComponent,
    PaymentSummaryCardComponent,
    ExportPaymentsComponent,
    CardGridComponent,
    CreatePaymentComponent,
    NotificationBannerComponent,
    AppInfoCardComponent,
  ],
  templateUrl: './program-payments.page.html',
  styles: ``,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ProgramPaymentsPageComponent {
  // this is injected by the router
  readonly programId = input.required<string>();

  private authService = inject(AuthService);
  private paymentApiService = inject(PaymentApiService);

  readonly ColorVariant = ColorVariant;

  payments = injectQuery(
    this.paymentApiService.getPaymentAggregationsSummaries(this.programId),
  );

  readonly paymentStatus = injectQuery(
    this.paymentApiService.getPaymentStatus(this.programId),
  );

  readonly paymentsSorted = computed(() =>
    this.payments.data()?.sort((a, b) => b.paymentId - a.paymentId),
  );

  readonly canExport = computed(() =>
    this.authService.hasSomePermission({
      programId: this.programId(),
      optionalPermissions: [
        PermissionEnum.RegistrationPaymentExport,
        PermissionEnum.PaymentVoucherExport,
        PermissionEnum.FspDebitCardEXPORT,
      ],
    }),
  );

  readonly canCreatePayment = computed(() =>
    this.authService.hasPermission({
      programId: this.programId(),
      requiredPermission: PermissionEnum.PaymentCREATE,
    }),
  );

  readonly paymentInProgressBannerProps: {
    content: NotificationBannerContent;
    color: ColorVariant;
  } = {
    content: {
      title: $localize`Payment in progress`,
      description: $localize`Please wait before creating a new payment.`,
      icon: NotificationBannerIcon.Info,
    },
    color: ColorVariant.Orange,
  };
}
