import { z } from 'zod';

export const barcodeSchema = z.string().regex(/^\d{8,14}$/, 'Expected an EAN or UPC barcode');
