interface TurnstileApi {
	render(el: HTMLElement, options: { sitekey: string; action: string }): string;
	remove(id: string): void;
}

declare global {
	interface Window {
		turnstile?: TurnstileApi;
	}
}

let loading: Promise<TurnstileApi> | null = null;

export function loadTurnstile(): Promise<TurnstileApi> {
	loading ??= new Promise((resolve, reject) => {
		const script = document.createElement('script');
		script.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
		script.async = true;
		script.onload = () => resolve(window.turnstile!);
		script.onerror = () => {
			loading = null;
			reject(new Error('Turnstile failed to load'));
		};
		document.head.appendChild(script);
	});
	return loading;
}
