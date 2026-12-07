import { HttpStatus } from '@nestjs/common';

import { CurrencyCode } from '@121-service/src/exchange-rates/enums/currency-code.enum';
import { FspAttributes } from '@121-service/src/fsp-integrations/shared/enum/fsp-attributes.enum';
import { Fsps } from '@121-service/src/fsp-integrations/shared/enum/fsp-name.enum';
import { MessageContentType } from '@121-service/src/notifications/enum/message-type.enum';
import { CreateProgramFspConfigurationDto } from '@121-service/src/program-fsp-configurations/dtos/create-program-fsp-configuration.dto';
import { CreateProgramDto } from '@121-service/src/programs/dto/create-program.dto';
import { RegistrationAttributeTypes } from '@121-service/src/registration/enum/registration-attribute.enum';
import { SeedScript } from '@121-service/src/scripts/enum/seed-script.enum';
import { RegistrationPreferredLanguage } from '@121-service/src/shared/enum/registration-preferred-language.enum';
import { PermissionEnum } from '@121-service/src/user/enum/permission.enum';
import { KoboMockAssetUids } from '@121-service/test/fixtures/kobo-mock-asset-uids';
import { KoboMockSubmissionUuids } from '@121-service/test/fixtures/kobo-mock-submission-uuids';
import {
  getKoboFromProgram,
  setupProgramWithKoboIntegration,
  triggerKoboSubmission,
} from '@121-service/test/helpers/kobo.helper';
import {
  getProgram,
  patchProgram,
  postMessageTemplate,
  waitForMessagesToComplete,
} from '@121-service/test/helpers/program.helper';
import {
  getMessageHistory,
  searchRegistrationByReferenceId,
} from '@121-service/test/helpers/registration.helper';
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

