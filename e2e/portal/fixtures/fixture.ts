import { test as base, TestInfo } from '@playwright/test';

import { TransactionStatusEnum } from '@121-service/src/payments/transactions/enums/transaction-status.enum';
import { UpdateProgramAccessGroupLevelsDto } from '@121-service/src/programs/access-group-levels/dtos/update-program-access-group-levels.dto';
import { CreateProgramRegistrationAttributeDto } from '@121-service/src/programs/dto/program-registration-attribute.dto';
import { RegistrationEntity } from '@121-service/src/registration/entities/registration.entity';
import { RegistrationStatusEnum } from '@121-service/src/registration/enum/registration-status.enum';
import { ApproverSeedMode } from '@121-service/src/scripts/enum/approval-seed-mode.enum';
import { SeedScript } from '@121-service/src/scripts/enum/seed-script.enum';
import {
  postProgramRegistrationAttribute,
  updateProgramAccessGroupLevels,
} from '@121-service/test/helpers/program.helper';
import {
  seedIncludedRegistrations,
  seedPaidRegistrations,
  seedRegistrationsWithStatus,
} from '@121-service/test/helpers/registration.helper';
import {
  getAccessToken,
  resetDB,
} from '@121-service/test/helpers/utility.helper';

import ExportData from '@121-e2e/portal/components/ExportData';
import TableComponent from '@121-e2e/portal/components/TableComponent';
import BasePage from '@121-e2e/portal/pages/BasePage';
import FspSettingsPage from '@121-e2e/portal/pages/FspSettingsPage';
import LoginPage from '@121-e2e/portal/pages/LoginPage';
import PaymentPage from '@121-e2e/portal/pages/PaymentPage';
import PaymentsPage from '@121-e2e/portal/pages/PaymentsPage';
import ProgramMonitoring from '@121-e2e/portal/pages/ProgramMonitoringPage';
import ProgramOverviewPage from '@121-e2e/portal/pages/ProgramOverviewPage';
import ProgramSettingsPage from '@121-e2e/portal/pages/ProgramSettingsPage';
import ProgramSettingsPaymentApprovalPage from '@121-e2e/portal/pages/ProgramSettingsPaymentApprovalPage';
import ProgramSettingsRegistrationDataPage from '@121-e2e/portal/pages/ProgramSettingsRegistrationDataPage';
import ProgramTeamPage from '@121-e2e/portal/pages/ProgramTeamPage';
import RegistrationActivityLogPage from '@121-e2e/portal/pages/RegistrationActivityLogPage';
import RegistrationDebitCardPage from '@121-e2e/portal/pages/RegistrationDebitCardPage';
import RegistrationPersonalInformationPage from '@121-e2e/portal/pages/RegistrationPersonalInformationPage';
import RegistrationsPage from '@121-e2e/portal/pages/RegistrationsPage';
import UsersPage from '@121-e2e/portal/pages/UsersPage';

// Define a comprehensive type for test registration data
// Based on RegistrationEntity with commonly used test-specific properties
type TestRegistration = Partial<RegistrationEntity> & {
  // Test-specific properties not in the entity
  programFspConfigurationName?: string;
  // Additional test-specific properties with constrained types
  testProperties?: Record<string, string | number | boolean>;
};

interface Fixtures {
  resetDBAndSeedRegistrations: (params: {
    seedScript: SeedScript;
    skipSeedRegistrations?: boolean;
    registrations?: TestRegistration[];
    programId?: number;
    navigateToPage?: string;
    seedWithStatus?: RegistrationStatusEnum;
    seedPaidRegistrations?: boolean;
    transferValue?: number;
    seedPaymentMaxWaitTimeMs?: number;
    userCredentials?: {
      username: string;
      password: string;
    };
    includeRegistrationEvents?: boolean;
    approverMode?: ApproverSeedMode;
    enableScopeForProgramId?: number;
  }) => Promise<void>;
  login: (userCredentials?: {
    username: string;
    password: string;
  }) => Promise<void>;
  onlyResetAndSeedRegistrations: (params) => Promise<void>;
  basePage: BasePage;
  exportDataComponent: ExportData;
  fspSettingsPage: FspSettingsPage;
  loginPage: LoginPage;
  paymentPage: PaymentPage;
  paymentsPage: PaymentsPage;
  programMonitoringPage: ProgramMonitoring;
  programOverviewPage: ProgramOverviewPage;
  programSettingsPage: ProgramSettingsPage;
  programSettingsPaymentApprovalPage: ProgramSettingsPaymentApprovalPage;
  programSettingsRegistrationDataPage: ProgramSettingsRegistrationDataPage;
  programTeamPage: ProgramTeamPage;
  registrationActivityLogPage: RegistrationActivityLogPage;
  registrationDebitCardPage: RegistrationDebitCardPage;
  registrationPersonalInformationPage: RegistrationPersonalInformationPage;
  registrationsPage: RegistrationsPage;
  tableComponent: TableComponent;
  usersPage: UsersPage;
  createRegistrationAttribute: (params: {
    programRegistrationAttribute: CreateProgramRegistrationAttributeDto;
    programId: number;
    accessToken: string;
  }) => Promise<void>;
  updateAccessGroupLevels: (params: {
    programId: number;
    updateProgramAccessGroupLevelsDto: UpdateProgramAccessGroupLevelsDto;
    accessToken: string;
  }) => Promise<void>;
}

