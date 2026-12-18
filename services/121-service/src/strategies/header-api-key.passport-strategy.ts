import { HttpStatus } from '@nestjs/common';
import { Request } from 'express';
import { Strategy } from 'passport-strategy';

type VerifiedCallback = (error: Error | null, user?: unknown) => void;

type VerifyFunction = (
  request: Request,
  apiKey: string,
  verified: VerifiedCallback,
) => void;

export class HeaderApiKeyPassportStrategy extends Strategy {
  private readonly headerName: string;
  private readonly verify: VerifyFunction;

  public constructor(
    { headerName }: { headerName: string },
    verify: VerifyFunction,
  ) {
    super();
    this.headerName = headerName.toLowerCase();
    this.verify = verify;
  }

  public override authenticate(request: Request): void {
    const apiKey = request.headers[this.headerName];
    if (typeof apiKey !== 'string' || apiKey === '') {
      // Failing (instead of erroring) lets the next strategy of the guard try to authenticate the request
      return this.fail(HttpStatus.UNAUTHORIZED);
    }

    this.verify(request, apiKey, (error, user) => {
      if (error) {
        return this.error(error);
      }
      if (!user) {
        return this.fail(HttpStatus.UNAUTHORIZED);
      }
      this.success(user);
    });
  }
}
