import type { PageServerLoad } from './$types';
import { app } from '#lib/server/runtime.ts';

export const load: PageServerLoad = async () => ({ inbox: await app().inbox.list('dashboard') });
