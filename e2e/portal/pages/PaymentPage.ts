import { expect } from '@playwright/test';
import { Locator, Page } from 'playwright';

import TableComponent from '@121-e2e/portal/components/TableComponent';
import BasePage from '@121-e2e/portal/pages/BasePage';

class PaymentPage extends BasePage {
  readonly page: Page;
  readonly table: TableComponent;
  readonly importReconciliationDataButton: Locator;
  readonly chooseFileButton: Locator;
  readonly importFileButton: Locator;
  readonly formDialogSubmitButton: Locator;
  readonly viewPaymentTitle: Locator;
  readonly paymentAmount: Locator;
  readonly retryFailedTransactionsButton: Locator;
  readonly firstDialogRetryTransactionButton: Locator;
  readonly secondDialogProceedButton: Locator;
  readonly exportButton: Locator;
  readonly paymentLogTab: Locator;
  readonly paymentLogTable: Locator;
  readonly startPaymentButton: Locator;
  readonly approvePaymentButton: Locator;
  readonly approvalFlowRow: Locator;
  readonly renamePaymentInput: Locator;
  readonly renamePaymentButton: Locator;
  readonly threeDotsMenuButton: Locator;
  readonly succesfullyTransferredAmountChip: Locator;
  readonly duplicatesErrorDialogMessage: Locator;

  constructor(page: Page) {
    super(page);
    this.page = page;
    this.table = new TableComponent(page, 'payment-transaction-list-table');
    this.importReconciliationDataButton = this.page.getByRole('button', {
      name: 'Import reconciliation data',
    });
    this.succesfullyTransferredAmountChip = this.page
      .locator('app-metric-tile')
      .filter({ hasText: 'Total amount' })
      .getByTestId('metric-tile-chip');

    this.chooseFileButton = this.page.getByRole('button', {
      name: 'Choose file',
    });
    this.importFileButton = this.page.getByRole('button', {
      name: 'Import file',
    });
    this.formDialogSubmitButton = this.page.getByTestId(
      'form-dialog-submit-button',
    );
    this.viewPaymentTitle = this.page.getByRole('heading', {
      level: 1,
    });
    this.paymentAmount = this.page.getByTestId('metric-tile-component');
    this.retryFailedTransactionsButton = this.page.getByRole('button', {
      name: 'Retry failed transaction(s)',
    });
    this.firstDialogRetryTransactionButton = this.page.getByRole('button', {
      name: 'Retry transactions',
    });
    // TODO: What is this button? Needs a better name or data-testid.
    this.secondDialogProceedButton = this.page.getByRole('button', {
      name: 'Proceed',
    });
    this.exportButton = this.page.getByRole('button', {
      name: 'Export',
    });
    this.paymentLogTab = this.page.getByRole('tab', { name: 'Payment log' });
    this.paymentLogTable = this.page.getByTestId('payment-log-table');
    this.startPaymentButton = this.page.getByRole('button', {
      name: 'Start payment',
    });
    this.approvePaymentButton = this.page.getByRole('button', {
      name: 'Approve payment',
    });
    this.approvalFlowRow = this.page.getByTestId('approval-flow-row');
    this.renamePaymentInput = this.page.getByTestId(
      'page-layout-payment-rename-input',
    );
    this.renamePaymentButton = this.page.getByRole('button', {
      name: 'Rename',
    });
    this.threeDotsMenuButton = this.page.getByTestId('ellipsis-menu-button');
    this.duplicatesErrorDialogMessage = this.page.getByTestId(
      'duplicates-error-dialog-message',
    );
  }

  async approvePayment() {
    await this.approvePaymentButton.click();
    await this.formDialogSubmitButton.click();
  }

  async startPayment() {
    await this.startPaymentButton.click();
    await this.formDialogSubmitButton.click();
  }

  async deletePayment() {
    await this.openActionsMenu();
    await this.page.getByRole('menuitem', { name: 'Delete payment' }).click();
    await this.formDialogSubmitButton.click();
  }

  async isDeletePaymentButtonVisible({ isVisible }: { isVisible: boolean }) {
    await expect(async () => {
      await this.openActionsMenu();

      const deleteButton = this.page.getByRole('menuitem', {
        name: 'Delete payment',
      });

      if (isVisible) {
        await expect(deleteButton).toBeVisible();
      } else {
        await expect(deleteButton).toBeHidden();
      }
    }).toPass({ timeout: 15_000 });
  }

  async renamePayment(newName: string) {
    await this.openActionsMenu();
    await this.page.getByRole('menuitem', { name: 'Rename payment' }).click();
    await this.renamePaymentInput.fill(newName);
    await this.renamePaymentButton.click();
  }

  async openActionsMenu() {
    // Scoped to avoid matching the page's other menu (export), which is also a `p-menu`.
    const actionsMenu = this.page.getByRole('menu').filter({
      has: this.page.getByRole('menuitem', { name: 'Rename payment' }),
    });

    await expect(async () => {
      await expect(this.threeDotsMenuButton).toBeVisible();
      if (await actionsMenu.isVisible()) {
        return;
      }

      await this.threeDotsMenuButton.click();
      await expect(actionsMenu).toBeVisible();
    }).toPass({ timeout: 15_000 });
  }

