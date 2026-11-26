export const sanitizePostgrestFilterValue = (value: string | null | undefined): string => {
  return String(value || '')
    .replace(/[,()*\\]/g, '')
    .replace(/[\r\n\0]/g, '')
    .trim();
};

export const sanitizePostgrestLikeValue = (value: string | null | undefined): string => {
  return sanitizePostgrestFilterValue(value).replace(/[%_]/g, '');
};
