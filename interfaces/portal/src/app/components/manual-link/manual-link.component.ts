import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  LOCALE_ID,
} from '@angular/core';

import { UILanguage } from '@121-service/src/shared/enum/ui-language.enum';

import ManualLinks from '~/components/manual-link/manual-links.enum';
import {
  TrackingAction,
  TrackingCategory,
} from '~/services/tracking/tracking.enums';
import { TrackingService } from '~/services/tracking/tracking.service';
import { getUILanguageFromLocale, Locale } from '~/utils/locale';

const MANUAL_BASE_URL = 'https://manual.121.global';
const MANUAL_DEFAULT_LANGUAGE = UILanguage.en;
const MANUAL_LANGUAGES = new Set<UILanguage>([
  UILanguage.en,
  UILanguage.fr,
  UILanguage.nl,
]);

@Component({
  selector: 'app-manual-link',
  imports: [],
  template: `
    <a
      [href]="manualUrl()"
      (click)="trackClick()"
      target="_blank"
      title="Opens in a new window"
      i18n-title="@@generic-opens-in-new-window"
      class="inline-block [&_span:first-child]:underline hover:[&_span:first-child]:no-underline focus:[&_span:first-child]:no-underline"
      ><span i18n="@@generic-121-manual-title">121 Manual</span>
      <span class="p-button-icon pi pi-external-link ms-1 text-sm"></span>
    </a>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ManualLinkComponent {
  private readonly locale = inject<Locale>(LOCALE_ID);
  private readonly trackingService = inject(TrackingService);

  // Path within the manual, without language prefix, e.g. 'registration/registrations-page/'
  readonly path = input.required<ManualLinks>();

  readonly manualUrl = computed(() => {
    const uiLanguage = getUILanguageFromLocale(this.locale);
    const manualLanguage = MANUAL_LANGUAGES.has(uiLanguage)
      ? uiLanguage
      : MANUAL_DEFAULT_LANGUAGE;
    const path = this.path().replace(/^\/+/, '');

    return `${MANUAL_BASE_URL}/${manualLanguage}/${path}`;
  });

  trackClick(): void {
    this.trackingService.trackEvent({
      category: TrackingCategory.additionalInformationViewed,
      action: TrackingAction.clickManualLink,
      name: this.path(),
    });
  }
}
