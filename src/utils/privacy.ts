/** Gaussian DP noise scale σ = sqrt(2 ln(1.25/δ)) / ε, or null when ε is invalid. */
export function differentialPrivacySigma(epsilonDP: number, deltaDP = 1e-5): number | null {
  if (!Number.isFinite(epsilonDP) || epsilonDP <= 0) return null;
  if (!Number.isFinite(deltaDP) || deltaDP <= 0 || deltaDP >= 1) return null;
  return Math.sqrt(2 * Math.log(1.25 / deltaDP)) / epsilonDP;
}

export function formatDifferentialPrivacySigma(epsilonDP: number, deltaDP = 1e-5): string {
  const sigma = differentialPrivacySigma(epsilonDP, deltaDP);
  return sigma === null ? 'n/a' : sigma.toFixed(3);
}
