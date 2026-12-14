import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
} from '@angular/core';

import { PermissionEnum } from '@121-service/src/user/enum/permission.enum';

import { PageLayoutProgramSettingsComponent } from '~/components/page-layout-program-settings/page-layout-program-settings.component';
import { AccessGroupsCardComponent } from '~/pages/program-settings-team/components/access-groups-card/access-groups-card.component';
import { ProgramTeamComponent } from '~/pages/program-settings-team/components/program-team/program-team.component';
import { AuthService } from '~/services/auth.service';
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
  private readonly authService = inject(AuthService);

  readonly programId = input.required<string>();

  readonly canReadProgramTeam = computed(() =>
    this.authService.hasPermission({
      programId: this.programId(),
      requiredPermission: PermissionEnum.AidWorkerProgramREAD,
    }),
  );
}
