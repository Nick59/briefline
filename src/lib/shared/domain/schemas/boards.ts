import { z } from 'zod';
import { BOARD_BADGES } from '../constants.ts';

export const BOARD_TEXT_MAX = 2000;

const coordinate = z.number().finite();

export const boardRef = z.string().min(1).describe("'personal' (default) or a team id");

export const boardNoteSchema = z.object({
	text: z.string().trim().min(1).max(BOARD_TEXT_MAX),
	x: coordinate.optional(),
	y: coordinate.optional()
});

export const boardBadgeSchema = z.object({
	badge: z.enum(BOARD_BADGES),
	x: coordinate.optional(),
	y: coordinate.optional()
});

export const boardItemPatchSchema = z.object({
	text: z.string().trim().min(1).max(BOARD_TEXT_MAX).optional(),
	x: coordinate.optional(),
	y: coordinate.optional()
});

export const boardPositionSchema = z.object({ x: coordinate.optional(), y: coordinate.optional() });

export type BoardNoteInput = z.infer<typeof boardNoteSchema>;
export type BoardBadgeInput = z.infer<typeof boardBadgeSchema>;
export type BoardItemPatch = z.infer<typeof boardItemPatchSchema>;
export type BoardPosition = z.infer<typeof boardPositionSchema>;
