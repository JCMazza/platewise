import { plainDigits } from '@platewise/core';
import { z } from 'zod';

export const barcodeSchema = z.string().transform(plainDigits).pipe(z.string().regex(/^\d{8,14}$/, 'Expected an EAN or UPC barcode'));
