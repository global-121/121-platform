import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  inject,
  input,
  signal,
} from '@angular/core';
import { Router, RouterLink } from '@angular/router';

import { MenuItem } from 'primeng/api';

import { PermissionEnum } from '@121-service/src/user/enum/permission.enum';

import { AppRoutes, ProgramSettingsRoutes } from '~/app-routes.const';
import { observeActiveSection } from '~/components/page-layout-program-settings/components/observe-active-section.helper';
import { injectFspConfigurations } from '~/domains/fsp-configuration/fsp-configuration.helper';
import { AuthService } from '~/services/auth.service';

const BASE_URL = (programId: number | string) => [
  '/',
  AppRoutes.program,
  String(programId),
  AppRoutes.programSettings,
];

@Component({
  selector: 'app-program-settings-menu',
  imports: [RouterLink],
  templateUrl: './program-settings-menu.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ProgramSettingsMenuComponent {
  readonly programId = input.required<string>();
  readonly fspConfigurationsData = injectFspConfigurations({
    programId: this.programId,
  });

  readonly notAllFspsIntegrated =
    this.fspConfigurationsData.notAllFspsIntegrated;

  readonly authService = inject(AuthService);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);

  readonly activeSectionId = signal<string | undefined>(undefined);

  // NOTE: Make sure to align the permissions used here with those used in the routing config in: `app.routes.ts`
  readonly menuItems = computed<{ showWarningIcon?: boolean } & MenuItem[]>(
    () => [
      {
        label: $localize`Program information`,
        icon: 'pi pi-info-circle',
        routerLink: [
          '/',
          AppRoutes.program,
          this.programId(),
          AppRoutes.programSettings,
          ProgramSettingsRoutes.ProgramInformation,
        ],
        visible: this.authService.hasPermission({
          programId: this.programId(),
          requiredPermission: PermissionEnum.ProgramUPDATE,
        }),
        items: [
          {
            id: 'general',
            label: $localize`:@@page-title-program-settings-program-information-general:General`,
          },
          {
            id: 'finance',
            label: $localize`:@@page-title-program-settings-program-information-finance:Finance`,
          },
        ],
      },
      {
        label: $localize`Registration data`,
        icon: 'pi pi-file-edit',
        routerLink: [
          '/',
          AppRoutes.program,
          this.programId(),
          AppRoutes.programSettings,
          ProgramSettingsRoutes.RegistrationData,
        ],
        visible: this.authService.hasSomePermission({
          programId: this.programId(),
          optionalPermissions: [
            PermissionEnum.ProgramKoboREAD,
            PermissionEnum.RegistrationREAD,
          ],
        }),
        items: [
          {
            id: 'data-source',
            label: $localize`:@@page-title-program-settings-registration-data-data-source:Data source`,
          },
          {
            id: 'question-labels',
            label: $localize`:@@page-title-program-settings-registration-data-question-labels:Question labels`,
          },
        ],
      },
      {
        label: $localize`Data mapping`,
        icon: 'pi pi-sitemap',
        routerLink: [
          '/',
          AppRoutes.program,
          this.programId(),
          AppRoutes.programSettings,
          ProgramSettingsRoutes.DataMapping,
        ],
        visible: this.authService.hasSomePermission({
          programId: this.programId(),
          optionalPermissions: [
            PermissionEnum.ProgramKoboREAD,
            PermissionEnum.RegistrationREAD,
          ],
        }),
        items: [
          {
            id: 'full-name',
            label: $localize`:@@page-title-program-settings-data-mapping-full-name:Full name`,
          },
          {
            id: 'deduplication',
            label: $localize`:@@page-title-program-settings-data-mapping-deduplication:Deduplication`,
          },
        ],
      },
      {
        label: $localize`FSP`,
        icon: 'pi pi-money-bill',
        routerLink: [
          '/',
          AppRoutes.program,
          this.programId(),
          AppRoutes.programSettings,
          ProgramSettingsRoutes.Fsp,
        ],
        visible: this.authService.hasSomePermission({
          programId: this.programId(),
          optionalPermissions: [
            PermissionEnum.ProgramFspConfigCREATE,
            PermissionEnum.ProgramFspConfigUPDATE,
          ],
        }),
        showWarningIcon: this.notAllFspsIntegrated(),
      },
      {
        label: $localize`:@@page-title-program-settings-program-team:Program team`,
        icon: 'pi pi-users',
        routerLink: [
          '/',
          AppRoutes.program,
          this.programId(),
          AppRoutes.programSettings,
          ProgramSettingsRoutes.ProgramTeam,
        ],
        visible: this.authService.hasSomePermission({
          programId: this.programId(),
          optionalPermissions: [PermissionEnum.AidWorkerProgramREAD],
        }),
      },
      {
        label: $localize`:@@page-title-program-settings-payment-approval:Payment approval`,
        icon: 'pi pi-check-circle',
        routerLink: [
          '/',
          AppRoutes.program,
          this.programId(),
          AppRoutes.programSettings,
          ProgramSettingsRoutes.PaymentApproval,
        ],
        visible: this.authService.hasPermission({
          programId: this.programId(),
          requiredPermission: PermissionEnum.ProgramApprovalThresholdsREAD,
        }),
      },
    ],
  );
  constructor() {
    afterNextRender(() => {
      const stopObserving = observeActiveSection({
        sectionIds: this.activeParentSectionIds(),
        onActiveSectionChange: (sectionId) => {
          this.activeSectionId.set(sectionId);
        },
      });
      this.destroyRef.onDestroy(stopObserving);
    });
  }

  private activeParentSectionIds(): string[] {
    const activeParent = this.menuItems().find(
      (item) =>
        item.visible &&
        this.isParentActive(item.routerLink as (number | string)[]),
    );
    return (activeParent?.items ?? []).flatMap(({ id }) => (id ? [id] : []));
  }

  isParentActive(routerLink: (number | string)[]) {
    const slicedBaseUrl = new Set(BASE_URL(this.programId()).slice(1));
    const parentFromUrl = this.router.url
      .split(/[#?]/)[0]
      .split('/')
      .slice(1)
      .find((x) => !slicedBaseUrl.has(x));
    const parentFromItem = routerLink
      .slice(1)
      .find((x) => !slicedBaseUrl.has(String(x)));
    return parentFromUrl === parentFromItem;
  }
}
