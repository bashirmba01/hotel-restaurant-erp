import type { HotelRestaurantSettings } from '../types';

const SUFFIX_CURRENCIES = ['AED', 'SAR', 'QAR', 'OMR', 'KWD', 'BHD', 'AFN', 'TL', 'د.إ', 'ر.س', 'ر.ق', 'ر.ع', 'د.ك', 'د.ب', '؋'];

export const formatMoney = (
  amount: number | null | undefined,
  symbolOrSettings: string | Partial<HotelRestaurantSettings> = 'Rs.',
  forceDecimals?: number
): string => {
  if (amount === null || amount === undefined || isNaN(amount)) {
    amount = 0;
  }

  let symbol = 'Rs.';
  let position: 'prefix' | 'suffix' = 'prefix';

  if (typeof symbolOrSettings === 'string') {
    symbol = symbolOrSettings || 'Rs.';
    if (SUFFIX_CURRENCIES.includes(symbol.trim())) {
      position = 'suffix';
    }
  } else if (symbolOrSettings && typeof symbolOrSettings === 'object') {
    symbol = symbolOrSettings.currencySymbol || symbolOrSettings.defaultCurrency || 'Rs.';
    if (SUFFIX_CURRENCIES.includes(symbol.trim())) {
      position = 'suffix';
    }
  }

  // Round 14: standardize the rupee symbol to "Rs" (no trailing dot) so
  // amounts render as "Rs 1,078" — the old "Rs." dot rendered detached
  // ("Rs . 1, 078") in monospace money text.
  if (/^rs\.?$/i.test(symbol.trim())) symbol = 'Rs';

  const decimals = forceDecimals !== undefined 
    ? forceDecimals 
    : (amount % 1 !== 0 ? 2 : 0);

  const formatted = Number(amount).toLocaleString('en-US', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });

  return position === 'suffix' ? `${formatted} ${symbol}` : `${symbol} ${formatted}`;
};
