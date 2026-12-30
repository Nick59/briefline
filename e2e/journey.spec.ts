import { openActions, taskEditAction } from './actions.ts';
import { expect, test, type Page } from '@playwright/test';
import { register } from './mail.ts';
import { connectApp } from './oauth.ts';

// A fresh account, never the shared session of the other specs.
test.use({ storageState: { cookies: [], origins: [] } });

const dialog = (page: Page) => page.getByRole('dialog').last();

async function expectDevInProgress(page: Page) {
	if (page.viewportSize()!.width < 640) {
		await expect(page.getByRole('combobox', { name: 'Dev status' })).toHaveText('In progress');
	} else {
		await expect(page.getByRole('radio', { name: 'In progress' }).first()).toBeChecked();
	}
}

async function openNav(page: Page) {
	const burger = page.getByRole('button', { name: 'Open navigation' });
	if (await burger.isVisible()) await burger.click();
}

test('a new person registers, signs in, handles a task and connects an MCP client', async ({
	page,
	playwright
}, testInfo) => {
	const label = testInfo.project.name;
	const user = {
		name: 'Journey',
		email: `journey-${label}-${Date.now()}@e2e.test`,
		password: 'a journey long password'
	};
	const key = `JRN${label[0].toUpperCase()}`;
	const taskKey = `${key}-1`;

	// Register, sign out, sign back in using the remembered email.
	await register(page, user);
	await page.waitForURL('/');
	await expect(page.getByTestId('user-name').first()).toHaveText(user.name);
	await page.waitForLoadState('networkidle');
	await openNav(page);
	await page.getByRole('button', { name: 'Sign out' }).last().click();
	await page.waitForURL((url) => url.pathname === '/login/password');
	await expect(page.getByLabel('Email')).toHaveValue(user.email);
	await page.getByLabel('Password', { exact: true }).fill(user.password);
	await page.getByRole('button', { name: 'Sign in' }).click();
	await page.waitForURL('/');
	await expect(page.getByTestId('user-name').first()).toHaveText(user.name);
	await page.waitForLoadState('networkidle');

	// Project, epic and task through the UI.
	await openNav(page);
	await page.getByRole('button', { name: 'New project' }).last().click();
	await dialog(page).getByLabel('Name').fill(`Journey ${label}`);
	await dialog(page).getByLabel('Key').fill(key);
	await dialog(page).getByRole('button', { name: 'Create project' }).click();
	await page.waitForURL(new RegExp(`/projects/[^/]+/${key}$`));
	const projectPath = new URL(page.url()).pathname;
	await expect(page.getByRole('dialog', { name: 'Navigation' })).toBeHidden();

	await openActions(page, 'Project actions');
	await page.getByRole('button', { name: 'New epic' }).last().click();
	await dialog(page).getByLabel('Title').fill('Checkout epic');
	await dialog(page).getByRole('button', { name: 'Create epic' }).click();
	await page.waitForURL(`${projectPath}/epics/${key}-E1`);
	await page.waitForLoadState('networkidle');

	await openActions(page, 'Epic actions');
	await page.getByRole('button', { name: 'New task' }).click();
	await dialog(page).getByLabel('Title').fill('Pay with card');
	await dialog(page).getByLabel('Summary').fill('First summary');
	await dialog(page).getByRole('button', { name: 'Create task' }).click();
	await expect(dialog(page)).toBeHidden();

	// Change a stage status from the board menu.
	await page.getByRole('button', { name: `Change status of ${taskKey}` }).click();
	await page.getByRole('menuitem', { name: 'In progress' }).click();

	// Edit, comment, block and unblock on the task page.
	await page.getByRole('link', { name: /Pay with card/ }).click();
	await page.waitForURL(`${projectPath}/epics/${key}-E1/tasks/${taskKey}`);
	await page.waitForLoadState('networkidle');
	await expectDevInProgress(page);

	await taskEditAction(page, 'Edit task');
	await dialog(page).getByLabel('Title').fill('Pay with saved card');
	await dialog(page).getByRole('button', { name: 'Save' }).click();
	await expect(page.getByRole('heading', { name: 'Pay with saved card' })).toBeVisible();

	await page.getByRole('textbox', { name: 'New comment' }).click();
	await page.keyboard.type('Looks good to me');
	await page.getByRole('button', { name: 'Comment', exact: true }).click();
	await expect(page.getByRole('list', { name: 'Comments' })).toContainText('Looks good to me');
	await openActions(page, 'Comment actions');
	await page.getByRole('button', { name: 'Edit comment', exact: true }).tap();
	await expect(page.getByRole('textbox', { name: 'Edit comment' })).toBeVisible();
	await page
		.getByRole('list', { name: 'Comments' })
		.getByRole('button', { name: 'Cancel', exact: true })
		.tap();

	await openActions(page, 'Task actions');
	await page.getByRole('button', { name: 'Block task' }).click();
	await dialog(page).getByLabel('Reason').fill('Waiting for the payment provider');
	await dialog(page).getByRole('button', { name: 'Block task' }).click();
	await expect(page.getByText('Waiting for the payment provider').first()).toBeVisible();
	await openActions(page, 'Task actions');
	await page.getByRole('button', { name: 'Unblock' }).click();
	await openActions(page, 'Task actions');
	await expect(page.getByRole('button', { name: 'Block task' })).toBeVisible();

	await page.getByRole('button', { name: 'Cancel task' }).click();
	await dialog(page).getByRole('button', { name: 'Cancel task' }).click();
	await openActions(page, 'Task actions');
	await expect(page.getByRole('button', { name: 'Restore task' })).toBeVisible();
	await page.getByRole('button', { name: 'Restore task' }).click();
	await openActions(page, 'Task actions');
	await expect(page.getByRole('button', { name: 'Cancel task' })).toBeVisible();

	// Everything survives a reload.
	await page.reload();
	await expect(page.getByRole('heading', { name: 'Pay with saved card' })).toBeVisible();
	await expectDevInProgress(page);
	await expect(page.getByRole('list', { name: 'Comments' })).toContainText('Looks good to me');
	await openActions(page, 'Task actions');
	await expect(page.getByRole('button', { name: 'Block task' })).toBeVisible();

	if (page.viewportSize()!.width < 640) await page.keyboard.press('Escape');

	if (page.viewportSize()!.width < 640) {
		const status = page.getByRole('combobox', { name: 'Dev status' });
		await status.tap();
		await page.getByRole('option', { name: 'Done' }).tap();
		await expect(status).toHaveText('Done');
	}

	// An MCP client connects through OAuth, reads the task and writes a new one.
	const tokens = await connectApp(page, `Journey ${label} ${Date.now()}`);
	const api = await playwright.request.newContext({ baseURL: testInfo.project.use.baseURL });
	const rpc = async (method: string, params?: object) => {
		const response = await api.post('/mcp', {
			headers: { authorization: `Bearer ${tokens.access_token}` },
			data: { jsonrpc: '2.0', id: 1, method, params }
		});
		expect(response.status()).toBe(200);
		return (await response.json()).result;
	};
	const tools = (await rpc('tools/list')).tools as { name: string }[];
	expect(tools.map((tool) => tool.name)).toEqual(
		expect.arrayContaining(['get_task', 'create_task'])
	);
	const read = await rpc('tools/call', { name: 'get_task', arguments: { task: taskKey } });
	expect(read.isError).toBeFalsy();
	expect(read.structuredContent).toMatchObject({ title: 'Pay with saved card' });
	const write = await rpc('tools/call', {
		name: 'create_task',
		arguments: { epic: `${key}-E1`, title: 'Refund a payment' }
	});
	expect(write.isError).toBeFalsy();
	await api.dispose();

	await page.goto(`${projectPath}/epics/${key}-E1`);
	await expect(page.getByRole('link', { name: /Refund a payment/ }).first()).toBeVisible();
});