/**
 * Resets the database to some known state.
 *
 * Can be used as part of a beforeAll or beforeEach hook.
 * We need this to be a separate function because we want to use it in multiple fixtures.
 */
const resetDatabase = async ({
  seedScript,
  includeRegistrationEvents,
  approverMode,
  enableScopeForProgramId,
  nameOfFileContainingTest,
}: {
  seedScript: SeedScript;
  includeRegistrationEvents?: boolean;
  approverMode?: ApproverSeedMode;
  enableScopeForProgramId?: number;
  nameOfFileContainingTest: string;
}) => {
  // Logic to reset the database and seed registrations
  await resetDB({
    seedScript,
    includeRegistrationEvents: includeRegistrationEvents ?? false,
    approverMode,
    enableScopeForProgramId,
    resetIdentifier: nameOfFileContainingTest,
  });
};

/**
 * Seeds the database with registrations.
 *
 * Can be used as part of a beforeAll or beforeEach hook.
 * We need this to be a separate function because we want to use it in multiple fixtures.
 */
const seedRegistrations = async ({
  addPaidRegistrations,
  programId,
  registrations,
  seedWithStatus,
  skipSeedRegistrations,
  transferValue,
  maxWaitTimeMs,
}: {
  addPaidRegistrations?: boolean;
  programId?: number;
  registrations?: TestRegistration[];
  seedWithStatus?: RegistrationStatusEnum;
  skipSeedRegistrations?: boolean;
  transferValue?: number;
  maxWaitTimeMs?: number;
}) => {
  if (skipSeedRegistrations) {
    return;
  }

  // The access token does not need to be the same as in tests.
  const accessToken = await getAccessToken();

  if (addPaidRegistrations) {
    await seedPaidRegistrations({
      registrations: registrations!,
      programId: programId!,
      transferValue: transferValue ?? 20,
      completeStatuses: [TransactionStatusEnum.success],
      maxWaitTimeMs,
    });
  } else if (seedWithStatus) {
    await seedRegistrationsWithStatus(
      registrations ?? [],
      programId ?? 1,
      accessToken,
      seedWithStatus,
    );
  } else {
    await seedIncludedRegistrations(
      registrations ?? [],
      programId ?? 1,
      accessToken,
    );
  }
};

const createRegistrationAttribute = async ({
  programRegistrationAttribute,
  programId,
  accessToken,
}: {
  programRegistrationAttribute: CreateProgramRegistrationAttributeDto;
  programId: number;
  accessToken: string;
}) => {
  await postProgramRegistrationAttribute(
    programRegistrationAttribute,
    programId,
    accessToken,
  );
};

const updateAccessGroupLevels = async ({
  programId,
  updateProgramAccessGroupLevelsDto,
  accessToken,
}: {
  programId: number;
  updateProgramAccessGroupLevelsDto: UpdateProgramAccessGroupLevelsDto;
  accessToken: string;
}) => {
  await updateProgramAccessGroupLevels(
    programId,
    updateProgramAccessGroupLevelsDto,
    accessToken,
  );
};

