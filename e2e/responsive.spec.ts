import { openActions, taskEditAction } from './actions.ts';
import { mkdir, writeFile } from 'node:fs/promises';
import { BASE_URL } from './env.ts';
import { bearerHeaders } from './oauth.ts';
import { expect, test, type APIRequestContext, type Page, type TestInfo } from '@playwright/test';

const LONG_WORD = 'x'.repeat(200);
const OVERLAYS =
	'[role="dialog"], [role="alertdialog"], [data-slot="dialog-content"], [data-slot="sheet-content"]';
const POPUPS =
	'[role="menu"], [role="listbox"], [data-slot="popover-content"], [data-slot="dropdown-menu-content"]';

const FIXTURE_SPEC = `# Responsive fixture

${LONG_WORD}

| Column one | Column two | Column three | Column four | Column five | Column six |
| --- | --- | --- | --- | --- | --- |
| aaaaaaaaaaaaaaaaaaaa | bbbbbbbbbbbbbbbbbbbb | cccccccccccccccccccc | dddddddddddddddddddd | eeeeeeeeeeeeeeeeeeee | ffffffffffffffffffff |

\`\`\`ts
const aVeryLongLineOfCode = 'it keeps going and going and going and going and going and going and going';
\`\`\`

\`\`\`mermaid
flowchart LR
  A[Start] --> B{Decide}
  B --> C[Left]
  B --> D[Right]
\`\`\`
`;

interface Keys {
	teamSlug: string;
	project: string;
	epic: string;
	epicWithSpecs: string;
	epicWithFixture: string;
	task: string;
}

/** Idempotent: every browser project reuses the same dev server and database. */
async function seed(request: APIRequestContext): Promise<Keys> {
	const get = async (path: string) => {
		const response = await request.get(`/api/v1${path}`);
		expect(response.ok(), path).toBeTruthy();
		return response.json();
	};
	const project = (await get('/projects'))[0];
	const epics: { key: string; specs: { title: string }[]; questions: unknown[] }[] = [];
	for (const e of (await get(`/projects/${project.key}`)).epics)
		epics.push(await get(`/epics/${e.key}`));
	const target = epics.find((e) => e.specs.length > 0) ?? epics[0];

	if (!target.specs.some((s) => s.title === 'Responsive fixture')) {
		const post = (path: string, data: unknown) => request.post(`/api/v1${path}`, { data });
		expect(
			(
				await post('/specs', {
					epic: target.key,
					title: 'Responsive fixture',
					content: FIXTURE_SPEC
				})
			).ok()
		).toBeTruthy();
		expect(
			(
				await post('/specs', {
					project: project.key,
					title: 'Project fixture',
					content: FIXTURE_SPEC
				})
			).ok()
		).toBeTruthy();
		expect(
			(
				await post(`/epics/${target.key}/questions`, {
					questions: [
						{
							question: `Which provider should we use? ${LONG_WORD}`,
							context: `Context ${LONG_WORD}`,
							options: ['Option A', `Option ${LONG_WORD}`]
						}
					]
				})
			).ok()
		).toBeTruthy();
	}
	const detail = await get(`/epics/${target.key}`);
	return {
		teamSlug: project.teamSlug,
		project: project.key,
		epic: epics[0].key,
		epicWithSpecs: target.key,
		epicWithFixture: target.key,
		task: detail.tasks[0].key
	};
}

/** Waits for finite CSS animations (dialog open transitions) to settle. */
const settle = (page: Page) =>
	page.evaluate(() =>
		Promise.all(
			document
				.getAnimations()
				.filter((a) => a.effect?.getComputedTiming().iterations !== Infinity)
				.map((a) => a.finished.catch(() => undefined))
		)
	);

