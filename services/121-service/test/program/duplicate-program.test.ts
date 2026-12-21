import { HttpStatus } from '@nestjs/common';

import { CurrencyCode } from '@121-service/src/exchange-rates/enums/currency-code.enum';
import { FspConfigurationProperties } from '@121-service/src/fsp-integrations/shared/enum/fsp-configuration-properties.enum';
import { Fsps } from '@121-service/src/fsp-integrations/shared/enum/fsp-name.enum';
import { CreateProgramFspConfigurationDto } from '@121-service/src/program-fsp-configurations/dtos/create-program-fsp-configuration.dto';
import { ProgramFspConfigurationResponseDto } from '@121-service/src/program-fsp-configurations/dtos/program-fsp-configuration-response.dto';
import { CreateProgramDto } from '@121-service/src/programs/dto/create-program.dto';
import { CreateProgramApprovalThresholdDto } from '@121-service/src/programs/program-approval-thresholds/dtos/create-program-approval-threshold.dto';
import { SeedScript } from '@121-service/src/scripts/enum/seed-script.enum';
import { RegistrationPreferredLanguage } from '@121-service/src/shared/enum/registration-preferred-language.enum';
import { API_KEY_HEADER_NAME } from '@121-service/src/strategies/api-key-header-name.const';
import { DefaultUserRole } from '@121-service/src/user/enum/user-role.enum';
import {
  duplicateProgram,
  getProgram,
  postProgram,
} from '@121-service/test/helpers/program.helper';
import {
  createOrReplaceProgramApprovalThresholdsWithNewUser,
  getProgramApprovalThresholds,
} from '@121-service/test/helpers/program-approval-threshold.helper';
import {
  getProgramFspConfigurations,
  postProgramFspConfiguration,
} from '@121-service/test/helpers/program-fsp-configuration.helper';
import { getAllUsersByProgramId } from '@121-service/test/helpers/user.helper';
import {
  assignUserToProgram,
  createUserAssignedToProgram,
  getAccessToken,
  getServer,
  resetDB,
} from '@121-service/test/helpers/utility.helper';

