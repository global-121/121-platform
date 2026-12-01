import { HttpStatus, Injectable } from '@nestjs/common';
import https from 'node:https';

import { EXTERNAL_API, IS_DEVELOPMENT, IS_TEST } from '@121-service/src/config';
import { env } from '@121-service/src/env';
import { OnafriqApiCallServiceRequestBody } from '@121-service/src/fsp-integrations/integrations/onafriq/dtos/onafriq-api/onafriq-api-call-service-request-body.dto';
import { OnafriqApiCallServiceResponseBody } from '@121-service/src/fsp-integrations/integrations/onafriq/dtos/onafriq-api/onafriq-api-call-service-response-body.dto';
import { OnafriqApiWebhookSubscribeResponseBody } from '@121-service/src/fsp-integrations/integrations/onafriq/dtos/onafriq-api/onafriq-api-webhook-subscribe-response-body.dto';
import { OnafriqApiResponseStatusType } from '@121-service/src/fsp-integrations/integrations/onafriq/enum/onafriq-api-response-status-type.enum';
import { OnafriqError } from '@121-service/src/fsp-integrations/integrations/onafriq/errors/onafriq.error';
import { CallServiceResult } from '@121-service/src/fsp-integrations/integrations/onafriq/interfaces/call-service-result.interface.';
import { OnafriqRequestIdentity } from '@121-service/src/fsp-integrations/integrations/onafriq/interfaces/onafriq-request-identity.interface';
import { OnafriqApiHelperService } from '@121-service/src/fsp-integrations/integrations/onafriq/services/onafriq.api.helper.service';
import { FspMode } from '@121-service/src/fsp-integrations/shared/enum/fsp-mode.enum';
import { CustomHttpService } from '@121-service/src/shared/services/custom-http.service';

const onafriqApiUrl =
  env.ONAFRIQ_MODE === FspMode.mock
    ? `${env.MOCK_SERVICE_URL}/api/fsp/onafriq`
    : `${env.ONAFRIQ_API_URL}/hub/async`;

@Injectable()
export class OnafriqApiService {
  private readonly httpsAgent: https.Agent;

  public constructor(
    private readonly httpService: CustomHttpService,
    private readonly onafriqApiHelperService: OnafriqApiHelperService,
  ) {
    // NOTE: Adding this was needed to get past an UNABLE_TO_GET_ISSUER_CERT_LOCALLY error on sandbox API. Create a custom HTTPS agent that ignores certificate errors
    // For now, do not use this on production, but first test there without this work-around. If needed, we can add it to production as well.
    // The IS_TEST assumes that on test we are using the sandbox API, which is not production.
    if (IS_DEVELOPMENT || IS_TEST) {
      this.httpsAgent = new https.Agent({
        rejectUnauthorized: false,
      });
    }
  }

  public async subscribeWebhook(
    corporateCode: string,
    password: string,
  ): Promise<OnafriqApiWebhookSubscribeResponseBody | undefined> {
    if (env.ONAFRIQ_MODE === FspMode.mock) {
      return; // No need to subscribe to webhook in mock mode
    }

    const webhookSubscribeUrl = `${onafriqApiUrl}/api/webhook/subscribe`;
    const payload = {
      corporateCode,
      callbackUrl: `${EXTERNAL_API.rootApi}/fsps/onafriq/callback`,
    };
    const headers = new Headers();
    headers.append('password', password);

    let { status, statusText, data } =
      await this.httpService.post<OnafriqApiWebhookSubscribeResponseBody>(
        webhookSubscribeUrl,
        payload,
        headers,
        this.httpsAgent,
      );
    if (status !== HttpStatus.OK || data?.message !== 'Success') {
      return { status, statusText, data };
    }

    // NOTE: it is unclear if /subscribe or /update is needed, so the safest approach is to use both (unless the first failed already). In terms of payload and response they are identical.
    const webhookUpdateUrl = `${onafriqApiUrl}/api/webhook/update`;
    ({ status, statusText, data } =
      await this.httpService.post<OnafriqApiWebhookSubscribeResponseBody>(
        webhookUpdateUrl,
        payload,
        headers,
        this.httpsAgent,
      ));

    return { status, statusText, data };
  }

  // NOTE: this method-name aligns exactly with the name of the endpoint in the Onafriq API
  public async callService({
    transferValue,
    phoneNumberPayment,
    firstName,
    lastName,
    thirdPartyTransId,
    requestIdentity,
  }: {
    transferValue: number;
    phoneNumberPayment: string;
    firstName: string;
    lastName: string;
    thirdPartyTransId: string;
    requestIdentity: OnafriqRequestIdentity;
  }): Promise<CallServiceResult> {
    const payload = this.onafriqApiHelperService.createCallServicePayload({
      transferValue,
      phoneNumberPayment,
      firstName,
      lastName,
      thirdPartyTransId,
      requestIdentity,
    });
    const callServiceResponse =
      await this.makeCallServiceCallAndValidateResponse(payload);

    return this.onafriqApiHelperService.processCallServiceResponse(
      callServiceResponse,
    );
  }

  private async makeCallServiceCallAndValidateResponse(
    payload: OnafriqApiCallServiceRequestBody,
  ): Promise<OnafriqApiCallServiceResponseBody> {
    let response: unknown;
    try {
      const callServiceUrl = `${onafriqApiUrl}/callService`;
      response = await this.httpService.post<unknown>(
        callServiceUrl,
        payload,
        undefined, // headers,
        this.httpsAgent,
      );
    } catch (error) {
      console.error('Failed to make Onafriq callService API call', error);
      throw new OnafriqError(
        `Error: ${error.message}`,
        OnafriqApiResponseStatusType.genericError,
      );
    }

    if (
      !this.onafriqApiHelperService.isOnafriqApiCallServiceResponseBody(
        response,
      )
    ) {
      const errorMessage = `Error: Invalid Onafriq API response structure. ${this.onafriqApiHelperService.serializeErrorResponseData(response)}`;
      throw new OnafriqError(
        errorMessage,
        OnafriqApiResponseStatusType.genericError,
      );
    }

    return response;
  }
}
