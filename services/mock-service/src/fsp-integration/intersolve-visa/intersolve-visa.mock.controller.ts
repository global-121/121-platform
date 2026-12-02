import {
  Body,
  Controller,
  Get,
  Param,
  Post,
  Put,
  UseInterceptors,
} from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';

import { IntersolveVisaMockService } from '@mock-service/src/fsp-integration/intersolve-visa/intersolve-visa.mock.service';
import { IntersolveVisaMockResponseDto } from '@mock-service/src/fsp-integration/intersolve-visa/intersolve-visa-mock-response.dto';
import { IntersolveVisaTransformInterceptor } from '@mock-service/src/fsp-integration/intersolve-visa/intersolve-visa-transform-intercepter';

@ApiTags('fsp/intersolve-visa')
@UseInterceptors(IntersolveVisaTransformInterceptor)
@Controller('fsp/intersolve-visa')
export class IntersolveVisaMockController {
  public constructor(
    private readonly intersolveVisaMockService: IntersolveVisaMockService,
  ) {}

  @ApiOperation({ summary: 'Create customer' })
  @Post('customer-payments/v1/customers/create-individual')
  public createCustomer(@Body() dto: Record<string, any>): Record<string, any> {
    const result = this.intersolveVisaMockService.createCustomerMock(dto);

    return result;
  }

  @ApiOperation({ summary: 'Create wallet' })
  @Post('pointofsale-payments/v1/brand-types/:brandType/issue-token') // Did not add includeBalances here as query param as we always use it with true
  public createWallet(
    @Body() payload: Record<string, any>,
    @Param('brandType') _brandType: string,
  ): IntersolveVisaMockResponseDto {
    return this.intersolveVisaMockService.createWalletMock(payload.reference);
  }

  @ApiOperation({ summary: 'Get wallet' })
  @Get('pointofsale-payments/v1/tokens/:tokenCode') // Did not add includeBalances here as query param as we always use it with true
  public getWallet(
    @Param('tokenCode') tokenCode: string,
  ): IntersolveVisaMockResponseDto {
    return this.intersolveVisaMockService.getWalletMock(tokenCode);
  }

  @ApiOperation({ summary: 'Get card' })
  @Get('payment-instrument-payment/v1/tokens/:tokenCode/physical-card-status')
  public getCard(
    @Param('tokenCode') tokenCode: string,
  ): IntersolveVisaMockResponseDto {
    return this.intersolveVisaMockService.getCardMock(tokenCode);
  }

  @ApiOperation({ summary: 'Get transactions' })
  @Get('wallet-payments/v1/tokens/:tokenCode/transactions')
  public getTransactions(
    @Param('tokenCode') tokenCode: string,
  ): IntersolveVisaMockResponseDto {
    return this.intersolveVisaMockService.getTransactionsMock(tokenCode);
  }

  @ApiOperation({ summary: 'Link customer to wallet' })
  @Post('wallet-payments/v1/tokens/:tokenCode/register-holder')
  public linkCustomerToWallet(
    @Body() _payload: Record<string, unknown>,
    @Param('tokenCode') tokenCode: string,
  ): IntersolveVisaMockResponseDto {
    return this.intersolveVisaMockService.linkCustomerToWalletMock(tokenCode);
  }

  @ApiOperation({ summary: 'Create debit card' })
  @Post('payment-instrument-payment/v1/tokens/:tokenCode/create-physical-card')
  public createDebitCard(
    @Body() payload: Record<string, any>,
    @Param('tokenCode') _tokenCode: string,
  ): IntersolveVisaMockResponseDto {
    return this.intersolveVisaMockService.createDebitCardMock(
      payload.lastName,
      payload.mobileNumber,
    );
  }

  @ApiOperation({ summary: 'Load balance' }) // This will be depricated after the new visa flow is implemented, it has been added for the current flow to make that one work and mergable
  @Post('pointofsale-payments/v1/tokens/:tokenCode/load')
  public loadBalanceCard(
    @Body() _payload: Record<string, unknown>,
    @Param('tokenCode') tokenCode: string,
  ): IntersolveVisaMockResponseDto {
    return this.intersolveVisaMockService.loadBalanceCardMock(tokenCode);
  }

  @ApiOperation({ summary: 'Unload balance' }) // This will be depricated after the new visa flow is implemented, it has been added for the current flow to make that one work and mergable
  @Post('pointofsale-payments/v1/tokens/:tokenCode/unload')
  public unloadBalanceCard(
    @Body() _payload: Record<string, unknown>,
    @Param('tokenCode') _tokenCode: string,
  ): IntersolveVisaMockResponseDto {
    return this.intersolveVisaMockService.unloadBalanceCardMock();
  }

