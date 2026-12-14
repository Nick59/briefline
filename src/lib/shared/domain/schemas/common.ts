import { z } from 'zod';

export const text = (max: number) => z.string().trim().max(max);
export const isoDate = z.iso.date().describe('Date as YYYY-MM-DD');
export const nullableDate = isoDate.nullable().optional();
