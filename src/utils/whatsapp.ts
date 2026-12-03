export const cleanWhatsAppNumber = (phone: string, defaultCountryCode: string = '92'): string => {
  let cleaned = (phone || '').replace(/[^0-9]/g, '');
  if (!cleaned) return '';
  const countryCode = (defaultCountryCode || '92').replace(/[^0-9]/g, '') || '92';

  if (cleaned.startsWith('00')) {
    cleaned = cleaned.substring(2);
  } else if (cleaned.startsWith('0')) {
    cleaned = countryCode + cleaned.substring(1);
  }

  return cleaned;
};

export const createWhatsAppLink = (phone: string, message: string, defaultCountryCode: string = '92'): string => {
  const number = cleanWhatsAppNumber(phone, defaultCountryCode);
  if (!number) return '';
  return `https://wa.me/${number}?text=${encodeURIComponent(message)}`;
};
