import { expect, Locator } from '@playwright/test';
import { readFileSync, writeFileSync } from 'node:fs';
import { Page } from 'playwright';

import TableComponent from '@121-e2e/portal/components/TableComponent';
import BasePage from '@121-e2e/portal/pages/BasePage';

import { expectedSortedArraysToEqual } from '../utils';

class RegistrationsPage extends BasePage {
  readonly page: Page;
  readonly table: TableComponent;
  readonly sendMessageDialogPreview: Locator;
  readonly exportButton: Locator;
  readonly proceedButton: Locator;
  readonly downloadTemplateButton: Locator;
  readonly importButton: Locator;
  readonly importFileButton: Locator;
  readonly exportCSVFieldsDropdown: Locator;
  readonly exportCSVButton: Locator;
  readonly manageTableSidebar: Locator;
  readonly duplicatesErrorDialogMessage: Locator;

  constructor(page: Page) {
    super(page);
    this.page = page;
    this.table = new TableComponent(page);
    this.sendMessageDialogPreview = this.page.getByTestId(
      'send-message-dialog-preview',
    );
    this.exportButton = this.page.getByRole('button', { name: 'Export' });
    this.proceedButton = this.page.getByRole('button', { name: 'Proceed' });
    this.downloadTemplateButton = this.page.getByRole('button', {
      name: 'Download the template',
    });
    this.importButton = this.page.getByRole('button', { name: 'Import' });
    this.importFileButton = this.page.getByRole('button', {
      name: 'Import file',
    });
    this.exportCSVFieldsDropdown = this.page.getByPlaceholder(
      'Select 1 or more columns',
    );
    this.exportCSVButton = this.page.getByRole('button', {
      name: 'Export CSV',
    });
    this.manageTableSidebar = this.page.getByRole('complementary');
    this.duplicatesErrorDialogMessage = this.page.getByTestId(
      'duplicates-error-dialog-message',
    );
  }

  async waitForRows({ expectedRowCount }: { expectedRowCount: number }) {
    await this.table.waitForRows({ expectedRowCount });
  }

  async selectBulkAction(action: string) {
    await this.page.getByRole('button', { name: action }).click();
  }

  async selectAllRegistrations() {
    await this.table.selectAll();
  }

  async selectCustomMessage() {
    await this.page
      .locator('label')
      .filter({ hasText: 'Custom message' })
      .click();
  }

  async typeCustomMessage(message: string) {
    await this.page.getByLabel('Message:').fill(message);
  }

  async selectTemplatedMessage(messageTemplate: string) {
    await this.page.getByLabel('Choose message').click();
    await this.page.getByLabel(messageTemplate, { exact: true }).click();
  }

  async clickContinueToPreview() {
    await this.page
      .getByRole('button', { name: 'Continue to preview' })
      .click();
  }

  async validateMessagePreview(message: string) {
    await expect(this.page.getByLabel('Message preview')).toHaveValue(message);
  }

  async sendMessage() {
    await this.page.getByRole('button', { name: 'Send message' }).click();
    await this.table.validateSelectionCount(0);
  }

  async openManageTableSidebar() {
    await this.page.getByTitle('Manage table').click();

    // wait for columns to be loaded
    // without these waits, the test fails intermittently
    await expect(this.manageTableSidebar).toBeVisible();
    await expect(async () => {
      expect(
        await this.manageTableSidebar.getByRole('checkbox').count(),
      ).toBeGreaterThan(0);
    }).toPass({ timeout: 5_000 });
  }

  async configureTableColumns({
    columns,
    onlyGivenColumns,
  }: {
    columns: string[];
    onlyGivenColumns?: boolean;
  }) {
    await this.openManageTableSidebar();

    if (onlyGivenColumns) {
      // Deselect all columns first
      const checkboxes = await this.manageTableSidebar
        .getByRole('checkbox')
        .all();

      for (const checkbox of checkboxes) {
        if (await checkbox.isChecked()) {
          await checkbox.click();
        }
      }

      await expect(
        this.manageTableSidebar.getByRole('checkbox', { checked: true }),
      ).toHaveCount(0);
    }

    for (const column of columns) {
      await this.manageTableSidebar.getByLabel(column, { exact: true }).check();
    }

    await this.manageTableSidebar
      .getByRole('button', { name: 'Apply' })
      .click();

    await expect(this.manageTableSidebar).toBeHidden();

    if (onlyGivenColumns) {
      // Validate only the given columns are visible in the table
      const headerTexts = await this.table.getTextArrayFromHeader();
      headerTexts.shift(); // Remove first column (checkboxes)
      headerTexts.pop(); // Remove last column (actions)
      expect(headerTexts).toEqual(columns);
    }
  }

