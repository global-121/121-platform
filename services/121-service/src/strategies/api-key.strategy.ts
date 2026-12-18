import {
  HttpException,
  HttpStatus,
  Injectable,
  OnModuleInit,
} from '@nestjs/common';
import { ContextIdFactory, ModuleRef } from '@nestjs/core';
import { PassportStrategy } from '@nestjs/passport';

import { AuthenticatedUserParameters } from '@121-service/src/guards/authenticated-user.decorator';
import { API_KEY_HEADER_NAME } from '@121-service/src/strategies/api-key-header-name.const';
import {
  getProgramAccessOfUser,
  throwIfNotAuthorizedForEndpoint,
} from '@121-service/src/strategies/endpoint-access.helper';
import { HeaderApiKeyPassportStrategy } from '@121-service/src/strategies/header-api-key.passport-strategy';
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
  private userAccessGroupAssignmentsService: UserAccessGroupAssignmentsService;
  private userApiKeysService: UserApiKeysService;

  constructor(private moduleRef: ModuleRef) {
    super({ headerName: API_KEY_HEADER_NAME });
  }

  async onModuleInit(): Promise<void> {
    const contextId = ContextIdFactory.create();
    this.userService = await this.moduleRef.resolve(UserService, contextId, {
      strict: false,
    });
    this.userAccessGroupAssignmentsService = this.moduleRef.get(
      UserAccessGroupAssignmentsService,
      { strict: false },
    );
    this.userApiKeysService = this.moduleRef.get(UserApiKeysService, {
      strict: false,
    });
  }

  async validate(request: any, apiKey: string): Promise<UserRequestData> {
    // Throwing (instead of returning no user) prevents that a request with an invalid API key is authenticated by another strategy
    const user = await this.getMachineUserOrThrow({ apiKey });

    const authParams =
      request.authenticationParameters as AuthenticatedUserParameters;
    const programId: string | undefined = request.params.programId;

    // A machine user is never an admin or organization admin, regardless of what is stored for the user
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
    // Endpoints without required permissions check access themselves, which is only safe for a program the machine user is assigned to
    if (!authParams.permissions && !isAssignedToProgram) {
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
