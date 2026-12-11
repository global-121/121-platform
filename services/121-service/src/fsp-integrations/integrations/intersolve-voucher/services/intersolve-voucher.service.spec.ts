import { type Mocked, TestBed } from '@suites/unit';

import { IntersolveVoucherService } from '@121-service/src/fsp-integrations/integrations/intersolve-voucher/services/intersolve-voucher.service';
import { MessageProcessType } from '@121-service/src/notifications/dto/message-job.dto';
import {
  TwilioStatus,
  TwilioStatusCallbackDto,
} from '@121-service/src/notifications/dto/twilio.dto';
import { TransactionStatusEnum } from '@121-service/src/payments/transactions/enums/transaction-status.enum';
import { TransactionEventDescription } from '@121-service/src/payments/transactions/transaction-events/enum/transaction-event-description.enum';
import { TransactionsService } from '@121-service/src/payments/transactions/transactions.service';

const mockTransactionId = 1;
const mockUserId = 2;
const mockProgramFspConfigurationId = 3;

describe('IntersolveVoucherService', () => {
  let service: IntersolveVoucherService;
  let transactionsService: Mocked<TransactionsService>;

  beforeEach(async () => {
    const { unit, unitRef } = await TestBed.solitary(
      IntersolveVoucherService,
    ).compile();

    service = unit;
    transactionsService = unitRef.get(TransactionsService);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  describe('updateTransactionProgressBasedOnInitialMessage', () => {
    it('should atomically save waiting progress unless a callback has resolved the transaction', async () => {
      // Act
      await service.updateTransactionProgressBasedOnInitialMessage({
        transactionId: mockTransactionId,
        newTransactionStatus: TransactionStatusEnum.waiting,
        userId: mockUserId,
        programFspConfigurationId: mockProgramFspConfigurationId,
      });

      // Assert
      expect(
        transactionsService.saveProgressUnlessTransactionSucceededOrFailed,
      ).toHaveBeenCalledWith({
        context: {
          transactionId: mockTransactionId,
          userId: mockUserId,
          programFspConfigurationId: mockProgramFspConfigurationId,
        },
        description:
          TransactionEventDescription.intersolveVoucherInitialMessageSent,
        newTransactionStatus: TransactionStatusEnum.waiting,
        errorMessage: undefined,
      });
    });

    it('should atomically save an error status unless a callback has already resolved the transaction', async () => {
      // Act
      await service.updateTransactionProgressBasedOnInitialMessage({
        transactionId: mockTransactionId,
        newTransactionStatus: TransactionStatusEnum.error,
        errorMessage: 'send failed',
        userId: mockUserId,
        programFspConfigurationId: mockProgramFspConfigurationId,
      });

      // Assert
      expect(
        transactionsService.saveProgressUnlessTransactionSucceededOrFailed,
      ).toHaveBeenCalledWith({
        context: {
          transactionId: mockTransactionId,
          userId: mockUserId,
          programFspConfigurationId: mockProgramFspConfigurationId,
        },
        description:
          TransactionEventDescription.intersolveVoucherInitialMessageSent,
        newTransactionStatus: TransactionStatusEnum.error,
        errorMessage: 'send failed',
      });
    });
  });

  describe('processing a failed message status callback', () => {
    const failedStatusCallback = {
      MessageSid: 'SM123',
      MessageStatus: TwilioStatus.failed,
      ErrorCode: '63016',
      ErrorMessage: 'Failed to send',
    } as TwilioStatusCallbackDto;

    it('should not let a failed initial message turn a succeeded transaction into an error', async () => {
      // Act
      await service.processMessageStatusCallback(
        failedStatusCallback,
        mockTransactionId,
        MessageProcessType.whatsappTemplateVoucher,
      );

      // Assert
      expect(
        transactionsService.saveErrorFromExternalSourceUnlessTransactionSucceeded,
      ).toHaveBeenCalledWith({
        transactionId: mockTransactionId,
        description:
          TransactionEventDescription.intersolveVoucherMessageCallback,
        errorMessage: 'Failed to send (ErrorCode: 63016)',
      });
      expect(
        transactionsService.saveProgressFromExternalSource,
      ).not.toHaveBeenCalled();
    });

    it('should set the transaction to error when the voucher message itself failed', async () => {
      // Act
      await service.processMessageStatusCallback(
        failedStatusCallback,
        mockTransactionId,
        MessageProcessType.whatsappPendingVoucher,
      );

      // Assert
      expect(
        transactionsService.saveProgressFromExternalSource,
      ).toHaveBeenCalledWith({
        transactionId: mockTransactionId,
        description:
          TransactionEventDescription.intersolveVoucherMessageCallback,
        newTransactionStatus: TransactionStatusEnum.error,
        errorMessage: 'Failed to send (ErrorCode: 63016)',
      });
    });
  });
});
