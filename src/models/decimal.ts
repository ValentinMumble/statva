/**
 * A number typed by hand, with a decimal comma (12,5) or a dot (12.5): undefined when the text
 * is empty or not a number, never NaN.
 */
const parseDecimal = (text: string): number | undefined => {
  const trimmed = text.trim().replace(',', '.');
  if ('' === trimmed) return undefined;
  const value = Number(trimmed);

  return Number.isFinite(value) ? value : undefined;
};

export {parseDecimal};
