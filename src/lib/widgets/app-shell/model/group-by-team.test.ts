import { describe, expect, it } from 'vitest';
import { groupByTeam } from './group-by-team.ts';

const teams = [
	{ id: 'me', name: 'Mine' },
	{ id: 'acme', name: 'Acme' },
	{ id: 'empty', name: 'Empty' }
];
const project = (key: string, teamId: string) => ({ key, teamId });

describe('groupByTeam', () => {
	it('groups by team in team order and keeps the project order inside a group', () => {
		const groups = groupByTeam(
			[project('B', 'acme'), project('A', 'me'), project('C', 'acme'), project('D', 'me')],
			teams
		);
		expect(groups.map((g) => [g.name, g.projects.map((p) => p.key)])).toEqual([
			['Mine', ['A', 'D']],
			['Acme', ['B', 'C']]
		]);
	});

	it('leaves out teams without projects and projects of unknown teams', () => {
		expect(groupByTeam([project('A', 'gone')], teams)).toEqual([]);
	});
});
