import {
  HttpException,
  HttpStatus,
  Injectable,
  OnModuleInit,
} from '@nestjs/common';
import { ContextIdFactory, ModuleRef } from '@nestjs/core';
import { PassportStrategy } from '@nestjs/passport';

import { AzureLogService } from '@121-service/src/shared/services/azure-log.service';
import { API_KEY_HEADER_NAME } from '@121-service/src/strategies/api-key-header-name.const';
import {
  getProgramAccessOfUser,
  throwIfNotAuthorizedForEndpoint,
} from '@121-service/src/strategies/endpoint-access.helper';
import { HeaderApiKeyPassportStrategy } from '@121-service/src/strategies/header-api-key.passport-strategy';
import { AuthenticatingUserRequest } from '@121-service/src/strategies/interfaces/authenticating-user-request.interface';
import { MachineUserAuditEventName } from '@121-service/src/user/enum/machine-user-audit-event-name.enum';
import { UserType } from '@121-service/src/user/enum/user-type-enum';
import { UserRequestData } from '@121-service/src/user/user.interface';
import { UserService } from '@121-service/src/user/user.service';
import { UserAccessGroupAssignmentsService } from '@121-service/src/user/user-access-group-assignments/user-access-group-assignments.service';

@Injectable()
export class ApiKeyStrategy
  extends PassportStrategy(HeaderApiKeyPassportStrategy, 'api-key')
  implements OnModuleInit
{
  private userService: UserService;

  constructor(
    private readonly moduleRef: ModuleRef,
    private readonly userAccessGroupAssignmentsService: UserAccessGroupAssignmentsService,
    private readonly azureLogService: AzureLogService,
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
    const user = await this.userService.getUserAccessByApiKey({ apiKey });
    if (!user || user.userType !== UserType.machine) {
      throw new HttpException('Unauthorized', HttpStatus.UNAUTHORIZED);
    }

    const programId = request.params.programId;

    try {
      await throwIfNotAuthorizedForEndpoint({
        authParams: request.authenticationParameters,
        programId,
        userId: user.id,
        isAdmin: user.admin,
        isOrganizationAdmin: user.isOrganizationAdmin,
        userService: this.userService,
      });
    } catch (error) {
      if (this.isForbiddenError({ error })) {
        this.trackAccessDenied({ request, userId: user.id });
      }
      throw error;
    }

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

  private isForbiddenError({ error }: { error: unknown }): boolean {
    return (
      error instanceof HttpException &&
      error.getStatus() === HttpStatus.FORBIDDEN
    );
  }

  private trackAccessDenied({
    request: { method, route, params },
    userId,
  }: {
    request: AuthenticatingUserRequest;
    userId: number;
  }): void {
    this.azureLogService.trackEvent({
      name: MachineUserAuditEventName.accessDenied,
      properties: {
        userId: String(userId),
        endpoint: `${method} ${route.path}`,
        ...(params.programId ? { programId: params.programId } : {}),
      },
    });
  }
}
