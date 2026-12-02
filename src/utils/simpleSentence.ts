export function isSimplePrimarySentence(sentence: string): boolean {
  const count = sentence.trim().split(/\s+/).length
  return count >= 3 && count <= 6 && !/[_{}\n]/.test(sentence)
    && !/\b(because|although|unless|whereas|however|wish)\b|\b(would have|had been)\b/i.test(sentence)
}