describe('Process incoming Kobo submission via webhook', () => {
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
        en: 'Program with Kobo integration for webhook testing',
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

  // The creator only gets Program Admin on a new program, which cannot read personal data or messages
  async function createRegistrationsAccessToken({
    programId,
  }: {
    programId: number;
  }): Promise<string> {
    return createAccessTokenWithPermissions({
      permissions: [
        PermissionEnum.RegistrationREAD,
        PermissionEnum.RegistrationPersonalREAD,
        PermissionEnum.RegistrationNotificationREAD,
      ],
      adminAccessToken: accessToken,
      programId,
    });
  }

  it('should successfully process an incoming Kobo submission and create a registration', async () => {
    // Arrange
    const submissionUuid = `${KoboMockSubmissionUuids.success}-happy-flow`;
    const { programId, assetUid } = await setup('success-asset-happy-flow');
    const registrationsAccessToken = await createRegistrationsAccessToken({
      programId,
    });

    // Act
    const triggerSubmissionResponse = await triggerKoboSubmission({
      assetUid,
      submissionUuid,
      koboVersion: KoboMockAssetUids.happyFlow,
    });

    // Assert
    expect(triggerSubmissionResponse.status).toBe(HttpStatus.OK);
    expect(triggerSubmissionResponse.body).toMatchObject({
      message: 'Webhook triggered successfully',
      submissionUuid,
    });

    // Verify the registration was created
    const searchResponse = await searchRegistrationByReferenceId(
      submissionUuid,
      programId,
      registrationsAccessToken,
    );
    expect(searchResponse.body.data).toBeArrayOfSize(1);
    const registration = searchResponse.body.data[0];
    expect(registration).toMatchObject({
      referenceId: submissionUuid,
      fullName: 'John Doe',
      nationalId: '123456789',
      phoneNumber: '+31612345678',
      photo:
        'http://mock-service:3001/api/kobo/api/v2/assets/success-asset-happy-flow/data/1/attachments/1',
    });

    // Verify the system sent a 'new registration' message (rather than a user)
    await waitForMessagesToComplete({
      programId,
      referenceIds: [submissionUuid],
      accessToken: registrationsAccessToken,
      expectedMessageAttribute: {
        key: 'contentType',
        values: [MessageContentType.new],
      },
    });

    const messageHistory = (
      await getMessageHistory(
        programId,
        submissionUuid,
        registrationsAccessToken,
      )
    ).body;
    expect(messageHistory).toHaveLength(1);
    const { attributes, user } = messageHistory[0];
    expect(attributes.contentType).toBe(MessageContentType.new);
    expect(user.id).toBeUndefined();
    expect(user.username).toBeUndefined();
  });

  it('should fail to process an incoming Kobo submission when the submission is invalid', async () => {
    // Arrange
    const submissionUuid = `${KoboMockSubmissionUuids.failure}-invalid-fsp`;
    const { programId, assetUid } = await setup('success-asset-invalid-fsp');

    // Act
    const triggerSubmissionResponse = await triggerKoboSubmission({
      assetUid,
      submissionUuid,
      koboVersion: KoboMockAssetUids.happyFlow,
    });

    // Assert
    // This is similar of how it would behave in production, where Kobo would receive an error response if the submission processing fails
    // Kobo user would be able to see this error in the Kobo Rest service logs, which can be used for troubleshooting
    // The mock service returns the error it receives from 121-service, so we can test that the 121-service returns the correct error
    expect(triggerSubmissionResponse.status).toBe(HttpStatus.BAD_REQUEST);
    expect(triggerSubmissionResponse.body[0].error).toMatchInlineSnapshot(
      `"Fsp Invalid-FSP not found in program. Allowed values: Safaricom"`,
    );

    //  no registration was created
    const searchResponse = await searchRegistrationByReferenceId(
      submissionUuid,
      programId,
      accessToken,
    );
    expect(searchResponse.body.data).toBeArrayOfSize(0);
  });

  it('should return not found when the submission UID is unknown', async () => {
    // This test simulates an external actor — e.g. someone who discovered our
    // webhook endpoint — calling it with a made-up Submission uid that does not
    // correspond to any Kobo submission
    // In these cases, the 121-service should reject the request with a 404

    // Arrange
    const { assetUid } = await setup('success-asset-submission-not-found');

    const submissionUuid = `unknown-asset`;

    // Act
    const triggerSubmissionResponse = await triggerKoboSubmission({
      assetUid,
      submissionUuid,
      koboVersion: KoboMockAssetUids.happyFlow,
    });

    // Assert: 121-service returned a 404 and the mock service forwarded it
    expect(triggerSubmissionResponse.status).toBe(HttpStatus.NOT_FOUND);
    // Not using inline snapshot for the error message, as it contains the url which can differ based on the environment
    expect(triggerSubmissionResponse.body.message).toContain(
      'Kobo submission not found for asset: success-asset-submission-not-found, url:',
    );
  });

  it('should acknowledge a duplicate webhook for an already imported submission', async () => {
    // Arrange
    const submissionUuid = `${KoboMockSubmissionUuids.success}-duplicate`;
    const { programId, assetUid } = await setup('success-asset-duplicate');

    // Act: submit the same submission twice
    await triggerKoboSubmission({
      assetUid,
      submissionUuid,
      koboVersion: KoboMockAssetUids.happyFlow,
    });
    const secondResponse = await triggerKoboSubmission({
      assetUid,
      submissionUuid,
      koboVersion: KoboMockAssetUids.happyFlow,
    });

    // Assert: the webhook acknowledges the duplicate without reprocessing,
    // so Kobo marks the delivery as successful and does not keep retrying
    expect(secondResponse.status).toBe(HttpStatus.OK);

    // Verify only one registration exists
    const searchResponse = await searchRegistrationByReferenceId(
      submissionUuid,
      programId,
      accessToken,
    );
    expect(searchResponse.body.data).toBeArrayOfSize(1);
  });

  describe('when a submission arrives with a newer form version', () => {
    it('should update the program', async () => {
      // Arrange
      // The mock asset KoboMockAssetUids.happyFlowWithChanges defines a different form
      // In development mode, passing it as koboVersion tells the 121-service to
      // fetch the deployment for that asset UID instead of the original one,
      // simulating a submission created after a redeployment.
      const submissionUuid = `${KoboMockSubmissionUuids.success}-version-update`;
      const { programId, assetUid } = await setup(
        'success-asset-version-update',
      );
      const registrationsAccessToken = await createRegistrationsAccessToken({
        programId,
      });

      await patchProgram(
        programId,
        { languages: [RegistrationPreferredLanguage.en] },
        accessToken,
      );

      // Act
      const triggerResponse = await triggerKoboSubmission({
        assetUid,
        submissionUuid,
        koboVersion: KoboMockAssetUids.happyFlowWithChanges,
      });

      // Assert
      expect(triggerResponse.status).toBe(HttpStatus.OK);

      const programAfter = (await getProgram(programId, accessToken)).body;
      expect(programAfter.languages).toContain(
        RegistrationPreferredLanguage.fr,
      );

      // Assert – registration was created from the submission
      const searchResponse = await searchRegistrationByReferenceId(
        submissionUuid,
        programId,
        registrationsAccessToken,
      );
      expect(searchResponse.body.data).toBeArrayOfSize(1);
      expect(searchResponse.body.data[0]).toMatchObject({
        referenceId: submissionUuid,
        fullName: 'John Doe',
        nationalId: '123456789',
      });

      // Assert – versionId on the kobo entity was updated to the new version
      const koboAfter = (await getKoboFromProgram({ programId, accessToken }))
        .body;
      expect(koboAfter.versionId).toBe(KoboMockAssetUids.happyFlowWithChanges);
    });

    it('should return a validation error when the new form version is invalid', async () => {
      // Arrange
      // The mock asset KoboMockAssetUids.bodyThatTriggersErrors is used as
      // koboVersion so `__version__` differs from the stored version, triggering
      // the update path. The deployed form fetched during the update causes
      // validateKoboFormDefinition to throw.
      const submissionUuid = `${KoboMockSubmissionUuids.success}-invalid-version`;
      const { assetUid } = await setup('success-asset-invalid-version');

      // Act
      const triggerResponse = await triggerKoboSubmission({
        assetUid,
        submissionUuid,
        koboVersion: KoboMockAssetUids.bodyThatTriggersErrors,
      });

      // Assert – the mock service forwards the validation error from 121-service
      expect(triggerResponse.status).toBe(HttpStatus.BAD_REQUEST);
      expect(triggerResponse.body.message).toContain(
        'Kobo form definition validation failed',
      );
    });
  });
});