async function expectFits(page: Page, testInfo: TestInfo, label: string) {
	await settle(page);
	const body = await page.screenshot();
	await testInfo.attach(label, { body, contentType: 'image/png' });
	await writeFile(`test-results/shots/${testInfo.project.name}-${label}.png`, body);
	// innerWidth grows with overflowing content on mobile emulation, so use the configured width.
	const vw = page.viewportSize()!.width;
	const problems = await page.evaluate(
		({ overlays, popups, vw }) => {
			const out: string[] = [];
			const describe = (el: Element) =>
				`${el.tagName.toLowerCase()}${el.id ? '#' + el.id : ''}.${String(
					el.getAttribute('class') ?? ''
				)
					.split(/\s+/)
					.slice(0, 4)
					.join('.')}`;
			const visible = (el: Element) => {
				const r = el.getBoundingClientRect();
				const s = getComputedStyle(el);
				return r.width > 0 && r.height > 0 && s.visibility !== 'hidden' && s.display !== 'none';
			};
			const scrolls = (el: Element) => /(auto|scroll)/.test(getComputedStyle(el).overflowX);
			const insideScroller = (el: Element, root: Element) => {
				for (let p = el.parentElement; p && p !== root; p = p.parentElement)
					if (scrolls(p)) return true;
				return false;
			};

			const doc = document.documentElement;
			if (doc.scrollWidth > vw + 1) {
				out.push(`page scrolls horizontally: scrollWidth ${doc.scrollWidth} > ${vw}`);
				const root = document.body;
				for (const el of root.querySelectorAll('*')) {
					if (!visible(el) || insideScroller(el, root) || getComputedStyle(el).position === 'fixed')
						continue;
					const r = el.getBoundingClientRect();
					if (r.right > vw + 1 && out.length < 6)
						out.push(`  sticks out: ${describe(el)} right=${Math.round(r.right)}`);
				}
			}

			for (const el of document.querySelectorAll(`${overlays}, ${popups}`)) {
				if (!visible(el)) continue;
				const r = el.getBoundingClientRect();
				const name = describe(el);
				if (r.left < -1 || r.right > vw + 1)
					out.push(
						`${name} outside viewport: ${Math.round(r.left)}..${Math.round(r.right)} of ${vw}`
					);
				if (el.scrollWidth > el.clientWidth + 1)
					out.push(
						`${name} overflows inside: scrollWidth ${el.scrollWidth} > clientWidth ${el.clientWidth}`
					);
				if (!el.matches(overlays)) continue;
				let found = 0;
				for (const child of el.querySelectorAll('*')) {
					if (!visible(child) || insideScroller(child, el) || (scrolls(child) && child !== el)) {
						if (!visible(child) || insideScroller(child, el)) continue;
					}
					if (getComputedStyle(child).position === 'fixed') continue;
					const cr = child.getBoundingClientRect();
					if (cr.right > r.right + 1 && found++ < 5)
						out.push(
							`  ${name} child sticks out: ${describe(child)} right=${Math.round(cr.right)} > ${Math.round(r.right)}`
						);
				}
			}
			return out;
		},
		{ overlays: OVERLAYS, popups: POPUPS, vw }
	);
	expect(problems, `${label}\n${problems.join('\n')}`).toEqual([]);
}

let keys: Keys;
test.beforeAll(() => mkdir('test-results/shots', { recursive: true }));
test.beforeAll(async ({ playwright }) => {
	const request = await playwright.request.newContext({
		baseURL: BASE_URL,
		extraHTTPHeaders: bearerHeaders()
	});
	keys = await seed(request);
	await request.dispose();
});

const epicUrl = () => `/projects/${keys.teamSlug}/${keys.project}/epics/${keys.epicWithFixture}`;
const taskUrl = () => `${epicUrl()}/tasks/${keys.task}`;

/** Dev-mode hydration finishes after network idle; earlier clicks are lost. */
async function visit(page: Page, url: string) {
	await page.goto(url);
	await page.waitForLoadState('networkidle');
}

const dialog = (page: Page) => page.getByRole('dialog').last();

async function openNav(page: Page) {
	const burger = page.getByRole('button', { name: 'Open navigation' });
	await expect(burger).toBeVisible();
	await burger.click();
	await expect(page.getByRole('dialog', { name: 'Navigation' })).toBeVisible();
}

const DELIVERY_SPEC_SUMMARY =
	'The delivery dashboard shows the latest shipment status and explains which orders need attention before the carrier pickup. Operators can review delayed orders and assign follow-up work during their shift.';

