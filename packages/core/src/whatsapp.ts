/** WhatsApp needs the country code and digits only. A local number is taken as Nigerian. */
export function whatsAppNumber(phone: string): string | null {
  const digits = phone.replace(/\D/g, '')
  if (phone.trim().startsWith('+')) return digits.length >= 8 ? digits : null
  if (/^0\d{10}$/.test(digits)) return `234${digits.slice(1)}`
  if (/^234\d{10}$/.test(digits)) return digits
  return null
}

/** Without a usable number, WhatsApp opens and asks who to send it to. */
export const whatsAppLink = (phone: string, message: string) =>
  `https://wa.me/${whatsAppNumber(phone) ?? ''}?text=${encodeURIComponent(message)}`
