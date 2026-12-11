import { type Mocked, TestBed } from '@suites/unit';

import { IntersolveVoucherService } from '@121-service/src/fsp-integrations/integrations/intersolve-voucher/services/intersolve-voucher.service';
import { TransactionJobsIntersolveVoucherService } from '@121-service/src/fsp-integrations/transaction-jobs/services/transaction-jobs-intersolve-voucher.service';
import { IntersolveVoucherTransactionJobDto } from '@121-service/src/fsp-integrations/transaction-queues/dto/intersolve-voucher-transaction-job.dto';
import { PaTransactionResultDto } from '@121-service/src/payments/dto/payment-transaction-result.dto';
import { TransactionStatusEnum } from '@121-service/src/payments/transactions/enums/transaction-status.enum';
import { TransactionEventDescription } from '@121-service/src/payments/transactions/transaction-events/enum/transaction-event-description.enum';
import { TransactionsService } from '@121-service/src/payments/transactions/transactions.service';
import { ProgramFspConfigurationRepository } from '@121-service/src/program-fsp-configurations/program-fsp-configurations.repository';

const mockedIntersolveVoucherTransactionJob: IntersolveVoucherTransactionJobDto =
  {
    programId: 3,
    transactionId: 3,
    referenceId: 'ref-123',
    transferValue: 25,
    isRetry: false,
    userId: 1,
    bulkSize: 10,
    programFspConfigurationId: 1,
    useWhatsapp: true,
    whatsappPhoneNumber: '27831234567',
  };

describe('TransactionJobsIntersolveVoucherService', () => {
  let service: TransactionJobsIntersolveVoucherService;
  let intersolveVoucherService: Mocked<IntersolveVoucherService>;
  let programFspConfigurationRepository: Mocked<ProgramFspConfigurationRepository>;
  let transactionsService: Mocked<TransactionsService>;

  beforeEach(async () => {
    const { unit, unitRef } = await TestBed.solitary(
      TransactionJobsIntersolveVoucherService,
    ).compile();

    service = unit;
    intersolveVoucherService = unitRef.get<IntersolveVoucherService>(
      IntersolveVoucherService,
    );
    programFspConfigurationRepository =
      unitRef.get<ProgramFspConfigurationRepository>(
        ProgramFspConfigurationRepository,
      );
    transactionsService = unitRef.get<TransactionsService>(TransactionsService);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  describe('processTransactionJob', () => {
    it('should record the voucher creation before queueing the WhatsApp message, without setting the status again', async () => {
      // Arrange
      programFspConfigurationRepository.getUsernamePasswordProperties.mockResolvedValue(
        { username: 'user', password: 'pass' },
      );
      intersolveVoucherService.sendIndividualPayment.mockResolvedValue({
        referenceId: mockedIntersolveVoucherTransactionJob.referenceId,
        status: TransactionStatusEnum.success,
      } as PaTransactionResultDto);

      // Act
      await service.processTransactionJob(
        mockedIntersolveVoucherTransactionJob,
      );

      // Assert
      expect(transactionsService.saveProgress).toHaveBeenCalledWith({
        context: expect.objectContaining({
          transactionId: mockedIntersolveVoucherTransactionJob.transactionId,
        }),
        description:
          TransactionEventDescription.intersolveVoucherCreationRequest,
      });
      expect(
        transactionsService.saveProgress.mock.invocationCallOrder[0],
      ).toBeLessThan(
        intersolveVoucherService.sendVoucherWhatsapp.mock
          .invocationCallOrder[0],
      );
    });

    it('should set the transaction to success without a WhatsApp message for a paper voucher', async () => {
      // Arrange
      programFspConfigurationRepository.getUsernamePasswordProperties.mockResolvedValue(
        { username: 'user', password: 'pass' },
      );
      intersolveVoucherService.sendIndividualPayment.mockResolvedValue({
        referenceId: mockedIntersolveVoucherTransactionJob.referenceId,
        status: TransactionStatusEnum.success,
      } as PaTransactionResultDto);

      // Act
      await service.processTransactionJob({
        ...mockedIntersolveVoucherTransactionJob,
        useWhatsapp: false,
      });

      // Assert
      expect(transactionsService.saveProgress).toHaveBeenCalledWith(
        expect.objectContaining({
          description:
            TransactionEventDescription.intersolveVoucherCreationRequest,
          newTransactionStatus: TransactionStatusEnum.success,
        }),
      );
      expect(
        intersolveVoucherService.sendVoucherWhatsapp,
      ).not.toHaveBeenCalled();
    });

    it('should set the transaction to error without a WhatsApp message when creating the voucher failed', async () => {
      // Arrange
      programFspConfigurationRepository.getUsernamePasswordProperties.mockResolvedValue(
        { username: 'user', password: 'pass' },
      );
      intersolveVoucherService.sendIndividualPayment.mockResolvedValue({
        referenceId: mockedIntersolveVoucherTransactionJob.referenceId,
        status: TransactionStatusEnum.error,
        message: 'Creating intersolve voucher failed',
      } as PaTransactionResultDto);

      // Act
      await service.processTransactionJob(
        mockedIntersolveVoucherTransactionJob,
      );

      // Assert
      expect(transactionsService.saveProgress).toHaveBeenCalledWith(
        expect.objectContaining({
          description:
            TransactionEventDescription.intersolveVoucherCreationRequest,
          newTransactionStatus: TransactionStatusEnum.error,
          errorMessage: 'Creating intersolve voucher failed',
        }),
      );
      expect(
        intersolveVoucherService.sendVoucherWhatsapp,
      ).not.toHaveBeenCalled();
    });
  });
});
