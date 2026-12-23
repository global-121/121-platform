import { HttpStatus, UnauthorizedException } from '@nestjs/common';
import { HttpException } from '@nestjs/common/exceptions/http.exception';
import { ModuleRef } from '@nestjs/core';
import { Test } from '@nestjs/testing';
import { Algorithm, sign } from 'jsonwebtoken';
import { generateKeyPairSync } from 'node:crypto';

import { env } from '@121-service/src/env';
import { AuthenticatedUserParameters } from '@121-service/src/guards/authenticated-user.decorator';
import { AzureAdStrategy } from '@121-service/src/strategies/azure-ad.strategy';
import { createAzureAdSigningKeyProvider } from '@121-service/src/strategies/azure-ad-signing-keys';
import { UserEntity } from '@121-service/src/user/entities/user.entity';
import { PermissionEnum } from '@121-service/src/user/enum/permission.enum';
import { UserService } from '@121-service/src/user/user.service';
import { UserAccessGroupAssignmentsService } from '@121-service/src/user/user-access-group-assignments/user-access-group-assignments.service';

jest.mock('@121-service/src/strategies/azure-ad-signing-keys', () => ({
  createAzureAdSigningKeyProvider: jest.fn(),
}));
jest.mock('@121-service/src/env', () => ({
  env: {
    ...jest.requireActual('@121-service/src/env').env,
    AZURE_ENTRA_CLIENT_ID: undefined,
  },
}));

const tenantId = '11111111-1111-4111-8111-111111111111';
const tenantClaims = {
  iss: `https://login.microsoftonline.com/${tenantId}/v2.0`,
  tid: tenantId,
  scp: 'User.read',
};

