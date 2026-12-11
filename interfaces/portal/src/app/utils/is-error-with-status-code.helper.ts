import { HttpErrorResponse, HttpStatusCode } from '@angular/common/http';

export const isErrorWithStatusCode = ({
  error,
  statusCode,
}: {
  error: unknown;
  statusCode: HttpStatusCode;
}) => {
  const statusCodeNumber = statusCode as number;

  return (
    error instanceof Error &&
    error.cause instanceof HttpErrorResponse &&
    error.cause.status === statusCodeNumber
  );
};
