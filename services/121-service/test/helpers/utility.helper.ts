import { HttpStatus } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import * as request from 'supertest';
import TestAgent from 'supertest/lib/agent';

import { env } from '@121-service/src/env';
import { ApproverSeedMode } from '@121-service/src/scripts/enum/approval-seed-mode.enum';
import { DebugScope } from '@121-service/src/scripts/enum/debug-scope.enum';
import { SeedScript } from '@121-service/src/scripts/enum/seed-script.enum';
import { getDebugScopeUsername } from '@121-service/src/scripts/helpers/debug-scope-username.helper';
import { CookieNames } from '@121-service/src/shared/enum/cookie.enums';
import { CreateProgramAssignmentDto } from '@121-service/src/user/dto/assign-aw-to-program.dto';
import { AssignedAccessGroupDto } from '@121-service/src/user/dto/assigned-access-group.dto';
import { CreateUsersDto } from '@121-service/src/user/dto/create-user.dto';
import { CreateUserRoleDto } from '@121-service/src/user/dto/create-user-role.dto';
import { UserRoleResponseDTO } from '@121-service/src/user/dto/userrole-response.dto';
import { PermissionEnum } from '@121-service/src/user/enum/permission.enum';
import { DefaultUserRole } from '@121-service/src/user/enum/user-role.enum';

export function generateUniqueTestId(): string {
  const timestamp = Date.now();

  return `${timestamp}_${randomUUID().slice(0, 8)}`;
}

export function getHostname(): string {
  return `${env.EXTERNAL_121_SERVICE_URL}/api`;
}

export function getServer(): TestAgent<request.Test> {
  return request.agent(getHostname());
}

export function getMockServer(): TestAgent<request.Test> {
  return request.agent(`${env.MOCK_SERVICE_URL}/api`);
}

function getCallerFilePath(): string {
  const stack = new Error().stack ?? '';
  // Stack: [0] Error, [1] getCallerFilePath, [2] caller of this function, [3] actual caller we want
  const callerLine = stack.split('\n')[3];

  if (!callerLine) {
    return 'unknown';
  }

  // Try format with parentheses: "at Object.<anonymous> (/path/to/file.ts:42:10)"
  const matchWithParens = callerLine.match(/\((.+?):\d+:\d+\)/);
  if (matchWithParens) {
    return matchWithParens[1];
  }

  // Try format without parentheses: "at /path/to/file.ts:42:10"
  const matchWithoutParens = callerLine.match(/at\s+(.+?):\d+:\d+/);
  if (matchWithoutParens) {
    return matchWithoutParens[1];
  }

  return 'unknown';
}

export async function resetDB({
  seedScript,
  includeRegistrationEvents = false,
  approverMode,
  enableScopeForProgramId,
  // In most cases we can dynamically determine this.
  resetIdentifier = getCallerFilePath(),
}: {
  seedScript: SeedScript;
  includeRegistrationEvents?: boolean;
  approverMode?: ApproverSeedMode;
  enableScopeForProgramId?: number;
  resetIdentifier?: string;
}): Promise<request.Response> {
  const resetResponse = await getServer()
    .post('/scripts/reset')
    .query({
      script: seedScript,
      isApiTests: true,
      includeRegistrationEvents,
      resetIdentifier,
      approverMode,
    })
    .send({
      secret: env.RESET_SECRET,
    });

  if (enableScopeForProgramId === undefined) {
    return resetResponse;
  }

  const accessToken = await getAccessToken();
  const enableScopeResponse = await getServer()
    .patch(`/programs/${enableScopeForProgramId}`)
    .set('Cookie', [accessToken])
    .send({ enableScope: true });

  if (enableScopeResponse.status !== HttpStatus.OK) {
    throw new Error(
      `Failed to enable scope for program ${enableScopeForProgramId}: ${enableScopeResponse.status} - ${JSON.stringify(enableScopeResponse.body)}`,
    );
  }

  return resetResponse;
}