  @ApiOperation({ summary: 'Block wallet' })
  @Post('pointofsale-payments/v1/tokens/:tokenCode/block')
  public blockWallet(
    @Body() _payload: Record<string, unknown>,
    @Param('tokenCode') _tokenCode: string,
  ): IntersolveVisaMockResponseDto {
    return this.intersolveVisaMockService.toggleBlockWalletMock();
  }

  @ApiOperation({ summary: 'Unblock wallet' })
  @Post('pointofsale-payments/v1/tokens/:tokenCode/unblock')
  public unblockWallet(
    @Body() _payload: Record<string, unknown>,
    @Param('tokenCode') _tokenCode: string,
  ): IntersolveVisaMockResponseDto {
    return this.intersolveVisaMockService.toggleBlockWalletMock();
  }

  @ApiOperation({ summary: 'Update customer phonenumber' })
  @Put('customer-payments/v1/customers/:holderId/contact-info/phone-numbers')
  public updateCustomerPhoneNumber(
    @Body() payload: Record<string, string>,
    @Param('holderId') _holderId: string,
  ): { status: number } {
    return this.intersolveVisaMockService.updateCustomerPhoneNumber(payload);
  }

  @ApiOperation({ summary: 'Update customer address' })
  @Put('customer-payments/v1/customers/:holderId/contact-info/addresses')
  public updateCustomerAddress(
    @Body() payload: Record<string, string>,
    @Param('holderId') _holderId: string,
  ): { status: number } {
    return this.intersolveVisaMockService.updateCustomerAddress(payload);
  }

  @ApiOperation({ summary: 'Update physical card contact information' })
  @Post(
    'payment-instrument-payment/v1/tokens/:tokenCode/change-contact-information',
  )
  public changeCardContactInformation(
    @Body() payload: Record<string, string>,
    @Param('tokenCode') _tokenCode: string,
  ): { status: number } {
    return this.intersolveVisaMockService.changeCardContactInformation(payload);
  }

  // get customer individual
  @ApiOperation({ summary: 'Get customer individual' })
  @Get('customer-payments/v1/customers/:holderId/individual')
  public getCustomerIndividual(
    @Param('holderId') _holderId: string,
  ): IntersolveVisaMockResponseDto {
    return this.intersolveVisaMockService.getCustomerIndividual(_holderId);
  }

  @ApiOperation({ summary: 'Update customer individual' })
  @Put('customer-payments/v1/customers/:holderId/individual')
  public updateCustomerName(
    @Body() payload: Record<string, string>,
    @Param('holderId') _holderId: string,
  ): { status: number } {
    return this.intersolveVisaMockService.updateCustomerIndividual(payload);
  }

  @ApiOperation({ summary: 'Link token' })
  @Post('wallet-payments/v1/tokens/:childTokenCode/link-token')
  public linkToken(
    @Body() payload: Record<string, string>,
    @Param('childTokenCode') _childTokenCode: string,
  ): IntersolveVisaMockResponseDto {
    return this.intersolveVisaMockService.linkToken(payload.tokenCode);
  }

  @ApiOperation({ summary: 'Transfer' })
  @Post('wallet-payments/v1/tokens/:fromToken/transfer')
  public transfer(
    @Body() payload: Record<string, any>,
    @Param('fromToken') _fromToken: string,
  ): IntersolveVisaMockResponseDto {
    const toToken = payload.creditor.tokenCode;

    return this.intersolveVisaMockService.transfer(
      toToken,
      payload.quantity.value,
    );
  }

  @ApiOperation({ summary: 'Change card status' })
  @Post('payment-instrument-payment/v1/tokens/:tokenCode/change-status')
  public changeCardStatus(
    @Param('tokenCode') tokenCode: string,
    @Body() _payload: Record<string, string>,
  ): IntersolveVisaMockResponseDto {
    return this.intersolveVisaMockService.changeCardStatusMock({ tokenCode });
  }

  @ApiOperation({ summary: 'Substitute token' })
  @Post('wallet-payments/v1/tokens/:oldTokenCode/substitute-token')
  public substituteToken(
    @Body() _substituteTokenRequestDto: Record<string, unknown>,
    @Param('oldTokenCode') oldTokenCode: string,
  ): IntersolveVisaMockResponseDto {
    return this.intersolveVisaMockService.substituteToken(oldTokenCode);
  }
}