  async checkColumnAvailability({
    column,
    shouldBeAvailable,
  }: {
    column: string;
    shouldBeAvailable: boolean;
  }) {
    await this.openManageTableSidebar();

    await expect(async () => {
      const checkbox = this.manageTableSidebar.getByLabel(column);
      if (shouldBeAvailable) {
        await expect(checkbox).toBeVisible();
      } else {
        await expect(checkbox).toBeHidden();
      }
    }).toPass({ timeout: 5000 });

    await this.manageTableSidebar
      .getByRole('button', { name: 'Cancel' })
      .click();

    await expect(this.manageTableSidebar).toBeHidden();
  }

  async getFirstRegistrationNameFromTable() {
    await this.table.waitForLoaded();
    const fullName = await this.table.getCell(0, 2);
    await expect(fullName).not.toBeEmpty();
    const fullNameText = (await fullName.innerText()).trim();
    return fullNameText;
  }

  async getColumnIndexByHeaderText(headerText: string): Promise<number> {
    const tableHeader = this.table.tableHeader.locator('th', {
      hasText: headerText,
    });
    await expect(async () => {
      await expect(tableHeader).toBeVisible();
    }).toPass({ timeout: 5000 });

    const headerTexts = await this.table.getTextArrayFromHeader();
    return headerTexts.indexOf(headerText);
  }

  async validateStatusOfFirstRegistration({ status }: { status: string }) {
    await this.table.waitForLoaded();
    const columnIndex = await this.getColumnIndexByHeaderText(
      'Registration Status',
    );
    const registrationStatus = this.table.tableRows
      .nth(0)
      .locator('td')
      .nth(columnIndex);
    await expect(registrationStatus).toHaveText(status);
  }

  async validateEmptyField({ columnName }: { columnName: string }) {
    await this.table.waitForLoaded();
    const columnIndex = await this.getColumnIndexByHeaderText(columnName);
    const tableCell = this.table.tableRows
      .nth(0)
      .locator('td')
      .nth(columnIndex);
    await expect(tableCell).toHaveText('');
  }

  async goToRegistrationByName({
    registrationName,
  }: {
    registrationName: string;
  }) {
    await this.table.waitForLoaded();

    const registrationLink = this.table.table.getByRole('link', {
      name: registrationName,
      exact: true,
    });

    await expect(registrationLink).toHaveCount(1);
    await registrationLink.click();
  }

  async performActionOnRegistrationByName({
    registrationName,
    action,
  }: {
    registrationName: string;
    action: string;
  }) {
    await this.table.waitForLoaded();

    const registrationRow = this.table.tableRows.filter({
      has: this.page.getByRole('link', {
        name: registrationName,
        exact: true,
      }),
    });

    await expect(registrationRow).toHaveCount(1);

    await this.performActionWithRightClick(action, registrationRow);
  }

  async cancelSendMessageBulkAction() {
    await this.page.getByRole('button', { name: 'Cancel' }).click();
    await expect(this.sendMessageDialogPreview).toBeHidden();
  }

  async validateSendMessagePaCount(count: number) {
    await expect(async () => {
      const dialogText = await this.sendMessageDialogPreview.innerText();
      const regex = /(\d+)/;
      const match = regex.exec(dialogText);

      if (!match) {
        throw new Error('Dialog text does not match expected format');
      }

      const actualCount = Number.parseInt(match[1], 10);
      expect(actualCount).toBe(count);
    }).toPass({ timeout: 2000 });
  }

  async goToRandomRegistration() {
    const rowCount = await this.table.tableRows.count();
    const randomIndex = Math.floor(Math.random() * rowCount);
    const fullName = await this.table.getCell(randomIndex, 2);

    await fullName.getByRole('link').click();
    return randomIndex;
  }

  async selectMultipleRegistrations(selectionCount: number) {
    await this.table.waitForLoaded();
    for (let i = 1; i <= selectionCount; i++) {
      const rowCheckbox = await this.table.getCell(i, 0);
      await rowCheckbox.click();
    }
    await this.table.validateSelectionCount(selectionCount);
  }

  async clickAndSelectImportOption(option: string) {
    await this.importButton.click();
    await this.page.getByRole('menuitem', { name: option }).click();
  }

  async validateImportOptionNotVisible() {
    await expect(this.importButton).toBeHidden();
  }

  async clickAndSelectExportOption(option: string) {
    await this.exportButton.click();
    await this.page.getByRole('menuitem', { name: option }).click();
  }

