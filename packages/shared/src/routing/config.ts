// All tunable weights for hospital routing. Pure data — no side effects.
export const ROUTING = {
  ambulanceSpeedKmh: 35,
  straightLineFactor: 1.4,
  candidateRadiusKm: 40,
  candidatesKept: 6,
  offerWaveSize: 3,
  offerWindowSec: 45,
  offerRadiusKm: 15,
  noAcceptFlagSec: 60,
  urgentFlagSec: 90,
  heartbeatIntervalSec: 60,
  heartbeatStaleMin: 5,
  goldenHourMin: 60,
  platinumMin: 30,
  roadCheckMeters: 60,

  readinessPenalty: {
    ctOff: 8,
    noIcu: 12,
    otOff: 10,
    bloodOff: 5,
    specialistMissing: 15,
    pmRahatOff: 2,
  },

  hazardZone: {
    advisoryMin: 3,
    slowMin: 8,
  },

  roadPenalty: {
    accident: 6,
    accidentMaxAgeMin: 120,
    hazardEach: 0.5,
    hazardCap: 4,
  },

  replan: {
    suggestGainMin: 4,
    cooldownSec: 20,
    suggestDismissSec: 15,
  },

  traffic: {
    peakFactor: 1.35,
    normalFactor: 1.0,
    weekendFactor: 0.95,
    peaks: [
      [8, 10],
      [17, 20],
    ] as [number, number][],
  },
} as const;

export const TRAFFIC_LABEL = 'Estimated traffic';
