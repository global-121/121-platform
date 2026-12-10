import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
} from '@angular/core';

import { injectQuery } from '@tanstack/angular-query-experimental';
import { ButtonModule } from 'primeng/button';
import { sort } from 'radashi';

import { CardGridComponent } from '~/components/card-grid/card-grid.component';
import { AppInfoCardComponent } from '~/components/info-card/info-card.component';
import { PageLayoutComponent } from '~/components/page-layout/page-layout.component';
import { ProgramApiService } from '~/domains/program/program.api.service';
import { Program } from '~/domains/program/program.model';
import { CreateProgramDialogComponent } from '~/pages/programs-overview/components/create-program-dialog/create-program-dialog.component';
import { ProgramSummaryCardComponent } from '~/pages/programs-overview/components/program-summary-card/program-summary-card.component';
import { AuthService } from '~/services/auth.service';
import { RtlHelperService } from '~/services/rtl-helper.service';

const START_TIMESTAMP_OF_PROGRAM_WITHOUT_START_DATE = Number.MAX_SAFE_INTEGER;

const getStartTimestamp = ({ program }: { program?: Program }): number => {
  if (!program?.startDate) {
    return START_TIMESTAMP_OF_PROGRAM_WITHOUT_START_DATE;
  }

  return new Date(program.startDate).getTime();
};

@Component({
  selector: 'app-programs-overview',
  imports: [
    ButtonModule,
    PageLayoutComponent,
    ProgramSummaryCardComponent,
    CreateProgramDialogComponent,
    CardGridComponent,
    AppInfoCardComponent,
  ],
  templateUrl: './programs-overview.page.html',
  styles: ``,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ProgramsOverviewPageComponent {
  readonly rtlHelper = inject(RtlHelperService);
  private authService = inject(AuthService);
  private programApiService = inject(ProgramApiService);

  public canCreatePrograms = this.authService.isOrganizationAdmin;

  public assignedProgramIds = this.authService.getAssignedProgramIds();

  public assignedPrograms = injectQuery(
    this.programApiService.getAssignedPrograms(),
  );

  public readonly assignedProgramIdsSortedByStartDate = computed(() => {
    const assignedPrograms = this.assignedPrograms.data();

    if (!assignedPrograms) {
      return this.assignedProgramIds;
    }

    return sort(
      this.assignedProgramIds,
      (programId) =>
        getStartTimestamp({ program: assignedPrograms[programId] }),
      'desc',
    );
  });
}
