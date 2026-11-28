export function isVerified(data: {
  verified_date?: Date;
  duration_min_actual?: number;
  cost_yen_actual?: number;
}): boolean {
  return (
    data.verified_date !== undefined &&
    data.duration_min_actual !== undefined &&
    data.cost_yen_actual !== undefined
  );
}

export function formatDate(d: Date): string {
  return d.toLocaleDateString('ja-JP', { year: 'numeric', month: 'long', day: 'numeric' });
}
