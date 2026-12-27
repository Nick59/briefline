import { expect, type Page } from '@playwright/test';

export async function openActions(page: Page, name: string) {
	if (page.viewportSize()!.width >= 640) return;
	const trigger = page.getByRole('button', { name, exact: true });
	await trigger.tap();
	await expect(trigger).toHaveAttribute('aria-expanded', 'true');
}

export async function taskEditAction(page: Page, name: 'Edit task' | 'Link ticket') {
	if (page.viewportSize()!.width < 640) {
		await openActions(page, 'Task actions');
		await page.getByRole('button', { name, exact: true }).tap();
	} else {
		await page.getByRole('button', { name: 'Edit', exact: true }).tap();
		await page.getByRole('menuitem', { name }).tap();
	}
}