export const customSharedFixture = base.extend<Fixtures>({
  // This fixture function actually does 5 things:
  // 1. Resets the database to a known state.
  // 2. Seeds the database with registrations.
  // 3. Logs in to the portal.
  // 4. Optionally navigates to a specific page after login.
  // 5. Returns the access token.
  resetDBAndSeedRegistrations: async ({ page }, use, testInfo: TestInfo) => {
    const fn = async (params: {
      // For resetting the database.
      approverMode?: ApproverSeedMode;
      includeRegistrationEvents?: boolean;
      seedScript: SeedScript;
      enableScopeForProgramId?: number;
      // For seeding registrations.
      programId?: number;
      registrations?: TestRegistration[];
      seedPaidRegistrations?: boolean;
      seedWithStatus?: RegistrationStatusEnum;
      skipSeedRegistrations?: boolean;
      transferValue?: number;
      seedPaymentMaxWaitTimeMs?: number;
      // For logging and navigation afterwards.
      userCredentials?: {
        username: string;
        password: string;
      };
      navigateToPage?: string;
    }): Promise<void> => {
      await resetDatabase({
        approverMode: params.approverMode,
        includeRegistrationEvents: params.includeRegistrationEvents,
        seedScript: params.seedScript,
        enableScopeForProgramId: params.enableScopeForProgramId,
        nameOfFileContainingTest: testInfo.file,
      });
      await seedRegistrations({
        skipSeedRegistrations: params.skipSeedRegistrations,
        registrations: params.registrations,
        programId: params.programId,
        seedWithStatus: params.seedWithStatus,
        addPaidRegistrations: params.seedPaidRegistrations,
        transferValue: params.transferValue,
        maxWaitTimeMs: params.seedPaymentMaxWaitTimeMs,
      });

      // Login
      const loginPage = new LoginPage(page);
      if (params?.userCredentials) {
        await loginPage.login({
          username: params.userCredentials.username,
          password: params.userCredentials.password,
          skipUrlCheck: params?.navigateToPage ? true : false,
        });
      } else {
        await loginPage.loginAsAdmin({
          skipUrlCheck: params?.navigateToPage ? true : false,
        });
      }

      if (params.navigateToPage) {
        await loginPage.goto(params.navigateToPage);
      }
    };

    await use(fn);
  },

  login: async ({ page }, use) => {
    const fn = async (userCredentials?: {
      username: string;
      password: string;
    }): Promise<void> => {
      const loginPage = new LoginPage(page);
      if (userCredentials) {
        await loginPage.login({
          username: userCredentials.username,
          password: userCredentials.password,
        });
      } else {
        await loginPage.loginAsAdmin();
      }
    };
    await use(fn);
  },

  /**
   * "only" to indicate that it _only_ does those things and not a bunch of
   * other stuff like the resetDBAndSeedRegistrations fixture.
   *
   * Can be used in beforeAll and beforeEach as it does not use page.
   */
  // eslint-disable-next-line no-empty-pattern -- The page-object is not needed in this fixture, but is required by the fixture function signature.
  onlyResetAndSeedRegistrations: async ({}, use, testInfo: TestInfo) => {
    const fn = async (params) => {
      await resetDatabase({
        approverMode: params.approverMode,
        includeRegistrationEvents: params.includeRegistrationEvents,
        seedScript: params.seedScript,
        enableScopeForProgramId: params.enableScopeForProgramId,
        nameOfFileContainingTest: testInfo.file,
      });
      await seedRegistrations({
        skipSeedRegistrations: params.skipSeedRegistrations,
        registrations: params.registrations,
        programId: params.programId,
        seedWithStatus: params.seedWithStatus,
        addPaidRegistrations: params.seedPaidRegistrations,
        transferValue: params.transferValue,
        maxWaitTimeMs: params.seedPaymentMaxWaitTimeMs,
      });
    };
    await use(fn);
  },

  exportDataComponent: async ({ page }, use) => {
    await use(new ExportData(page));
  },

  tableComponent: async ({ page }, use) => {
    await use(new TableComponent(page));
  },

  basePage: async ({ page }, use) => {
    await use(new BasePage(page));
  },

  fspSettingsPage: async ({ page }, use) => {
    await use(new FspSettingsPage(page));
  },

  programOverviewPage: async ({ page }, use) => {
    await use(new ProgramOverviewPage(page));
  },

  loginPage: async ({ page }, use) => {
    await use(new LoginPage(page));
  },

  paymentPage: async ({ page }, use) => {
    await use(new PaymentPage(page));
  },

  paymentsPage: async ({ page }, use) => {
    await use(new PaymentsPage(page));
  },

  programMonitoringPage: async ({ page }, use) => {
    await use(new ProgramMonitoring(page));
  },

  programSettingsPage: async ({ page }, use) => {
    await use(new ProgramSettingsPage(page));
  },

  programSettingsPaymentApprovalPage: async ({ page }, use) => {
    await use(new ProgramSettingsPaymentApprovalPage(page));
  },

  programSettingsRegistrationDataPage: async ({ page }, use) => {
    await use(new ProgramSettingsRegistrationDataPage(page));
  },

  programTeamPage: async ({ page }, use) => {
    await use(new ProgramTeamPage(page));
  },

  registrationActivityLogPage: async ({ page }, use) => {
    await use(new RegistrationActivityLogPage(page));
  },

  registrationDebitCardPage: async ({ page }, use) => {
    await use(new RegistrationDebitCardPage(page));
  },

  registrationPersonalInformationPage: async ({ page }, use) => {
    await use(new RegistrationPersonalInformationPage(page));
  },

  registrationsPage: async ({ page }, use) => {
    await use(new RegistrationsPage(page));
  },

  usersPage: async ({ page }, use) => {
    await use(new UsersPage(page));
  },

  // eslint-disable-next-line no-empty-pattern -- The page-object is not needed in this fixture, but is required by the fixture function signature.
  createRegistrationAttribute: async ({}, use) => {
    const fn = async (params) => {
      await createRegistrationAttribute({
        programRegistrationAttribute: params.programRegistrationAttribute,
        programId: params.programId,
        accessToken: params.accessToken,
      });
    };
    await use(fn);
  },

  // eslint-disable-next-line no-empty-pattern -- The page-object is not needed in this fixture, but is required by the fixture function signature.
  updateAccessGroupLevels: async ({}, use) => {
    const fn = async (params) => {
      await updateAccessGroupLevels({
        programId: params.programId,
        updateProgramAccessGroupLevelsDto:
          params.updateProgramAccessGroupLevelsDto,
        accessToken: params.accessToken,
      });
    };
    await use(fn);
  },
});
