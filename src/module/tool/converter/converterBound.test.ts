import { describe, expect, it } from "vitest";
import { ANGLE_UNIT_LIST, convertAngle } from "./angleConverter";
import { AREA_UNIT_LIST, convertArea } from "./areaConverter";
import { convertDataStorage, DATA_STORAGE_UNIT_LIST } from "./dataStorageConverter";
import { convertEnergy, ENERGY_UNIT_LIST } from "./energyConverter";
import { convertFuelEconomy, FUEL_ECONOMY_UNIT_LIST } from "./fuelEconomyConverter";
import { convertPower, POWER_UNIT_LIST } from "./powerConverter";
import { convertPressure, PRESSURE_UNIT_LIST } from "./pressureConverter";
import { convertSpeed, SPEED_UNIT_LIST } from "./speedConverter";
import { convertTemperature, TEMPERATURE_UNIT_LIST } from "./temperatureConverter";
import { convertVolume, VOLUME_UNIT_LIST } from "./volumeConverter";

// The shared arithmetic bounds (48 integer digits, 100 fractional digits, no zero shown for a nonzero input) must hold for
// every ordered unit pair of every converter at both ends of the accepted input range. The limits below are the frozen
// specification values, not read from production constants.
const LARGEST = `${"9".repeat(30)}.${"9".repeat(24)}`;
const SMALLEST = `0.${"0".repeat(23)}1`;
const DISPLAY = /^-?(\d{1,48})(\.\d{1,100})?$/;

interface Conversion {
    ok: boolean;
    text?: string;
    code?: string;
}

interface Domain {
    name: string;
    unit: readonly { id: string }[];
    convert: (raw: string, from: string, to: string) => Conversion;
}

const DOMAIN: Domain[] = [
    { name: "temperature", unit: TEMPERATURE_UNIT_LIST, convert: (raw, from, to) => convertTemperature(raw, from as never, to as never) },
    { name: "volume", unit: VOLUME_UNIT_LIST, convert: (raw, from, to) => convertVolume(raw, from as never, to as never) },
    { name: "area", unit: AREA_UNIT_LIST, convert: (raw, from, to) => convertArea(raw, from as never, to as never) },
    { name: "speed", unit: SPEED_UNIT_LIST, convert: (raw, from, to) => convertSpeed(raw, from as never, to as never) },
    { name: "data storage", unit: DATA_STORAGE_UNIT_LIST, convert: (raw, from, to) => convertDataStorage(raw, from as never, to as never) },
    { name: "pressure", unit: PRESSURE_UNIT_LIST, convert: (raw, from, to) => convertPressure(raw, from as never, to as never) },
    { name: "energy", unit: ENERGY_UNIT_LIST, convert: (raw, from, to) => convertEnergy(raw, from as never, to as never) },
    { name: "power", unit: POWER_UNIT_LIST, convert: (raw, from, to) => convertPower(raw, from as never, to as never) },
    { name: "fuel economy", unit: FUEL_ECONOMY_UNIT_LIST, convert: (raw, from, to) => convertFuelEconomy(raw, from as never, to as never) },
    { name: "angle", unit: ANGLE_UNIT_LIST, convert: (raw, from, to) => convertAngle(raw, from as never, to as never) },
];

