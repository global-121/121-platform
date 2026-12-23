import { HttpStatus } from '@nestjs/common';
import { HttpException } from '@nestjs/common/exceptions/http.exception';
import { REQUEST } from '@nestjs/core';
import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { Repository } from 'typeorm';

import { EmailDeliveryError } from '@121-service/src/emails/errors/email-delivery.error';
import { env } from '@121-service/src/env';
import { ProgramEntity } from '@121-service/src/programs/entities/program.entity';
import { ProgramAidworkerAssignmentEntity } from '@121-service/src/programs/program-aidworker-assignments/program-aidworker-assignment.entity';
import { ProgramAidworkerAssignmentRepository } from '@121-service/src/programs/program-aidworker-assignments/program-aidworker-assignment.repository';
import { PostgresStatusCodes } from '@121-service/src/shared/enum/postgres-status-codes.enum';
import { AzureLogService } from '@121-service/src/shared/services/azure-log.service';
import { PermissionEntity } from '@121-service/src/user/entities/permissions.entity';
import { UserEntity } from '@121-service/src/user/entities/user.entity';
import { UserRoleEntity } from '@121-service/src/user/entities/user-role.entity';
import { LoginOneTimePasswordAuditEventName } from '@121-service/src/user/enum/login-one-time-password-audit-event-name.enum';
import { LoginOneTimePasswordRequestOutcome } from '@121-service/src/user/enum/login-one-time-password-request-outcome.enum';
import { LoginOneTimePasswordUserFailureReason } from '@121-service/src/user/enum/login-one-time-password-user-failure-reason.enum';
import { MachineUserAssignmentAction } from '@121-service/src/user/enum/machine-user-assignment-action.enum';
import { MachineUserAuditEventName } from '@121-service/src/user/enum/machine-user-audit-event-name.enum';
import { PermissionEnum } from '@121-service/src/user/enum/permission.enum';
import { DefaultUserRole } from '@121-service/src/user/enum/user-role.enum';
import { UserType } from '@121-service/src/user/enum/user-type-enum';
import { UserService } from '@121-service/src/user/user.service';
import { UserAccessGroupAssignmentsService } from '@121-service/src/user/user-access-group-assignments/user-access-group-assignments.service';
import { UserApiKeysService } from '@121-service/src/user/user-api-keys/user-api-keys.service';
import { UserEmailsService } from '@121-service/src/user/user-emails/user-emails.service';
import { OneTimePasswordVerificationFailureReason } from '@121-service/src/user/user-one-time-password/enum/one-time-password-verification-failure-reason.enum';
import { UserOneTimePasswordsService } from '@121-service/src/user/user-one-time-password/user-one-time-passwords.service';

jest.mock('@121-service/src/env', () => ({
  env: {
    ...jest.requireActual('@121-service/src/env').env,
    USE_SSO_AZURE_ENTRA: false,
  },
}));