function deliverySpecs() {
	return Array.from({ length: 12 }, (_, index) => ({
		title: `${index + 1}. Review delivery exceptions, reconcile outstanding carrier handoffs, and prepare operator guidance for the next fulfillment shift ${LONG_WORD.slice(0, 48)}`,
		content: `# Delivery handoff

${DELIVERY_SPEC_SUMMARY}

Carrier tracking reference: \`${LONG_WORD}\`

| Tracking reference | Origin warehouse | Destination warehouse | Estimated pickup time | Carrier exception status | Assigned operator |
| --- | --- | --- | --- | --- | --- |
| ${LONG_WORD} | West fulfillment center | Downtown distribution center | Tuesday morning | Awaiting carrier confirmation | Dispatch lead |`,
		brief: {
			summary: DELIVERY_SPEC_SUMMARY,
			whyItMatters: 'The next shift can follow up on delayed orders before pickup.',
			whatChanges: [`The dashboard displays the original carrier tracking reference ${LONG_WORD}`],
			acceptance: ['An operator can find delayed orders and assign someone to follow up.'],
			risks: [],
			openQuestions: [],
			glossary: [],
			effort: 'M',
			readingMinutes: 2
		}
	}));
}

async function switchBoardStages(page: Page) {
	const phone = page.viewportSize()!.width < 640;
	const picker = page.getByRole('combobox', { name: 'Board stage' });
	const dev = page.getByRole('tab', { name: /^Dev / });
	await expect(phone ? dev : picker).toBeHidden();
	if (phone) await expect(picker).toContainText('0/1');

	for (const name of ['Tests', 'Deploy', 'Cancelled', 'Dev']) {
		const label = new RegExp(`^${name}\\b`);
		if (phone) {
			await picker.tap();
			const option = page.getByRole('option', { name: label });
			await expect(option).toBeInViewport({ ratio: 1 });
			await option.tap();
			await expect(picker).toContainText(name);
		} else {
			const tab = page.getByRole('tab', { name: label });
			await tab.tap();
			await expect(tab).toHaveAttribute('aria-selected', 'true');
		}
		await expect(page.getByRole('link', { name: /Review active shipment/ })).toBeVisible({
			visible: name === 'Dev'
		});
		await expect(page.getByRole('link', { name: /Review retired shipment/ })).toBeVisible({
			visible: name === 'Cancelled'
		});
		expect(await page.evaluate(() => window.scrollX)).toBe(0);
	}
}

test('switches board stages by touch on an epic with long specs', async ({ page }, testInfo) => {
	const headers = bearerHeaders();
	const response = await page.request.post(`/api/v1/projects/${keys.project}/epics`, {
		headers,
		data: {
			title: 'Review delivery exceptions',
			specs: deliverySpecs(),
			tasks: [{ title: 'Review active shipment' }, { title: 'Review retired shipment' }]
		}
	});
	expect(response.ok()).toBeTruthy();
	const { key, tasks } = await response.json();
	try {
		const cancelled = await page.request.patch(`/api/v1/tasks/${tasks[1].key}`, {
			headers,
			data: { cancelled: true }
		});
		expect(cancelled.ok()).toBeTruthy();
		await visit(page, `/projects/${keys.teamSlug}/${keys.project}/epics/${key}`);
		const specs = page.getByRole('navigation', { name: 'Specs', exact: true }).getByRole('link');
		await expect(specs).toHaveCount(12);
		await expectFits(page, testInfo, 'epic-many-specs');
		await switchBoardStages(page);

		const spec = specs.nth(1);
		await spec.tap();
		await expect(spec).toHaveAttribute('aria-current', 'true');
		await expect(
			page
				.getByRole('tabpanel', { name: 'Human brief' })
				.getByText(DELIVERY_SPEC_SUMMARY, { exact: true })
		).toBeVisible();
		await expectFits(page, testInfo, 'epic-long-spec-brief');

		await page.getByRole('tab', { name: 'AI source' }).tap();
		await expect(page.locator('code').filter({ hasText: LONG_WORD })).toBeVisible();
		await expect(page.getByRole('table')).toBeVisible();
		await expectFits(page, testInfo, 'epic-long-spec-source');
		await switchBoardStages(page);
		await expect(spec).toHaveAttribute('aria-current', 'true');
	} finally {
		const deleted = await page.request.delete(`/api/v1/epics/${key}`, { headers });
		expect(deleted.ok()).toBeTruthy();
	}
});