export function resetDuplicateRegistrations({
  mockPowerNumberRegistrations,
  skipIntroduceDuplicates = false,
}: {
  mockPowerNumberRegistrations: number;
  skipIntroduceDuplicates?: boolean;
}): Promise<request.Response> {
  return getServer()
    .post('/scripts/duplicate-registrations')
    .query({
      mockPowerNumberRegistrations,
      skipIntroduceDuplicates,
    })
    .send({
      secret: env.RESET_SECRET,
    });
}

export function loginApi(
  username: string,
  password: string,
): Promise<request.Response> {
  return getServer().post(`/users/login`).send({
    username,
    password,
  });
}

export async function logoutUser(
  accessToken: string,
): Promise<request.Response> {
  return getServer().post('/users/logout').set('Cookie', [accessToken]).send();
}

export async function getAccessToken(
  username = env.USERCONFIG_121_SERVICE_EMAIL_ADMIN,
  password = env.USERCONFIG_121_SERVICE_PASSWORD_ADMIN,
): Promise<string> {
  const login = await loginApi(username, password);

  if (login.statusCode !== HttpStatus.CREATED) {
    throw new Error(`Login failed with status code: ${login.statusCode}`);
  }

  const cookies = login.get('Set-Cookie');
  const accessToken = cookies
    ?.find((cookie: string) => cookie.startsWith(CookieNames.general))
    ?.split(';')[0];

  if (!accessToken) {
    throw new Error('Access token not found');
  }

  return accessToken;
}

export async function getAccessTokenScoped(
  defaultScope: DebugScope,
): Promise<string> {
  return await getAccessToken(
    getDebugScopeUsername({ scope: defaultScope }),
    env.USERCONFIG_121_SERVICE_PASSWORD_CVA_MANAGER,
  );
}

export async function getAccessTokenCvaManager(): Promise<string> {
  return await getAccessToken(
    env.USERCONFIG_121_SERVICE_EMAIL_CVA_MANAGER,
    env.USERCONFIG_121_SERVICE_PASSWORD_CVA_MANAGER,
  );
}

export async function getAccessTokenFinanceManager(): Promise<string> {
  return await getAccessToken(
    env.USERCONFIG_121_SERVICE_EMAIL_FINANCE_MANAGER,
    env.USERCONFIG_121_SERVICE_PASSWORD_FINANCE_MANAGER,
  );
}

export async function removeProgramAssignment(
  programId: number,
  userId: number,
  accessToken: string,
): Promise<request.Response> {
  return getServer()
    .delete(`/programs/${programId}/users/${userId}`)
    .set('Cookie', [accessToken])
    .send();
}

export async function runCronJobDoNedbankReconciliation(): Promise<request.Response> {
  const accessToken = await getAccessToken();

  return await getServer()
    .patch('/cronjobs/fsps/nedbank')
    .set('Cookie', [accessToken]);
}

export async function runCronJobDoMtnReconciliation(): Promise<request.Response> {
  const accessToken = await getAccessToken();

  return await getServer()
    .patch('/cronjobs/fsps/mtn')
    .set('Cookie', [accessToken]);
}

export async function runCronJobDoAlFouadReconciliation(): Promise<request.Response> {
  const accessToken = await getAccessToken();

  return await getServer()
    .patch('/cronjobs/fsps/al-fouad')
    .set('Cookie', [accessToken]);
}

export async function getRole(type: string): Promise<UserRoleResponseDTO> {
  const accessToken = await getAccessToken();
  const allRolesResponse = await getServer()
    .get(`/roles/`)
    .set('Cookie', [accessToken])
    .send();

  const allRoles = allRolesResponse.body;

  return allRoles.find((role: UserRoleResponseDTO) => role.role === type);
}

export async function createRole({
  roleName,
  label,
  description,
  permissions,
  adminAccessToken,
}: {
  roleName: string;
  label: string;
  description: string;
  permissions: PermissionEnum[];
  adminAccessToken: string;
}): Promise<number> {
  const createRoleDto: CreateUserRoleDto = {
    role: roleName,
    label,
    description,
    permissions,
  };

  const createRoleResponse = await getServer()
    .post('/roles')
    .set('Cookie', [adminAccessToken])
    .send(createRoleDto);

  if (createRoleResponse.status !== HttpStatus.CREATED) {
    throw new Error(
      `Failed to create role: ${createRoleResponse.status} - ${JSON.stringify(createRoleResponse.body)}`,
    );
  }

  return createRoleResponse.body.id;
}

