import { Injectable } from '@nestjs/common';

import { IntersolveVoucherService } from '@121-service/src/fsp-integrations/integrations/intersolve-voucher/services/intersolve-voucher.service';
import { TransactionJobService } from '@121-service/src/fsp-integrations/transaction-jobs/interfaces/transaction-job-service.interface';
import { TransactionJobsHelperService } from '@121-service/src/fsp-integrations/transaction-jobs/services/transaction-jobs-helper.service';
import { IntersolveVoucherTransactionJobDto } from '@121-service/src/fsp-integrations/transaction-queues/dto/intersolve-voucher-transaction-job.dto';
import { TransactionStatusEnum } from '@121-service/src/payments/transactions/enums/transaction-status.enum';
import { TransactionEventDescription } from '@121-service/src/payments/transactions/transaction-events/enum/transaction-event-description.enum';
import { TransactionEventCreationContext } from '@121-service/src/payments/transactions/transaction-events/interfaces/transaction-event-creation-context.interfac';
import { TransactionsService } from '@121-service/src/payments/transactions/transactions.service';
import { ProgramFspConfigurationRepository } from '@121-service/src/program-fsp-configurations/program-fsp-configurations.repository';

@Injectable()
export class TransactionJobsIntersolveVoucherService
  implements TransactionJobService<IntersolveVoucherTransactionJobDto>
{
  constructor(
    private readonly intersolveVoucherService: IntersolveVoucherService,
    private readonly programFspConfigurationRepository: ProgramFspConfigurationRepository,
    private readonly transactionJobsHelperService: TransactionJobsHelperService,
    private readonly transactionsService: TransactionsService,
  ) {}

  public async processTransactionJob(
    transactionJob: IntersolveVoucherTransactionJobDto,
  ): Promise<void> {
    // Log transaction-job start: create 'initiated'/'retry' transaction event, set transaction to 'waiting' and update registration (if 'initiated')
    const transactionEventContext: TransactionEventCreationContext = {
      transactionId: transactionJob.transactionId,
      userId: transactionJob.userId,
      programFspConfigurationId: transactionJob.programFspConfigurationId,
    };
    await this.transactionJobsHelperService.logTransactionJobStart({
      context: transactionEventContext,
      isRetry: transactionJob.isRetry,
    });

    const credentials =
      await this.programFspConfigurationRepository.getUsernamePasswordProperties(
        { programFspConfigurationId: transactionJob.programFspConfigurationId },
      );

    // TODO: switch to putting this in a try/catch block, and update to error or waiting based on result, like in other FSPs
    const voucherCreationResult =
      await this.intersolveVoucherService.sendIndividualPayment({
        referenceId: transactionJob.referenceId,
        whatsappPhoneNumber: transactionJob.whatsappPhoneNumber,
        userId: transactionJob.userId,
        calculatedTransferValue: transactionJob.transferValue,
        transactionId: transactionJob.transactionId,
        credentials,
      });
    if (!voucherCreationResult) {
      return;
    }

    const isWaitingForWhatsappReply =
      transactionJob.useWhatsapp &&
      voucherCreationResult.status === TransactionStatusEnum.success;
    if (!isWaitingForWhatsappReply) {
      await this.transactionsService.saveProgress({
        context: transactionEventContext,
        description:
          TransactionEventDescription.intersolveVoucherCreationRequest,
        newTransactionStatus: voucherCreationResult.status,
        errorMessage: voucherCreationResult.message ?? undefined,
      });
      return;
    }

    if (!transactionJob.whatsappPhoneNumber) {
      // This should never happen because the API layer should prevent this
      throw Error('WhatsApp phone number is required when useWhatsapp is true');
    }

    // The transaction was already set to 'waiting' at job start. Setting it again here could overwrite
    // a 'success' that an incoming WhatsApp reply set in the meantime.
    await this.transactionsService.saveProgress({
      context: transactionEventContext,
      description: TransactionEventDescription.intersolveVoucherCreationRequest,
    });

    // Queued only after the creation event is saved, so that event can never become the latest event
    // after a failed message and hide its error message.
    await this.intersolveVoucherService.sendVoucherWhatsapp({
      referenceId: transactionJob.referenceId,
      transactionId: transactionJob.transactionId,
      bulkSize: transactionJob.bulkSize,
      userId: transactionJob.userId,
      programFspConfigurationId: transactionJob.programFspConfigurationId,
      whatsappPhoneNumber: transactionJob.whatsappPhoneNumber,
    });
  }
}
