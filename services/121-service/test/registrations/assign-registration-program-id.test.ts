import { HttpStatus } from '@nestjs/common';

import { CurrencyCode } from '@121-service/src/exchange-rates/enums/currency-code.enum';
import { FspConfigurationProperties } from '@121-service/src/fsp-integrations/shared/enum/fsp-configuration-properties.enum';
import { Fsps } from '@121-service/src/fsp-integrations/shared/enum/fsp-name.enum';
import { CreateProgramFspConfigurationDto } from '@121-service/src/program-fsp-configurations/dtos/create-program-fsp-configuration.dto';
import { CreateProgramDto } from '@121-service/src/programs/dto/create-program.dto';
import { DebugScope } from '@121-service/src/scripts/enum/debug-scope.enum';
import { SeedScript } from '@121-service/src/scripts/enum/seed-script.enum';
import { PermissionEnum } from '@121-service/src/user/enum/permission.enum';
import { registrationScopedKisumuEastPv } from '@121-service/test/fixtures/scoped-registrations';
import { postProgram } from '@121-service/test/helpers/program.helper';
import { postProgramFspConfiguration } from '@121-service/test/helpers/program-fsp-configuration.helper';
import {
  getRegistrations,
  importRegistrations,
  waitForRegistrationCount,
} from '@121-service/test/helpers/registration.helper';
import {
  createAccessTokenWithPermissions,
  getAccessToken,
  getAccessTokenScoped,
  resetDB,
} from '@121-service/test/helpers/utility.helper';
import { programIdPV } from '@121-service/test/registrations/pagination/pagination-data';

const numberOfConcurrentBatches = 3;
const registrationsPerBatch = 2;
const numberOfConcurrentRegistrations =
  numberOfConcurrentBatches * registrationsPerBatch;
const numberOfOutOfScopeRegistrations = 4;
const numberOfInScopeRegistrations = 2;

const createRegistrations = ({
  scope,
  referenceIdPrefix,
  count,
}: {
  scope: DebugScope;
  referenceIdPrefix: string;
  count: number;
}) =>
  Array.from({ length: count }, (_, index) => ({
    ...registrationScopedKisumuEastPv,
    referenceId: `${referenceIdPrefix}-${index}`,
    scope,
  }));

const createSequenceUpTo = (count: number) =>
  Array.from({ length: count }, (_, index) => index + 1);

const minimalProgram: CreateProgramDto = {
  titlePortal: { en: 'Program for registrationProgramId tests' },
  currency: CurrencyCode.EUR,
};

// Name matches registrationScopedKisumuEastPv.programFspConfigurationName, so imported registrations resolve to this configuration
const newProgramFspConfiguration: CreateProgramFspConfigurationDto = {
  name: Fsps.intersolveVoucherPaper,
  label: { en: 'Intersolve Voucher Paper' },
  fspName: Fsps.intersolveVoucherPaper,
  properties: [
    { name: FspConfigurationProperties.username, value: 'username' },
    { name: FspConfigurationProperties.password, value: 'password' },
  ],
};

// Each test creates its own program so registrationProgramId counters never leak between tests
const createProgram = async ({
  accessToken,
}: {
  accessToken: string;
}): Promise<{ programId: number; programAccessToken: string }> => {
  const createProgramResponse = await postProgram(minimalProgram, accessToken);
  expect(createProgramResponse.statusCode).toBe(HttpStatus.CREATED);
  const programId = createProgramResponse.body.id;

  await postProgramFspConfiguration({
    programId,
    body: newProgramFspConfiguration,
    accessToken,
  });

  // The creator only gets Program Admin on a new program, which cannot import registrations
  const programAccessToken = await createAccessTokenWithPermissions({
    permissions: Object.values(PermissionEnum),
    adminAccessToken: accessToken,
    programId,
  });

  return { programId, programAccessToken };
};

describe('Assign registrationProgramId', () => {
  let accessToken: string;

  beforeAll(async () => {
    await resetDB({
      seedScript: SeedScript.nlrcMultiple,
      enableScopeForProgramId: programIdPV,
    });
    accessToken = await getAccessToken();
  });

  it('should assign a unique sequential registrationProgramId to concurrently imported registrations', async () => {
    // Arrange
    const { programId, programAccessToken } = await createProgram({
      accessToken,
    });
    const registrationBatches = Array.from(
      { length: numberOfConcurrentBatches },
      (_, batchIndex) =>
        createRegistrations({
          scope: DebugScope.KisumuEast,
          referenceIdPrefix: `concurrent-import-${batchIndex}`,
          count: registrationsPerBatch,
        }),
    );

    // Act
    const responses = await Promise.all(
      registrationBatches.map((registrations) =>
        importRegistrations(programId, registrations, programAccessToken),
      ),
    );

    // Assert
    for (const response of responses) {
      expect(response.statusCode).toBe(HttpStatus.CREATED);
    }

    const registrations = await waitForRegistrationCount({
      programId,
      expectedCount: numberOfConcurrentRegistrations,
      accessToken: programAccessToken,
      sort: { field: 'registrationProgramId', direction: 'ASC' },
    });

    expect(
      registrations.map((registration) => registration.registrationProgramId),
    ).toEqual(createSequenceUpTo(numberOfConcurrentRegistrations));
  });

  it('should continue the registrationProgramId sequence of registrations outside the scope of the importing user', async () => {
    // Arrange
    await importRegistrations(
      programIdPV,
      createRegistrations({
        scope: DebugScope.TurkanaNorth,
        referenceIdPrefix: 'out-of-scope-import',
        count: numberOfOutOfScopeRegistrations,
      }),
      accessToken,
    );
    const scopedAccessToken = await getAccessTokenScoped(DebugScope.Kisumu);

    // Act
    const importResponse = await importRegistrations(
      programIdPV,
      createRegistrations({
        scope: DebugScope.KisumuEast,
        referenceIdPrefix: 'in-scope-import',
        count: numberOfInScopeRegistrations,
      }),
      scopedAccessToken,
    );

    // Assert
    expect(importResponse.statusCode).toBe(HttpStatus.CREATED);

    const scopedRegistrationsResponse = await getRegistrations({
      programId: programIdPV,
      accessToken: scopedAccessToken,
    });
    expect(scopedRegistrationsResponse.body.data).toHaveLength(
      numberOfInScopeRegistrations,
    );

    const registrations = await waitForRegistrationCount({
      programId: programIdPV,
      expectedCount:
        numberOfOutOfScopeRegistrations + numberOfInScopeRegistrations,
      accessToken,
      sort: { field: 'registrationProgramId', direction: 'ASC' },
    });
    expect(
      registrations.map((registration) => registration.registrationProgramId),
    ).toEqual(
      createSequenceUpTo(
        numberOfOutOfScopeRegistrations + numberOfInScopeRegistrations,
      ),
    );
  });
});
