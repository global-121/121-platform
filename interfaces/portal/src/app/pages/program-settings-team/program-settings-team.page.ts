import { ChangeDetectionStrategy, Component, input } from '@angular/core';

import { PageLayoutProgramSettingsComponent } from '~/components/page-layout-program-settings/page-layout-program-settings.component';
import { AccessGroupsCardComponent } from '~/pages/program-settings-team/components/access-groups-card/access-groups-card.component';
import { ProgramTeamComponent } from '~/pages/program-settings-team/components/program-team/program-team.component';
import { ToastService } from '~/services/toast.service';

@Component({
  selector: 'app-program-settings-team',
  imports: [
    PageLayoutProgramSettingsComponent,
    AccessGroupsCardComponent,
    ProgramTeamComponent,
  ],
  providers: [ToastService],
  templateUrl: './program-settings-team.page.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ProgramSettingsTeamPageComponent {
  readonly programId = input.required<string>();
}
