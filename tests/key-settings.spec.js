const { test, expect } = require('@playwright/test');
const key = 'sk-or-v1-synthetic-test-key-not-a-secret';

test.describe('Credential-independent key settings', () => {
    test.beforeEach(async ({ page }) => {
        await page.goto('/');
        await page.locator('#api-keys-button').click();
    });

    test('persists a synthetic key across reload and clears it', async ({ page }) => {
        await page.locator('#openrouter-key').fill(key);
        await page.locator('#save-api-keys').click();
        await expect(page.locator('#save-api-keys')).toContainText('Saved');
        await page.reload();
        await page.locator('#api-keys-button').click();
        await expect(page.locator('#openrouter-key')).toHaveValue(key);
        await expect(page.locator('#active-providers-list')).toContainText('Free vision router');
        page.once('dialog', dialog => dialog.accept());
        await page.locator('#clear-api-keys').click();
        await expect(page.locator('#openrouter-key')).toHaveValue('');
        await page.reload();
        await page.locator('#api-keys-button').click();
        await expect(page.locator('#openrouter-key')).toHaveValue('');
        await expect(page.locator('#active-providers-list')).not.toContainText('Free vision router');
    });

    test('rejects an invalid key without reconfiguring providers', async ({ page }) => {
        await page.locator('#openrouter-key').fill('invalid');
        await page.locator('#save-api-keys').click();
        await expect(page.locator('#api-keys-validation-message')).toBeVisible();
        await expect(page.locator('#save-api-keys')).not.toContainText('Saved');
        await expect(page.locator('#active-providers-list')).not.toContainText('Free vision router');
    });

    test('storage failures leave the saved key and providers unchanged', async ({ page }) => {
        await page.locator('#openrouter-key').fill(key);
        await page.locator('#save-api-keys').click();
        await expect(page.locator('#save-api-keys')).toContainText('Saved');
        await page.evaluate(() => {
            Storage.prototype.setItem = () => { throw new DOMException('Storage full', 'QuotaExceededError'); };
        });
        await page.locator('#openrouter-key').fill('sk-or-v1-replacement-synthetic-key');
        await page.locator('#save-api-keys').click();
        await expect(page.locator('#api-keys-validation-message')).toContainText('Unable to save');
        await page.locator('#close-api-keys-modal').click();
        await page.locator('#api-keys-button').click();
        await expect(page.locator('#openrouter-key')).toHaveValue(key);
        await expect(page.locator('#active-providers-list')).toContainText('Free vision router');
    });
});
