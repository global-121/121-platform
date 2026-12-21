import { HttpStatus } from '@nestjs/common';

import { AuthenticatedUserParameters } from '@121-service/src/guards/authenticated-user.decorator';
import { throwIfNotAuthorizedForEndpoint } from '@121-service/src/strategies/endpoint-access.helper';
import { PermissionEnum } from '@121-service/src/user/enum/permission.enum';

describe('Authorizing access to an endpoint', () => {
  const userService = { canActivate: jest.fn() };

  const authorize = async ({
    authParams,
    programId = '3',
    isAdmin = false,
    isOrganizationAdmin = false,
  }: {
    authParams: AuthenticatedUserParameters;
    programId?: string;
    isAdmin?: boolean;
    isOrganizationAdmin?: boolean;
  }): Promise<void> =>
    await throwIfNotAuthorizedForEndpoint({
      authParams,
      programId,
      userId: 1,
      isAdmin,
      isOrganizationAdmin,
      userService,
    });

  beforeEach(() => {
    userService.canActivate.mockReset();
  });

  describe('when the endpoint requires permissions', () => {
    const authParams = { permissions: [PermissionEnum.ProgramUPDATE] };

    it('allows a user with the permissions in the program', async () => {
      // Arrange
      userService.canActivate.mockResolvedValue(true);

      // Act & Assert
      await expect(authorize({ authParams })).resolves.toBeUndefined();
      expect(userService.canActivate).toHaveBeenCalledWith(
        authParams.permissions,
        '3',
        1,
      );
    });

    it('forbids a user without the permissions in the program, even an admin', async () => {
      // Arrange
      userService.canActivate.mockResolvedValue(false);

      // Act & Assert
      await expect(
        authorize({ authParams, isAdmin: true, isOrganizationAdmin: true }),
      ).rejects.toMatchObject({ status: HttpStatus.FORBIDDEN });
    });

    it('rejects an endpoint without a program', async () => {
      // Act & Assert
      await expect(
        authorize({ authParams, programId: '' }),
      ).rejects.toMatchObject({ status: HttpStatus.BAD_REQUEST });
      expect(userService.canActivate).not.toHaveBeenCalled();
    });
  });

  describe('when the endpoint requires an admin', () => {
    const authParams = { isAdmin: true };

    it('allows an admin', async () => {
      // Act & Assert
      await expect(
        authorize({ authParams, isAdmin: true }),
      ).resolves.toBeUndefined();
    });

    it('forbids a user that is only an organization admin', async () => {
      // Act & Assert
      await expect(
        authorize({ authParams, isOrganizationAdmin: true }),
      ).rejects.toMatchObject({ status: HttpStatus.FORBIDDEN });
    });
  });

  describe('when the endpoint requires an organization admin', () => {
    const authParams = { isOrganizationAdmin: true };

    it('allows an organization admin', async () => {
      // Act & Assert
      await expect(
        authorize({ authParams, isOrganizationAdmin: true }),
      ).resolves.toBeUndefined();
    });

    it('forbids a user that is only an admin', async () => {
      // Act & Assert
      await expect(
        authorize({ authParams, isAdmin: true }),
      ).rejects.toMatchObject({ status: HttpStatus.FORBIDDEN });
    });
  });

  it('allows any authenticated user when the endpoint has no requirements', async () => {
    // Act & Assert
    await expect(authorize({ authParams: {} })).resolves.toBeUndefined();
    expect(userService.canActivate).not.toHaveBeenCalled();
  });
});
