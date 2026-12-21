import { ChangeDetectionStrategy, Component, input } from '@angular/core';

import { PageLayoutComponent } from '~/components/page-layout/page-layout.component';
import { ProgramSettingsMenuComponent } from '~/components/page-layout-program-settings/components/program-settings-menu.component';

@Component({
  selector: 'app-page-layout-program-settings',
  imports: [PageLayoutComponent, ProgramSettingsMenuComponent],
  templateUrl: './page-layout-program-settings.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PageLayoutProgramSettingsComponent {
  readonly programId = input.required<string>();
}
