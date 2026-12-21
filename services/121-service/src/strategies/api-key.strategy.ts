import {
  HttpException,
  HttpStatus,
  Injectable,
  OnModuleInit,
} from '@nestjs/common';
import { ContextIdFactory, ModuleRef } from '@nestjs/core';
import { PassportStrategy } from '@nestjs/passport';

import { API_KEY_HEADER_NAME } from '@121-service/src/strategies/api-key-header-name.const';
import {
  getProgramAccessOfUser,
  throwIfNotAuthorizedForEndpoint,
} from '@121-service/src/strategies/endpoint-access.helper';
import { HeaderApiKeyPassportStrategy } from '@121-service/src/strategies/header-api-key.passport-strategy';
import { AuthenticatingUserRequest } from '@121-service/src/strategies/interfaces/authenticating-user-request.interface';
import { UserType } from '@121-service/src/user/enum/user-type-enum';
import { UserRequestData } from '@121-service/src/user/user.interface';
import { UserAccess, UserService } from '@121-service/src/user/user.service';
import { UserAccessGroupAssignmentsService } from '@121-service/src/user/user-access-group-assignments/user-access-group-assignments.service';
import { UserApiKeysService } from '@121-service/src/user/user-api-keys/user-api-keys.service';

@Injectable()
export class ApiKeyStrategy
  extends PassportStrategy(HeaderApiKeyPassportStrategy, 'api-key')
  implements OnModuleInit
{
  private userService: UserService;

  constructor(
    private readonly moduleRef: ModuleRef,
    private readonly userAccessGroupAssignmentsService: UserAccessGroupAssignmentsService,
    private readonly userApiKeysService: UserApiKeysService,
  ) {
    super({ headerName: API_KEY_HEADER_NAME });
  }

  async onModuleInit(): Promise<void> {
    const contextId = ContextIdFactory.create();
    this.userService = await this.moduleRef.resolve(UserService, contextId, {
      strict: false,
    });
  }

  async validate(
    request: AuthenticatingUserRequest,
    apiKey: string,
  ): Promise<UserRequestData | null> {
    const authParams = request.authenticationParameters;
    const programId = request.params.programId;

    // An API key is only accepted for a program, and a machine user is never an admin or organization admin.
    // On other endpoints this strategy does not apply, so another strategy can authenticate the request, e.g. with a cookie.
    if (
      !programId ||
      authParams.isAdmin ||
      authParams.isOrganizationAdmin
    ) {
      return null;
    }

    // Throwing (instead of returning no user) prevents that a request with an invalid API key is authenticated by another strategy
    const user = await this.getMachineUserOrThrow({ apiKey });

    await throwIfNotAuthorizedForEndpoint({
      authParams,
      programId,
      userId: user.id,
      isAdmin: false,
      isOrganizationAdmin: false,
      userService: this.userService,
    });

    const isAssignedToProgram = user.programAssignments.some(
      (programAssignment) => programAssignment.programId === Number(programId),
    );
    if (!isAssignedToProgram) {
      throw new HttpException('Forbidden', HttpStatus.FORBIDDEN);
    }

    return {
      id: user.id,
      username: user.username,
      admin: false,
      isOrganizationAdmin: false,
      ...getProgramAccessOfUser({
        user,
        programId,
        userService: this.userService,
        userAccessGroupAssignmentsService:
          this.userAccessGroupAssignmentsService,
      }),
    };
  }

  private async getMachineUserOrThrow({
    apiKey,
  }: {
    apiKey: string;
  }): Promise<UserAccess> {
    const userIdResult = await this.userApiKeysService.getUserIdByApiKey({
      apiKey,
    });
    const user = userIdResult
      ? await this.userService.getUserAccessById({
          userId: userIdResult.userId,
        })
      : null;

    if (!user || user.userType !== UserType.machine) {
      throw new HttpException('Unauthorized', HttpStatus.UNAUTHORIZED);
    }

    return user;
  }
}
