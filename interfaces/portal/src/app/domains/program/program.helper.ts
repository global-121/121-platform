import { FSP_SETTINGS } from '@121-service/src/fsp-integrations/settings/fsp-settings.const';
import { FspIntegrationType } from '@121-service/src/fsp-integrations/shared/enum/fsp-integration-type.enum';
import { RegistrationStatusEnum } from '@121-service/src/registration/enum/registration-status.enum';
import { UILanguage } from '@121-service/src/shared/enum/ui-language.enum';
import { UILanguageTranslation } from '@121-service/src/shared/types/ui-language-translation.type';
import { isStringEnumValue } from '@121-service/src/utils/is-string-enum-value.helper';

import {
  FSPS_WITH_PHYSICAL_CARD_SUPPORT,
  FSPS_WITH_VOUCHER_SUPPORT,
} from '~/domains/payment/payment.helpers';
import {
  Program,
  ProgramAttachmentFileType,
} from '~/domains/program/program.model';
import { REGISTRATION_STATUS_LABELS } from '~/domains/registration/registration.helper';
import { InfoTooltipTrackingName } from '~/services/tracking/tracking.enums';

export const programHasVoucherSupport = (program?: Program): boolean =>
  program?.programFspConfigurations.some((fsp) =>
    FSPS_WITH_VOUCHER_SUPPORT.includes(fsp.fspName),
  ) ?? false;

export const programHasPhysicalCardSupport = (program?: Program): boolean =>
  program?.programFspConfigurations.some((fsp) =>
    FSPS_WITH_PHYSICAL_CARD_SUPPORT.includes(fsp.fspName),
  ) ?? false;

export const programHasFspWithExportFileIntegration = (
  program?: Program,
): boolean =>
  program?.programFspConfigurations.some(
    (fsp) =>
      FSP_SETTINGS[fsp.fspName].integrationType === FspIntegrationType.csv,
  ) ?? false;

export const programHasInclusionScore = (program?: Program): boolean =>
  program?.programRegistrationAttributes.some(
    (attribute) => Object.keys(attribute.scoring).length > 0,
  ) ?? false;

export const programNeedsFullNameSetup = (program?: Program): boolean => {
  if (!program) {
    return false;
  }

  if (!program.fullnameNamingConvention) {
    return true;
  }

  return program.fullnameNamingConvention.length === 0;
};

export const programHasAccessGroups = ({
  accessGroupRegistrationAttributeNames,
}: {
  accessGroupRegistrationAttributeNames?: string[];
}): boolean => {
  if (!accessGroupRegistrationAttributeNames) {
    return false;
  }

  return accessGroupRegistrationAttributeNames.length > 0;
};

export const getAccessGroupValue = ({
  accessGroupRegistrationAttributeNames,
  registration,
  localizeAttribute,
}: {
  accessGroupRegistrationAttributeNames: string[];
  registration?: Record<string, unknown>;
  localizeAttribute: ({
    attributeName,
    attributeOptionValue,
  }: {
    attributeName: string;
    attributeOptionValue: string;
  }) => string;
}): string | undefined => {
  const accessGroupLabels: string[] = [];
  for (const attributeName of accessGroupRegistrationAttributeNames) {
    if (!registration) {
      continue;
    }

    const value = registration[attributeName];
    if (typeof value !== 'string' || value.length === 0) {
      continue;
    }

    const label = localizeAttribute({
      attributeName,
      attributeOptionValue: value,
    });
    if (label.length === 0) {
      accessGroupLabels.push(value);
      continue;
    }

    accessGroupLabels.push(label);
  }

  if (accessGroupLabels.length === 0) {
    return;
  }

  return accessGroupLabels.join(' / ');
};

