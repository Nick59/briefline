import { z } from 'zod';

export const artifactNameSchema = z
	.string()
	.regex(/^[\w.-]{1,100}$/)
	.describe('Letters, digits, _ . - only, up to 100 characters');
