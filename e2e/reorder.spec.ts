import { expect, test, type APIRequestContext, type Page } from '@playwright/test';
import type { EpicDetail, Project } from '../src/lib/shared/domain/types.ts';
import { BASE_URL } from './env.ts';
import { bearerHeaders } from './oauth.ts';

async function seed(api: APIRequestContext, key: string) {
	const project = await api.put('/api/v1/projects', { data: { key, name: 'Ordering fixture' } });
	expect(project.ok()).toBeTruthy();
	const { key: projectKey, teamSlug } = (await project.json()) as Project;

	const createEpic = async (title: string, tasks: { title: string }[]) => {
		const response = await api.post(`/api/v1/projects/${projectKey}/epics`, {
			data: { title, tasks }
		});
		expect(response.ok()).toBeTruthy();
		const { key: epicKey } = (await response.json()) as EpicDetail;
		const detail = await api.get(`/api/v1/epics/${epicKey}`);
		expect(detail.ok()).toBeTruthy();
		return (await detail.json()) as EpicDetail;
	};

	const source = await createEpic('Source epic', [
		{ title: 'First task' },
		{ title: 'Second task' }
	]);
	const destination = await createEpic('Destination epic', []);
	return { projectKey, teamSlug, source, destination };
}

async function move(page: Page, button: string, item: string) {
	await page.getByRole('main').getByRole('button', { name: button, exact: true }).tap();
	await page.getByRole('menuitem', { name: item, exact: true }).tap();
}

test('reorders tasks and epics and moves tasks across epics by touch', async ({
	page,
	playwright
}, testInfo) => {
	const api = await playwright.request.newContext({
		baseURL: BASE_URL,
		extraHTTPHeaders: bearerHeaders()
	});
	const key = `ORD${testInfo.project.name[0].toUpperCase()}`;
	try {
		const { projectKey, teamSlug, source, destination } = await seed(api, key);
		const path = `/projects/${teamSlug}/${projectKey}`;
		const [first, second] = source.tasks;

		await page.goto(`${path}/epics/${source.key}`);
		await page.waitForLoadState('networkidle');
		await move(page, `Change status of ${second.key}`, 'Move up');
		await expect
			.poll(async () => {
				const detail = await api.get(`/api/v1/epics/${source.key}`);
				return ((await detail.json()) as EpicDetail).tasks.map((task) => task.id);
			})
			.toEqual([second.id, first.id]);

		await page.goto(path);
		await page.waitForLoadState('networkidle');
		await move(page, 'Reorder Destination epic', 'Move up');
		await expect
			.poll(async () => {
				const project = await api.get(`/api/v1/projects/${projectKey}`);
				const detail = (await project.json()) as { epics: { id: string }[] };
				return detail.epics.map((epic) => epic.id);
			})
			.toEqual([destination.id, source.id]);

		await move(page, `Move ${second.key}`, 'Destination epic');
		await expect(
			page
				.getByRole('main')
				.getByRole('group', { name: 'Destination epic', exact: true })
				.getByRole('link', { name: /Second task/ })
		).toBeVisible();

		await page.reload();
		const groups = page.getByRole('main').locator('[data-epic-id]');
		await expect(groups.first()).toHaveAttribute('data-epic-id', destination.id);
		await expect(groups.first().getByRole('link', { name: /Second task/ })).toBeVisible();
		await expect(groups.last().getByRole('link', { name: /First task/ })).toBeVisible();
	} finally {
		await api.delete(`/api/v1/projects/${key}`);
		await api.dispose();
	}
});
