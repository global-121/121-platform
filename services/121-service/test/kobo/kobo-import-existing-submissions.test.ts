import { HttpStatus } from '@nestjs/common';

import { CurrencyCode } from '@121-service/src/exchange-rates/enums/currency-code.enum';
import { FspAttributes } from '@121-service/src/fsp-integrations/shared/enum/fsp-attributes.enum';
import { Fsps } from '@121-service/src/fsp-integrations/shared/enum/fsp-name.enum';
import { ExportType } from '@121-service/src/metrics/enum/export-type.enum';
import { MessageContentType } from '@121-service/src/notifications/enum/message-type.enum';
import { CreateProgramFspConfigurationDto } from '@121-service/src/program-fsp-configurations/dtos/create-program-fsp-configuration.dto';
import { CreateProgramDto } from '@121-service/src/programs/dto/create-program.dto';
import { RegistrationAttributeTypes } from '@121-service/src/registration/enum/registration-attribute.enum';
import { SeedScript } from '@121-service/src/scripts/enum/seed-script.enum';
import { RegistrationPreferredLanguage } from '@121-service/src/shared/enum/registration-preferred-language.enum';
import { PermissionEnum } from '@121-service/src/user/enum/permission.enum';
import { KoboMockSubmissionUuids } from '@121-service/test/fixtures/kobo-mock-submission-uuids';
import {
  patchKoboSubmissions,
  setupProgramWithKoboIntegration,
} from '@121-service/test/helpers/kobo.helper';
import {
  exportList,
  patchProgramRegistrationAttribute,
  postMessageTemplate,
} from '@121-service/test/helpers/program.helper';
import { searchRegistrationByReferenceId } from '@121-service/test/helpers/registration.helper';
import {
  createAccessTokenWithPermissions,
  getAccessToken,
  resetDB,
} from '@121-service/test/helpers/utility.helper';

const createProgramFspConfigurationSafaricomDto: CreateProgramFspConfigurationDto =
  {
    name: 'Safaricom',
    label: {
      en: 'Safaricom',
    },
    fspName: Fsps.safaricom,
    properties: [],
  };

const requiredProgramRegistrationAttributesForSafaricom = [
  {
    name: FspAttributes.nationalId,
    label: {
      en: 'National ID',
    },
    type: RegistrationAttributeTypes.text,
    options: [],
  },
];

const baseProgram: Partial<CreateProgramDto> = {
  currency: CurrencyCode.EUR,
  enableMaxPayments: true,
  fixedTransferValue: 20,
  programRegistrationAttributes:
    requiredProgramRegistrationAttributesForSafaricom,
};

