import { expect } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { Locator, Page } from 'playwright';
import * as XLSX from 'xlsx';

import { ProgramSettingsRoutes } from '@121-portal/app/app-routes.const';

import { PrimeNGDropdown } from '@121-e2e/portal/components/PrimeNGDropdown';
import TableComponent from '@121-e2e/portal/components/TableComponent';

class BasePage {
  readonly page: Page;
  readonly table: TableComponent;
  readonly logo: Locator;
  readonly localeDropdown: PrimeNGDropdown;
  readonly programHeader: Locator;
  readonly sidebar: Locator;
  readonly sidebarToggle: Locator;
  readonly accountDropdown: Locator;
  readonly formError: Locator;
  readonly toast: Locator;
  readonly chooseFileButton: Locator;
  readonly dialog: Locator;
  readonly ignoreDuplicationDialog: Locator;

  constructor(page: Page) {
    this.page = page;
    this.table = new TableComponent(page);

    this.logo = this.page.getByTestId('logo');
    this.localeDropdown = new PrimeNGDropdown({
      page,
      testId: 'locale-dropdown',
    });
    this.programHeader = this.page.getByTestId('program-header');
    this.sidebar = this.page.getByTestId('sidebar');
    this.sidebarToggle = this.page.getByTestId('sidebar-toggle');
    this.accountDropdown = this.page.getByRole('button', { name: 'Account' });
    this.formError = this.page.getByTestId('form-error');
    this.toast = this.page.getByRole('alert');
    this.chooseFileButton = this.page.getByRole('button', {
      name: 'Choose file',
    });
    this.dialog = this.page.getByRole('alertdialog');
    this.ignoreDuplicationDialog = this.page.getByTestId(
      'ignore-duplication-dialog',
    );
  }

  async openSidebar() {
    await this.sidebarToggle.getByRole('button', { name: 'Menu' }).click();
  }

  async navigateToPage(pageName: string) {
    await this.openSidebar();
    await this.sidebar.getByRole('link', { name: pageName }).click();
  }

  async navigateToProgramPage(
    pageName: 'Registrations' | 'Payments' | 'Monitoring' | 'Settings',
  ) {
    const tab = this.programHeader.getByRole('tab', { name: pageName });

    await expect(tab).toBeVisible();
    await tab.click();

    // Wait for the page to load after clicking the tab
    await this.waitForPageLoad();

    const pageTitle = pageName === 'Settings' ? 'Program settings' : pageName;
    await expect(
      this.page.getByRole('heading', { level: 1, name: pageTitle }),
    ).toBeVisible();
  }

  async navigateToProgramSettingsPage(
    pageName: 'Program information' | 'Users' | 'Program team',
  ) {
    await this.navigateToProgramPage('Settings');

    if (pageName === 'Program team') {
      const usersLink = this.page.getByRole('link', { name: 'Users' });
      if (await usersLink.isVisible()) {
        await usersLink.click();
      }
    }

    const link = this.page.getByRole('link', { name: pageName });
    await expect(async () => {
      await expect(link).toBeVisible();
      await link.click();
    }).toPass({ timeout: 5000 });
  }

  async selectProgram(programName: string) {
    await this.page.getByRole('link', { name: programName }).click();
  }

  async changeLanguage(language: string) {
    await this.openSidebar();
    await this.localeDropdown.selectOption({ label: language });
  }

  async openAccountDropdown() {
    await this.accountDropdown.click();
  }

  async performActionWithRightClick(action: string, row: number | Locator = 0) {
    let rowLocator: Locator;

    if (typeof row === 'number') {
      rowLocator = this.table.tableRows.nth(row);
    } else {
      rowLocator = row;
    }

    await expect(rowLocator).toHaveCount(1);
    await rowLocator.click({ button: 'right' });

    const actionMenuItem = this.page.getByLabel(action);
    await expect(actionMenuItem).toBeVisible();
    await actionMenuItem.click();

    if (
      action !== 'Message' &&
      action !== 'Open in new tab' &&
      action !== 'Transfer history'
    ) {
      await this.page.getByRole('button', { name: 'Approve' }).click();
    }
  }

  async selectAccountOption(option: string) {
    await this.openAccountDropdown();
    await this.page.getByRole('menuitem', { name: option }).click();
  }

