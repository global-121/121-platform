import { HttpStatus } from '@nestjs/common';
import { ModuleRef } from '@nestjs/core';
import { Test } from '@nestjs/testing';

import { AuthenticatedUserParameters } from '@121-service/src/guards/authenticated-user.decorator';
import { ApiKeyStrategy } from '@121-service/src/strategies/api-key.strategy';
import { PermissionEnum } from '@121-service/src/user/enum/permission.enum';
import { UserType } from '@121-service/src/user/enum/user-type-enum';
import { UserAccess } from '@121-service/src/user/user.service';
import { UserAccessGroupAssignmentsService } from '@121-service/src/user/user-access-group-assignments/user-access-group-assignments.service';
import { UserApiKeysService } from '@121-service/src/user/user-api-keys/user-api-keys.service';

describe('ApiKeyStrategy', () => {
  const apiKey = 'api-key';
  const assignedProgramId = '3';
  // Stored as (organization) admin to show that a machine user never gets the access of one
  const machineUser = {
    id: 7,
    username: 'espo-connector',
    userType: UserType.machine,
    admin: true,
    isOrganizationAdmin: true,
    programAssignments: [{ programId: Number(assignedProgramId) }],
  } as unknown as UserAccess;
  const authenticatedMachineUser = {
    id: 7,
    username: 'espo-connector',
    admin: false,
    isOrganizationAdmin: false,
    scope: 'scope',
    accessGroups: [],
  };

  let strategy: ApiKeyStrategy;
  const userService = {
    getUserAccessById: jest.fn(),
    canActivate: jest.fn(),
    getScopeForUser: jest.fn(),
  };
  const userApiKeysService = { getUserIdByApiKey: jest.fn() };

  const authenticate = async ({
    authParams = {},
    programId = assignedProgramId,
  }: {
    authParams?: AuthenticatedUserParameters;
    programId?: string;
  }) =>
    await strategy.validate(
      {
        params: { programId },
        authenticationParameters: { ...authParams, isGuarded: true },
      },
      apiKey,
    );

  beforeEach(async () => {
    jest.resetAllMocks();
    userApiKeysService.getUserIdByApiKey.mockResolvedValue({ userId: 7 });
    userService.getUserAccessById.mockResolvedValue(machineUser);
    userService.getScopeForUser.mockReturnValue('scope');

    const module = await Test.createTestingModule({
      providers: [
        ApiKeyStrategy,
        { provide: ModuleRef, useValue: { resolve: jest.fn() } },
        {
          provide: UserAccessGroupAssignmentsService,
          useValue: { getAccessGroupsForUser: jest.fn().mockReturnValue([]) },
        },
        { provide: UserApiKeysService, useValue: userApiKeysService },
      ],
    }).compile();
    strategy = module.get(ApiKeyStrategy);
    strategy['userService'] = userService as never;
  });

  describe('when the API key does not belong to a machine user', () => {
    it('rejects an unknown API key', async () => {
      // Arrange
      userApiKeysService.getUserIdByApiKey.mockResolvedValue(undefined);

      // Act & Assert
      await expect(authenticate({})).rejects.toMatchObject({
        status: HttpStatus.UNAUTHORIZED,
      });
    });

    it('rejects the API key of a user that is not a machine user', async () => {
      // Arrange
      userService.getUserAccessById.mockResolvedValue({
        ...machineUser,
        userType: UserType.aidWorker,
      });

      // Act & Assert
      await expect(authenticate({})).rejects.toMatchObject({
        status: HttpStatus.UNAUTHORIZED,
      });
    });
  });

  describe('when the endpoint requires permissions', () => {
    const authParams = { permissions: [PermissionEnum.RegistrationREAD] };

    it('authenticates a machine user with the permissions, without admin access', async () => {
      // Arrange
      userService.canActivate.mockResolvedValue(true);

      // Act
      const result = await authenticate({ authParams });

      // Assert
      expect(result).toEqual(authenticatedMachineUser);
    });

    it('forbids a machine user without the permissions', async () => {
      // Arrange
      userService.canActivate.mockResolvedValue(false);

      // Act & Assert
      await expect(authenticate({ authParams })).rejects.toMatchObject({
        status: HttpStatus.FORBIDDEN,
      });
    });

    it('forbids a machine user that got the permissions after its program assignments were loaded', async () => {
      // Arrange
      userService.canActivate.mockResolvedValue(true);

      // Act & Assert
      await expect(
        authenticate({ authParams, programId: '4' }),
      ).rejects.toMatchObject({ status: HttpStatus.FORBIDDEN });
    });
  });

  it.each([{ isAdmin: true }, { isOrganizationAdmin: true }])(
    'does not apply to an endpoint that requires %o, so another strategy can authenticate the request',
    async (authParams) => {
      // Act
      const result = await authenticate({ authParams });

      // Assert
      expect(result).toBeNull();
      expect(userApiKeysService.getUserIdByApiKey).not.toHaveBeenCalled();
    },
  );

  it('does not apply to an endpoint without a program, so another strategy can authenticate the request', async () => {
    // Act
    const result = await authenticate({ programId: '' });

    // Assert
    expect(result).toBeNull();
    expect(userApiKeysService.getUserIdByApiKey).not.toHaveBeenCalled();
  });

  describe('when the endpoint requires no permissions', () => {
    it('authenticates a machine user for a program it is assigned to', async () => {
      // Act
      const result = await authenticate({});

      // Assert
      expect(result).toEqual(authenticatedMachineUser);
    });

    it('forbids a machine user for a program it is not assigned to', async () => {
      // Act & Assert
      await expect(authenticate({ programId: '4' })).rejects.toMatchObject({
        status: HttpStatus.FORBIDDEN,
      });
    });
  });
});
