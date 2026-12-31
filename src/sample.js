// Made-up rides so the preview can show a used log. Never included in the hosted build or saved.
const plan = [[52, 30, 9.6, 66, 128, 9], [50, 30, 10.1, 68, 131, 11], [45, 30, 10.4, 69, 134, 12], [43, 45, 15.2, 67, 133, 15],
  [38, 30, 10.9, 70, 135, 14], [24, 30, 10.6, 69, 137, 14], [22, 30, 11.2, 72, 138, 16], [17, 45, 16.4, 71, 136, 19],
  [15, 30, 11.6, 74, 139, 17], [10, 30, 11.5, 73, 137, 16], [8, 45, 17.1, 73, 138, 22], [6, 30, 11.9, 75, 140, 18], [1, 30, 12.2, 77, 141, 19]];
export const sampleRides = () => plan.map(([daysAgo, minutes, distanceKm, avgRpm, avgBpm, hardMinutes]) => ({
  endedAt: new Date(Date.now() - daysAgo * 86400000).toISOString(),
  minutes, plannedMinutes: minutes, distanceKm, avgRpm, avgBpm, peakBpm: avgBpm + 24, hardMinutes, desk: false,
}));
