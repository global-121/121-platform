import { ChangeDetectionStrategy, Component, input } from '@angular/core';

import { PageLayoutProgramSettingsComponent } from '~/components/page-layout-program-settings/page-layout-program-settings.component';
import { DeduplicationCardComponent } from '~/pages/program-settings-data-mapping/components/deduplication-card/deduplication-card.component';
import { FullNameCardComponent } from '~/pages/program-settings-data-mapping/components/full-name-card/full-name-card.component';

@Component({
  selector: 'app-program-settings-data-mapping',
  imports: [
    PageLayoutProgramSettingsComponent,
    DeduplicationCardComponent,
    FullNameCardComponent,
  ],
  templateUrl: './program-settings-data-mapping.page.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ProgramSettingsDataMappingPageComponent {
  readonly programId = input.required<string>();
}