  /**
   * We validate the toast message and close it, to speed up the tests.
   * We don't need to wait for the toast to disappear by itself (this takes 5 seconds)
   */
  async validateToastMessageAndClose(message: string) {
    const toastLocator = this.toast.filter({
      visible: true,
      hasText: message,
    });
    await expect(toastLocator).toBeVisible();

    // Handle multiple toasts (if any)
    for (const toast of await toastLocator.all()) {
      await toast.getByRole('button').click();
      // Wait for the leave animation to finish so an identical toast shown later isn't matched twice
      await toast.waitFor({ state: 'hidden' });
    }
  }

  /**
   * Validate a message is visible without dismissing, for when dismissing the toast is not possible because of some other modal/popup/overlay.
   * @see validateToastMessageAndClose for the _*preferred*_ way to validate toast messages
   */
  async validateToastMessageIsVisibleOnly(message: string) {
    const toastLocator = this.toast.filter({
      visible: true,
      hasText: message,
    });
    await expect(toastLocator).toBeVisible();
  }

  async waitForPageLoad() {
    await this.page.waitForLoadState('domcontentloaded');
  }

  async validateFormError({ errorText }: { errorText: string }) {
    await this.formError.waitFor();

    const errorString = await this.formError.textContent();
    await expect(this.formError).toBeVisible();
    expect(errorString).toContain(errorText);
  }

  async chooseAndUploadFile(filePath: string) {
    const fileChooserPromise = this.page.waitForEvent('filechooser');
    await this.chooseFileButton.click();
    const fileChooser = await fileChooserPromise;
    await fileChooser.setFiles(filePath);
  }

  async goto(path: string) {
    const defaultLanguage = 'en-GB';
    path = `${defaultLanguage}${path}`;
    await this.page.goto(path);
  }

  async validateInfoCardMessage({
    expectedMessage,
    dataTestId,
  }: {
    expectedMessage: string;
    dataTestId: string;
  }) {
    const infoCard = this.page.getByTestId(dataTestId);
    await expect(infoCard).toBeVisible();
    await expect(infoCard).toContainText(expectedMessage);
  }

  async validateErrorMessage(errorMessage: string) {
    const errorElement = this.page
      .locator('app-form-error')
      .filter({ hasText: errorMessage });
    await expect(errorElement).toContainText(errorMessage);
  }

  async validateErrorTable({
    dataTestId,
    columnHeaders,
    rowData,
  }: {
    dataTestId: string;
    columnHeaders: string[];
    rowData: string[];
  }) {
    const fileDialogErrorTable = new TableComponent(this.page, dataTestId);

    const actualColumnHeaders =
      await fileDialogErrorTable.getTextArrayFromHeader();
    expect(actualColumnHeaders).toEqual(columnHeaders);

    await expect(fileDialogErrorTable.tableRows.locator('td')).toHaveText(
      rowData,
    );
  }

  /**
   * Downloads a file triggered by a specific action on the page.
   *
   * @param {() => Promise<unknown>} triggerDownload - A callback that triggers the download
   * (e.g., a button click). The listener is registered before the callback is invoked to avoid
   * a race condition where the download event fires before the listener is set up.
   * @returns {Promise<string>} - A promise that resolves to the file path where the downloaded file is saved.
   * @throws {Error} - Throws an error if the download event fails or if there are issues saving the file.
   */
  async downloadFile(triggerDownload: () => Promise<unknown>) {
    const downloadPromise = this.page.waitForEvent('download');
    await triggerDownload();
    const download = await downloadPromise;

    const downloadDir = path.join(process.cwd(), 'downloads');
    if (!fs.existsSync(downloadDir)) fs.mkdirSync(downloadDir);

    const filePath = path.join(downloadDir, download.suggestedFilename());
    await download.saveAs(filePath);

    return filePath;
  }

  async selectMultiselectOptions({
    dropdownTestId,
    optionsToClick,
  }: {
    dropdownTestId: string;
    optionsToClick: string[];
  }): Promise<void> {
    await this.page.getByTestId(dropdownTestId).click();
    for (const option of optionsToClick) {
      await this.page.getByRole('option', { name: option }).click();
    }
    await this.closeOpenSelectOrMultiselectWithRetries();
  }

  async closeOpenSelectOrMultiselectWithRetries(retries = 3) {
    for (let i = 0; i < retries; i++) {
      try {
        const overlay = this.page
          .locator('.p-multiselect-overlay')
          .or(this.page.locator('.p-select-overlay'));
        await this.page.keyboard.press('Escape');
        await expect(overlay).toBeHidden();
        return; // Click successful, exit the loop
      } catch (error) {
        console.log(`Click failed. Retrying... Attempt ${i + 1}/${retries}`);
      }
    }
  }

