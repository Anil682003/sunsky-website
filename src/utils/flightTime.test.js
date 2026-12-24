import { describe, it, expect } from 'vitest';
import { journeyMinutes, legMinutes, layoverMinutes } from './flightTime';

const a = { departure: '2027-01-22T13:50', arrival: '2027-01-22T19:20', departureUtc: '2027-01-22T12:50:00.000Z', arrivalUtc: '2027-01-22T16:20:00.000Z' };
const b = { departure: '2027-01-22T22:00', arrival: '2027-01-22T23:20', departureUtc: '2027-01-22T19:00:00.000Z', arrivalUtc: '2027-01-22T20:20:00.000Z' };

describe('flightTime', () => {
  it('measures the journey between real instants, stopover included', () => {
    expect(journeyMinutes([a, b])).toBe(450);
    expect(legMinutes(a)).toBe(210);           // the clocks alone would say 330
    expect(layoverMinutes(a, b)).toBe(160);
  });
  it('states nothing when the instants are unknown, but still a stopover at one airport', () => {
    const bare = ({ departure, arrival }) => ({ departure, arrival, duration: 330 });
    expect(journeyMinutes([bare(a), bare(b)])).toBeNull();
    expect(legMinutes(null)).toBeNull();
    expect(layoverMinutes(bare(a), bare(b))).toBe(160);
  });
});
