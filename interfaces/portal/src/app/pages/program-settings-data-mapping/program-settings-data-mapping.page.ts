import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
} from '@angular/core';

import { injectQuery } from '@tanstack/angular-query-experimental';
import { CardModule } from 'primeng/card';

import { NotificationBannerContent } from '~/components/notification-banner/notification-banner.component';
import { PageLayoutProgramSettingsComponent } from '~/components/page-layout-program-settings/page-layout-program-settings.component';
import { FspConfigurationApiService } from '~/domains/fsp-configuration/fsp-configuration.api.service';
import { isKoboIntegrated } from '~/domains/kobo/kobo.helpers';
import { KoboApiService } from '~/domains/kobo/kobo-api.service';
import { DeduplicationCardComponent } from '~/pages/program-settings-data-mapping/components/deduplication-card/deduplication-card.component';
import { FullNameCardComponent } from '~/pages/program-settings-data-mapping/components/full-name-card/full-name-card.component';
import { ColorVariant } from '~/utils/color-variant.enum';

@Component({
  selector: 'app-program-settings-data-mapping',
  imports: [
    CardModule,
    PageLayoutProgramSettingsComponent,
    DeduplicationCardComponent,
    FullNameCardComponent,
  ],
  templateUrl: './program-settings-data-mapping.page.html',
  styles: ``,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ProgramSettingsDataMappingPageComponent {
  readonly programId = input.required<string>();
  readonly ColorVariant = ColorVariant;

  private readonly koboApiService = inject(KoboApiService);
  private readonly fspConfigurationApiService = inject(
    FspConfigurationApiService,
  );

  readonly koboIntegration = injectQuery(() => ({
    ...this.koboApiService.getKoboIntegration(this.programId)(),
    enabled: !!this.programId(),
  }));

  readonly fspConfigurations = injectQuery(() => ({
    ...this.fspConfigurationApiService.getFspConfigurations(this.programId)(),
  }));

  readonly noFspConfigurationsBannerContent: NotificationBannerContent = {
    title: $localize`Pending FSP selection`,
    description: $localize`Add FSP(s) to your program to see all required data columns.`,
    icon: 'warning',
  };

  readonly fspConfigurationCount = computed<null | number>(() => {
    if (
      this.fspConfigurations.isPending() ||
      this.fspConfigurations.isError()
    ) {
      return null;
    }
    return this.fspConfigurations.data()?.length ?? 0;
  });

  readonly isKoboIntegrated = computed<boolean>(() =>
    isKoboIntegrated(this.koboIntegration),
  );
}