export async function createUser({
  username,
  displayName,
  adminAccessToken,
}: {
  username: string;
  displayName: string;
  adminAccessToken: string;
}): Promise<void> {
  const createUserDto: CreateUsersDto = {
    users: [
      {
        username,
        displayName,
      },
    ],
  };

  const createUserResponse = await getServer()
    .post('/users')
    .set('Cookie', [adminAccessToken])
    .send(createUserDto);

  if (createUserResponse.status !== HttpStatus.NO_CONTENT) {
    throw new Error(
      `Failed to create user: ${createUserResponse.status} - ${JSON.stringify(createUserResponse.body)}`,
    );
  }
}

/**
 * Searches for a user by username within a program context
 */
export async function findUserByUsername({
  programId,
  username,
  adminAccessToken,
}: {
  programId: number;
  username: string;
  adminAccessToken: string;
}): Promise<number> {
  const searchUserResponse = await getServer()
    .get(`/programs/${programId}/users/search`)
    .set('Cookie', [adminAccessToken])
    .query({ username });

  if (
    searchUserResponse.status !== HttpStatus.OK ||
    !searchUserResponse.body.length
  ) {
    throw new Error(`Failed to find user: ${searchUserResponse.status}`);
  }

  return searchUserResponse.body[0].id;
}

export async function getUserIdsByUsernames({
  usernames,
  programId,
  adminAccessToken,
}: {
  usernames: string[];
  programId: number;
  adminAccessToken: string;
}): Promise<number[]> {
  return Promise.all(
    usernames.map((username) =>
      findUserByUsername({ programId, username, adminAccessToken }),
    ),
  );
}

export async function assignUserToProgram({
  programId,
  userId,
  roles,
  scope,
  accessGroups,
  adminAccessToken,
}: {
  programId: number;
  userId: number;
  roles: string[];
  scope?: string;
  accessGroups?: AssignedAccessGroupDto[];
  adminAccessToken: string;
}): Promise<void> {
  const assignmentDto: CreateProgramAssignmentDto = {
    roles: roles as DefaultUserRole[],
    scope,
    accessGroups,
  };

  const assignmentResponse = await getServer()
    .put(`/programs/${programId}/users/${userId}`)
    .set('Cookie', [adminAccessToken])
    .send(assignmentDto);

  if (assignmentResponse.status !== HttpStatus.OK) {
    throw new Error(
      `Failed to assign user to program: ${assignmentResponse.status} - ${JSON.stringify(assignmentResponse.body)}`,
    );
  }
}

export async function setUserPassword({
  username,
  currentPassword = env.USERCONFIG_121_SERVICE_PASSWORD_TESTING,
  newPassword,
  adminAccessToken,
}: {
  username: string;
  currentPassword?: string;
  newPassword: string;
  adminAccessToken: string;
}): Promise<{ id: number }> {
  const response = await getServer()
    .post('/users/password')
    .set('Cookie', [adminAccessToken])
    .send({
      username,
      password: currentPassword,
      newPassword,
    });

  if (response.status !== HttpStatus.CREATED) {
    throw new Error(
      `Failed to set user password: ${response.status} - ${JSON.stringify(response.body)}`,
    );
  }

  return { id: response.body.user.id };
}

export async function createUserWithPermissions({
  permissions,
  programId,
  adminAccessToken,
  scope,
  accessGroups,
}: {
  permissions: PermissionEnum[];
  programId: number;
  adminAccessToken: string;
  scope?: string;
  accessGroups?: AssignedAccessGroupDto[];
}): Promise<{ username: string; password: string; userId: number }> {
  // Generate unique identifiers
  const uniqueId = generateUniqueTestId();
  const roleName = `test_role_${uniqueId}`;
  const username = `test_user_${uniqueId}@example.org`;
  const password = `test_user_${uniqueId}_password`;
  const displayName = `Test User ${uniqueId.split('_')[0]}`;

  await createRole({
    roleName,
    label: `Test Role ${uniqueId}`,
    description: `Automatically created test role with permissions: ${permissions.join(', ')}`,
    permissions,
    adminAccessToken,
  });

  await createUser({
    username,
    displayName,
    adminAccessToken,
  });

  // Reset created user's password to its own unique value
  const createdUser = await setUserPassword({
    username,
    newPassword: password,
    adminAccessToken,
  });
  const userId = createdUser.id;

  // Assign user to program with the custom role
  await assignUserToProgram({
    programId,
    userId,
    roles: [roleName],
    scope,
    accessGroups,
    adminAccessToken,
  });

  return { username, password, userId };
}