test('phone actions stay at the right edge beside their headings', async ({ page }, testInfo) => {
	test.skip(testInfo.project.name !== 'compact', 'Runs its own phone widths');
	test.setTimeout(60_000);
	for (const width of [320, 375, 414]) {
		await page.setViewportSize({ width, height: 812 });
		for (const [label, url] of [
			['Project', `/projects/${keys.teamSlug}/${keys.project}`],
			['Epic', epicUrl()],
			['Task', taskUrl()]
		]) {
			await visit(page, url);
			const button = page.getByRole('button', { name: label + ' actions', exact: true });
			const heading = page.getByRole('heading', { level: 1 }).first();
			const rect = (await button.boundingBox())!;
			const title = (await heading.boundingBox())!;
			expect(Math.abs(rect.x + rect.width - (width - 16))).toBeLessThan(1);
			expect(rect.height).toBeGreaterThanOrEqual(44);
			expect(title.y).toBeLessThan(rect.y + rect.height);
			expect(title.x + title.width).toBeLessThanOrEqual(rect.x);
			await expectFits(page, testInfo, label + '-' + width);
			if (label !== 'Epic') continue;
			const board = page.getByRole('combobox', { name: 'Board stage' });
			const boardRect = (await board.boundingBox())!;
			expect(boardRect.x + boardRect.width).toBeCloseTo(rect.x + rect.width, 0);
			await button.tap();
			await expectFits(page, testInfo, 'epic-actions-' + width);
			await page.keyboard.press('Escape');
		}
	}
});

test.describe('screens', () => {
	const screens: [string, () => string][] = [
		['home', () => '/'],
		['inbox', () => '/inbox'],
		['sessions', () => '/sessions'],
		['activity', () => '/activity'],
		['settings', () => '/settings'],
		['settings-setup', () => '/settings/setup'],
		['settings-ticketing', () => '/settings/ticketing'],
		['connected-apps', () => '/settings/apps'],
		['teams', () => '/teams'],
		['project', () => `/projects/${keys.teamSlug}/${keys.project}`],
		['project-settings', () => `/projects/${keys.teamSlug}/${keys.project}/settings`],
		['epic', () => epicUrl()],
		['task', () => taskUrl()]
	];
	for (const [name, url] of screens) {
		test(name, async ({ page }, testInfo) => {
			await visit(page, url());
			await expectFits(page, testInfo, name);
		});
	}

	test('full-screen artifact', async ({ page }, testInfo) => {
		const response = await page.request.post('/api/v1/specs', {
			headers: bearerHeaders(),
			data: {
				project: keys.project,
				kind: 'artifact',
				title: 'Preview ' + testInfo.project.name,
				content: '<p>Preview content</p>'
			}
		});
		expect(response.ok()).toBeTruthy();
		const { id } = await response.json();
		await visit(page, '/artifacts/' + id);
		await expect(page.frameLocator('iframe').getByText('Preview content')).toBeVisible();
		await expectFits(page, testInfo, 'artifact');
	});

	test('session detail', async ({ page }, testInfo) => {
		const response = await page.request.post('/mcp', {
			headers: bearerHeaders(),
			data: {
				jsonrpc: '2.0',
				id: 1,
				method: 'initialize',
				params: {
					protocolVersion: '2025-06-18',
					capabilities: {},
					clientInfo: { name: 'responsive', version: '1' }
				}
			}
		});
		expect(response.ok()).toBeTruthy();
		const activity = await page.request.post('/mcp', {
			headers: { ...bearerHeaders(), 'mcp-session-id': response.headers()['mcp-session-id'] },
			data: {
				jsonrpc: '2.0',
				id: 2,
				method: 'tools/call',
				params: {
					name: 'add_task_comment',
					arguments: { task: keys.task, body: 'Review the narrow screen layout.' }
				}
			}
		});
		expect((await activity.json()).result.isError).toBeFalsy();
		await visit(page, '/sessions');
		const link = page.locator('main a[href^="/sessions/"]').first();
		await expect(link).toBeVisible();
		await link.click();
		await page.waitForLoadState('networkidle');
		await expectFits(page, testInfo, 'session-detail');
	});

	test('login sends a signed-in person back to the app', async ({ page }) => {
		await visit(page, '/login');
		expect(new URL(page.url()).pathname).toBe('/');
	});
});