describe("converter family result bounds across every ordered unit pair", () => {
    it("covers the 627 ordered pairs of the ten converters, keeping the 422 pairs of the v0.7.0 five, the 486 of six, the 550 of seven, the 575 of eight and the 591 of nine", () => {
        const count = DOMAIN.map(domain => domain.unit.length ** 2);
        expect(count).toEqual([9, 144, 100, 25, 144, 64, 64, 25, 16, 36]);
        expect(count.slice(0, 5).reduce((sum, one) => sum + one, 0)).toBe(422);
        expect(count.slice(0, 6).reduce((sum, one) => sum + one, 0)).toBe(486);
        expect(count.slice(0, 7).reduce((sum, one) => sum + one, 0)).toBe(550);
        expect(count.slice(0, 8).reduce((sum, one) => sum + one, 0)).toBe(575);
        expect(count.slice(0, 9).reduce((sum, one) => sum + one, 0)).toBe(591);
        expect(count.reduce((sum, one) => sum + one, 0)).toBe(627);
    });

    describe.each(DOMAIN)("$name", domain => {
        it.each([["largest", LARGEST], ["smallest", SMALLEST]])("converts the %s accepted input between every pair within the display bounds", (_name, raw) => {
            for (const from of domain.unit) {
                for (const to of domain.unit) {
                    const result = domain.convert(raw, from.id, to.id);
                    expect(result, `${from.id} -> ${to.id}`).toMatchObject({ ok: true });
                    expect(result.text, `${from.id} -> ${to.id}`).toMatch(DISPLAY);
                    // A nonzero input never displays as zero, and a typed overflow is never produced for accepted input.
                    expect(result.text, `${from.id} -> ${to.id}`).not.toMatch(/^-?0(\.0*)?$/);
                }
            }
        });
    });

    // Energy, Power and Angle are the signed members of the new converters: their negative extrema obey the same bounds.
    describe.each(["energy", "power", "angle"])("%s", name => {
        it.each([["largest negative", `-${LARGEST}`], ["smallest negative", `-${SMALLEST}`]])("converts the %s accepted input between every pair within the display bounds", (_name, raw) => {
            const signed = DOMAIN.find(domain => domain.name === name)!;
            for (const from of signed.unit) {
                for (const to of signed.unit) {
                    const result = signed.convert(raw, from.id, to.id);
                    expect(result, `${from.id} -> ${to.id}`).toMatchObject({ ok: true });
                    expect(result.text, `${from.id} -> ${to.id}`).toMatch(/^-(\d{1,48})(\.\d{1,100})?$/);
                    expect(result.text, `${from.id} -> ${to.id}`).not.toMatch(/^-?0(\.0*)?$/);
                }
            }
        });
    });

    // Fuel economy accepts only positive values and is reciprocal between efficiency and consumption.
    describe("fuel economy", () => {
        const fuel = DOMAIN.find(domain => domain.name === "fuel economy")!;
        const reciprocal = (from: string, to: string) => (from === "l-100km") !== (to === "l-100km");

        it.each([["largest negative", `-${LARGEST}`], ["smallest negative", `-${SMALLEST}`], ["zero", "0"], ["negative zero", "-0"]])("rejects the %s input in every pair, including identities", (_name, raw) => {
            for (const from of fuel.unit) {
                for (const to of fuel.unit) {
                    expect(fuel.convert(raw, from.id, to.id), `${from.id} -> ${to.id}`).toEqual({ ok: false, code: "non-positive-value", field: "value" });
                }
            }
        });

        // A reciprocal of a long power of two over a power of ten ends, but may need more than 100 fractional digits. The
        // integer part and rounded results stay inside the bounds; an over-long exact fraction is a typed error, never cut.
        it.each([
            ["2^99", "633825300114114700748351602688"],
            ["2^116 / 10^5", "830767497365572420564879412675.21536"],
            ["2^179 / 10^24", "766247770432944429179173513575.154591809369561091801088"],
            ["5^42", "227373675443232059478759765625"],
        ])("keeps the worst-case input %s within the display bounds or reports a typed range error on a reciprocal pair", (_name, raw) => {
            for (const from of fuel.unit) {
                for (const to of fuel.unit) {
                    const result = fuel.convert(raw, from.id, to.id);
                    if (result.ok) {
                        expect(result.text, `${from.id} -> ${to.id}`).toMatch(DISPLAY);
                        expect(result.text, `${from.id} -> ${to.id}`).not.toMatch(/^-?0(\.0*)?$/);
                    } else {
                        expect(result, `${from.id} -> ${to.id}`).toEqual({ ok: false, code: "result-out-of-range", field: "result" });
                        expect(reciprocal(from.id, to.id), `${from.id} -> ${to.id}`).toBe(true);
                    }
                }
            }
        });

        it("reaches the range error only beyond 100 fractional digits", () => {
            expect(fuel.convert("633825300114114700748351602688", "km-l", "l-100km")).toMatchObject({ ok: true });
            expect(fuel.convert("830767497365572420564879412675.21536", "km-l", "l-100km")).toEqual({ ok: false, code: "result-out-of-range", field: "result" });
        });
    });

    // Angle accepts zero and signed values; zero stays exact in every pair, and no accepted input reaches a range error or an
    // unresolved radian interval. Its signed extrema are covered by the signed block above.
    describe("angle", () => {
        const angle = DOMAIN.find(domain => domain.name === "angle")!;

        it.each([["zero", "0"], ["negative zero", "-0"]])("keeps the %s input exact in every pair", (_name, raw) => {
            for (const from of angle.unit) {
                for (const to of angle.unit) {
                    expect(angle.convert(raw, from.id, to.id), `${from.id} -> ${to.id}`).toEqual({ ok: true, text: "0", rounded: false });
                }
            }
        });

        it("keeps the largest result, in arcseconds, within the integer bound and the smallest, in turns, within the fractional bound", () => {
            expect(angle.convert(`-${LARGEST}`, "turn", "arcsec")).toEqual({ ok: true, text: "-1295999999999999999999999999999999999.999999999999999998704", rounded: false });
            const smallest = angle.convert(SMALLEST, "arcsec", "turn");
            expect(smallest).toMatchObject({ ok: true, rounded: true });
            expect(smallest.text).toBe(`0.${"0".repeat(30)}771604938271604938`);
        });
    });
});