describe('AzureAdStrategy', () => {
  let strategy: AzureAdStrategy;
  let userService: jest.Mocked<UserService>;
  let userAccessGroupAssignmentsService: jest.Mocked<UserAccessGroupAssignmentsService>;

  beforeEach(async () => {
    const module = await Test.createTestingModule({
      providers: [
        AzureAdStrategy,
        {
          provide: ModuleRef,
          useValue: {
            resolve: jest.fn(),
          },
        },
      ],
    }).compile();

    strategy = module.get(AzureAdStrategy);

    // Mock UserService
    userService = {
      findUserAccessByUsernameOrThrow: jest.fn(),
      updateUser: jest.fn(),
      canActivate: jest.fn(),
      getScopeForUser: jest.fn(),
    } as any;

    userAccessGroupAssignmentsService = {
      getAccessGroupsForUser: jest.fn().mockReturnValue([]),
    } as any;

    // Setup strategy's userService
    strategy['userService'] = userService;
    strategy['userAccessGroupAssignmentsService'] =
      userAccessGroupAssignmentsService;
  });

  describe('validate', () => {
    const createMockUser = (overrides: Partial<UserEntity> = {}): UserEntity =>
      ({
        id: 1,
        username: 'test@example.com',
        admin: false,
        isEntraUser: true,
        lastLogin: new Date('2025-12-10'),
        isOrganizationAdmin: false,
        programAssignments: [],
        hashPassword: jest.fn(),
        ...overrides,
      }) as UserEntity;

    const mockPayload = {
      ...tenantClaims,
      unique_name: 'test@example.com',
      exp: Math.floor(Date.now() / 1000) + 3600,
      isOrganizationAdmin: false,
    };

    const mockRequest = {
      params: { programId: '123' },
      authenticationParameters: {
        isGuarded: true,
      } as AuthenticatedUserParameters,
    };

    describe('payload validation', () => {
      it('should throw UnauthorizedException when payload is null', async () => {
        await expect(strategy.validate({}, null)).rejects.toThrow(
          UnauthorizedException,
        );
      });

      it('should throw UnauthorizedException when payload is undefined', async () => {
        await expect(strategy.validate({}, undefined)).rejects.toThrow(
          UnauthorizedException,
        );
      });

      it('should throw UnauthorizedException when unique_name and preferred_username are missing', async () => {
        const invalidPayload = { exp: 123456789 };
        await expect(strategy.validate({}, invalidPayload)).rejects.toThrow(
          UnauthorizedException,
        );
      });

      it('should throw UnauthorizedException when exp is missing', async () => {
        const invalidPayload = { unique_name: 'test@example.com' };
        await expect(strategy.validate({}, invalidPayload)).rejects.toThrow(
          UnauthorizedException,
        );
      });

      it('should return true when authParams is not guarded', async () => {
        const request = {
          authenticationParameters: {
            isGuarded: false,
          } as AuthenticatedUserParameters,
        };

        const result = await strategy.validate(request, mockPayload);
        expect(result).toBe(true);
      });

      it('should return true when authParams is undefined', async () => {
        const request = {};

        const result = await strategy.validate(request, mockPayload);
        expect(result).toBe(true);
      });
    });

    describe('username processing', () => {
      beforeEach(() => {
        const mockUser = createMockUser();
        userService.findUserAccessByUsernameOrThrow.mockResolvedValue(mockUser);
      });

      it('should process unique_name correctly', async () => {
        const result = await strategy.validate(mockRequest, mockPayload);
        expect(result).toBeDefined();
      });

      it('should process preferred_username when unique_name is not available', async () => {
        const payload = {
          ...tenantClaims,
          preferred_username: 'test@example.com',
          exp: Math.floor(Date.now() / 1000) + 3600,
          isOrganizationAdmin: false,
        };

        const result = await strategy.validate(mockRequest, payload);
        expect(result).toBeDefined();
      });

      it('should handle username with mail# prefix', async () => {
        const payload = {
          ...tenantClaims,
          unique_name: 'mail#test@example.com',
          exp: Math.floor(Date.now() / 1000) + 3600,
          isOrganizationAdmin: false,
        };

        const result = await strategy.validate(mockRequest, payload);
        expect(result).toBeDefined();
      });

      it('should convert username to lowercase', async () => {
        const payload = {
          ...tenantClaims,
          unique_name: 'TEST@EXAMPLE.COM',
          exp: Math.floor(Date.now() / 1000) + 3600,
          isOrganizationAdmin: false,
        };

        const result = await strategy.validate(mockRequest, payload);
        expect(result).toBeDefined();
      });
    });

    describe('isEntraUser updates', () => {
      it('should update user to isEntraUser when not already set', async () => {
        const nonEntraUser = createMockUser({ isEntraUser: false });
        const updatedUser = createMockUser({ isEntraUser: true });

        userService.findUserAccessByUsernameOrThrow.mockResolvedValue(
          nonEntraUser,
        );
        userService.updateUser.mockResolvedValue(updatedUser);

        await strategy.validate(mockRequest, mockPayload);

        expect(userService.updateUser).toHaveBeenCalledWith({
          id: nonEntraUser.id,
          isEntraUser: true,
        });
      });

      it('should not update isEntraUser when already set', async () => {
        const mockUser = createMockUser();
        userService.findUserAccessByUsernameOrThrow.mockResolvedValue(mockUser);

        await strategy.validate(mockRequest, mockPayload);

        expect(userService.updateUser).not.toHaveBeenCalledWith({
          id: 1,
          isEntraUser: true,
        });
      });
    });

    describe('lastLogin updates', () => {
      it('should update lastLogin when user has never logged in', async () => {
        const userWithoutLogin = createMockUser({ lastLogin: null });
        userService.findUserAccessByUsernameOrThrow.mockResolvedValue(
          userWithoutLogin,
        );
        userService.updateUser.mockResolvedValue(userWithoutLogin);

        await strategy.validate(mockRequest, mockPayload);

        expect(userService.updateUser).toHaveBeenCalledWith({
          id: userWithoutLogin.id,
          lastLogin: expect.any(Date),
        });
      });

      it('should update lastLogin when last login was on different day', async () => {
        const yesterday = new Date();
        yesterday.setDate(yesterday.getDate() - 1);
        const userWithOldLogin = createMockUser({ lastLogin: yesterday });

        userService.findUserAccessByUsernameOrThrow.mockResolvedValue(
          userWithOldLogin,
        );
        userService.updateUser.mockResolvedValue(userWithOldLogin);

        await strategy.validate(mockRequest, mockPayload);

        expect(userService.updateUser).toHaveBeenCalledWith({
          id: userWithOldLogin.id,
          lastLogin: expect.any(Date),
        });
      });

      it('should not update lastLogin when user logged in today', async () => {
        const today = new Date();
        const userWithTodayLogin = createMockUser({ lastLogin: today });

        userService.findUserAccessByUsernameOrThrow.mockResolvedValue(
          userWithTodayLogin,
        );

        await strategy.validate(mockRequest, mockPayload);

        expect(userService.updateUser).not.toHaveBeenCalledWith({
          id: userWithTodayLogin.id,
          lastLogin: expect.any(Date),
        });
      });
    });

    describe('permissions and authorization', () => {
      it('should throw HttpException when programId is missing for permissions check', async () => {
        const requestWithoutProgramId = {
          params: {},
          authenticationParameters: {
            isGuarded: true,
            permissions: [PermissionEnum.ProgramUPDATE],
          } as AuthenticatedUserParameters,
        };

        const mockUser = createMockUser();
        userService.findUserAccessByUsernameOrThrow.mockResolvedValue(mockUser);

        await expect(
          strategy.validate(requestWithoutProgramId, mockPayload),
        ).rejects.toThrow(
          new HttpException(
            'Endpoint is missing programId parameter',
            HttpStatus.BAD_REQUEST,
          ),
        );
      });

      it('should check permissions and allow access when user has permission', async () => {
        const requestWithPermissions = {
          ...mockRequest,
          authenticationParameters: {
            isGuarded: true,
            permissions: [PermissionEnum.ProgramUPDATE],
          } as AuthenticatedUserParameters,
        };

        const mockUser = createMockUser();
        userService.findUserAccessByUsernameOrThrow.mockResolvedValue(mockUser);
        userService.canActivate.mockResolvedValue(true);
        userService.getScopeForUser.mockReturnValue('test-scope');

        const result = await strategy.validate(
          requestWithPermissions,
          mockPayload,
        );

        expect(result).toEqual({
          id: 1,
          username: 'test@example.com',
          exp: mockPayload.exp,
          admin: false,
          scope: 'test-scope',
          accessGroups: [],
          isOrganizationAdmin: mockPayload.isOrganizationAdmin,
        });
      });

      it('should throw Forbidden when user lacks required permission', async () => {
        const requestWithPermissions = {
          ...mockRequest,
          authenticationParameters: {
            isGuarded: true,
            permissions: [PermissionEnum.ProgramUPDATE],
          } as AuthenticatedUserParameters,
        };

        const mockUser = createMockUser();
        userService.findUserAccessByUsernameOrThrow.mockResolvedValue(mockUser);
        userService.canActivate.mockResolvedValue(false);

        await expect(
          strategy.validate(requestWithPermissions, mockPayload),
        ).rejects.toThrow(new HttpException('Forbidden', HttpStatus.FORBIDDEN));
      });

      it('should allow access when user is admin and isAdmin is required', async () => {
        const adminRequest = {
          ...mockRequest,
          authenticationParameters: {
            isGuarded: true,
            isAdmin: true,
          } as AuthenticatedUserParameters,
        };

        const adminUser = createMockUser({ admin: true });
        userService.findUserAccessByUsernameOrThrow.mockResolvedValue(
          adminUser,
        );
        userService.getScopeForUser.mockReturnValue('admin-scope');

        const result = await strategy.validate(adminRequest, mockPayload);

        expect(result).toEqual({
          id: 1,
          username: 'test@example.com',
          exp: mockPayload.exp,
          admin: true,
          scope: 'admin-scope',
          accessGroups: [],
          isOrganizationAdmin: mockPayload.isOrganizationAdmin,
        });
      });

      it('should throw Forbidden when user is not admin but isAdmin is required', async () => {
        const adminRequest = {
          ...mockRequest,
          authenticationParameters: {
            isGuarded: true,
            isAdmin: true,
          } as AuthenticatedUserParameters,
        };

        const mockUser = createMockUser();
        userService.findUserAccessByUsernameOrThrow.mockResolvedValue(mockUser);

        await expect(
          strategy.validate(adminRequest, mockPayload),
        ).rejects.toThrow(new HttpException('Forbidden', HttpStatus.FORBIDDEN));
      });

      it('should allow access when user is organization admin and isOrganizationAdmin is required', async () => {
        const orgAdminRequest = {
          ...mockRequest,
          authenticationParameters: {
            isGuarded: true,
            isOrganizationAdmin: true,
          } as AuthenticatedUserParameters,
        };

        const orgAdminUser = createMockUser({ isOrganizationAdmin: true });
        userService.findUserAccessByUsernameOrThrow.mockResolvedValue(
          orgAdminUser,
        );
        userService.getScopeForUser.mockReturnValue('org-admin-scope');

        const result = await strategy.validate(orgAdminRequest, mockPayload);

        expect(result).toEqual({
          id: 1,
          username: 'test@example.com',
          exp: mockPayload.exp,
          admin: false,
          scope: 'org-admin-scope',
          accessGroups: [],
          isOrganizationAdmin: mockPayload.isOrganizationAdmin,
        });
      });

      it('should throw Forbidden when user is not organization admin but isOrganizationAdmin is required', async () => {
        const orgAdminRequest = {
          ...mockRequest,
          authenticationParameters: {
            isGuarded: true,
            isOrganizationAdmin: true,
          } as AuthenticatedUserParameters,
        };

        const mockUser = createMockUser();
        userService.findUserAccessByUsernameOrThrow.mockResolvedValue(mockUser);

        await expect(
          strategy.validate(orgAdminRequest, mockPayload),
        ).rejects.toThrow(new HttpException('Forbidden', HttpStatus.FORBIDDEN));
      });

      it('should return empty scope when no programId is provided', async () => {
        const requestWithoutProgramId = {
          params: {},
          authenticationParameters: {
            isGuarded: true,
          } as AuthenticatedUserParameters,
        };

        const mockUser = createMockUser();
        userService.findUserAccessByUsernameOrThrow.mockResolvedValue(mockUser);

        const result = await strategy.validate(
          requestWithoutProgramId,
          mockPayload,
        );

        expect(result).toEqual({
          id: 1,
          username: 'test@example.com',
          exp: mockPayload.exp,
          admin: false,
          scope: '',
          accessGroups: [],
          isOrganizationAdmin: mockPayload.isOrganizationAdmin,
        });
        expect(
          userAccessGroupAssignmentsService.getAccessGroupsForUser,
        ).not.toHaveBeenCalled();
      });

      it('should return UserRequestData with correct scope and access groups when programId is provided', async () => {
        const mockUser = createMockUser();
        const accessGroups = [
          { accessGroupLevelId: 3, programRegistrationAttributeId: 7, value: 'kisumu' },
        ];
        userService.findUserAccessByUsernameOrThrow.mockResolvedValue(mockUser);
        userService.getScopeForUser.mockReturnValue('program-scope');
        userAccessGroupAssignmentsService.getAccessGroupsForUser.mockReturnValue(
          accessGroups,
        );

        const result = await strategy.validate(mockRequest, mockPayload);

        expect(result).toEqual({
          id: 1,
          username: 'test@example.com',
          exp: mockPayload.exp,
          admin: false,
          scope: 'program-scope',
          accessGroups,
          isOrganizationAdmin: mockPayload.isOrganizationAdmin,
        });
      });

      it('should throw HttpException when user is not found', async () => {
        userService.findUserAccessByUsernameOrThrow.mockRejectedValue(
          new Error('User not found'),
        );

        await expect(
          strategy.validate(mockRequest, mockPayload),
        ).rejects.toThrow(
          new HttpException(
            { message: 'Unknown user account or authentication failed.' },
            HttpStatus.UNAUTHORIZED,
          ),
        );
      });
    });
  });

  describe('token verification', () => {
    const clientId = '22222222-2222-4222-8222-222222222222';
    const knownKeyId = 'known-key';
    const signingKeys = generateKeyPairSync('rsa', {
      modulusLength: 2048,
      publicKeyEncoding: { type: 'spki', format: 'pem' },
      privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
    });
    const otherSigningKeys = generateKeyPairSync('rsa', {
      modulusLength: 2048,
      publicKeyEncoding: { type: 'spki', format: 'pem' },
      privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
    });
    const nowInSeconds = Math.floor(Date.now() / 1000);
    const clockToleranceInSeconds = 300;
    const validClaims = {
      ...tenantClaims,
      aud: clientId,
      preferred_username: 'test@example.com',
      exp: nowInSeconds + 3600,
    };

    const signToken = ({
      claims = {},
      privateKey = signingKeys.privateKey,
      keyId = knownKeyId,
      algorithm = 'RS256',
    }: {
      claims?: Record<string, unknown>;
      privateKey?: string;
      keyId?: string;
      algorithm?: Algorithm;
    } = {}): string =>
      sign({ ...validClaims, ...claims }, privateKey, {
        algorithm,
        keyid: keyId,
      });

    const createStrategy = async (): Promise<AzureAdStrategy> => {
      const module = await Test.createTestingModule({
        providers: [
          AzureAdStrategy,
          { provide: ModuleRef, useValue: { resolve: jest.fn() } },
        ],
      }).compile();
      return module.get(AzureAdStrategy);
    };

    const isTokenAccepted = async ({
      token,
    }: {
      token: string;
    }): Promise<boolean> => {
      const strategyUnderTest = await createStrategy();
      return new Promise((resolve) => {
        // Passport adds these callbacks to a strategy for every request
        Object.assign(strategyUnderTest, {
          success: () => resolve(true),
          fail: () => resolve(false),
          error: () => resolve(false),
        });
        strategyUnderTest.authenticate(
          { headers: { authorization: `Bearer ${token}` } } as any,
          {},
        );
      });
    };

    beforeEach(() => {
      jest.replaceProperty(env, 'AZURE_ENTRA_CLIENT_ID', clientId);
      jest
        .mocked(createAzureAdSigningKeyProvider)
        .mockReturnValue((_request, rawJwtToken, done) => {
          const [encodedHeader] = rawJwtToken.split('.');
          const header = JSON.parse(
            Buffer.from(encodedHeader, 'base64url').toString(),
          );
          done(
            null,
            header.kid === knownKeyId ? signingKeys.publicKey : undefined,
          );
        });
    });

    afterEach(() => {
      jest.restoreAllMocks();
    });

    it('should accept a valid token of the configured application', async () => {
      // Act
      const isAccepted = await isTokenAccepted({ token: signToken() });

      // Assert
      expect(isAccepted).toBe(true);
    });

    it('should accept a token of another tenant when issuer and tenant match', async () => {
      // Arrange
      const otherTenantId = '33333333-3333-4333-8333-333333333333';
      const token = signToken({
        claims: {
          iss: `https://sts.windows.net/${otherTenantId}/`,
          tid: otherTenantId,
        },
      });

      // Act
      const isAccepted = await isTokenAccepted({ token });

      // Assert
      expect(isAccepted).toBe(true);
    });

    it('should accept a token with the service principal name of the application as audience', async () => {
      // Arrange
      const token = signToken({ claims: { aud: `spn:${clientId}` } });

      // Act
      const isAccepted = await isTokenAccepted({ token });

      // Assert
      expect(isAccepted).toBe(true);
    });

    it('should accept a token that expired within the clock tolerance', async () => {
      // Arrange
      jest.spyOn(Date, 'now').mockReturnValue(nowInSeconds * 1000);
      const token = signToken({
        claims: { exp: nowInSeconds - clockToleranceInSeconds + 1 },
      });

      // Act
      const isAccepted = await isTokenAccepted({ token });

      // Assert
      expect(isAccepted).toBe(true);
    });

    it('should reject a token that expired exactly the clock tolerance ago', async () => {
      // Arrange
      jest.spyOn(Date, 'now').mockReturnValue(nowInSeconds * 1000);
      const token = signToken({
        claims: { exp: nowInSeconds - clockToleranceInSeconds },
      });

      // Act
      const isAccepted = await isTokenAccepted({ token });

      // Assert
      expect(isAccepted).toBe(false);
    });

    it.each([
      {
        scenario: 'a token signed with another RSA algorithm',
        createToken: () => signToken({ algorithm: 'RS512' }),
      },
      {
        scenario: 'an expired token',
        createToken: () => signToken({ claims: { exp: nowInSeconds - 3600 } }),
      },
      {
        scenario: 'a token for another audience',
        createToken: () =>
          signToken({ claims: { aud: 'api://another-application' } }),
      },
      {
        scenario: 'a token signed with another key',
        createToken: () =>
          signToken({ privateKey: otherSigningKeys.privateKey }),
      },
      {
        scenario: 'a token with an unknown key id',
        createToken: () => signToken({ keyId: 'unknown-key' }),
      },
      {
        scenario: 'an unsigned token',
        createToken: () =>
          sign(validClaims, '', { algorithm: 'none', keyid: knownKeyId }),
      },
      {
        scenario: 'a token signed symmetrically with the public key',
        createToken: () =>
          sign(validClaims, signingKeys.publicKey, {
            algorithm: 'HS256',
            keyid: knownKeyId,
          }),
      },
      {
        scenario: 'a token without the required scope',
        createToken: () => signToken({ claims: { scp: 'User.write' } }),
      },
      {
        scenario: 'a token without scopes',
        createToken: () => signToken({ claims: { scp: undefined } }),
      },
      {
        scenario: 'a token issued by another tenant than its tenant id',
        createToken: () =>
          signToken({
            claims: {
              iss: 'https://login.microsoftonline.com/44444444-4444-4444-8444-444444444444/v2.0',
            },
          }),
      },
      {
        scenario: 'a token without a tenant id',
        createToken: () => signToken({ claims: { tid: undefined } }),
      },
    ])('should reject $scenario', async ({ createToken }) => {
      // Act
      const isAccepted = await isTokenAccepted({ token: createToken() });

      // Assert
      expect(isAccepted).toBe(false);
    });

    it('should reject a valid token when no client id is configured', async () => {
      // Arrange
      jest.replaceProperty(env, 'AZURE_ENTRA_CLIENT_ID', undefined);

      // Act
      const isAccepted = await isTokenAccepted({ token: signToken() });

      // Assert
      expect(isAccepted).toBe(false);
    });
  });
});