describe('Import new Kobo submissions via PATCH endpoint', () => {
  let accessToken: string;

  beforeAll(async () => {
    await resetDB({ seedScript: SeedScript.productionInitialState });
    accessToken = await getAccessToken();
  });

  async function setup(assetUid: string): Promise<{
    programId: number;
    assetUid: string;
  }> {
    const program: CreateProgramDto = {
      ...baseProgram,
      titlePortal: {
        en: 'Program with Kobo integration for import testing',
      },
      languages: [
        RegistrationPreferredLanguage.en,
        RegistrationPreferredLanguage.nl,
      ],
    } as CreateProgramDto;

    const { programId, assetUid: uid } = await setupProgramWithKoboIntegration({
      assetUid,
      program,
      fspConfiguration: createProgramFspConfigurationSafaricomDto,
      accessToken,
    });

    await postMessageTemplate(
      programId,
      {
        type: MessageContentType.new,
        language: RegistrationPreferredLanguage.en,
        label: { en: 'New registration' },
        message: 'Welcome to our program.',
        isSendMessageTemplate: false,
      },
      accessToken,
    );

    return { programId, assetUid: uid };
  }

  it('should handle case with no submissions', async () => {
    // Arrange
    const assetUid = 'without-submissions';
    const expectedReferenceId = `${KoboMockSubmissionUuids.success}-${assetUid}`;
    const { programId } = await setup(assetUid);

    // Act§
    const response = await patchKoboSubmissions({ programId, accessToken });

    // Assert
    expect(response.status).toBe(HttpStatus.OK);
    expect(response.body).toMatchObject({
      numberOfSubmissionsOnForm: 0,
      numberOfSubmissionsImported: 0,
      numberOfSubmissionsSkipped: 0,
      numberOfSubmissionsFailed: 0,
      validationErrors: [],
    });

    const searchResponse = await searchRegistrationByReferenceId(
      expectedReferenceId,
      programId,
      accessToken,
    );
    expect(searchResponse.body.data).toBeArrayOfSize(0);
  });

  it('should import new submissions and create registrations', async () => {
    // Arrange
    const assetUid = 'import-happy-flow';
    const expectedReferenceId = `${KoboMockSubmissionUuids.success}-${assetUid}`;
    const { programId } = await setup(assetUid);
    // The creator only gets Program Admin on a new program, which cannot read personal data
    const registrationsAccessToken = await createAccessTokenWithPermissions({
      permissions: [
        PermissionEnum.RegistrationREAD,
        PermissionEnum.RegistrationPersonalREAD,
      ],
      adminAccessToken: accessToken,
      programId,
    });

    // Act
    const response = await patchKoboSubmissions({ programId, accessToken });

    // Assert
    expect(response.status).toBe(HttpStatus.OK);
    expect(response.body).toMatchObject({
      numberOfSubmissionsOnForm: 1,
      numberOfSubmissionsImported: 1,
      numberOfSubmissionsSkipped: 0,
      numberOfSubmissionsFailed: 0,
      validationErrors: [],
    });

    const searchResponse = await searchRegistrationByReferenceId(
      expectedReferenceId,
      programId,
      registrationsAccessToken,
    );
    expect(searchResponse.body.data).toBeArrayOfSize(1);
    expect(searchResponse.body.data[0]).toMatchObject({
      referenceId: expectedReferenceId,
      fullName: 'John Doe',
      nationalId: '123456789',
      phoneNumber: '+31612345678',
    });
  });

  describe('exporting registrations with a select_one answer', () => {
    const dropdownAttributeName = 'How_are_you_today_select_one';

    async function exportDropdownAnswer({
      programId,
    }: {
      programId: number;
    }): Promise<unknown> {
      const exportAccessToken = await createAccessTokenWithPermissions({
        permissions: [PermissionEnum.RegistrationPersonalEXPORT],
        adminAccessToken: accessToken,
        programId,
      });
      const response = await exportList({
        programId,
        exportType: ExportType.registrations,
        accessToken: exportAccessToken,
      });
      return response.body.data[0][dropdownAttributeName];
    }

    it('should export the label when the dropdown type is inferred from Kobo', async () => {
      // Arrange
      const { programId } = await setup('export-inferred-dropdown');
      await patchKoboSubmissions({ programId, accessToken });

      // Act
      const exportedAnswer = await exportDropdownAnswer({ programId });

      // Assert
      expect(exportedAnswer).toBe('Great');
    });

    it('should export the raw value when a user overrides the dropdown type with text', async () => {
      // Arrange
      const { programId } = await setup('export-overridden-dropdown');
      await patchKoboSubmissions({ programId, accessToken });
      await patchProgramRegistrationAttribute({
        programRegistrationAttributeName: dropdownAttributeName,
        programRegistrationAttribute: { type: RegistrationAttributeTypes.text },
        programId,
        accessToken,
      });

      // Act
      const exportedAnswer = await exportDropdownAnswer({ programId });

      // Assert
      expect(exportedAnswer).toBe('great');
    });
  });

  it('should not import submissions that already exist', async () => {
    // Arrange
    const assetUid = 'import-duplicate';
    const expectedReferenceId = `${KoboMockSubmissionUuids.success}-${assetUid}`;
    const { programId } = await setup(assetUid);

    const firstResponse = await patchKoboSubmissions({
      programId,
      accessToken,
    });
    expect(firstResponse.status).toBe(HttpStatus.OK);
    expect(firstResponse.body).toMatchObject({
      numberOfSubmissionsOnForm: 1,
      numberOfSubmissionsImported: 1,
      numberOfSubmissionsSkipped: 0,
      numberOfSubmissionsFailed: 0,
      validationErrors: [],
    });

    // Act: Import a second time — the same submission already exists
    const secondResponse = await patchKoboSubmissions({
      programId,
      accessToken,
    });

    // Assert
    expect(secondResponse.status).toBe(HttpStatus.OK);
    expect(secondResponse.body).toMatchObject({
      numberOfSubmissionsOnForm: 1,
      numberOfSubmissionsImported: 0,
      numberOfSubmissionsSkipped: 1,
      numberOfSubmissionsFailed: 0,
      validationErrors: [],
    });

    const searchResponse = await searchRegistrationByReferenceId(
      expectedReferenceId,
      programId,
      accessToken,
    );
    expect(searchResponse.body.data).toBeArrayOfSize(1);
  });

  it('should report failed submissions with error messages when a submission fails validation', async () => {
    // Arrange
    const assetUid = 'import-with-failure';
    const expectedSuccessReferenceId = `${KoboMockSubmissionUuids.success}-${assetUid}`;
    const expectedFailureReferenceId = `${KoboMockSubmissionUuids.failure}-${assetUid}`;
    const { programId } = await setup(assetUid);

    // Act
    const response = await patchKoboSubmissions({ programId, accessToken });

    // Assert
    expect(response.status).toBe(HttpStatus.OK);
    expect(response.body).toMatchObject({
      numberOfSubmissionsOnForm: 2,
      numberOfSubmissionsImported: 1,
      numberOfSubmissionsSkipped: 0,
      numberOfSubmissionsFailed: 1,
    });
    const failureErrors = response.body.validationErrors.filter(
      (e: { referenceId: string }) =>
        e.referenceId === expectedFailureReferenceId,
    );
    expect(failureErrors).toBeArrayOfSize(1);
    expect(failureErrors[0]).toMatchObject({
      column: 'programFspConfigurationName',
    });
    expect(
      response.body.validationErrors.some(
        (e: { referenceId: string }) =>
          e.referenceId === expectedSuccessReferenceId,
      ),
    ).toBe(false);
  });
});
