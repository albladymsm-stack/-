import { Currency } from "./types";

export const CURRENCY_CONFIG: Record<Currency, { rate: number; symbol: string; name: string }> = {
  USD: { rate: 0.266, symbol: "$", name: "USD" },
  SAR: { rate: 1, symbol: "ر.س", name: "SAR" },
  BHD: { rate: 0.1, symbol: "د.ب", name: "BHD" },
  KWD: { rate: 0.081, symbol: "د.ك", name: "KWD" },
  QAR: { rate: 0.97, symbol: "ر.ق", name: "QAR" },
  AED: { rate: 0.98, symbol: "د.إ", name: "AED" },
};