export async function createUserAssignedToProgram({
  programId,
  roles,
  scope,
  accessGroups,
  adminAccessToken,
}: {
  programId: number;
  roles: DefaultUserRole[];
  scope?: string;
  accessGroups?: AssignedAccessGroupDto[];
  adminAccessToken: string;
}): Promise<number> {
  const uniqueId = generateUniqueTestId();
  const username = `test_user_${uniqueId}@example.org`;

  await createUser({
    username,
    displayName: `Test User ${uniqueId.split('_')[0]}`,
    adminAccessToken,
  });

  const userId = await findUserByUsername({
    programId,
    username,
    adminAccessToken,
  });

  await assignUserToProgram({
    programId,
    userId,
    roles,
    scope,
    accessGroups,
    adminAccessToken,
  });

  return userId;
}

export async function createAccessTokenWithPermissions({
  permissions,
  adminAccessToken,
  programId,
  scope,
  accessGroups,
}: {
  permissions: PermissionEnum[];
  adminAccessToken: string;
  programId: number;
  scope?: string;
  accessGroups?: AssignedAccessGroupDto[];
}): Promise<string> {
  const { username, password } = await createUserWithPermissions({
    permissions,
    programId,
    adminAccessToken,
    scope,
    accessGroups,
  });

  return getAccessToken(username, password);
}

function removeNestedProperties<T extends object>(
  obj: T,
  keysToIgnore: string[],
): T {
  if (Array.isArray(obj)) {
    return obj.map((item) => removeNestedProperties(item, keysToIgnore)) as T;
  }

  if (!obj || typeof obj !== 'object') {
    return obj;
  }

  return Object.keys(obj).reduce((acc, key) => {
    if (keysToIgnore.includes(key)) {
      return acc;
    }

    return {
      ...acc,
      [key]: removeNestedProperties(obj[key], keysToIgnore),
    };
  }, {}) as T;
}

function sortByAttribute(attribute: string) {
  return function (a: Record<string, string>, b: Record<string, string>) {
    return a[attribute].localeCompare(b[attribute]);
  };
}

/**
 * This function was created because the order of the attributes in the
 * program object is not consistent.
 *
 * The assumption is that the order changes are not relevant for the test,
 * and are caused by some database-related reason that we do not control nor care about.
 *
 * Beyond sorting the attributes, this function also removes certain
 * attributes that always change and that are also irrelevant for the test.
 */
export function cleanProgramForAssertions(originalProgram: any): any {
  const program = removeNestedProperties(originalProgram, [
    'configuration',
    'startDate',
    'endDate',
    'updated',
    'created',
    'programFspConfigurations',
    'fspConfigurations',
  ]);

  const attributesToSort = [
    { attribute: 'editableAttributes', key: 'name' },
    { attribute: 'paTableAttributes', key: 'name' },
    { attribute: 'fsps', key: 'fsp' },
    { attribute: 'programRegistrationAttributes', key: 'name' },
    { attribute: 'filterableAttributes', key: 'group' },
  ];

  attributesToSort.forEach(({ attribute, key }) => {
    if (program[attribute]) {
      program[attribute] = program[attribute].sort(sortByAttribute(key));
    }
  });

  if (program.filterableAttributes) {
    program.filterableAttributes = program.filterableAttributes.map(
      (filterableAttribute: any) => {
        return {
          ...filterableAttribute,
          filters: filterableAttribute.filters.sort(sortByAttribute('name')),
        };
      },
    );
  }

  return program;
}
