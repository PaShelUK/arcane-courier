// Prototype looks, picked with ?look=. Once Paul chooses, keep one and delete the rest.
const LOOKS = {
  rich: { low: false, ink: 0, fogAt: 0.0125, horizon: 0x24405a, zenith: 0x060d18, mist: 0x4f86a0, moon: 0xa9ccf5, moonPower: 2.6, sky: 0x6c93bd, slate: [0.9, 1, 1.35], shade: [0.02, 0.05, 0.09] },
  chase: { low: true, ink: 0, fogAt: 0.0115, horizon: 0x2c5068, zenith: 0x050b16, mist: 0x5c97a8, moon: 0xb4d6ff, moonPower: 3.2, sky: 0x5f8ab5, slate: [0.9, 1, 1.35], shade: [0.0, 0.04, 0.08] },
  ink: { low: true, ink: 1, fogAt: 0.0105, horizon: 0x503a6c, zenith: 0x120d2a, mist: 0x8a6fb0, moon: 0xd8d0ff, moonPower: 3.4, sky: 0x7d78c4, slate: [1.05, 0.95, 1.5], shade: [0.07, 0.02, 0.12] },
};
export const LOOK = LOOKS[import.meta.env.VITE_LOOK ?? new URLSearchParams(location.search).get('look')] ?? LOOKS.chase;
