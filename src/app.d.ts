// See https://svelte.dev/docs/kit/types#app.d.ts
// for information about these interfaces
import type { Viewer } from '#lib/server/core/viewer.ts';

declare global {
	namespace App {
		// interface Error {}
		interface Locals {
			viewer: Viewer | null;
			restAuth: 'session' | 'bearer' | null;
		}
		// interface PageData {}
		// interface PageState {}
		// interface Platform {}
	}
}

export {};
