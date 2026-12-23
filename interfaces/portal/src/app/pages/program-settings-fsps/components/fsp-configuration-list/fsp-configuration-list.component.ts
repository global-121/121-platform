import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  model,
  output,
} from '@angular/core';

import { ButtonModule } from '@openng/optimus-ui/button';
import { CardModule } from '@openng/optimus-ui/card';

import { Fsps } from '@121-service/src/fsp-integrations/shared/enum/fsp-name.enum';

import { AppInfoCardComponent } from '~/components/info-card/info-card.component';
import {
  NotificationBannerComponent,
  NotificationBannerContent,
} from '~/components/notification-banner/notification-banner.component';
import { NotificationBannerIcon } from '~/components/notification-banner/notification-banner-icon.enum';
import { SkeletonInlineComponent } from '~/components/skeleton-inline/skeleton-inline.component';
import { injectFspConfigurations } from '~/domains/fsp-configuration/fsp-configuration.helper';
import { FspConfiguration } from '~/domains/fsp-configuration/fsp-configuration.model';
import { FspConfigurationCardComponent } from '~/pages/program-settings-fsps/components/fsp-configuration-card/fsp-configuration-card.component';
import { AuthService } from '~/services/auth.service';
import { ColorVariant } from '~/utils/color-variant.enum';

@Component({
  selector: 'app-fsp-configuration-list',
  imports: [
    CardModule,
    ButtonModule,
    SkeletonInlineComponent,
    FspConfigurationCardComponent,
    NotificationBannerComponent,
    AppInfoCardComponent,
  ],
  templateUrl: './fsp-configuration-list.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class FspConfigurationListComponent {
  readonly authService = inject(AuthService);
  readonly programId = input.required<string>();
  readonly forceShowNewFspList = model.required<boolean>();
  readonly addFspConfiguration = output<Fsps>();
  readonly reconfigureFspConfiguration = output<FspConfiguration>();

  readonly fspConfigurationsData = injectFspConfigurations({
    programId: this.programId,
  });

  readonly fspConfigurations = this.fspConfigurationsData.fspConfigurations;
  readonly notAllFspsIntegrated =
    this.fspConfigurationsData.notAllFspsIntegrated;

  readonly programFsps = computed<Fsps[]>(
    () =>
      this.fspConfigurations.data()?.map((programFsp) => programFsp.fspName) ??
      [],
  );

  readonly integrationRequiredBannerProps: {
    content: NotificationBannerContent;
    color: ColorVariant;
  } = {
    content: {
      title: $localize`Integration required`,
      description: $localize`Integrate your FSPs before paying your registrations.`,
      icon: NotificationBannerIcon.Alert,
    },
    color: ColorVariant.Orange,
  };
}