  async validatePaymentName(expectedName: string) {
    const paymentName = this.page.locator('h1');
    await expect(paymentName).toContainText(expectedName);
  }

  async isEllipsisMenuVisible(): Promise<boolean> {
    return this.page.getByTestId('ellipsis-menu-button').isVisible();
  }

  async validateButtonVisibility({
    isVisible,
    button,
  }: {
    isVisible: boolean;
    button: 'approve' | 'start';
  }) {
    if (isVisible) {
      if (button === 'start') {
        await expect(this.startPaymentButton).toBeVisible();
      } else {
        await expect(this.approvePaymentButton).toBeVisible();
      }
    } else {
      if (button === 'start') {
        await expect(this.startPaymentButton).toBeHidden();
      } else {
        await expect(this.approvePaymentButton).toBeHidden();
      }
    }
  }

  async waitForPaymentToComplete({
    expectedAmount,
  }: { expectedAmount?: number } = {}) {
    await this.page.waitForTimeout(500); // TODO for now needed to bridge in-progress gap between actions & queue.

    const approvedChip = this.page
      .locator('app-colored-chip')
      .getByLabel('Approved')
      .first();

    const inProgressChip = this.page
      .locator('app-colored-chip')
      .getByLabel('In progress');

    await inProgressChip.waitFor({ state: 'hidden' });
    await approvedChip.waitFor({ state: 'visible' });

    /*
      The method utilized above isn't that robust.
      Because there is an inbetween state where the "Approved"-chip is visible,
      but the payment is still 'processing'. Since we can't use the <canvas />
      element to check the graph status, we need to check the amount that is
      displayed in the payment card on the payment page. When this chip shows the
      correct amount we can safely navigate away and assert the payment card in
      the overview.
    */

    if (expectedAmount !== undefined) {
      await expect
        .poll(async () => {
          const chipText =
            await this.succesfullyTransferredAmountChip.textContent();

          return chipText?.replace(/,/g, '');
        })
        .toContain(expectedAmount.toString());
    }
  }

  async validatePaymentStatusHeaderChip({ badgeName }: { badgeName: string }) {
    const chip = this.page
      .getByTestId('payment-status-header-chip')
      .getByLabel(badgeName);
    await expect(chip).toBeVisible();
  }

  async validateRegistrationTransactionStatusLabel({
    badgeName,
    count,
  }: {
    badgeName: string;
    count: number;
  }) {
    const paymentTransactionListTable = this.page.getByTestId(
      'payment-transaction-list-table',
    );
    const badge = paymentTransactionListTable
      .locator('app-colored-chip')
      .getByLabel(badgeName);

    await expect(badge).toHaveCount(count);

    for (const badgeElement of await badge.all()) {
      await expect(badgeElement).toBeVisible();
    }
  }

  async validatePaymentDetailsPageTitle(title = 'Payment') {
    await expect(this.viewPaymentTitle).toBeVisible();
    await expect(this.viewPaymentTitle).toContainText(title);
  }

  async selectPaymentExportOption({ option }: { option: string }) {
    await this.exportButton.click();
    await this.page.getByRole('menuitem', { name: option }).click();
  }

  async validateGraphStatus({
    approved,
    processing,
    successful,
    failed,
  }: {
    approved: number;
    processing: number;
    successful: number;
    failed: number;
  }) {
    await expect(this.page.locator('canvas')).toHaveAttribute(
      'aria-label',
      expect.stringContaining(
        `Approved: ${approved}, Processing: ${processing}, Successful: ${successful}, Failed: ${failed}`,
      ),
    );
  }

  async validateTransferValues({ amount }: { amount: number }) {
    // The displayed amount can briefly still reflect the previous (stale) value
    // right after the loader is hidden, before the graph finishes updating.
    // Retry until it reflects the fresh value instead of relying on a fixed wait.
    await expect(async () => {
      const paymentAmount = this.paymentAmount.getByText('€');
      const paymentAmountText = await paymentAmount.textContent();
      const normalizedPaymentAmountText = paymentAmountText?.replace(/,/g, '');

      expect(normalizedPaymentAmountText).toContain(amount.toString());
    }).toPass({ timeout: 5_000 });
  }

  async validateRetryFailedTransactionsButtonToBeVisible() {
    await expect(this.retryFailedTransactionsButton).toBeVisible({
      timeout: 5000,
    });
  }

  async validateRetryFailedTransactionsButtonToBeHidden() {
    await expect(this.retryFailedTransactionsButton).toBeHidden();
  }