  async goToSettingsSectionByProgramId({
    programId,
    section,
  }: {
    programId: number;
    section: ProgramSettingsRoutes;
  }) {
    return this.page.goto(`/program/${programId}/settings/${section}`);
  }

  async selectDropdownOption({
    locator,
    testId,
    option,
    searchPhrase,
    exact = true,
  }: {
    locator?: Locator;
    testId?: string;
    option: string;
    searchPhrase?: string;
    exact?: boolean;
  }): Promise<void> {
    const target = testId ? this.page.getByTestId(testId) : locator!;
    await target.click();
    if (searchPhrase) {
      const searchInput = this.page
        .locator(
          '.p-select-filter, .p-dropdown-filter, input[role="searchbox"]',
        )
        .or(target.locator('input'))
        .first();
      if (await searchInput.isVisible()) {
        await searchInput.fill(searchPhrase);
      } else {
        await target.fill(searchPhrase);
      }
    }

    const openListbox = this.page
      .getByRole('listbox')
      .filter({ visible: true })
      .first();
    await expect(openListbox).toBeVisible();
    const optionLocator = openListbox
      .getByRole('option', { name: option, exact })
      .or(openListbox.getByText(option, { exact }))
      .first();
    await expect(optionLocator).toBeVisible();
    await optionLocator.click();
    await this.closeOpenSelectOrMultiselectWithRetries();
  }

  /**
   * Checks whether a switch / toggle component is checked.
   */

  async isSwitchChecked({ locator }: { locator: Locator }): Promise<boolean> {
    const ariaChecked = await locator.getAttribute('aria-checked');
    if (ariaChecked !== null) {
      return ariaChecked === 'true';
    }
    return locator.isChecked();
  }

  /**
   * Sets a switch / toggle to the desired state.
   */

  async setSwitch({
    locator,
    checked,
  }: {
    locator: Locator;
    checked: boolean;
  }): Promise<void> {
    const isCurrentlyChecked = await this.isSwitchChecked({ locator });
    if (isCurrentlyChecked !== checked) {
      await locator.click();
    }
  }

  async validateExportedFile({
    filePath,
    minRowCount,
    expectedRowCount,
    format,
    orderOfDataIsImportant = false,
    excludedColumns = [],
    snapshotName,
    sortFunction,
  }: {
    filePath: string;
    minRowCount?: number;
    expectedRowCount?: number;
    format: 'xlsx' | 'csv';
    orderOfDataIsImportant?: boolean;
    excludedColumns?: string[];
    snapshotName?: string;
    sortFunction?: (a: string[], b: string[], headerCells: string[]) => number;
  }) {
    const workbook = XLSX.readFile(filePath);
    const sheetName = workbook.SheetNames[0];
    const sheet = workbook.Sheets[sheetName];

    // convert to csv format for easier snapshotting
    const csvSheet = XLSX.utils.sheet_to_csv(sheet);

    // remove the first row (header) from the data
    const [headerRow, ...data] = csvSheet.split('\n');

    if (minRowCount) {
      expect(data.length).toBeGreaterThanOrEqual(minRowCount);
    }

    if (expectedRowCount) {
      expect(data).toHaveLength(expectedRowCount);
    }

    const headerCells = headerRow.split(',');

    // sort the data to make the snapshot more stable
    if (sortFunction) {
      data.sort((a, b) =>
        sortFunction(a.split(','), b.split(','), headerCells),
      );
    } else if (!orderOfDataIsImportant) {
      data.sort((a, b) => a.localeCompare(b));
    }

    const dataToValidate = data[0];
    const dataCells = dataToValidate?.split(',') ?? [];

    // remove excluded columns from the header and data
    excludedColumns.forEach((column) => {
      const index = headerCells.indexOf(column);
      if (index > -1) {
        headerCells.splice(index, 1);
        dataCells.splice(index, 1);
      } else {
        throw new Error(
          `Column to exclude "${column}" not found in header row`,
        );
      }
    });

    let normalizedDownloadedFile = headerCells.join(',');

    if (data.length > 0) {
      normalizedDownloadedFile += '\n' + dataCells.join(',');
    }

    // make sure we have the expected columns, and also validate the first row of data
    expect(normalizedDownloadedFile).toMatchSnapshot(
      snapshotName ?? `exported-${format}.csv`,
    );
  }
}

export default BasePage;