describe('UserService', () => {
  let service: UserService;
  let userRepository: Repository<UserEntity>;
  let permissionRepository: Repository<PermissionEntity>;
  let userRoleRepository: Repository<UserRoleEntity>;
  let programRepository: Repository<ProgramEntity>;
  let assignmentRepository: ProgramAidworkerAssignmentRepository;
  let userAccessGroupAssignmentsService: jest.Mocked<UserAccessGroupAssignmentsService>;
  let userEmailsService: UserEmailsService;
  let userOneTimePasswordsService: UserOneTimePasswordsService;
  let userApiKeysService: UserApiKeysService;
  let azureLogService: AzureLogService;

  const mockRequest = {
    headers: {},
    user: { id: 1 },
  };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        UserService,
        {
          provide: UserAccessGroupAssignmentsService,
          useValue: {
            validateAndResolveAccessGroups: jest.fn(),
            replaceAccessGroups: jest.fn(),
            getAccessGroupsOfAssignment: jest.fn().mockResolvedValue([]),
            getAccessGroupsByAssignmentId: jest.fn().mockResolvedValue(new Map()),
          },
        },
        {
          provide: getRepositoryToken(UserEntity),
          useClass: Repository,
        },
        {
          provide: getRepositoryToken(PermissionEntity),
          useClass: Repository,
        },
        {
          provide: getRepositoryToken(UserRoleEntity),
          useClass: Repository,
        },
        {
          provide: getRepositoryToken(ProgramEntity),
          useClass: Repository,
        },
        {
          provide: ProgramAidworkerAssignmentRepository,
          useValue: {
            isApprover: jest.fn(),
            findByUserId: jest.fn(),
            findOne: jest.fn(),
            createQueryBuilder: jest.fn(),
            save: jest.fn(),
            remove: jest.fn(),
          },
        },
        {
          provide: REQUEST,
          useValue: mockRequest,
        },
        {
          provide: UserEmailsService,
          useValue: {
            send: jest.fn(),
            sendPasswordReset: jest.fn(),
            sendLoginOneTimePassword: jest.fn(),
          },
        },
        {
          provide: UserOneTimePasswordsService,
          useValue: { createOneTimePassword: jest.fn(), verifyOneTimePassword: jest.fn() },
        },
        {
          provide: UserApiKeysService,
          useValue: { generateApiKey: jest.fn(), deleteApiKey: jest.fn() },
        },
        {
          provide: AzureLogService,
          useValue: { logError: jest.fn(), trackEvent: jest.fn() },
        },
      ],
    }).compile();

    service = await module.resolve<UserService>(UserService);
    userRepository = module.get<Repository<UserEntity>>(
      getRepositoryToken(UserEntity),
    );
    permissionRepository = module.get<Repository<PermissionEntity>>(
      getRepositoryToken(PermissionEntity),
    );
    userRoleRepository = module.get<Repository<UserRoleEntity>>(
      getRepositoryToken(UserRoleEntity),
    );
    assignmentRepository = module.get<ProgramAidworkerAssignmentRepository>(
      ProgramAidworkerAssignmentRepository,
    );
    programRepository = module.get<Repository<ProgramEntity>>(
      getRepositoryToken(ProgramEntity),
    );
    userAccessGroupAssignmentsService = module.get(
      UserAccessGroupAssignmentsService,
    );
    userEmailsService = module.get<UserEmailsService>(UserEmailsService);
    userOneTimePasswordsService = module.get<UserOneTimePasswordsService>(UserOneTimePasswordsService);
    userApiKeysService = module.get<UserApiKeysService>(UserApiKeysService);
    azureLogService = module.get<AzureLogService>(AzureLogService);
  });

  describe('Creating a machine user', () => {
    beforeEach(() => {
      jest.spyOn(userRepository, 'createQueryBuilder').mockReturnValue({
        where: jest.fn().mockReturnThis(),
        getOne: jest.fn().mockResolvedValue(null),
      } as never);
      jest
        .spyOn(userRepository, 'save')
        .mockImplementation(
          async (user) => ({ ...user, id: 7 }) as unknown as UserEntity,
        );
      jest.spyOn(userApiKeysService, 'generateApiKey').mockReturnValue({
        apiKey: 'plaintext-api-key',
        hashedApiKey: 'hashed-api-key',
      });
    });

    afterEach(() => {
      jest.restoreAllMocks();
    });

    it('logs who created the machine user, without the API key', async () => {
      // Act
      await service.createMachineUser({
        username: 'espo-connector',
        createdByUserId: 1,
      });

      // Assert
      expect(azureLogService.trackEvent).toHaveBeenCalledWith({
        name: MachineUserAuditEventName.created,
        properties: { userId: '7', createdByUserId: '1' },
      });
    });
  });

  describe('Deleting a machine user', () => {
    afterEach(() => {
      jest.restoreAllMocks();
    });

    it('logs who revoked the API key, also when the user itself cannot be deleted', async () => {
      // Arrange
      jest.spyOn(userRepository, 'findOneOrFail').mockResolvedValue({
        id: 7,
        userType: UserType.machine,
        programAssignments: [],
      } as unknown as UserEntity);
      jest
        .spyOn(userRepository, 'remove')
        .mockRejectedValue({ code: PostgresStatusCodes.FOREIGN_KEY_VIOLATION });

      // Act
      await expect(
        service.delete({ userId: 7, deletedByUserId: 1 }),
      ).rejects.toMatchObject({ status: HttpStatus.CONFLICT });

      // Assert
      expect(azureLogService.trackEvent).toHaveBeenCalledWith({
        name: MachineUserAuditEventName.apiKeyRevoked,
        properties: { userId: '7', revokedByUserId: '1' },
      });
    });
  });

  describe('Changing the program assignment of a machine user', () => {
    const programId = 5;
    const role = { id: 1, role: 'role-a', label: 'Role A' } as UserRoleEntity;
    const otherRole = {
      id: 2,
      role: 'role-b',
      label: 'Role B',
    } as UserRoleEntity;
    const newRole = {
      id: 3,
      role: 'role-c',
      label: 'Role C',
    } as UserRoleEntity;
    const accessGroups = [
      { programRegistrationAttributeName: 'county', value: 'kisumu' },
    ];

    function arrangeMachineUser({
      programAssignments,
    }: {
      programAssignments: object[];
    }): void {
      jest.spyOn(userRepository, 'findOne').mockResolvedValue({
        id: 7,
        userType: UserType.machine,
        programAssignments,
      } as unknown as UserEntity);
      jest
        .spyOn(programRepository, 'findOneBy')
        .mockResolvedValue({ id: programId } as ProgramEntity);
    }

    afterEach(() => {
      jest.restoreAllMocks();
    });

    it('logs who assigned the machine user, with which access', async () => {
      // Arrange
      arrangeMachineUser({ programAssignments: [] });
      jest.spyOn(userRoleRepository, 'find').mockResolvedValue([role]);
      jest
        .spyOn(assignmentRepository, 'save')
        .mockResolvedValue({ id: 200 } as never);
      userAccessGroupAssignmentsService.getAccessGroupsOfAssignment.mockResolvedValue(
        accessGroups,
      );

      // Act
      await service.assignAidworkerToProgram(programId, 7, {
        roles: [role.role as DefaultUserRole],
        scope: 'kenya',
        accessGroups,
      });

      // Assert
      expect(azureLogService.trackEvent).toHaveBeenCalledWith({
        name: MachineUserAuditEventName.assignmentChanged,
        properties: {
          userId: '7',
          programId: '5',
          changedByUserId: '1',
          action: MachineUserAssignmentAction.assigned,
          roles: 'role-a',
          scope: 'kenya',
          accessGroups: JSON.stringify(accessGroups),
        },
      });
    });

    it.each([
      {
        scenario: 'overwrote the assignment',
        requestedRole: newRole,
        changeAssignment: async () =>
          await service.assignAidworkerToProgram(programId, 7, {
            roles: [newRole.role as DefaultUserRole],
            scope: 'uganda',
            accessGroups,
          }),
        expectedRoles: 'role-c',
        expectedScope: 'uganda',
      },
      {
        scenario: 'added a role to the assignment',
        requestedRole: newRole,
        changeAssignment: async () =>
          await service.updateAidworkerProgramAssignment(programId, 7, {
            rolesToAdd: [newRole.role as DefaultUserRole],
            scope: 'uganda',
            accessGroups,
          }),
        expectedRoles: 'role-a, role-b, role-c',
        expectedScope: 'uganda',
      },
      {
        scenario: 'removed one of the roles of the assignment',
        requestedRole: role,
        changeAssignment: async () =>
          await service.deleteAidworkerRolesOrAssignment({
            programId,
            userId: 7,
            roleNamesToDelete: [role.role],
          }),
        expectedRoles: 'role-b',
        expectedScope: 'kenya',
      },
    ])(
      'logs who $scenario, with the resulting access',
      async ({
        requestedRole,
        changeAssignment,
        expectedRoles,
        expectedScope,
      }) => {
        // Arrange
        arrangeMachineUser({
          programAssignments: [
            {
              id: 100,
              program: { id: programId },
              roles: [role, otherRole],
              scope: 'kenya',
            },
          ],
        });
        jest
          .spyOn(userRoleRepository, 'find')
          .mockResolvedValue([requestedRole]);
        userAccessGroupAssignmentsService.getAccessGroupsOfAssignment.mockResolvedValue(
          accessGroups,
        );

        // Act
        await changeAssignment();

        // Assert
        expect(azureLogService.trackEvent).toHaveBeenCalledWith({
          name: MachineUserAuditEventName.assignmentChanged,
          properties: {
            userId: '7',
            programId: '5',
            changedByUserId: '1',
            action: MachineUserAssignmentAction.updated,
            roles: expectedRoles,
            scope: expectedScope,
            accessGroups: JSON.stringify(accessGroups),
          },
        });
      },
    );

    it('logs who removed the machine user from the program', async () => {
      // Arrange
      arrangeMachineUser({
        programAssignments: [
          { id: 100, program: { id: programId }, roles: [role] },
        ],
      });
      jest.spyOn(userRoleRepository, 'find').mockResolvedValue([]);

      // Act
      await service.deleteAidworkerRolesOrAssignment({ programId, userId: 7 });

      // Assert
      expect(azureLogService.trackEvent).toHaveBeenCalledWith({
        name: MachineUserAuditEventName.assignmentChanged,
        properties: {
          userId: '7',
          programId: '5',
          changedByUserId: '1',
          action: MachineUserAssignmentAction.removed,
        },
      });
    });
  });

  describe('Logging in with a password', () => {
    afterEach(() => {
      jest.restoreAllMocks();
    });

    it('rejects a machine user', async () => {
      // Arrange
      jest.spyOn(userRepository, 'createQueryBuilder').mockReturnValue({
        addSelect: jest.fn().mockReturnThis(),
        where: jest.fn().mockReturnThis(),
        getOne: jest.fn().mockResolvedValue({
          id: 1,
          salt: 'salt',
          userType: UserType.machine,
        } as UserEntity),
      } as never);

      // Act & Assert
      await expect(
        service.matchPassword({
          username: 'espo-connector',
          password: 'any-password',
        }),
      ).rejects.toMatchObject({ status: HttpStatus.UNAUTHORIZED });
    });
  });

  describe('Requesting a login one-time password', () => {
    const oneTimePassword = '4A1RQ9';
    const existingUser = {
      id: 1,
      username: 'user@example.org',
      displayName: 'Jane',
      isEntraUser: false,
      userType: UserType.aidWorker,
    } as UserEntity;

    const requestLoginOneTimePasswordAndWait = async ({
      username,
    }: {
      username: string;
    }): Promise<void> => {
      service.requestLoginOneTimePassword({ username });
      await new Promise((resolve) => setImmediate(resolve));
    };

    beforeEach(() => {
      jest
        .spyOn(userOneTimePasswordsService, 'createOneTimePassword')
        .mockResolvedValue({ oneTimePassword, expiresAt: new Date() });
      jest.spyOn(userEmailsService, 'sendLoginOneTimePassword').mockResolvedValue();
    });

    afterEach(() => {
      jest.restoreAllMocks();
    });

    it('emails a new one-time password to an existing user', async () => {
      // Arrange
      jest.spyOn(userRepository, 'findOne').mockResolvedValue(existingUser);

      // Act
      await requestLoginOneTimePasswordAndWait({ username: 'User@Example.org' });

      // Assert
      expect(userEmailsService.sendLoginOneTimePassword).toHaveBeenCalledWith({
        email: 'user@example.org',
        recipientName: 'Jane',
        oneTimePassword,
        expirationMinutes: 10,
      });
    });

    it('does not create or email a one-time password for an unknown user, without throwing', async () => {
      // Arrange
      jest.spyOn(userRepository, 'findOne').mockResolvedValue(null);

      // Act
      await requestLoginOneTimePasswordAndWait({ username: 'unknown@example.org' });

      // Assert
      expect(userOneTimePasswordsService.createOneTimePassword).not.toHaveBeenCalled();
      expect(userEmailsService.sendLoginOneTimePassword).not.toHaveBeenCalled();
    });

    it('does not email a one-time password while the previous one is within the cooldown', async () => {
      // Arrange
      jest.spyOn(userRepository, 'findOne').mockResolvedValue(existingUser);
      jest.spyOn(userOneTimePasswordsService, 'createOneTimePassword').mockResolvedValue(undefined);

      // Act
      await requestLoginOneTimePasswordAndWait({ username: 'user@example.org' });

      // Assert
      expect(userEmailsService.sendLoginOneTimePassword).not.toHaveBeenCalled();
    });

    it('does not create or email a one-time password for a machine user', async () => {
      // Arrange
      jest.spyOn(userRepository, 'findOne').mockResolvedValue({
        ...existingUser,
        userType: UserType.machine,
      } as UserEntity);

      // Act
      await requestLoginOneTimePasswordAndWait({ username: 'espo-connector' });

      // Assert
      expect(userOneTimePasswordsService.createOneTimePassword).not.toHaveBeenCalled();
      expect(userEmailsService.sendLoginOneTimePassword).not.toHaveBeenCalled();
      expect(azureLogService.trackEvent).toHaveBeenCalledWith({
        name: LoginOneTimePasswordAuditEventName.requested,
        properties: { outcome: LoginOneTimePasswordRequestOutcome.unknownUser },
      });
    });

    it('does not create or email a one-time password for a user who signs in with Entra', async () => {
      // Arrange
      jest.spyOn(userRepository, 'findOne').mockResolvedValue({
        ...existingUser,
        isEntraUser: true,
      } as UserEntity);

      // Act
      await requestLoginOneTimePasswordAndWait({ username: 'user@example.org' });

      // Assert
      expect(userOneTimePasswordsService.createOneTimePassword).not.toHaveBeenCalled();
      expect(userEmailsService.sendLoginOneTimePassword).not.toHaveBeenCalled();
    });

    it('does not create or email a one-time password when the instance uses Entra SSO', async () => {
      // Arrange
      jest.replaceProperty(env, 'USE_SSO_AZURE_ENTRA', true);
      jest.spyOn(userRepository, 'findOne').mockResolvedValue(existingUser);

      // Act
      await requestLoginOneTimePasswordAndWait({ username: 'user@example.org' });

      // Assert
      expect(userOneTimePasswordsService.createOneTimePassword).not.toHaveBeenCalled();
      expect(userEmailsService.sendLoginOneTimePassword).not.toHaveBeenCalled();
    });

    it('logs a failed email send instead of throwing', async () => {
      // Arrange
      jest.spyOn(userRepository, 'findOne').mockResolvedValue(existingUser);
      jest
        .spyOn(userEmailsService, 'sendLoginOneTimePassword')
        .mockRejectedValue(new EmailDeliveryError('Failed to send email'));

      // Act
      await requestLoginOneTimePasswordAndWait({ username: 'user@example.org' });

      // Assert
      expect(azureLogService.logError).toHaveBeenCalledWith(
        expect.objectContaining({ message: 'Failed to send login one-time password email' }),
        false,
      );
    });

    it('logs a failed request instead of throwing', async () => {
      // Arrange
      jest
        .spyOn(userRepository, 'findOne')
        .mockRejectedValue(new Error('Database unavailable'));

      // Act
      await requestLoginOneTimePasswordAndWait({ username: 'user@example.org' });

      // Assert
      expect(azureLogService.logError).toHaveBeenCalledWith(
        expect.objectContaining({
          message: 'Failed to process login one-time password request',
          cause: new Error('Database unavailable'),
        }),
        false,
      );
    });

    it('does not fail when logging a failed request fails too', async () => {
      // Arrange
      jest
        .spyOn(userRepository, 'findOne')
        .mockRejectedValue(new Error('Database unavailable'));
      jest.spyOn(azureLogService, 'logError').mockImplementation(() => {
        throw new Error('Azure is not configured');
      });
      const consoleErrorSpy = jest
        .spyOn(console, 'error')
        .mockImplementation(() => undefined);

      // Act
      await requestLoginOneTimePasswordAndWait({ username: 'user@example.org' });

      // Assert
      expect(consoleErrorSpy).toHaveBeenCalledWith(
        'Failed to process login one-time password request, and logging it failed',
        new Error('Azure is not configured'),
      );
    });

    describe('audit logging', () => {
      it('logs an issued one-time password with the user id', async () => {
        // Arrange
        jest.spyOn(userRepository, 'findOne').mockResolvedValue(existingUser);

        // Act
        await requestLoginOneTimePasswordAndWait({ username: 'user@example.org' });

        // Assert
        expect(azureLogService.trackEvent).toHaveBeenCalledWith({
          name: LoginOneTimePasswordAuditEventName.requested,
          properties: { outcome: LoginOneTimePasswordRequestOutcome.issued, userId: '1' },
        });
      });

      it('logs a refused one-time password request with the user id', async () => {
        // Arrange
        jest.spyOn(userRepository, 'findOne').mockResolvedValue(existingUser);
        jest.spyOn(userOneTimePasswordsService, 'createOneTimePassword').mockResolvedValue(undefined);

        // Act
        await requestLoginOneTimePasswordAndWait({ username: 'user@example.org' });

        // Assert
        expect(azureLogService.trackEvent).toHaveBeenCalledWith({
          name: LoginOneTimePasswordAuditEventName.requested,
          properties: { outcome: LoginOneTimePasswordRequestOutcome.refused, userId: '1' },
        });
      });

      it('logs a request for an unknown user without the username', async () => {
        // Arrange
        jest.spyOn(userRepository, 'findOne').mockResolvedValue(null);

        // Act
        await requestLoginOneTimePasswordAndWait({ username: 'unknown@example.org' });

        // Assert
        expect(azureLogService.trackEvent).toHaveBeenCalledWith({
          name: LoginOneTimePasswordAuditEventName.requested,
          properties: { outcome: LoginOneTimePasswordRequestOutcome.unknownUser },
        });
      });

      it('logs a request for a user who signs in with Entra', async () => {
        // Arrange
        jest.spyOn(userRepository, 'findOne').mockResolvedValue({
          ...existingUser,
          isEntraUser: true,
        } as UserEntity);

        // Act
        await requestLoginOneTimePasswordAndWait({ username: 'user@example.org' });

        // Assert
        expect(azureLogService.trackEvent).toHaveBeenCalledWith({
          name: LoginOneTimePasswordAuditEventName.requested,
          properties: {
            outcome: LoginOneTimePasswordRequestOutcome.entraUser,
            userId: '1',
          },
        });
      });
    });
  });

  describe('Logging in with a one-time password', () => {
    const oneTimePassword = '4A1RQ9';
    const buildExistingUser = (overrides: Partial<UserEntity> = {}) =>
      ({
        id: 1,
        username: 'user@example.org',
        displayName: 'Jane',
        isEntraUser: false,
        userType: UserType.aidWorker,
        admin: false,
        isOrganizationAdmin: false,
        ...overrides,
      }) as UserEntity;

    beforeEach(() => {
      jest
        .spyOn(userOneTimePasswordsService, 'verifyOneTimePassword')
        .mockResolvedValue({ isVerified: true });
      jest
        .spyOn(userRepository, 'findOneOrFail')
        .mockResolvedValue(buildExistingUser({ programAssignments: [] }));
      jest
        .spyOn(userRepository, 'save')
        .mockImplementation(async (user) => user as UserEntity);
    });

    afterEach(() => {
      jest.restoreAllMocks();
    });

    it('logs in an existing user with a valid one-time password', async () => {
      // Arrange
      const existingUser = buildExistingUser();
      jest.spyOn(userRepository, 'findOne').mockResolvedValue(existingUser);

      // Act
      const loginResponse = await service.loginWithOneTimePassword({
        username: 'User@Example.org',
        oneTimePassword,
      });

      // Assert
      expect(loginResponse.userRo.user.username).toBe(existingUser.username);
      expect(loginResponse.token).toEqual(expect.any(String));
      expect(loginResponse.cookieSettings.tokenValue).toBe(
        loginResponse.token,
      );
      expect(userRepository.save).toHaveBeenCalledWith(
        expect.objectContaining({
          id: existingUser.id,
          lastLogin: expect.any(Date),
        }),
      );
    });

    it('rejects an invalid one-time password', async () => {
      // Arrange
      jest
        .spyOn(userRepository, 'findOne')
        .mockResolvedValue(buildExistingUser());
      jest.spyOn(userOneTimePasswordsService, 'verifyOneTimePassword').mockResolvedValue({
        isVerified: false,
        failureReason: OneTimePasswordVerificationFailureReason.wrongCode,
      });

      // Act & Assert
      await expect(
        service.loginWithOneTimePassword({ username: 'user@example.org', oneTimePassword }),
      ).rejects.toThrow(
        new HttpException('Unauthorized', HttpStatus.UNAUTHORIZED),
      );
    });

    it('rejects an unknown user', async () => {
      // Arrange
      jest.spyOn(userRepository, 'findOne').mockResolvedValue(null);

      // Act & Assert
      await expect(
        service.loginWithOneTimePassword({ username: 'unknown@example.org', oneTimePassword }),
      ).rejects.toThrow(
        new HttpException('Unauthorized', HttpStatus.UNAUTHORIZED),
      );
    });

    it('rejects a machine user, even with a valid one-time password', async () => {
      // Arrange
      jest
        .spyOn(userRepository, 'findOne')
        .mockResolvedValue(buildExistingUser({ userType: UserType.machine }));

      // Act & Assert
      await expect(
        service.loginWithOneTimePassword({ username: 'espo-connector', oneTimePassword }),
      ).rejects.toMatchObject({ status: HttpStatus.UNAUTHORIZED });
      expect(userOneTimePasswordsService.verifyOneTimePassword).not.toHaveBeenCalled();
      expect(azureLogService.trackEvent).toHaveBeenCalledWith({
        name: LoginOneTimePasswordAuditEventName.failed,
        properties: { reason: LoginOneTimePasswordUserFailureReason.unknownUser },
      });
    });

    it('rejects a user who signs in with Entra, even with a valid one-time password', async () => {
      // Arrange
      jest
        .spyOn(userRepository, 'findOne')
        .mockResolvedValue(buildExistingUser({ isEntraUser: true }));

      // Act & Assert
      await expect(
        service.loginWithOneTimePassword({ username: 'user@example.org', oneTimePassword }),
      ).rejects.toThrow(
        new HttpException('Unauthorized', HttpStatus.UNAUTHORIZED),
      );
    });

    it('rejects any user when the instance uses Entra SSO, even with a valid one-time password', async () => {
      // Arrange
      jest.replaceProperty(env, 'USE_SSO_AZURE_ENTRA', true);
      jest
        .spyOn(userRepository, 'findOne')
        .mockResolvedValue(buildExistingUser());

      // Act & Assert
      await expect(
        service.loginWithOneTimePassword({ username: 'user@example.org', oneTimePassword }),
      ).rejects.toThrow(
        new HttpException('Unauthorized', HttpStatus.UNAUTHORIZED),
      );
    });

    describe('audit logging', () => {
      const loginWithOneTimePasswordIgnoringRejection = async (): Promise<void> => {
        await service
          .loginWithOneTimePassword({ username: 'user@example.org', oneTimePassword })
          .catch(() => undefined);
      };

      it('logs a successful login with the user id', async () => {
        // Arrange
        jest
          .spyOn(userRepository, 'findOne')
          .mockResolvedValue(buildExistingUser());

        // Act
        await service.loginWithOneTimePassword({ username: 'user@example.org', oneTimePassword });

        // Assert
        expect(azureLogService.trackEvent).toHaveBeenCalledWith({
          name: LoginOneTimePasswordAuditEventName.succeeded,
          properties: { userId: '1' },
        });
      });

      it('logs a failed login with the reason and the user id', async () => {
        // Arrange
        jest
          .spyOn(userRepository, 'findOne')
          .mockResolvedValue(buildExistingUser());
        jest.spyOn(userOneTimePasswordsService, 'verifyOneTimePassword').mockResolvedValue({
          isVerified: false,
          failureReason: OneTimePasswordVerificationFailureReason.expired,
        });

        // Act
        await loginWithOneTimePasswordIgnoringRejection();

        // Assert
        expect(azureLogService.trackEvent).toHaveBeenCalledWith({
          name: LoginOneTimePasswordAuditEventName.failed,
          properties: {
            reason: OneTimePasswordVerificationFailureReason.expired,
            userId: '1',
          },
        });
      });

      it('logs a lock when the failed attempt locked the code', async () => {
        // Arrange
        const lockedUntil = new Date('2026-10-27T10:15:00.000Z');
        jest
          .spyOn(userRepository, 'findOne')
          .mockResolvedValue(buildExistingUser());
        jest.spyOn(userOneTimePasswordsService, 'verifyOneTimePassword').mockResolvedValue({
          isVerified: false,
          failureReason: OneTimePasswordVerificationFailureReason.wrongCode,
          lockedUntil,
        });

        // Act
        await loginWithOneTimePasswordIgnoringRejection();

        // Assert
        expect(azureLogService.trackEvent).toHaveBeenCalledWith({
          name: LoginOneTimePasswordAuditEventName.locked,
          properties: { lockedUntil: lockedUntil.toISOString(), userId: '1' },
        });
      });

      it('does not log a lock for a failed attempt that did not lock the code', async () => {
        // Arrange
        jest
          .spyOn(userRepository, 'findOne')
          .mockResolvedValue(buildExistingUser());
        jest.spyOn(userOneTimePasswordsService, 'verifyOneTimePassword').mockResolvedValue({
          isVerified: false,
          failureReason: OneTimePasswordVerificationFailureReason.wrongCode,
        });

        // Act
        await loginWithOneTimePasswordIgnoringRejection();

        // Assert
        expect(azureLogService.trackEvent).not.toHaveBeenCalledWith(
          expect.objectContaining({ name: LoginOneTimePasswordAuditEventName.locked }),
        );
      });

      it('logs a failed login for an unknown user without the username', async () => {
        // Arrange
        jest.spyOn(userRepository, 'findOne').mockResolvedValue(null);

        // Act
        await loginWithOneTimePasswordIgnoringRejection();

        // Assert
        expect(azureLogService.trackEvent).toHaveBeenCalledWith({
          name: LoginOneTimePasswordAuditEventName.failed,
          properties: { reason: LoginOneTimePasswordUserFailureReason.unknownUser },
        });
      });

      it('logs a failed login for a user who signs in with Entra', async () => {
        // Arrange
        jest
          .spyOn(userRepository, 'findOne')
          .mockResolvedValue(buildExistingUser({ isEntraUser: true }));

        // Act
        await loginWithOneTimePasswordIgnoringRejection();

        // Assert
        expect(azureLogService.trackEvent).toHaveBeenCalledWith({
          name: LoginOneTimePasswordAuditEventName.failed,
          properties: {
            reason: LoginOneTimePasswordUserFailureReason.entraUser,
            userId: '1',
          },
        });
      });
    });
  });

  describe('canActivate', () => {
    const userId = 123;
    const programId = 456;
    const requiredPermissions = [
      PermissionEnum.PaymentREAD,
      PermissionEnum.PaymentCREATE,
    ];

    it('should return false when the program ID is invalid', async () => {
      const result = await service.canActivate(
        requiredPermissions,
        'invalid-program-id',
        userId,
      );

      expect(result).toBe(false);
    });

    it('should return false when no permissions are required', async () => {
      const result = await service.canActivate([], programId, userId);

      expect(result).toBe(false);
    });

    it('should return false when the user is not assigned to the program', async () => {
      jest.spyOn(assignmentRepository, 'findOne').mockResolvedValue(null);

      const result = await service.canActivate(
        requiredPermissions,
        programId,
        userId,
      );

      expect(result).toBe(false);
    });

    it('should return true when the user has every required permission', async () => {
      jest.spyOn(assignmentRepository, 'findOne').mockResolvedValue({
        roles: [
          { permissions: [{ name: PermissionEnum.PaymentREAD }] },
          { permissions: [{ name: PermissionEnum.PaymentCREATE }] },
        ],
      } as ProgramAidworkerAssignmentEntity);

      await expect(
        service.canActivate(requiredPermissions, programId, userId),
      ).resolves.toBe(true);
    });

    it('should return false when the user is missing a required permission', async () => {
      jest.spyOn(assignmentRepository, 'findOne').mockResolvedValue({
        roles: [{ permissions: [{ name: PermissionEnum.PaymentREAD }] }],
      } as ProgramAidworkerAssignmentEntity);

      await expect(
        service.canActivate(requiredPermissions, programId, userId),
      ).resolves.toBe(false);
    });

    it('should return true when required permissions contain duplicates', async () => {
      jest.spyOn(assignmentRepository, 'findOne').mockResolvedValue({
        roles: [{ permissions: [{ name: PermissionEnum.PaymentREAD }] }],
      } as ProgramAidworkerAssignmentEntity);

      await expect(
        service.canActivate(
          [PermissionEnum.PaymentREAD, PermissionEnum.PaymentREAD],
          programId,
          userId,
        ),
      ).resolves.toBe(true);
    });
  });

  describe('findUserProgramAssignmentsOrThrow', () => {
    const userId = 123;

    it('should throw HttpException when user is not found', async () => {
      // Arrange
      jest.spyOn(userRepository, 'findOne').mockResolvedValue(null);

      // Act & Assert
      await expect(
        service.findUserProgramAssignmentsOrThrow(userId),
      ).rejects.toThrow(
        new HttpException(
          { errors: 'User not found or no assigned programs' },
          HttpStatus.NOT_FOUND,
        ),
      );
    });

    it('should throw HttpException when user has no programAssignments', async () => {
      // Arrange
      const mockUser: Partial<UserEntity> = {
        id: userId,
        username: 'test@example.com',
        programAssignments: undefined,
      };

      jest
        .spyOn(userRepository, 'findOne')
        .mockResolvedValue(
          mockUser as Awaited<ReturnType<Repository<UserEntity>['findOne']>>,
        );

      // Act & Assert
      await expect(
        service.findUserProgramAssignmentsOrThrow(userId),
      ).rejects.toThrow(
        new HttpException(
          { errors: 'User not found or no assigned programs' },
          HttpStatus.NOT_FOUND,
        ),
      );
    });

    it('should throw HttpException when user has empty programAssignments array', async () => {
      // Arrange
      const mockUser: Partial<UserEntity> = {
        id: userId,
        username: 'test@example.com',
        programAssignments: [],
      };

      jest
        .spyOn(userRepository, 'findOne')
        .mockResolvedValue(
          mockUser as Awaited<ReturnType<Repository<UserEntity>['findOne']>>,
        );

      // Act & Assert
      await expect(
        service.findUserProgramAssignmentsOrThrow(userId),
      ).rejects.toThrow(
        new HttpException(
          { errors: 'User not found or no assigned programs' },
          HttpStatus.NOT_FOUND,
        ),
      );
    });

    it('should return user when user has program assignments', async () => {
      // Arrange
      const mockUser: Partial<UserEntity> = {
        id: userId,
        username: 'test@example.com',
        programAssignments: [
          {
            id: 1,
            programId: 1,
            userId,
            scope: '',
            roles: [],
          } as unknown as ProgramAidworkerAssignmentEntity,
        ],
      };

      jest
        .spyOn(userRepository, 'findOne')
        .mockResolvedValue(
          mockUser as Awaited<ReturnType<Repository<UserEntity>['findOne']>>,
        );

      // Act
      const result = await service.findUserProgramAssignmentsOrThrow(userId);

      // Assert
      expect(result).toEqual(mockUser);
    });
  });

  describe('getProgramScopeIdsUserHasPermission', () => {
    const userId = 123;
    const permission = 'program:write' as any; // Mock permission enum

    it('should throw HttpException when findUserProgramAssignmentsOrThrow fails', async () => {
      // Arrange
      jest.spyOn(userRepository, 'findOne').mockResolvedValue(null);

      // Act & Assert
      await expect(
        service.getProgramScopeIdsUserHasPermission(userId, permission),
      ).rejects.toThrow(
        new HttpException(
          { errors: 'User not found or no assigned programs' },
          HttpStatus.NOT_FOUND,
        ),
      );
    });
  });

  describe('Reading program access for a permission', () => {
    it('should retain scope and access groups only for permitted assignments', async () => {
      // Arrange
      const permission = PermissionEnum.RegistrationPersonalREAD;
      const accessGroups = [
        { programRegistrationAttributeId: 11, value: 'kisumu' },
      ];
      jest.spyOn(userRepository, 'findOne').mockResolvedValue({
        programAssignments: [
          {
            programId: 5,
            scope: 'legacy-scope',
            accessGroups: [
              {
                value: 'kisumu',
                accessGroupLevel: { programRegistrationAttributeId: 11 },
              },
            ],
            roles: [{ permissions: [{ name: permission }] }],
          },
          {
            programId: 6,
            scope: 'other-scope',
            accessGroups: [],
            roles: [{ permissions: [] }],
          },
        ],
      } as UserEntity);

      // Act
      const result = await service.getProgramScopeIdsUserHasPermission(
        123,
        permission,
      );

      // Assert
      expect(result).toEqual([
        { programId: 5, scope: 'legacy-scope', accessGroups },
      ]);
    });
  });

  describe('addUserRole', () => {
    it('should throw HttpException when the role name is a default role name', async () => {
      // Arrange
      const saveSpy = jest.spyOn(userRoleRepository, 'save');

      // Act & Assert
      await expect(
        service.addUserRole({
          role: DefaultUserRole.DevelopmentAdmin,
          label: 'Development Admin',
          description: 'Description',
          permissions: [],
        }),
      ).rejects.toThrow(
        new HttpException(
          `Role name '${DefaultUserRole.DevelopmentAdmin}' is reserved for a default role`,
          HttpStatus.BAD_REQUEST,
        ),
      );
      expect(saveSpy).not.toHaveBeenCalled();
    });
  });

  describe('updateUserRole', () => {
    const userRoleId = 1;
    const mockExistingRole: Partial<UserRoleEntity> = {
      id: userRoleId,
      role: 'test-role',
      label: 'Test Role',
      description: 'Test Description',
      permissions: [],
    };

    beforeEach(() => {
      // Clear all mocks before each test
      jest.clearAllMocks();
      // Mock the private findRoleOrThrow method by spying on userRoleRepository.findOneBy
      // Return a fresh copy each time to avoid object mutation across tests
      jest
        .spyOn(userRoleRepository, 'findOneBy')
        .mockImplementation(() =>
          Promise.resolve({ ...mockExistingRole } as UserRoleEntity),
        );
    });

    it('should throw HttpException when role is not found', async () => {
      // Arrange
      jest.spyOn(userRoleRepository, 'findOneBy').mockResolvedValue(null);
      const updateData = { label: 'New Label' };

      // Act & Assert
      await expect(
        service.updateUserRole(userRoleId, updateData),
      ).rejects.toThrow(
        new HttpException('Role not found', HttpStatus.NOT_FOUND),
      );
    });

    it('should throw HttpException when updating a default role', async () => {
      // Arrange
      jest.spyOn(userRoleRepository, 'findOneBy').mockResolvedValue({
        ...mockExistingRole,
        role: DefaultUserRole.View,
      } as UserRoleEntity);
      const updateData = { label: 'New Label' };
      const saveSpy = jest.spyOn(userRoleRepository, 'save');

      // Act & Assert
      await expect(
        service.updateUserRole(userRoleId, updateData),
      ).rejects.toThrow(
        new HttpException(
          `Role '${DefaultUserRole.View}' is a default role and cannot be updated or deleted`,
          HttpStatus.BAD_REQUEST,
        ),
      );
      expect(saveSpy).not.toHaveBeenCalled();
    });

    it('should update only the label when provided', async () => {
      // Arrange
      const updateData = { label: 'Updated Label' };
      const expectedRole = { ...mockExistingRole, label: 'Updated Label' };
      jest
        .spyOn(userRoleRepository, 'save')
        .mockResolvedValue(expectedRole as UserRoleEntity);

      // Act
      const result = await service.updateUserRole(userRoleId, updateData);

      // Assert
      expect(userRoleRepository.save).toHaveBeenCalledWith(expectedRole);
      expect(result).toMatchObject({
        id: userRoleId,
        role: 'test-role',
        label: 'Updated Label',
        description: 'Test Description',
        permissions: [],
      });
    });

    it('should update only the description when provided', async () => {
      // Arrange
      const updateData = { description: 'Updated Description' };
      const freshMockRole: Partial<UserRoleEntity> = {
        id: userRoleId,
        role: 'test-role',
        label: 'Test Role',
        description: 'Test Description',
        permissions: [],
      };
      const expectedRole = {
        ...freshMockRole,
        description: 'Updated Description',
      };
      jest
        .spyOn(userRoleRepository, 'save')
        .mockResolvedValue(expectedRole as UserRoleEntity);

      // Act
      const result = await service.updateUserRole(userRoleId, updateData);

      // Assert
      expect(userRoleRepository.save).toHaveBeenCalledWith(expectedRole);
      expect(result).toMatchObject({
        id: userRoleId,
        role: 'test-role',
        label: 'Test Role',
        description: 'Updated Description',
        permissions: [],
      });
    });

    it('should update permissions when provided', async () => {
      // Arrange
      const mockPermissions = [
        { id: 1, name: 'program:write' } as unknown as PermissionEntity,
        { id: 2, name: 'program:read' } as unknown as PermissionEntity,
      ];
      const updateData = {
        permissions: ['program:write', 'program:read'] as any,
      };

      jest
        .spyOn(permissionRepository, 'findOneByOrFail')
        .mockResolvedValueOnce(mockPermissions[0])
        .mockResolvedValueOnce(mockPermissions[1]);

      const freshMockRole: Partial<UserRoleEntity> = {
        id: userRoleId,
        role: 'test-role',
        label: 'Test Role',
        description: 'Test Description',
        permissions: [],
      };
      const expectedRole = {
        ...freshMockRole,
        permissions: mockPermissions,
      };
      jest
        .spyOn(userRoleRepository, 'save')
        .mockResolvedValue(expectedRole as UserRoleEntity);

      // Act
      const result = await service.updateUserRole(userRoleId, updateData);

      // Assert
      expect(permissionRepository.findOneByOrFail).toHaveBeenCalledTimes(2);
      expect(permissionRepository.findOneByOrFail).toHaveBeenNthCalledWith(1, {
        name: 'program:write',
      });
      expect(permissionRepository.findOneByOrFail).toHaveBeenNthCalledWith(2, {
        name: 'program:read',
      });
      expect(userRoleRepository.save).toHaveBeenCalledWith(expectedRole);
      expect(result).toMatchObject({
        id: userRoleId,
        role: 'test-role',
        label: 'Test Role',
        description: 'Test Description',
        permissions: ['program:write', 'program:read'],
      });
    });

    it('should update all fields when all are provided', async () => {
      // Arrange
      const mockPermissions = [
        { id: 1, name: 'program:write' } as unknown as PermissionEntity,
      ];
      const updateData = {
        label: 'New Label',
        description: 'New Description',
        permissions: ['program:write'] as any,
      };

      jest
        .spyOn(permissionRepository, 'findOneByOrFail')
        .mockResolvedValueOnce(mockPermissions[0]);

      const expectedRole = {
        ...mockExistingRole,
        label: 'New Label',
        description: 'New Description',
        permissions: mockPermissions,
      };
      jest
        .spyOn(userRoleRepository, 'save')
        .mockResolvedValue(expectedRole as UserRoleEntity);

      // Act
      const result = await service.updateUserRole(userRoleId, updateData);

      // Assert
      expect(userRoleRepository.save).toHaveBeenCalledWith(expectedRole);
      expect(result).toMatchObject({
        id: userRoleId,
        role: 'test-role',
        label: 'New Label',
        description: 'New Description',
        permissions: ['program:write'],
      });
    });

    it('should not update fields when they are not provided', async () => {
      // Arrange
      const updateData = {}; // Empty update
      jest
        .spyOn(userRoleRepository, 'save')
        .mockResolvedValue(mockExistingRole as UserRoleEntity);
      const permissionSpy = jest.spyOn(permissionRepository, 'findOneByOrFail');

      // Act
      const result = await service.updateUserRole(userRoleId, updateData);

      // Assert
      expect(userRoleRepository.save).toHaveBeenCalledWith(mockExistingRole);
      expect(permissionSpy).not.toHaveBeenCalled();
      expect(result).toMatchObject({
        id: userRoleId,
        role: 'test-role',
        label: 'Test Role',
        description: 'Test Description',
        permissions: [],
      });
    });

    it('should handle permission repository errors', async () => {
      // Arrange
      const updateData = { permissions: ['invalid-permission'] as any };
      jest
        .spyOn(permissionRepository, 'findOneByOrFail')
        .mockRejectedValue(new Error('Permission not found'));

      // Act & Assert
      await expect(
        service.updateUserRole(userRoleId, updateData),
      ).rejects.toThrow('Permission not found');

      expect(permissionRepository.findOneByOrFail).toHaveBeenCalledWith({
        name: 'invalid-permission',
      });
    });
  });

  describe('deleteUserRole', () => {
    const userRoleId = 1;
    const mockExistingRole: Partial<UserRoleEntity> = {
      id: userRoleId,
      role: 'test-role',
      label: 'Test Role',
      description: 'Test Description',
      permissions: [],
    };

    beforeEach(() => {
      // Mock the private findRoleOrThrow method by spying on userRoleRepository.findOneBy
      jest
        .spyOn(userRoleRepository, 'findOneBy')
        .mockResolvedValue(mockExistingRole as UserRoleEntity);
      jest
        .spyOn(userRoleRepository, 'remove')
        .mockResolvedValue(mockExistingRole as UserRoleEntity);
    });

    it('should throw HttpException when role is not found', async () => {
      // Arrange
      jest.spyOn(userRoleRepository, 'findOneBy').mockResolvedValue(null);

      // Act & Assert
      await expect(service.deleteUserRole(userRoleId)).rejects.toThrow(
        new HttpException('Role not found', HttpStatus.NOT_FOUND),
      );

      expect(userRoleRepository.remove).not.toHaveBeenCalled();
    });

    it('should throw HttpException when deleting a default role', async () => {
      // Arrange
      jest.spyOn(userRoleRepository, 'findOneBy').mockResolvedValue({
        ...mockExistingRole,
        role: DefaultUserRole.DevelopmentAdmin,
      } as UserRoleEntity);

      // Act & Assert
      await expect(service.deleteUserRole(userRoleId)).rejects.toThrow(
        new HttpException(
          `Role '${DefaultUserRole.DevelopmentAdmin}' is a default role and cannot be updated or deleted`,
          HttpStatus.BAD_REQUEST,
        ),
      );

      expect(userRoleRepository.remove).not.toHaveBeenCalled();
    });

    it('should successfully delete an existing role', async () => {
      // Act
      const result = await service.deleteUserRole(userRoleId);

      // Assert
      expect(userRoleRepository.remove).toHaveBeenCalledWith(mockExistingRole);
      expect(result).toMatchObject({
        id: userRoleId,
        role: 'test-role',
        label: 'Test Role',
        description: 'Test Description',
        permissions: [],
      });
    });

    it('should handle repository remove errors', async () => {
      // Arrange
      const removeError = new Error('Database error during deletion');
      jest.spyOn(userRoleRepository, 'remove').mockRejectedValue(removeError);

      // Act & Assert
      await expect(service.deleteUserRole(userRoleId)).rejects.toThrow(
        'Database error during deletion',
      );

      expect(userRoleRepository.remove).toHaveBeenCalledWith(mockExistingRole);
    });

    it('should return the deleted role data in the correct format', async () => {
      // Arrange
      const mockDeletedRole = {
        ...mockExistingRole,
      } as UserRoleEntity;

      jest
        .spyOn(userRoleRepository, 'remove')
        .mockResolvedValue(mockDeletedRole);

      // Act
      const result = await service.deleteUserRole(userRoleId);

      // Assert
      expect(result).toHaveProperty('id', userRoleId);
      expect(result).toHaveProperty('role', 'test-role');
      expect(result).toHaveProperty('label', 'Test Role');
      expect(result).toHaveProperty('description', 'Test Description');
      expect(result).toHaveProperty('permissions', []);
    });
  });

  describe('updatePassword', () => {
    const mockUpdatePasswordDto = {
      username: 'test@example.com',
      password: 'currentPassword',
      newPassword: 'newPassword123',
    };

    beforeEach(() => {
      jest.spyOn(userRepository, 'save').mockClear();
    });

    it('should throw HttpException when current password is incorrect', async () => {
      // Arrange
      const mockUser = {
        id: 1,
        username: 'test@example.com',
        password: 'wrongHashedPassword',
        salt: 'salt',
        userType: UserType.aidWorker,
      };
      jest.spyOn(userRepository, 'findOne').mockResolvedValue(mockUser as any);

      // Mock the createQueryBuilder chain - first call for salt check returns user, second returns null for password mismatch
      const mockQueryBuilder = {
        addSelect: jest.fn().mockReturnThis(),
        leftJoinAndSelect: jest.fn().mockReturnThis(),
        where: jest.fn().mockReturnThis(),
        andWhere: jest.fn().mockReturnThis(),
        getOne: jest
          .fn()
          .mockResolvedValueOnce(mockUser) // First call for salt check succeeds
          .mockResolvedValueOnce(null), // Second call for password verification fails
      };
      jest
        .spyOn(userRepository, 'createQueryBuilder')
        .mockReturnValue(mockQueryBuilder as any);

      // Act & Assert
      await expect(
        service.updatePassword(mockUpdatePasswordDto),
      ).rejects.toThrow(
        new HttpException(
          'Your password was incorrect.',
          HttpStatus.UNAUTHORIZED,
        ),
      );

      expect(userRepository.save).not.toHaveBeenCalled();
    });

    it('should successfully update password when current password is correct', async () => {
      // Arrange
      const mockUser = {
        id: 1,
        username: 'test@example.com',
        password: 'currentHashedPassword',
        salt: 'currentSalt',
        userType: UserType.aidWorker,
      };
      jest.spyOn(userRepository, 'findOne').mockResolvedValue(mockUser as any);

      // Mock the createQueryBuilder chain for password verification
      const mockQueryBuilder = {
        addSelect: jest.fn().mockReturnThis(),
        leftJoinAndSelect: jest.fn().mockReturnThis(),
        where: jest.fn().mockReturnThis(),
        andWhere: jest.fn().mockReturnThis(),
        getOne: jest
          .fn()
          .mockResolvedValueOnce(mockUser) // First call for salt check succeeds
          .mockResolvedValueOnce(mockUser), // Second call for password verification succeeds
      };
      jest
        .spyOn(userRepository, 'createQueryBuilder')
        .mockReturnValue(mockQueryBuilder as any);

      const expectedUpdatedUser = {
        ...mockUser,
        salt: expect.any(String),
        password: expect.any(String),
      };
      jest
        .spyOn(userRepository, 'save')
        .mockResolvedValue(expectedUpdatedUser as UserEntity);

      // Mock findOneOrFail for buildPermissionsObject
      const mockUserWithAssignments = {
        ...mockUser,
        programAssignments: [],
      };
      jest
        .spyOn(userRepository, 'findOneOrFail')
        .mockResolvedValue(mockUserWithAssignments as any);

      // Act
      const result = await service.updatePassword(mockUpdatePasswordDto);

      // Assert
      expect(userRepository.save).toHaveBeenCalledWith(
        expect.objectContaining({
          id: 1,
          username: 'test@example.com',
          salt: expect.any(String),
          password: expect.any(String),
        }),
      );
      expect(result).toBeDefined();
    });

    it('should handle repository save errors', async () => {
      // Arrange
      const mockUser = {
        id: 1,
        username: 'test@example.com',
        password: 'currentHashedPassword',
        salt: 'currentSalt',
        userType: UserType.aidWorker,
      };
      jest.spyOn(userRepository, 'findOne').mockResolvedValue(mockUser as any);

      // Mock the createQueryBuilder chain for password verification
      const mockQueryBuilder = {
        addSelect: jest.fn().mockReturnThis(),
        leftJoinAndSelect: jest.fn().mockReturnThis(),
        where: jest.fn().mockReturnThis(),
        andWhere: jest.fn().mockReturnThis(),
        getOne: jest
          .fn()
          .mockResolvedValueOnce(mockUser) // First call for salt check succeeds
          .mockResolvedValueOnce(mockUser), // Second call for password verification succeeds
      };
      jest
        .spyOn(userRepository, 'createQueryBuilder')
        .mockReturnValue(mockQueryBuilder as any);

      const saveError = new Error('Database save error');
      jest.spyOn(userRepository, 'save').mockRejectedValue(saveError);

      // Act & Assert
      await expect(
        service.updatePassword(mockUpdatePasswordDto),
      ).rejects.toThrow('Database save error');

      expect(userRepository.save).toHaveBeenCalled();
    });
  });

  describe('updateUser', () => {
    const mockUpdateUserDto = {
      id: 1,
      isOrganizationAdmin: true,
      displayName: 'Updated Name',
      isEntraUser: false,
      lastLogin: new Date('2023-01-01'),
    };

    const mockUserEntity: Partial<UserEntity> = {
      id: 1,
      username: 'test@example.com',
      isOrganizationAdmin: false,
      displayName: 'Old Name',
      isEntraUser: true,
    };

    beforeEach(() => {
      jest.spyOn(userRepository, 'save').mockClear();
    });

    it('should throw HttpException when user is not found', async () => {
      // Arrange
      jest.spyOn(userRepository, 'findOne').mockResolvedValue(null);

      // Act & Assert
      await expect(service.updateUser(mockUpdateUserDto)).rejects.toThrow(
        new HttpException(
          { errors: { User: ' not found' } },
          HttpStatus.NOT_FOUND,
        ),
      );

      expect(userRepository.save).not.toHaveBeenCalled();
    });

    it('should successfully update user when user exists', async () => {
      // Arrange
      jest
        .spyOn(userRepository, 'findOne')
        .mockResolvedValue(mockUserEntity as UserEntity);
      const expectedUpdatedUser = {
        ...mockUserEntity,
        ...mockUpdateUserDto,
      };
      jest
        .spyOn(userRepository, 'save')
        .mockResolvedValue(expectedUpdatedUser as UserEntity);

      // Act
      const result = await service.updateUser(mockUpdateUserDto);

      // Assert
      expect(userRepository.save).toHaveBeenCalledWith(expectedUpdatedUser);
      expect(result).toEqual(expectedUpdatedUser);
    });

    it('should update only provided fields and keep existing ones', async () => {
      // Arrange
      const partialUpdateDto = {
        id: 1,
        displayName: 'New Display Name',
      };
      jest
        .spyOn(userRepository, 'findOne')
        .mockResolvedValue(mockUserEntity as UserEntity);

      const expectedUpdatedUser = {
        ...mockUserEntity,
        displayName: 'New Display Name',
      };
      jest
        .spyOn(userRepository, 'save')
        .mockResolvedValue(expectedUpdatedUser as UserEntity);

      // Act
      const result = await service.updateUser(partialUpdateDto);

      // Assert
      expect(result.displayName).toBe('New Display Name');
      expect(result.id).toBe(1);
    });

    it('should handle repository save errors', async () => {
      // Arrange
      jest
        .spyOn(userRepository, 'findOne')
        .mockResolvedValue(mockUserEntity as UserEntity);
      const saveError = new Error('Database save error');
      jest.spyOn(userRepository, 'save').mockRejectedValue(saveError);

      // Act & Assert
      await expect(service.updateUser(mockUpdateUserDto)).rejects.toThrow(
        'Database save error',
      );

      expect(userRepository.save).toHaveBeenCalled();
    });

    it('should update all fields when all are provided', async () => {
      // Arrange
      jest
        .spyOn(userRepository, 'findOne')
        .mockResolvedValue(mockUserEntity as UserEntity);
      const expectedUpdatedUser = {
        ...mockUserEntity,
        isOrganizationAdmin: true,
        displayName: 'Updated Name',
        isEntraUser: false,
        lastLogin: mockUpdateUserDto.lastLogin,
      };
      jest
        .spyOn(userRepository, 'save')
        .mockResolvedValue(expectedUpdatedUser as UserEntity);

      // Act
      const result = await service.updateUser(mockUpdateUserDto);

      // Assert
      expect(result.isOrganizationAdmin).toBe(true);
      expect(result.displayName).toBe('Updated Name');
      expect(result.isEntraUser).toBe(false);
      expect(result.lastLogin).toEqual(mockUpdateUserDto.lastLogin);
    });

    it('should handle empty update data correctly', async () => {
      // Arrange
      const emptyUpdateDto = { id: 1 };
      jest
        .spyOn(userRepository, 'findOne')
        .mockResolvedValue(mockUserEntity as UserEntity);
      jest
        .spyOn(userRepository, 'save')
        .mockResolvedValue(mockUserEntity as UserEntity);

      // Act
      const result = await service.updateUser(emptyUpdateDto);

      // Assert
      expect(userRepository.save).toHaveBeenCalledWith(mockUserEntity);
      expect(result).toEqual(mockUserEntity);
    });
  });

  describe('changePasswordWithoutCurrentPassword', () => {
    const mockChangePasswordDto = {
      username: 'test@example.com',
    };

    const mockUser: Partial<UserEntity> = {
      id: 1,
      username: 'test@example.com',
      displayName: 'Test User',
      salt: 'oldSalt',
      password: 'oldHashedPassword',
    };

    beforeEach(() => {
      jest.spyOn(userRepository, 'save').mockClear();
      jest.spyOn(userEmailsService, 'sendPasswordReset').mockClear();
    });

    it('should throw HttpException when user is not found', async () => {
      // Arrange
      jest.spyOn(userRepository, 'findOne').mockResolvedValue(null);

      // Act & Assert
      await expect(
        service.changePasswordWithoutCurrentPassword(mockChangePasswordDto),
      ).rejects.toThrow(
        new HttpException('User not found', HttpStatus.NOT_FOUND),
      );

      expect(userRepository.save).not.toHaveBeenCalled();
      expect(userEmailsService.sendPasswordReset).not.toHaveBeenCalled();
    });

    it('should throw HttpException when user has no username', async () => {
      // Arrange
      const userWithoutUsername = { ...mockUser, username: null };
      jest
        .spyOn(userRepository, 'findOne')
        .mockResolvedValue(userWithoutUsername as UserEntity);

      // Act & Assert
      await expect(
        service.changePasswordWithoutCurrentPassword(mockChangePasswordDto),
      ).rejects.toThrow(
        new HttpException('User not found', HttpStatus.NOT_FOUND),
      );

      expect(userRepository.save).not.toHaveBeenCalled();
      expect(userEmailsService.sendPasswordReset).not.toHaveBeenCalled();
    });

    it('should throw HttpException when the user is a machine user', async () => {
      // Arrange
      jest.spyOn(userRepository, 'findOne').mockResolvedValue({
        ...mockUser,
        userType: UserType.machine,
      } as UserEntity);

      // Act & Assert
      await expect(
        service.changePasswordWithoutCurrentPassword(mockChangePasswordDto),
      ).rejects.toThrow(
        new HttpException(
          'Machine users do not have a password',
          HttpStatus.BAD_REQUEST,
        ),
      );

      expect(userRepository.save).not.toHaveBeenCalled();
      expect(userEmailsService.sendPasswordReset).not.toHaveBeenCalled();
    });

    it('should successfully change password and send email when user exists', async () => {
      // Arrange
      jest
        .spyOn(userRepository, 'findOne')
        .mockResolvedValue(mockUser as UserEntity);
      const expectedUpdatedUser = {
        ...mockUser,
        salt: expect.any(String),
        password: expect.any(String),
      };
      jest
        .spyOn(userRepository, 'save')
        .mockResolvedValue(expectedUpdatedUser as UserEntity);
      jest.spyOn(userEmailsService, 'sendPasswordReset').mockResolvedValue();

      // Act
      await service.changePasswordWithoutCurrentPassword(mockChangePasswordDto);

      // Assert
      expect(userRepository.save).toHaveBeenCalledWith(
        expect.objectContaining({
          id: 1,
          username: 'test@example.com',
          salt: expect.any(String),
          password: expect.any(String),
        }),
      );
      expect(userEmailsService.sendPasswordReset).toHaveBeenCalled();
    });

    it('should send password reset email with correct data', async () => {
      // Arrange
      jest
        .spyOn(userRepository, 'findOne')
        .mockResolvedValue(mockUser as UserEntity);
      jest
        .spyOn(userRepository, 'save')
        .mockResolvedValue(mockUser as UserEntity);
      jest.spyOn(userEmailsService, 'sendPasswordReset').mockResolvedValue();

      // Act
      await service.changePasswordWithoutCurrentPassword(mockChangePasswordDto);

      // Assert
      expect(userEmailsService.sendPasswordReset).toHaveBeenCalledWith({
        email: 'test@example.com',
        recipientName: 'Test User',
        password: expect.any(String),
      });
    });

    it('should use default display name when user displayName is null', async () => {
      // Arrange
      const userWithoutDisplayName = { ...mockUser, displayName: null };
      jest
        .spyOn(userRepository, 'findOne')
        .mockResolvedValue(userWithoutDisplayName as unknown as UserEntity);
      jest
        .spyOn(userRepository, 'save')
        .mockResolvedValue(userWithoutDisplayName as unknown as UserEntity);
      jest.spyOn(userEmailsService, 'sendPasswordReset').mockResolvedValue();

      // Act
      await service.changePasswordWithoutCurrentPassword(mockChangePasswordDto);

      // Assert
      expect(userEmailsService.sendPasswordReset).toHaveBeenCalledWith({
        email: 'test@example.com',
        recipientName: 'Madam/Sir',
        password: expect.any(String),
      });
    });

    it('should handle repository save errors', async () => {
      // Arrange
      jest
        .spyOn(userRepository, 'findOne')
        .mockResolvedValue(mockUser as UserEntity);
      const saveError = new Error('Database save error');
      jest.spyOn(userRepository, 'save').mockRejectedValue(saveError);

      // Act & Assert
      await expect(
        service.changePasswordWithoutCurrentPassword(mockChangePasswordDto),
      ).rejects.toThrow('Database save error');

      expect(userRepository.save).toHaveBeenCalled();
      expect(userEmailsService.sendPasswordReset).not.toHaveBeenCalled();
    });

    it('should handle email service errors', async () => {
      // Arrange
      jest
        .spyOn(userRepository, 'findOne')
        .mockResolvedValue(mockUser as UserEntity);
      jest
        .spyOn(userRepository, 'save')
        .mockResolvedValue(mockUser as UserEntity);
      const emailError = new Error('Email service error');
      jest
        .spyOn(userEmailsService, 'sendPasswordReset')
        .mockRejectedValue(emailError);

      // Act & Assert
      await expect(
        service.changePasswordWithoutCurrentPassword(mockChangePasswordDto),
      ).rejects.toThrow('Email service error');

      expect(userRepository.save).toHaveBeenCalled();
      expect(userEmailsService.sendPasswordReset).toHaveBeenCalled();
    });
  });

  describe('getUsersInProgram', () => {
    function createRawUser({ scope }: { scope: string }): {
      id: number;
      assignmentid: number;
      username: string;
      admin: boolean;
      active: boolean;
      lastLogin: Date | null;
      rolesid: number[];
      role: string[];
      label: string[];
      scope: string;
    } {
      return {
        id: 1,
        assignmentid: 100,
        username: 'user@example.org',
        admin: false,
        active: true,
        lastLogin: null,
        rolesid: [11],
        role: ['Program Manager'],
        label: ['Program Manager'],
        scope,
      };
    }

    function mockQueryBuilder(
      rawUsers: ReturnType<typeof createRawUser>[],
    ): void {
      const queryBuilderMock = {
        leftJoinAndSelect: jest.fn().mockReturnThis(),
        where: jest.fn().mockReturnThis(),
        andWhere: jest.fn().mockReturnThis(),
        select: jest.fn().mockReturnThis(),
        groupBy: jest.fn().mockReturnThis(),
        addGroupBy: jest.fn().mockReturnThis(),
        getRawMany: jest.fn().mockResolvedValue(rawUsers),
      };

      jest
        .spyOn(assignmentRepository, 'createQueryBuilder')
        .mockReturnValue(queryBuilderMock as never);

      return;
    }

    it('should set isEligiblePaymentApprover=true for unscoped assignments', async () => {
      // Arrange
      mockQueryBuilder([createRawUser({ scope: '' })]);

      // Act
      const result = await service.getUsersInProgram(1);

      // Assert
      expect(result[0].isEligiblePaymentApprover).toBe(true);
    });

    it('should set isEligiblePaymentApprover=false for scoped assignments', async () => {
      // Arrange
      mockQueryBuilder([createRawUser({ scope: 'region-1' })]);

      // Act
      const result = await service.getUsersInProgram(1);

      // Assert
      expect(result[0].isEligiblePaymentApprover).toBe(false);
    });

    it('should set isEligiblePaymentApprover=false for unscoped assignments with access groups', async () => {
      // Arrange
      mockQueryBuilder([createRawUser({ scope: '' })]);
      jest
        .spyOn(
          userAccessGroupAssignmentsService,
          'getAccessGroupsByAssignmentId',
        )
        .mockResolvedValue(
          new Map([[100, [{ programRegistrationAttributeName: 'county', value: 'kisumu' }]]]),
        );

      // Act
      const result = await service.getUsersInProgram(1);

      // Assert
      expect(result[0].isEligiblePaymentApprover).toBe(false);
    });

    it('should include the ordered access groups for each user', async () => {
      // Arrange
      mockQueryBuilder([createRawUser({ scope: '' })]);
      const accessGroups = [
        { programRegistrationAttributeName: 'county', value: 'kisumu' },
        { programRegistrationAttributeName: 'subCounty', value: 'kisumu-west' },
      ];
      jest
        .spyOn(
          userAccessGroupAssignmentsService,
          'getAccessGroupsByAssignmentId',
        )
        .mockResolvedValue(new Map([[100, accessGroups]]));

      // Act
      const result = await service.getUsersInProgram(1);

      // Assert
      expect(result[0].accessGroups).toEqual(accessGroups);
    });
  });

  describe('access groups of a program assignment', () => {
    const programId = 5;
    const userId = 7;
    const existingAssignmentId = 100;
    const newAssignmentId = 200;
    const accessGroupsWithLevelIds = [
      { accessGroupLevelId: 21, value: 'kisumu' },
    ];

    function arrangeAssignment({
      hasExistingAssignment,
    }: {
      hasExistingAssignment: boolean;
    }): void {
      const programAssignments = hasExistingAssignment
        ? [{ id: existingAssignmentId, program: { id: programId }, roles: [] }]
        : [];
      jest.spyOn(userRepository, 'findOne').mockResolvedValue({
        id: userId,
        programAssignments,
      } as unknown as UserEntity);
      jest
        .spyOn(programRepository, 'findOneBy')
        .mockResolvedValue({ id: programId } as ProgramEntity);
      jest.spyOn(userRoleRepository, 'find').mockResolvedValue([]);
      jest
        .spyOn(assignmentRepository, 'save')
        .mockResolvedValue({ id: newAssignmentId } as never);
      userAccessGroupAssignmentsService.validateAndResolveAccessGroups.mockResolvedValue(
        accessGroupsWithLevelIds,
      );
    }

    it('should store the access groups on the existing assignment when the user is already assigned to the program', async () => {
      // Arrange
      arrangeAssignment({ hasExistingAssignment: true });

      // Act
      await service.assignAidworkerToProgram(programId, userId, {
        roles: [],
        accessGroups: [],
      });

      // Assert
      expect(
        userAccessGroupAssignmentsService.replaceAccessGroups,
      ).toHaveBeenCalledWith({
        programAidworkerAssignmentId: existingAssignmentId,
        accessGroups: accessGroupsWithLevelIds,
      });
    });

    it('should store the access groups on the new assignment when the user is not assigned to the program yet', async () => {
      // Arrange
      arrangeAssignment({ hasExistingAssignment: false });

      // Act
      await service.assignAidworkerToProgram(programId, userId, {
        roles: [],
        accessGroups: [],
      });

      // Assert
      expect(
        userAccessGroupAssignmentsService.replaceAccessGroups,
      ).toHaveBeenCalledWith({
        programAidworkerAssignmentId: newAssignmentId,
        accessGroups: accessGroupsWithLevelIds,
      });
    });

    it('should save nothing when the access groups are invalid', async () => {
      // Arrange
      arrangeAssignment({ hasExistingAssignment: true });
      userAccessGroupAssignmentsService.validateAndResolveAccessGroups.mockRejectedValue(
        new HttpException('Invalid access groups', HttpStatus.BAD_REQUEST),
      );

      // Act & Assert
      await expect(
        service.assignAidworkerToProgram(programId, userId, {
          roles: [],
          accessGroups: [],
        }),
      ).rejects.toThrow('Invalid access groups');
      expect(assignmentRepository.save).not.toHaveBeenCalled();
    });

    describe('for an approver', () => {
      const approverWithAccessGroupsMessage =
        'Cannot add access groups to assignment because user is an approver for this program. Remove approver from program first (if intended) and retry.';

      beforeEach(() => {
        arrangeAssignment({ hasExistingAssignment: true });
        jest.spyOn(assignmentRepository, 'isApprover').mockResolvedValue(true);
      });

      it('should throw and save nothing when access groups are assigned to an approver', async () => {
        // Arrange
        const accessGroups = [
          { programRegistrationAttributeName: 'county', value: 'kisumu' },
        ];

        // Act & Assert
        await expect(
          service.assignAidworkerToProgram(programId, userId, {
            roles: [],
            accessGroups,
          }),
        ).rejects.toMatchObject({
          status: HttpStatus.BAD_REQUEST,
          message: approverWithAccessGroupsMessage,
        });
        expect(assignmentRepository.save).not.toHaveBeenCalled();
      });

      it('should throw when access groups are added to an approver while updating the assignment', async () => {
        // Arrange
        const accessGroups = [
          { programRegistrationAttributeName: 'county', value: 'kisumu' },
        ];

        // Act & Assert
        await expect(
          service.updateAidworkerProgramAssignment(programId, userId, {
            accessGroups,
          }),
        ).rejects.toMatchObject({
          status: HttpStatus.BAD_REQUEST,
          message: approverWithAccessGroupsMessage,
        });
      });
    });

    describe('in the response', () => {
      const storedAccessGroups = [
        { programRegistrationAttributeName: 'county', value: 'kisumu' },
      ];

      it.each([
        { scenario: 'an existing assignment', hasExistingAssignment: true },
        { scenario: 'a new assignment', hasExistingAssignment: false },
      ])(
        'should contain the stored access groups of $scenario',
        async ({ hasExistingAssignment }) => {
          // Arrange
          arrangeAssignment({ hasExistingAssignment });
          userAccessGroupAssignmentsService.getAccessGroupsOfAssignment.mockResolvedValue(
            storedAccessGroups,
          );

          // Act
          const result = await service.assignAidworkerToProgram(
            programId,
            userId,
            { roles: [], accessGroups: [] },
          );

          // Assert
          expect(result.accessGroups).toEqual(storedAccessGroups);
        },
      );

      it('should contain the stored access groups when only some roles are removed from the assignment', async () => {
        // Arrange
        const roleToDelete = { id: 1, role: 'role-a', label: 'Role A' };
        const roleToKeep = { id: 2, role: 'role-b', label: 'Role B' };
        jest.spyOn(userRepository, 'findOne').mockResolvedValue({
          id: userId,
          programAssignments: [
            {
              id: existingAssignmentId,
              program: { id: programId },
              roles: [roleToDelete, roleToKeep],
              scope: '',
            },
          ],
        } as unknown as UserEntity);
        jest
          .spyOn(programRepository, 'findOneBy')
          .mockResolvedValue({ id: programId } as ProgramEntity);
        jest
          .spyOn(userRoleRepository, 'find')
          .mockResolvedValue([roleToDelete] as UserRoleEntity[]);
        userAccessGroupAssignmentsService.getAccessGroupsOfAssignment.mockResolvedValue(
          storedAccessGroups,
        );

        // Act
        const result = await service.deleteAidworkerRolesOrAssignment({
          programId,
          userId,
          roleNamesToDelete: [roleToDelete.role],
        });

        // Assert
        expect(result).toMatchObject({ accessGroups: storedAccessGroups });
      });
    });
  });
});