  async retryFailedTransactions({
    totalTransactions,
    failedTransactions,
    filterFirst,
  }: {
    totalTransactions: number;
    failedTransactions: number;
    filterFirst: boolean;
  }) {
    if (filterFirst) {
      await this.table.filterColumnByDropDownSelection({
        columnName: 'Transaction status',
        selection: 'Failed',
      });
    }

    const expectedApplicableCount = failedTransactions;
    const expectedNonApplicableCount = filterFirst
      ? 0
      : totalTransactions - failedTransactions;
    const expectedSelectedTransactions =
      failedTransactions + expectedNonApplicableCount;

    await this.table.selectAll();

    await this.retryFailedTransactionsButton.click();

    // Check for the sentence in the first popup
    const expectedFirstDialogText = this.page.getByText(
      `You are about to retry ${expectedSelectedTransactions} transaction(s). The transaction status will change to 'Processing' until received by the registration.`,
    );
    await expect(expectedFirstDialogText).toBeVisible();

    await this.firstDialogRetryTransactionButton.click();

    if (expectedNonApplicableCount === 0) {
      return;
    }

    // Check for the first sentence if you expect it to be present
    const expectedSecondDialogFirstSentence = this.page.getByText(
      `There are ${expectedNonApplicableCount} selected transaction(s) that are not on status 'Failed' and will not be retried.`,
    );

    await expect(expectedSecondDialogFirstSentence).toBeVisible();

    // Check the applicableCount in the second sentence
    await expect(
      this.page.getByText(
        new RegExp(
          `You are about to retry ${expectedApplicableCount} transaction\\(s\\)`,
        ),
      ),
    ).toBeVisible();

    await this.secondDialogProceedButton.click();
  }

  async importReconciliationData(filePath: string) {
    await this.importReconciliationDataButton.click();

    await this.chooseAndUploadFile(filePath);

    await this.importFileButton.click();
  }

  async navigateToPaymentLog(): Promise<void> {
    await this.paymentLogTab.click();
    await this.page.waitForURL('**/payment-log');
  }

  async validatePaymentLogEntries(expectedNote: string): Promise<void> {
    const rows = this.paymentLogTable.locator('tbody tr');
    await expect(rows).toHaveCount(4);

    const noteRow = rows.filter({ hasText: expectedNote });
    const createdRow = rows.filter({ hasText: 'Created' });
    const approvedRow = rows.filter({ hasText: 'Approved' });
    const startedRow = rows.filter({ hasText: 'Started' });

    await expect(noteRow).toBeVisible();
    await expect(createdRow).toBeVisible();
    await expect(approvedRow).toBeVisible();
    await expect(startedRow).toBeVisible();
  }

  async validatePaymentLog(expectedNote: string): Promise<void> {
    await this.navigateToPaymentLog();
    await this.validatePaymentLogEntries(expectedNote);
  }

  async validateApprovalFlowStep({
    approverName,
    rank,
    approved,
  }: {
    approverName: string;
    rank?: number;
    approved: boolean;
  }) {
    const row = this.approvalFlowRow.filter({ hasText: approverName });
    await expect(row).toBeVisible();

    if (rank) {
      const span = row.getByText(rank.toString(), { exact: true });
      await expect(span).toBeVisible();
    }

    if (approved) {
      const icon = row.locator(`.pi-check`);

      return await icon.isVisible();
    }
  }

  async validateTransferHistoryDialogTitle({ title }: { title: string }) {
    await expect(this.page.getByRole('dialog')).toBeVisible();
    await expect(this.page.getByText(/transaction history/i)).toContainText(
      title,
    ); // the title does not contain 'transfer history' text therefore we check for 'transaction history' text which is always present and then check if the date and rest of the string is correct
  }

  async validateTransactionHistoryTableValues({
    expectedValues,
  }: {
    expectedValues: Map<string, string>;
  }) {
    const rows = this.page
      .getByRole('dialog')
      .locator('p-table')
      .locator('tbody tr');

    const actualValues = new Map<string, string>();
    // Wait for the expected number of rows to be present
    await expect(rows).toHaveCount(expectedValues.size); // Wait for the table to be populated

    for (const row of await rows.all()) {
      // Get only first two columns (Overview and Done by), skip Date and Time
      const overviewColumn = await row.locator('td:nth-child(1)').textContent();
      const doneByColumn = await row.locator('td:nth-child(2)').textContent();

      if (overviewColumn && doneByColumn) {
        actualValues.set(overviewColumn.trim(), doneByColumn.trim());
      }
    }

    // Compare the maps
    expect(actualValues.size).toBe(expectedValues.size);
    for (const [key, value] of expectedValues.entries()) {
      expect(actualValues.get(key)).toBe(value);
    }
  }

  async validateDuplicatesErrorDialogMessage({
    duplicateCount,
  }: {
    duplicateCount: number;
  }) {
    await expect(this.duplicatesErrorDialogMessage).toBeVisible();
    await expect(this.duplicatesErrorDialogMessage)
      .toContainText(`There are ${duplicateCount} duplicate registration(s) included in
        your payment.
`);
  }
}

export default PaymentPage;
