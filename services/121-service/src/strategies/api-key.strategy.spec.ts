import { HttpStatus } from '@nestjs/common';
import { ModuleRef } from '@nestjs/core';
import { Test } from '@nestjs/testing';

import { AuthenticatedUserParameters } from '@121-service/src/guards/authenticated-user.decorator';
import { ApiKeyStrategy } from '@121-service/src/strategies/api-key.strategy';
import { PermissionEnum } from '@121-service/src/user/enum/permission.enum';
import { UserType } from '@121-service/src/user/enum/user-type-enum';
import { UserAccess } from '@121-service/src/user/user.service';
import { UserAccessGroupAssignmentsService } from '@121-service/src/user/user-access-group-assignments/user-access-group-assignments.service';

describe('ApiKeyStrategy', () => {
  const apiKey = 'api-key';
  const assignedProgramId = '3';
  const machineUser = {
    id: 7,
    username: 'espo-connector',
    userType: UserType.machine,
    admin: false,
    isOrganizationAdmin: false,
    programAssignments: [{ programId: Number(assignedProgramId) }],
  } as unknown as UserAccess;
  const accessGroups = [
    { accessGroupLevelId: 3, programRegistrationAttributeId: 7, value: 'haarlem' },
  ];
  const authenticatedMachineUser = {
    id: 7,
    username: 'espo-connector',
    admin: false,
    isOrganizationAdmin: false,
    scope: 'scope',
    accessGroups,
  };

  let strategy: ApiKeyStrategy;
  const userService = {
    getUserAccessByApiKey: jest.fn(),
    getPermittedProgramAccess: jest.fn(),
    getScopeForUser: jest.fn(),
  };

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
    userService.getUserAccessByApiKey.mockResolvedValue(machineUser);
    userService.getScopeForUser.mockReturnValue('scope');

    const module = await Test.createTestingModule({
      providers: [
        ApiKeyStrategy,
        { provide: ModuleRef, useValue: { resolve: jest.fn() } },
        {
          provide: UserAccessGroupAssignmentsService,
          useValue: {
            getAccessGroupsForUser: jest.fn().mockReturnValue(accessGroups),
          },
        },
      ],
    }).compile();
    strategy = module.get(ApiKeyStrategy);
    strategy['userService'] = userService as never;
  });

  describe('when the API key does not belong to a machine user', () => {
    it('rejects an unknown API key', async () => {
      // Arrange
      userService.getUserAccessByApiKey.mockResolvedValue(null);

      // Act & Assert
      await expect(authenticate({})).rejects.toMatchObject({
        status: HttpStatus.UNAUTHORIZED,
      });
    });

    it('rejects the API key of a user that is not a machine user', async () => {
      // Arrange
      userService.getUserAccessByApiKey.mockResolvedValue({
        ...machineUser,
        userType: UserType.aidWorker,
      });

      // Act & Assert
      await expect(authenticate({})).rejects.toMatchObject({
        status: HttpStatus.UNAUTHORIZED,
      });
    });
  });

  it('authenticates a machine user with the scope and access groups of the assignment that the permissions are checked on, not those loaded with the user', async () => {
    // Arrange
    userService.getScopeForUser.mockReturnValue('scope-loaded-with-user');
    userService.getPermittedProgramAccess.mockResolvedValue({
      scope: 'scope',
      accessGroups,
    });

    // Act
    const result = await authenticate({
      authParams: { permissions: [PermissionEnum.RegistrationREAD] },
    });

    // Assert
    expect(result).toEqual(authenticatedMachineUser);
  });

  describe('when the endpoint requires an admin', () => {
    const authParams = { isAdmin: true };

    it('forbids a machine user that is not an admin', async () => {
      // Act & Assert
      await expect(authenticate({ authParams })).rejects.toMatchObject({
        status: HttpStatus.FORBIDDEN,
      });
    });

    it('authenticates a machine user that is an admin', async () => {
      // Arrange
      userService.getUserAccessByApiKey.mockResolvedValue({
        ...machineUser,
        admin: true,
      });

      // Act
      const result = await authenticate({ authParams });

      // Assert
      expect(result).toEqual({ ...authenticatedMachineUser, admin: true });
    });
  });
});
