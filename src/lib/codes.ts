export const isUserPublicId = (value?: string | null): boolean => {
  if (!value || typeof value !== 'string') return false;
  return /^\d{8}$/.test(value.trim());
};