  async assertExportButtonIsHidden() {
    await expect(this.exportButton).toBeHidden();
  }

  async clickProceedToExport() {
    await this.proceedButton.click();
  }

  async importRegistrations(filePath: string) {
    await this.clickAndSelectImportOption('Import new registrations');
    await this.chooseAndUploadFile(filePath);
    await this.importFileButton.click();
  }

  async exportMassUpdateCSV({
    expectedRowCount,
    columns,
  }: {
    expectedRowCount: number;
    columns: string[];
  }) {
    await this.exportCSVFieldsDropdown.click();
    for (const column of columns) {
      await this.page.getByRole('option', { name: column }).click();
    }
    const filePath = await this.downloadFile(() =>
      this.exportCSVButton.click(),
    );
    await this.validateToastMessageIsVisibleOnly('Exporting');
    await this.validateExportedFile({
      filePath,
      expectedRowCount,
      format: 'csv',
    });
    return filePath;
  }

  async massUpdateRegistrations({
    expectedRowCount,
    columns,
    reason,
    transformCSVFunction,
  }: {
    expectedRowCount: number;
    columns: string[];
    reason: string;
    transformCSVFunction: (csv: string) => string;
  }) {
    const downloadedCSVFilePath = await this.exportMassUpdateCSV({
      expectedRowCount,
      columns,
    });

    const csv = readFileSync(downloadedCSVFilePath, 'utf-8');
    const updatedCSV = transformCSVFunction(csv);
    const updatedCSVFilePath = downloadedCSVFilePath.replace(
      '.csv',
      '-updated.csv',
    );

    writeFileSync(updatedCSVFilePath, updatedCSV, 'utf-8');

    await this.chooseAndUploadFile(updatedCSVFilePath);
    await this.page.getByPlaceholder('Enter reason').fill(reason);
    await this.page
      .getByLabel(
        'I understand that all registrations included in this file will be updated, overriding existing registration data, and that this action can not be undone.',
      )
      .check();

    await this.importFileButton.click();
    // eslint-disable-next-line playwright/no-networkidle -- Wait for the upload to complete
    await this.page.waitForLoadState('networkidle');
  }

  async assertImportTemplateForPvProgram() {
    await this.clickAndSelectImportOption('Import new registrations');

    const filePath = await this.downloadFile(() =>
      this.downloadTemplateButton.click(),
    );

    await this.validateExportedFile({
      filePath,
      // Verify the template is empty (contains only header row)
      expectedRowCount: 0,
      format: 'csv',
    });
  }

  async assertDuplicateColumnValues(expectedValues: string[]) {
    await expect(async () => {
      const duplicateColumnValues = await this.table.getTextArrayFromColumn(5);
      expectedSortedArraysToEqual(duplicateColumnValues, expectedValues);
    }).toPass({ timeout: 1000 });
  }

  async waitForImportProcessToComplete() {
    // First wait for loading state to appear (import starts)
    await expect(this.importFileButton).toHaveClass(/p-button-loading/);

    // Then wait for loading state to disappear (import completes)
    // It is a Optimus UI component, so we can't use the built-in waitForLoadState method
    await expect(this.importFileButton).not.toHaveClass(/p-button-loading/, {
      timeout: 10000,
    });
  }

  async validateStatusChangeWarningModal({
    warningMessage,
    proceedMessage,
    submit,
  }: {
    warningMessage: string;
    proceedMessage: string;
    submit?: boolean;
  }) {
    const modal = this.page.getByTestId('change-status-dry-run-warning-dialog');
    await expect(modal).toBeVisible();
    await expect(modal.getByText(warningMessage)).toBeVisible();
    await expect(modal.getByText(proceedMessage)).toBeVisible();

    if (submit) {
      await modal
        .getByTestId('change-status-dry-run-warning-dialog-submit')
        .click();
    }
  }

  async validateDuplicatesErrorDialog({
    duplicateCount,
  }: {
    duplicateCount: number;
  }) {
    await expect(this.duplicatesErrorDialogMessage).toBeVisible();
    await expect(this.duplicatesErrorDialogMessage)
      .toContainText(`There are ${duplicateCount} registration(s) that don't support this action.
`);
  }

  async validateTransferValues({
    expectedValues,
  }: {
    expectedValues: string[];
  }) {
    await expect(async () => {
      const transferValues = await this.table.getTextArrayFromColumn(10);
      expectedSortedArraysToEqual(transferValues, expectedValues);
    }).toPass({ timeout: 1000 });
  }
}

export default RegistrationsPage;
