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

import { MenuItem } from '@openng/optimus-ui/api';

import { PermissionEnum } from '@121-service/src/user/enum/permission.enum';

import { AppRoutes, ProgramSettingsRoutes } from '~/app-routes.const';
import { observeActiveSection } from '~/components/page-layout-program-settings/components/observe-active-section.helper';
import { injectFspConfigurations } from '~/domains/fsp-configuration/fsp-configuration.helper';
import { AuthService } from '~/services/auth.service';

const SCROLL_OBSERVER_PAUSE_FALLBACK_MS = 1500;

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
  private isScrollingToClickedSection = false;
  private stopIgnoringScrollObserver?: () => void;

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
          optionalPermissions: [
            PermissionEnum.AidWorkerProgramREAD,
            PermissionEnum.ProgramREAD,
          ],
        }),
        items: [
          {
            id: 'access-groups',
            label: $localize`Access groups`,
            visible: this.authService.hasPermission({
              programId: this.programId(),
              requiredPermission: PermissionEnum.ProgramREAD,
            }),
          },
          {
            id: 'program-team',
            label: $localize`:@@page-title-program-settings-team:Program team`,
            visible: this.authService.hasPermission({
              programId: this.programId(),
              requiredPermission: PermissionEnum.AidWorkerProgramREAD,
            }),
          },
        ],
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
        visible: this.authService.hasAllPermissions({
          programId: this.programId(),
          requiredPermissions: [
            PermissionEnum.AidWorkerProgramREAD,
            PermissionEnum.ProgramApprovalThresholdsREAD,
          ],
        }),
      },
    ],
  );
  constructor() {
    afterNextRender(() => {
      const stopObserving = observeActiveSection({
        sectionIds: this.activeParentSectionIds(),
        onActiveSectionChange: (sectionId) => {
          if (this.isScrollingToClickedSection) {
            return;
          }
          this.activeSectionId.set(sectionId);
        },
      });
      this.destroyRef.onDestroy(() => {
        stopObserving();
        this.stopIgnoringScrollObserver?.();
      });
    });
  }

  selectSection(sectionId: string | undefined) {
    this.activeSectionId.set(sectionId);
    this.ignoreScrollObserverUntilScrollEnds();
    this.scrollToSection(sectionId);
  }

  // Same-URL navigation is ignored by the router, so repeated clicks need an explicit scroll
  private scrollToSection(sectionId: string | undefined) {
    if (!sectionId) {
      return;
    }
    const element = document.getElementById(sectionId);
    if (!element) {
      return;
    }
    element.scrollIntoView();
  }

  private ignoreScrollObserverUntilScrollEnds() {
    this.stopIgnoringScrollObserver?.();
    this.isScrollingToClickedSection = true;

    const stop = () => {
      window.clearTimeout(fallbackTimeoutId);
      window.removeEventListener('scrollend', stop);
      this.isScrollingToClickedSection = false;
      this.stopIgnoringScrollObserver = undefined;
    };
    // `scrollend` never fires when the target is already in place
    const fallbackTimeoutId = window.setTimeout(
      stop,
      SCROLL_OBSERVER_PAUSE_FALLBACK_MS,
    );
    window.addEventListener('scrollend', stop, { once: true });
    this.stopIgnoringScrollObserver = stop;
  }

  private activeParentSectionIds(): string[] {
    const activeParent = this.menuItems().find(
      (item) =>
        item.visible &&
        this.isParentActive(item.routerLink as (number | string)[]),
    );
    return (activeParent?.items ?? []).flatMap(({ id, visible }) =>
      id && visible !== false ? [id] : [],
    );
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
