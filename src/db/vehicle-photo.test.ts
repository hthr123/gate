import { describe, expect, test } from 'bun:test';
import { decodeVehiclePhoto } from './vehicles.ts';

describe('vehicle photo upload validation', () => {
  test('allows registration without a photo', () => {
    expect(decodeVehiclePhoto(undefined)).toBeNull();
  });

  test('preserves bytes with JPEG framing and canonical base64', () => {
    const framed = Buffer.from([0xff, 0xd8, 0x01, 0xff, 0xd9]);
    expect(decodeVehiclePhoto(framed.toString('base64'))).toEqual(framed);
  });

  test('rejects malformed encoding and non-JPEG content', () => {
    for (const value of ['data:image/jpeg;base64,/9j/2Q==', '/9j/2Q', 'PGh0bWw+']) {
      expect(() => decodeVehiclePhoto(value)).toThrow('Vehicle photo must be a JPEG');
    }
  });

  test('rejects a framed upload exceeding the storage limit', () => {
    const oversized = Buffer.alloc(1024 * 1024 + 1);
    oversized.set([0xff, 0xd8]);
    oversized.set([0xff, 0xd9], oversized.length - 2);
    expect(() => decodeVehiclePhoto(oversized.toString('base64'))).toThrow('Vehicle photo must be a JPEG');
  });
});
