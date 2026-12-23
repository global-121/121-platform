import { TitleCasePipe, UpperCasePipe } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  input,
  model,
} from '@angular/core';
import { FormControl, FormGroup, ReactiveFormsModule } from '@angular/forms';

import { CardModule } from '@openng/optimus-ui/card';
import { InputTextModule } from '@openng/optimus-ui/inputtext';
import { TableModule } from '@openng/optimus-ui/table';
import { TabsModule } from '@openng/optimus-ui/tabs';
import { TagModule } from '@openng/optimus-ui/tag';
import {
  injectMutation,
  injectQuery,
} from '@tanstack/angular-query-experimental';

import { UpdateProgramRegistrationAttributesBatchDto } from '@121-service/src/programs/dto/program-registration-attribute.dto';
import { RegistrationPreferredLanguage } from '@121-service/src/shared/enum/registration-preferred-language.enum';
import { UILanguage } from '@121-service/src/shared/enum/ui-language.enum';
import { PermissionEnum } from '@121-service/src/user/enum/permission.enum';

import { CardEditableComponent } from '~/components/card-editable/card-editable.component';
import { InfoTooltipComponent } from '~/components/info-tooltip/info-tooltip.component';
import {
  NotificationBannerComponent,
  NotificationBannerContent,
} from '~/components/notification-banner/notification-banner.component';
import { NotificationBannerIcon } from '~/components/notification-banner/notification-banner-icon.enum';
import { ProgramApiService } from '~/domains/program/program.api.service';
import { Attribute } from '~/domains/program/program.model';
import { AuthService } from '~/services/auth.service';
import { ToastService } from '~/services/toast.service';
import { InfoTooltipTrackingName } from '~/services/tracking/tracking.enums';
import { ColorVariant } from '~/utils/color-variant.enum';
import { Dto } from '~/utils/dto-type';
import { getLinguonym } from '~/utils/get-linguonym';
import {
  getUILanguageFromLocale,
  getUserPreferredUILanguage,
  isSupportedUILanguage,
  Locale,
} from '~/utils/locale';
import { environment } from '~environment';

