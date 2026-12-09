import { z } from 'zod';
import { ANONYMOUS_ACTORS, INTERNAL_SOURCES } from '../actors.ts';
import { CODING_LEVELS, PROFILE_ROLES } from '../constants.ts';
import { text } from './common.ts';

const RESERVED_NAMES = new Set([...ANONYMOUS_ACTORS, ...INTERNAL_SOURCES, 'dashboard']);

export const userNameSchema = text(60)
	.min(1, 'Enter your name')
	.refine((name) => !name.includes(':'), 'The name cannot contain ":"')
	.refine((name) => !RESERVED_NAMES.has(name.toLowerCase()), 'That name is reserved');
export const userProfileSchema = z.object({
	name: userNameSchema.optional().describe('Display name; renames the user when it changes'),
	role: z.enum(PROFILE_ROLES),
	roleOther: text(80).optional().describe('Describes the role when role is "other"'),
	codingLevel: z.enum(CODING_LEVELS).describe('How comfortable the user is reading code'),
	language: text(60).optional().describe('Preferred language for briefs, e.g. English or French')
});

export const emailSchema = z.email('Enter a valid email address').trim().max(254);
export const PASSWORD_MAX = 200;
export const passwordSchema = z
	.string()
	.min(10, 'Use at least 10 characters')
	.max(PASSWORD_MAX, `Use at most ${PASSWORD_MAX} characters`);

export const signupSchema = z.object({ password: passwordSchema });

export type UserProfileInput = z.infer<typeof userProfileSchema>;

export type SignupInput = z.input<typeof signupSchema>;

export const teamNameSchema = text(60).min(1, 'Enter a team name');
export const inviteMaxUsesSchema = z.number().int().min(1).max(1000).nullable();
