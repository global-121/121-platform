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
  ): Promise<UserRequestData> {
    const user = await this.getMachineUserOrThrow({ apiKey });

    const programId = request.params.programId;

    await throwIfNotAuthorizedForEndpoint({
      authParams: request.authenticationParameters,
      programId,
      userId: user.id,
      isAdmin: user.admin,
      isOrganizationAdmin: user.isOrganizationAdmin,
      userService: this.userService,
    });

    return {
      id: user.id,
      username: user.username,
      admin: user.admin,
      isOrganizationAdmin: user.isOrganizationAdmin,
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
