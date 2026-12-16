import { z } from 'zod';
import { STAMP_COLORS, STAMP_LABEL_MAX, STAMP_SIZES } from '../constants.ts';

export const BOARD_TEXT_MAX = 2000;

const coordinate = z.number().finite();

export const BOARD_SIZE_MIN = { width: 160, height: 64 };
export const BOARD_SIZE_MAX = 1200;

export const boardRef = z.string().min(1).describe("'personal' (default) or a team id");

export const boardNoteSchema = z.object({
	text: z.string().trim().min(1).max(BOARD_TEXT_MAX),
	x: coordinate.optional(),
	y: coordinate.optional()
});

const stampLabel = z.string().trim().min(1).max(STAMP_LABEL_MAX);
const stampColor = z.enum(STAMP_COLORS);
const stampSize = z.enum(STAMP_SIZES);

export const savedStampSchema = z.object({ label: stampLabel, color: stampColor });

export const boardStampSchema = savedStampSchema.extend({
	size: stampSize.optional(),
	x: coordinate.optional(),
	y: coordinate.optional()
});

export const BOARD_ZOOM_MAX = 4;

export const boardViewSchema = z.object({
	x: coordinate,
	y: coordinate,
	zoom: z.number().finite().positive().max(BOARD_ZOOM_MAX)
});

export const boardItemPatchSchema = z.object({
	text: z.string().trim().min(1).max(BOARD_TEXT_MAX).optional(),
	color: stampColor.optional(),
	size: stampSize.optional(),
	x: coordinate.optional(),
	y: coordinate.optional(),
	width: z.number().min(BOARD_SIZE_MIN.width).max(BOARD_SIZE_MAX).optional(),
	height: z.number().min(BOARD_SIZE_MIN.height).max(BOARD_SIZE_MAX).optional()
});

export const boardPositionSchema = z.object({ x: coordinate.optional(), y: coordinate.optional() });

export type BoardNoteInput = z.infer<typeof boardNoteSchema>;
export type SavedStampInput = z.infer<typeof savedStampSchema>;
export type BoardView = z.infer<typeof boardViewSchema>;
export type BoardStampInput = z.infer<typeof boardStampSchema>;
export type BoardItemPatch = z.infer<typeof boardItemPatchSchema>;
export type BoardPosition = z.infer<typeof boardPositionSchema>;