export const fspConfigurationNamesHaveIntegrationType = ({
  program,
  fspConfigurationNames,
  integrationType,
}: {
  program: Program;
  fspConfigurationNames: string[];
  integrationType: FspIntegrationType;
}) => {
  const fspSettings = fspConfigurationNames.map((fspConfigurationName) => {
    const config = program.programFspConfigurations.find(
      (fsp) => fsp.name === fspConfigurationName,
    );

    if (!config) {
      throw new Error(
        `Could not find financial service provider configuration with name ${fspConfigurationName}`,
      );
    }

    return FSP_SETTINGS[config.fspName];
  });

  return fspSettings.some(
    (fspSetting) => fspSetting.integrationType === integrationType,
  );
};

export const mergeUILanguageForProgramLanguageAttributes = ({
  partialUpdatedProgram,
  originalProgram,
}: {
  partialUpdatedProgram: Partial<Program>;
  originalProgram?: Program;
}): Partial<Program> => {
  const result = { ...partialUpdatedProgram };
  for (const [key, updatedValue] of Object.entries(result)) {
    if (isUILanguageTranslationObject(updatedValue)) {
      (result as Record<string, UILanguageTranslation>)[key] =
        mergeExtendUILanguageTranslation({
          original: (originalProgram?.[key as keyof Program] ??
            {}) as UILanguageTranslation,
          updated: updatedValue,
        });
    }
  }

  return result;
};

const mergeExtendUILanguageTranslation = ({
  original,
  updated,
}: {
  original: UILanguageTranslation;
  updated: UILanguageTranslation;
}): UILanguageTranslation => ({
  ...original,
  ...updated,
});

const isUILanguageTranslationObject = (
  objToValidate: unknown,
): objToValidate is UILanguageTranslation => {
  if (!objToValidate) {
    return false;
  }

  if (typeof objToValidate !== 'object' || Array.isArray(objToValidate)) {
    return false;
  }

  const keys = Object.keys(objToValidate);
  for (const key of keys) {
    if (!isStringEnumValue(UILanguage, key)) {
      return false;
    }
  }

  return true;
};

export const PROGRAM_ATTACHMENT_FILE_TYPE_LABELS: Record<
  ProgramAttachmentFileType,
  string
> = {
  [ProgramAttachmentFileType.IMAGE]: $localize`:@@program-attachment-file-type-image:Image`,
  [ProgramAttachmentFileType.DOCUMENT]: $localize`:@@program-attachment-file-type-document:Document`,
  [ProgramAttachmentFileType.PDF]: $localize`:@@program-attachment-file-type-pdf:PDF`,
};

export const PROGRAM_ATTACHMENT_FILE_TYPE_ICONS: Record<
  ProgramAttachmentFileType,
  string
> = {
  [ProgramAttachmentFileType.IMAGE]: 'pi pi-image text-purple-600',
  [ProgramAttachmentFileType.DOCUMENT]: 'pi pi-file-word text-blue-500',
  [ProgramAttachmentFileType.PDF]: 'pi pi-file-pdf text-red-500',
};

export const PROGRAM_FORM_TOOLTIPS_CONFIG = {
  targetRegistrations: {
    message: $localize`The amount of people/households your program plans to reach.`,
    trackingName: InfoTooltipTrackingName.programTargetRegistrations,
  },
  validationProcess: {
    message: $localize`This enables an additional registration status: "${REGISTRATION_STATUS_LABELS[RegistrationStatusEnum.validated]}".`,
    trackingName: InfoTooltipTrackingName.programValidationProcess,
  },
  enableScope: {
    message: $localize`Scope allows you to control which team members have access to specific registrations, based on the scope they are assigned to in the program team's page.
To use this feature, make sure scope is defined in your integrated Kobo form or Excel table.`,
    trackingName: InfoTooltipTrackingName.programEnableScope,
  },
  currency: {
    message: $localize`Should be an ISO 4217 currency code (full list available on Wikipedia).`,
    trackingName: InfoTooltipTrackingName.programCurrency,
  },
  distributionDuration: {
    message: $localize`The number of times a registration will receive distributions in the program by default.`,
    trackingName: InfoTooltipTrackingName.programDistributionDuration,
  },
};
