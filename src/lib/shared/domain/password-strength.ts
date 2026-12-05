export const MIN_PASSWORD_SCORE = 3;

export interface PasswordStrength {
	score: 0 | 1 | 2 | 3 | 4;
	warning: string;
	suggestions: string[];
}

let zxcvbn: Promise<(password: string, userInputs: string[]) => PasswordStrength> | undefined;

// Loaded on first use: the dictionaries are large and the browser only needs them once someone types a password.
function load() {
	return (zxcvbn ??= (async () => {
		const [{ ZxcvbnFactory }, common, en] = await Promise.all([
			import('@zxcvbn-ts/core'),
			import('@zxcvbn-ts/language-common'),
			import('@zxcvbn-ts/language-en')
		]);
		const checker = new ZxcvbnFactory({
			graphs: common.adjacencyGraphs,
			dictionary: { ...common.dictionary, ...en.dictionary },
			translations: en.translations
		});
		return (password, userInputs) => {
			const { score, feedback } = checker.check(password, userInputs);
			return { score, warning: feedback.warning ?? '', suggestions: feedback.suggestions };
		};
	})());
}

export async function passwordStrength(
	password: string,
	userInputs: string[] = []
): Promise<PasswordStrength> {
	return (await load())(password, userInputs.filter(Boolean));
}

/** Why the password is too weak, or null when it is good enough. */
export async function weakPasswordReason(
	password: string,
	userInputs: string[] = []
): Promise<string | null> {
	const { score, warning, suggestions } = await passwordStrength(password, userInputs);
	if (score >= MIN_PASSWORD_SCORE) return null;
	return ['This password is too easy to guess.', warning && `${warning}.`, ...suggestions]
		.filter(Boolean)
		.join(' ');
}