@Component({
  selector: 'app-registration-questions-card',
  imports: [
    CardModule,
    CardEditableComponent,
    TableModule,
    ReactiveFormsModule,
    InputTextModule,
    CardEditableComponent,
    InfoTooltipComponent,
    TabsModule,
    TitleCasePipe,
    UpperCasePipe,
    TagModule,
    NotificationBannerComponent,
  ],
  templateUrl: './registration-questions-card.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RegistrationQuestionsCardComponent {
  readonly programId = input.required<number | string>();
  readonly isKoboIntegrated = input.required<boolean>();

  readonly programApiService = inject(ProgramApiService);
  readonly authService = inject(AuthService);

  readonly isSupportedUILanguage = isSupportedUILanguage;

  RegistrationPreferredLanguage = RegistrationPreferredLanguage;

  readonly program = injectQuery(
    this.programApiService.getProgram(this.programId),
  );

  readonly programAttributes = computed(() => {
    if (!this.program.isSuccess()) {
      return [];
    }

    const data = this.program.data();

    return data.programRegistrationAttributes.sort((a, b) =>
      a.name > b.name ? 1 : -1,
    );
  });

  readonly programLanguages = computed(() => {
    if (!this.program.isSuccess()) {
      return [];
    }

    return this.program.data().languages;
  });

  readonly toastService = inject(ToastService);

  formGroup = new FormGroup<
    Record<
      string,
      FormGroup<
        Partial<Record<RegistrationPreferredLanguage, FormControl<string>>>
      >
    >
  >({});

  updateAttributeLabelsMutation = injectMutation(() => {
    type formGroupRawValueType = typeof this.formGroup.getRawValue;

    return {
      mutationFn: async ({
        formData,
      }: {
        formData: ReturnType<formGroupRawValueType>;
      }) => {
        const attributesToUpdate: Dto<UpdateProgramRegistrationAttributesBatchDto>[] =
          [];

        for (const attributeName of Object.keys(formData)) {
          const label: Record<string, string> = {};
          const attributeLabel = formData[attributeName];
          for (const language of Object.keys(attributeLabel)) {
            const translatedLabel = attributeLabel[language] as
              string | undefined;
            if (translatedLabel) {
              label[language] = translatedLabel;
            }
          }
          attributesToUpdate.push({
            programRegistrationAttributeName: attributeName,
            updateProgramRegistrationAttribute: { label },
          });
        }

        return this.programApiService.updateProgramRegistrationAttributesInBatch(
          {
            programId: this.programId,
            attributesToUpdate,
          },
        );
      },
      onSuccess: () => {
        this.isEditing.set(false);
        this.toastService.showToast({
          detail: $localize`Update successful.`,
        });
      },
      onError: () => {
        this.toastService.showToast({
          severity: 'error',
          detail: $localize`An error occurred while updating the labels.`,
        });
      },
    };
  });

  readonly isEditing = model(false);

  readonly selectedTabLanguage = model(
    getUILanguageFromLocale(
      environment.defaultLocale as unknown as Locale,
    ) as unknown as RegistrationPreferredLanguage,
  );

  defineFormGroup = effect(() => {
    if (!this.program.isSuccess()) {
      return;
    }
    const formGroupObject = Object.fromEntries(
      this.programAttributes().map((attribute) => [
        attribute.name,
        new FormGroup(
          Object.fromEntries(
            this.programLanguages().map((language) => [
              language,
              new FormControl(
                this.attributeLabels().get(attribute.name)?.get(language) ?? '',
                {
                  nonNullable: true,
                },
              ),
            ]),
          ),
        ),
      ]),
    );
    this.formGroup = new FormGroup(formGroupObject);
  });

  readonly attributeLabels = computed(() => {
    const programAttributes = this.programAttributes();
    const labels = new Map<
      string,
      Map<RegistrationPreferredLanguage, string | undefined>
    >();

    for (const attribute of programAttributes) {
      const labelsToShow = new Map<
        RegistrationPreferredLanguage,
        string | undefined
      >();
      for (const language of this.programLanguages()) {
        labelsToShow.set(
          language,
          this.getLabelToShow({ language, attribute }),
        );
      }
      labels.set(attribute.name, labelsToShow);
    }

    return labels;
  });

  readonly tabLabels = computed(() => {
    const labels = new Map<RegistrationPreferredLanguage, string>();

    for (const language of this.programLanguages()) {
      labels.set(
        language,
        getLinguonym({
          languageToDisplayNameOf: language,
          languageToShowNameIn: getUserPreferredUILanguage(),
        }),
      );
    }
    return labels;
  });

  readonly canEditAttributes = computed(() =>
    this.authService.hasPermission({
      programId: this.programId(),
      requiredPermission: PermissionEnum.ProgramRegistrationAttributesUPDATE,
    }),
  );

  readonly tooltipData = {
    unsupportedLanguageWarning: {
      message: $localize`Since the 121 portal does not currently support this language, users will not be able to see column names and answers in this language. Contact your account manager to add this language to the portal.`,
      trackingName: InfoTooltipTrackingName.unsupportedLanguageWarning,
    },

    registrationQuestionDataColumnName: {
      message: $localize`The data column name of the question.`,
      trackingName: InfoTooltipTrackingName.registrationQuestionDataColumnName,
    },
    registrationQuestionLabel: {
      message: $localize`The label that will be shown in the registration page table header and registration's profile. The labels can be edited by clicking on the pencil icon above.`,
      trackingName: InfoTooltipTrackingName.registrationQuestionLabel,
    },
  };

  readonly notificationBannerProps: {
    content: NotificationBannerContent;
    color: ColorVariant;
  } = {
    content: {
      title: $localize`No registration form linked`,
      description: $localize`Link a form to editing labels.`,
      icon: NotificationBannerIcon.Warning,
    },
    color: ColorVariant.Orange,
  };

  private getLabelToShow({
    language,
    attribute,
  }: {
    language: RegistrationPreferredLanguage;
    attribute: Attribute;
  }) {
    return (
      attribute.label?.[language as unknown as UILanguage] ??
      attribute.koboLabel?.[language as unknown as UILanguage] ??
      undefined
    );
  }
}
