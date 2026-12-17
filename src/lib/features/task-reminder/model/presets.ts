export type ReminderPreset = '2h' | '6h' | 'tomorrow' | 'next-week';

export const PRESET_LABELS: Record<ReminderPreset, string> = {
	'2h': 'In 2 hours',
	'6h': 'In 6 hours',
	tomorrow: 'Tomorrow, 9:00',
	'next-week': 'Next week (Monday 9:00)'
};

const HOUR_MS = 60 * 60 * 1000;

export function presetTime(preset: ReminderPreset, now: Date): Date {
	if (preset === '2h') return new Date(now.getTime() + 2 * HOUR_MS);
	if (preset === '6h') return new Date(now.getTime() + 6 * HOUR_MS);
	if (preset === 'tomorrow') return atNine(now, 1);
	// getDay() is 0 on Sunday; a Monday skips a full week.
	return atNine(now, (8 - now.getDay()) % 7 || 7);
}

function atNine(from: Date, daysAhead: number): Date {
	return new Date(from.getFullYear(), from.getMonth(), from.getDate() + daysAhead, 9, 0, 0, 0);
}

/** Value for a `datetime-local` input, in the browser's local time. */
export function toLocalInput(date: Date): string {
	const pad = (n: number) => String(n).padStart(2, '0');
	return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}