describe('Duplicate program', () => {
  let accessToken: string;

  const sourceProgram: CreateProgramDto = {
    titlePortal: { en: 'Source program' },
    currency: CurrencyCode.EUR,
    languages: [RegistrationPreferredLanguage.en],
    description: { en: 'Program that gets duplicated' },
    targetNrRegistrations: 250,
    budget: 100000,
    fixedTransferValue: 25,
    validation: true,
    enableScope: false,
    enableMaxPayments: true,
  };

  const sourceFspConfiguration: CreateProgramFspConfigurationDto = {
    name: 'duplicate-test-visa',
    label: { en: 'Duplicate test FSP' },
    fspName: Fsps.intersolveVisa,
    properties: [
      { name: FspConfigurationProperties.brandCode, value: 'some-brand-code' },
      { name: FspConfigurationProperties.maxBalanceInCents, value: 15000 },
    ],
  };

  const lowThresholdAmount = 0;
  const highThresholdAmount = 5000;

  beforeEach(async () => {
    await resetDB({ seedScript: SeedScript.productionInitialState });
    accessToken = await getAccessToken();
  });

  it('should duplicate a program and its relations and persist it', async () => {
    // Arrange

    // Program
    const sourceProgramResult = await postProgram(sourceProgram, accessToken);
    const sourceProgramId = sourceProgramResult.body.id;

    // Fsp configuration
    await postProgramFspConfiguration({
      programId: sourceProgramId,
      body: sourceFspConfiguration,
      accessToken,
    });

    // Approval thresholds
    const [lowThresholdApproverId, highThresholdApproverId] = await Promise.all(
      [
        createUserAssignedToProgram({
          programId: sourceProgramId,
          roles: [DefaultUserRole.View],
          adminAccessToken: accessToken,
        }),
        createUserAssignedToProgram({
          programId: sourceProgramId,
          roles: [DefaultUserRole.View],
          adminAccessToken: accessToken,
        }),
      ],
    );
    const sourceThresholds: CreateProgramApprovalThresholdDto[] = [
      {
        thresholdAmount: lowThresholdAmount,
        userIds: [lowThresholdApproverId],
      },
      {
        thresholdAmount: highThresholdAmount,
        userIds: [highThresholdApproverId],
      },
    ];
    await createOrReplaceProgramApprovalThresholdsWithNewUser({
      programId: sourceProgramId,
      thresholds: sourceThresholds,
    });

    const duplicateBody: CreateProgramDto = {
      ...sourceProgram,
      titlePortal: { en: 'Duplicated program' },
    };

    // Act
    const duplicateResponse = await duplicateProgram({
      copyFromProgramId: sourceProgramId,
      accessToken,
      body: duplicateBody,
    });

    // Assert
    expect(duplicateResponse.statusCode).toBe(HttpStatus.CREATED);

    // Program
    const duplicatedProgramId = duplicateResponse.body.id;
    const duplicatedProgram = (
      await getProgram(duplicatedProgramId, accessToken)
    ).body;
    expect(duplicatedProgramId).not.toBe(sourceProgramId);
    expect(duplicatedProgram.titlePortal).toStrictEqual(
      duplicateBody.titlePortal,
    );
    expect(duplicatedProgram.currency).toBe(sourceProgram.currency);
    expect(duplicatedProgram.description).toStrictEqual(
      sourceProgram.description,
    );
    expect(duplicatedProgram.targetNrRegistrations).toBe(
      sourceProgram.targetNrRegistrations,
    );
    expect(duplicatedProgram.budget).toBe(sourceProgram.budget);
    expect(duplicatedProgram.fixedTransferValue).toBe(
      sourceProgram.fixedTransferValue,
    );
    expect(duplicatedProgram.validation).toBe(sourceProgram.validation);
    expect(duplicatedProgram.enableScope).toBe(sourceProgram.enableScope);
    expect(duplicatedProgram.enableMaxPayments).toBe(
      sourceProgram.enableMaxPayments,
    );

    // Fsp configurations
    const duplicatedFspConfigurations = (
      await getProgramFspConfigurations({
        programId: duplicatedProgramId,
        accessToken,
      })
    ).body;
    const duplicatedConfiguration = duplicatedFspConfigurations.find(
      (configuration) => configuration.name === sourceFspConfiguration.name,
    );
    expect(duplicatedConfiguration?.fspName).toBe(
      sourceFspConfiguration.fspName,
    );
    for (const property of sourceFspConfiguration.properties ?? []) {
      expect(getPropertyValue(duplicatedConfiguration, property.name)).toBe(
        property.value,
      );
    }

    // Aidworker assignments
    const sourceUsers: { id: number; roles: { role: string }[] }[] = (
      await getAllUsersByProgramId({
        programId: sourceProgramId,
        accessToken,
      })
    ).body;
    const duplicatedUsers: { id: number; roles: { role: string }[] }[] = (
      await getAllUsersByProgramId({
        programId: duplicatedProgramId,
        accessToken,
      })
    ).body;
    expect(rolesByUserId(duplicatedUsers)).toEqual(rolesByUserId(sourceUsers));

    // Approval thresholds
    const duplicatedThresholds = (
      await getProgramApprovalThresholds({
        programId: duplicatedProgramId,
        accessToken,
      })
    ).body;
    expect(approversByThresholdAmount(duplicatedThresholds)).toEqual(
      new Map([
        [lowThresholdAmount, [lowThresholdApproverId]],
        [highThresholdAmount, [highThresholdApproverId]],
      ]),
    );
  });

  it('should not give a machine user of the source program access to the duplicated program', async () => {
    // Arrange
    const sourceProgramId = (await postProgram(sourceProgram, accessToken)).body
      .id;
    const { body: machineUser } = await getServer()
      .post('/users/machine-users')
      .set('Cookie', [accessToken])
      .send({ username: 'machine-user-of-source-program' });
    await assignUserToProgram({
      programId: sourceProgramId,
      userId: machineUser.id,
      roles: [DefaultUserRole.View],
      adminAccessToken: accessToken,
    });
    const getRegistrationsWithApiKey = async ({
      programId,
    }: {
      programId: number;
    }) =>
      await getServer()
        .get(`/programs/${programId}/registrations`)
        .set(API_KEY_HEADER_NAME, machineUser.apiKey);

    // Act
    const duplicateResponse = await duplicateProgram({
      copyFromProgramId: sourceProgramId,
      accessToken,
      body: { ...sourceProgram, titlePortal: { en: 'Duplicated program' } },
    });

    // Assert
    expect(duplicateResponse.status).toBe(HttpStatus.CREATED);
    expect(duplicateResponse.body.id).toEqual(expect.any(Number));
    const sourceProgramResponse = await getRegistrationsWithApiKey({
      programId: sourceProgramId,
    });
    const duplicatedProgramResponse = await getRegistrationsWithApiKey({
      programId: duplicateResponse.body.id,
    });
    expect(sourceProgramResponse.status).toBe(HttpStatus.OK);
    expect(duplicatedProgramResponse.status).toBe(HttpStatus.FORBIDDEN);
  });

  // ---------------------------------------------------------------------------
  // Assertion helpers
  // ---------------------------------------------------------------------------

  function approversByThresholdAmount(
    thresholds: { thresholdAmount: number; approvers: { userId: number }[] }[],
  ): Map<number, number[]> {
    return new Map(
      thresholds.map((threshold) => [
        threshold.thresholdAmount,
        threshold.approvers.map((approver) => approver.userId).sort(),
      ]),
    );
  }

  function rolesByUserId(
    users: { id: number; roles: { role: string }[] }[],
  ): Map<number, string[]> {
    return new Map(
      [...users]
        .sort((a, b) => a.id - b.id)
        .map((user) => [user.id, user.roles.map((role) => role.role).sort()]),
    );
  }

  function getPropertyValue(
    configuration: ProgramFspConfigurationResponseDto | undefined,
    propertyName: FspConfigurationProperties,
  ) {
    return configuration?.properties.find(
      (property) => property.name === propertyName,
    )?.value;
  }
});
