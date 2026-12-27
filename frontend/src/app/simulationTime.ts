export function simulationTime(seconds: number) {
  const total = (8 * 3600 + Math.max(0, Math.floor(seconds))) % 86400

  return [
    Math.floor(total / 3600),
    Math.floor((total % 3600) / 60),
    total % 60,
  ].map(value => String(value).padStart(2, '0')).join(':')
}