test.describe('modals', () => {
	test('profile values and theme controls fit their cards', async ({ page }) => {
		await visit(page, '/settings');
		const phone = page.viewportSize()!.width < 640;
		const theme = page.getByRole(phone ? 'combobox' : 'radiogroup', { name: 'Theme' });
		if (phone) {
			await theme.tap();
			await page.getByRole('option', { name: 'Dark' }).tap();
			await expect(theme).toHaveText('Dark');
		} else {
			await theme.getByRole('radio', { name: 'Dark' }).click();
			await expect(theme.getByRole('radio', { name: 'Dark' })).toBeChecked();
		}
		expect(
			await theme.evaluate(
				(el) =>
					el.getBoundingClientRect().right <= el.parentElement!.getBoundingClientRect().right &&
					el.scrollWidth <= el.clientWidth
			)
		).toBe(true);
		const values = page.locator('main dl dd');
		await expect(values).not.toHaveCount(0);
		expect(
			await values.evaluateAll((items) => items.every((el) => el.scrollWidth <= el.clientWidth + 1))
		).toBe(true);
	});

	test('team settings and confirmation with a long name', async ({ page }, testInfo) => {
		await visit(page, '/teams');
		await page.getByRole('button', { name: 'New team' }).click();
		const name = 'Team' + 'x'.repeat(46) + testInfo.project.name.slice(0, 10);
		await dialog(page).getByLabel('Name').fill(name);
		await dialog(page).getByRole('button', { name: 'Create team' }).click();
		await expect(page.getByRole('heading', { name, exact: true })).toBeVisible();
		await expectFits(page, testInfo, 'team-settings');
		await page.getByRole('button', { name: 'Delete team' }).click();
		await expect(dialog(page)).toBeVisible();
		await expectFits(page, testInfo, 'team-confirm');
		await dialog(page).getByRole('button', { name: 'Delete', exact: true }).click();
		await expect(page).toHaveURL('/teams');
	});

	test('whiteboard tools and note editor', async ({ page }, testInfo) => {
		await visit(page, '/');
		await page.getByRole('button', { name: 'Open the whiteboard to edit it' }).click();
		if (page.viewportSize()!.width < 640) {
			const boards = dialog(page).getByRole('combobox', { name: 'Whiteboard', exact: true });
			await boards.tap();
			await page.getByRole('option', { name: 'Personal' }).tap();
		}
		await openActions(page, 'Whiteboard tools');
		await expect(page.getByRole('button', { name: 'Add note' })).toBeVisible();
		await expectFits(page, testInfo, 'whiteboard');
		await page.getByRole('button', { name: 'Add note' }).click();
		await dialog(page).getByLabel('Note', { exact: true }).fill(LONG_WORD);
		await expectFits(page, testInfo, 'whiteboard-note');
		await dialog(page).getByRole('button', { name: 'Cancel' }).click();
		const viewport = page.viewportSize()!;
		await page.setViewportSize({ width: viewport.height, height: viewport.width });
		await openActions(page, 'Whiteboard tools');
		await page.getByRole('button', { name: 'Search a task to add' }).tap();
		const search = page.getByRole('search');
		await search.getByRole('textbox').fill(keys.project);
		const last = search.getByRole('button').last();
		await last.scrollIntoViewIfNeeded();
		await expect(last).toBeInViewport({ ratio: 1 });
		await openActions(page, 'Whiteboard tools');
		await page.getByRole('button', { name: 'Stamp', exact: true }).tap();
		await expect(search).toBeHidden();
		await expect(page.getByRole('button', { name: 'New stamp' })).toBeVisible();
		await page.getByRole('button', { name: 'Close the whiteboard' }).click();
		await expect(dialog(page)).toBeHidden();
	});

	test('short landscape navigation keeps projects and settings reachable', async ({
		page
	}, testInfo) => {
		const { width, height } = testInfo.project.use.viewport!;
		await page.setViewportSize({ width: Math.min(height, 1000), height: width });
		await visit(page, '/');
		await openNav(page);
		const nav = page.getByRole('dialog', { name: 'Navigation' });
		await nav
			.getByRole('link', { name: /Storefront/ })
			.first()
			.tap();
		await expect(page).toHaveURL(/\/projects\//);
		await openNav(page);
		await nav.getByRole('button', { name: 'Reminders' }).tap();
		await expect(page.getByText('No reminders due')).toBeInViewport();
		await page.keyboard.press('Escape');
		await nav.getByRole('link', { name: 'Settings', exact: true }).last().tap();
		await expect(page).toHaveURL('/settings');
	});

	test('mobile navigation sheet', async ({ page }, testInfo) => {
		await visit(page, '/');
		await openNav(page);
		await expectFits(page, testInfo, 'nav-sheet');
	});

	test('quick jump', async ({ page }, testInfo) => {
		await visit(page, '/');
		if (await page.getByRole('button', { name: 'Open navigation' }).isVisible())
			await openNav(page);
		await page.getByRole('button', { name: /Jump to ticket/ }).click();
		await expect(page.getByRole('combobox', { name: 'Jump to ticket' })).toBeVisible();
		await page.getByRole('combobox', { name: 'Jump to ticket' }).fill(LONG_WORD);
		await expectFits(page, testInfo, 'quick-jump');
		await page.getByRole('combobox', { name: 'Jump to ticket' }).fill('SHOP');
		await expect(page.getByRole('listbox')).toBeVisible();
		await expectFits(page, testInfo, 'quick-jump-results');
	});

	test('create project', async ({ page }, testInfo) => {
		await visit(page, '/');
		const narrow = await page.getByRole('button', { name: 'Open navigation' }).isVisible();
		if (narrow) await openNav(page);
		await page.getByRole('button', { name: 'New project' }).last().click();
		await expect(page.getByRole('dialog', { name: 'New project' })).toBeVisible();
		await expectFits(page, testInfo, 'create-project');
	});

	test('profile dialog', async ({ page }, testInfo) => {
		await visit(page, '/settings');
		await page.getByRole('button', { name: 'Edit profile' }).click();
		await expect(dialog(page)).toBeVisible();
		await expectFits(page, testInfo, 'profile');
	});

	test('ticketing connection dialog', async ({ page }, testInfo) => {
		await visit(page, '/settings/ticketing');
		await page
			.getByRole('button', { name: /new connection/i })
			.first()
			.click();
		await expect(dialog(page)).toBeVisible();
		await expectFits(page, testInfo, 'connection-new');
		await page.keyboard.press('Escape');
		const actions = page.getByRole('button', { name: /^Actions for / }).first();
		if (await actions.isVisible()) await actions.tap();
		const edit = page.getByRole('button', { name: /^Edit / }).first();
		if (await edit.count()) {
			await edit.click();
			await expect(dialog(page)).toBeVisible();
			await expectFits(page, testInfo, 'connection-edit');
		}
	});

	test('new and edit epic', async ({ page }, testInfo) => {
		await visit(page, `/projects/${keys.teamSlug}/${keys.project}`);
		await openActions(page, 'Project actions');
		await page.getByRole('button', { name: 'New epic' }).click();
		await expect(dialog(page)).toBeVisible();
		await expectFits(page, testInfo, 'epic-new');
		await dialog(page).getByLabel('Title').fill(LONG_WORD);
		await expectFits(page, testInfo, 'epic-new-long');
		const viewport = page.viewportSize()!;
		if (viewport.width < 640) {
			await page.setViewportSize({ width: 768, height: viewport.width });
			await expect(dialog(page).getByLabel('Title')).toHaveValue(LONG_WORD);
			await page.setViewportSize(viewport);
		}
		await page.keyboard.press('Escape');

		await visit(page, epicUrl());
		await openActions(page, 'Epic actions');
		await page.getByRole('button', { name: 'Edit', exact: true }).click();
		await expect(dialog(page)).toBeVisible();
		await expectFits(page, testInfo, 'epic-edit');
	});

	test('project specs dialog and spec editor', async ({ page }, testInfo) => {
		await visit(page, `/projects/${keys.teamSlug}/${keys.project}`);
		await openActions(page, 'Project actions');
		await page.getByRole('button', { name: /^Specs/ }).click();
		await expect(dialog(page)).toBeVisible();
		await expect(dialog(page).getByText('Project fixture').first()).toBeVisible();
		await expectFits(page, testInfo, 'project-specs');
		await dialog(page)
			.getByRole('button', { name: /Add spec/ })
			.click();
		await expect(dialog(page).getByRole('tab', { name: 'Write' })).toBeVisible();
		await expectFits(page, testInfo, 'project-spec-new');
		await dialog(page).getByLabel('Title').fill('Mobile project spec');
		const submitted = page.waitForResponse(
			(response) =>
				response.request().method() === 'POST' && response.url() === BASE_URL + '/api/v1/specs'
		);
		await dialog(page).getByRole('button', { name: 'Add spec', exact: true }).click();
		const response = await submitted;
		expect(response.status()).toBe(201);
		const { id } = await response.json();
		try {
			await expect(page).toHaveURL((url) => url.searchParams.get('spec') === id);
		} finally {
			await page.request.delete('/api/v1/specs/' + id, { headers: bearerHeaders() });
		}
	});

	test('spec editor new, edit, preview and read mode', async ({ page }, testInfo) => {
		await visit(page, epicUrl());
		if (await page.getByRole('button', { name: 'Specs actions' }).isVisible())
			await openActions(page, 'Specs actions');
		await page.getByRole('button', { name: 'Spec', exact: true }).click();
		await expect(dialog(page).getByRole('tab', { name: 'Write' })).toBeVisible();
		await expectFits(page, testInfo, 'spec-new');
		await page.keyboard.press('Escape');

		const fixture = page.getByRole('link', { name: /Responsive fixture/ }).first();
		await fixture.click();
		await expect(fixture).toHaveAttribute('aria-current', 'true');
		await openActions(page, 'Spec actions');
		await page.getByRole('button', { name: 'Edit spec' }).click();
		await expect(dialog(page).getByRole('tab', { name: 'Write' })).toBeVisible();
		await expectFits(page, testInfo, 'spec-edit');
		await dialog(page).getByRole('tab', { name: 'Preview' }).click();
		await expectFits(page, testInfo, 'spec-edit-preview');
		await page.keyboard.press('Escape');

		await openActions(page, 'Spec actions');
		await page.getByRole('button', { name: 'Read mode' }).click();
		await expect(dialog(page)).toBeVisible();
		await expectFits(page, testInfo, 'spec-read-mode');
	});

	test('diagram zoom', async ({ page }, testInfo) => {
		await visit(page, epicUrl());
		await page
			.getByRole('link', { name: /Responsive fixture/ })
			.first()
			.click();
		const figure = page.locator('figure.md-mermaid[data-state="ready"]').first();
		await expect(figure).toBeVisible({ timeout: 20_000 });
		await figure.click();
		await expect(page.getByRole('dialog', { name: /diagram/i })).toBeVisible();
		await expectFits(page, testInfo, 'diagram-zoom');
	});

	test('threads, new thread and thread detail', async ({ page }, testInfo) => {
		await visit(page, epicUrl());
		await openActions(page, 'Epic actions');
		await page.getByRole('button', { name: /^Threads/ }).click();
		await expect(dialog(page)).toBeVisible();
		await expectFits(page, testInfo, 'threads');
		const thread = dialog(page)
			.getByRole('button', { name: /Which provider/ })
			.first();
		await thread.click();
		await expectFits(page, testInfo, 'thread-detail');
		await page.keyboard.press('Escape');
		await page.keyboard.press('Escape');

		await openActions(page, 'Epic actions');
		await page.getByRole('button', { name: 'New thread' }).click();
		await expect(dialog(page)).toBeVisible();
		await expectFits(page, testInfo, 'thread-new');
	});

	test('link ticket dialog', async ({ page }, testInfo) => {
		await visit(page, epicUrl());
		await openActions(page, 'Epic actions');
		await page
			.getByRole('button', { name: /Link ticket|^Ticket/ })
			.first()
			.click();
		await expect(dialog(page)).toBeVisible();
		await expectFits(page, testInfo, 'link-ticket-epic');
		await page.keyboard.press('Escape');
		await visit(page, taskUrl());
		await taskEditAction(page, 'Link ticket');
		await expect(dialog(page)).toBeVisible();
		await expectFits(page, testInfo, 'link-ticket-task');
	});

	test('new task, with long content', async ({ page }, testInfo) => {
		await visit(page, epicUrl());
		const create = page.getByRole('button', { name: 'New task' });
		if (page.viewportSize()!.width < 640) await expect(create).toBeHidden();
		await openActions(page, 'Epic actions');
		await expectFits(page, testInfo, 'epic-actions');
		await create.tap();
		await expect(dialog(page)).toBeVisible();
		await expectFits(page, testInfo, 'task-new');
		const d = dialog(page);
		await d.getByLabel('Title').fill(LONG_WORD);
		await d.getByLabel('Summary').fill(LONG_WORD);
		await d.locator('.cm-content').first().click();
		await page.keyboard.type(LONG_WORD);
		await expectFits(page, testInfo, 'task-new-long');
		await openActions(page, 'Formatting options');
		await page.getByRole('button', { name: 'Bold', exact: true }).tap();
		await expect(d.locator('.cm-content').first()).toContainText('**');
	});

	test('edit task, with long content', async ({ page }, testInfo) => {
		await visit(page, taskUrl());
		await taskEditAction(page, 'Edit task');
		await expect(dialog(page)).toBeVisible();
		await expectFits(page, testInfo, 'task-edit');
		const d = dialog(page);
		await d.getByLabel('Title').fill(LONG_WORD);
		await d.locator('.cm-content').first().click();
		await page.keyboard.type(LONG_WORD);
		await expectFits(page, testInfo, 'task-edit-long');
	});

	test('cancel task, archive epic and delete confirmations', async ({ page }, testInfo) => {
		await visit(page, taskUrl());
		await openActions(page, 'Task actions');
		await page.getByRole('button', { name: 'Cancel task' }).click();
		await expect(dialog(page)).toBeVisible();
		await expectFits(page, testInfo, 'cancel-task');
		await page.keyboard.press('Escape');
		await openActions(page, 'Task actions');
		await page.getByRole('button', { name: /^Delete task/ }).click();
		await expect(dialog(page)).toBeVisible();
		await expectFits(page, testInfo, 'delete-task');

		await visit(page, epicUrl());
		await openActions(page, 'Epic actions');
		await page.getByRole('button', { name: 'Archive' }).click();
		await expect(dialog(page)).toBeVisible();
		await expectFits(page, testInfo, 'archive-epic');
		await page.keyboard.press('Escape');
		await openActions(page, 'Epic actions');
		await page.getByRole('button', { name: /^Delete epic/ }).click();
		await expect(dialog(page)).toBeVisible();
		await expectFits(page, testInfo, 'delete-epic');
	});

	test('stage status menus', async ({ page }, testInfo) => {
		await visit(page, epicUrl());
		await page
			.getByRole('button', { name: /^Change status of/ })
			.first()
			.click();
		await expect(page.getByRole('menu')).toBeVisible();
		await expectFits(page, testInfo, 'status-menu');
		await page.keyboard.press('Escape');

		await visit(page, taskUrl());
		const controls = page.getByRole(page.viewportSize()!.width < 640 ? 'combobox' : 'radiogroup', {
			name: /status$/
		});
		await expect(controls).toHaveCount(3);
		await controls.first().scrollIntoViewIfNeeded();
		await expectFits(page, testInfo, 'stage-status-control');
		await openActions(page, 'Task actions');
		await page.getByRole('button', { name: 'Remind me', exact: true }).tap();
		await page.getByRole('menuitem', { name: 'Custom…' }).tap();
		await expect(dialog(page).getByLabel('Remind me at')).toBeVisible();
		await expectFits(page, testInfo, 'custom-reminder');
	});
});
