import type { ToolId } from "./type";
import type { RegisteredToolId } from "./registry";
import { AVIF_ENCODE_AXIS, AVIF_ENCODE_PIXELS } from "./image/imageAvif.workerType";
import { MAX_PIXEL_AREA, MAX_SOURCE_BYTES } from "./image/imageFile";
import { SVG_TRACE_MAX_PIXELS } from "./image/imageSvgTrace.workerType";

export interface ToolGuideSection {
    operationId?: readonly string[];
    heading: string;
    text: string;
    link?: { label: string; href: string };
}

export interface ToolGuide {
    instruction: string[];
    section: ToolGuideSection[];
    relatedToolId: ToolId[];
}

const privacy = "Your image is processed in this browser and is not uploaded. Site analytics and diagnostics never receive your files or results; the Privacy Policy lists what is collected. Keep the page open until processing and the download finish.";
const rasterSourceLimit = `${MAX_SOURCE_BYTES / 1024 ** 2} MiB and ${MAX_PIXEL_AREA / 1_000_000} megapixels`;
const avifEncodeLimit = `${AVIF_ENCODE_AXIS} pixels per side and ${AVIF_ENCODE_PIXELS} pixels total`;
const documentPrivacy = "Your PDF is processed in this browser and is not uploaded. Site analytics and diagnostics never receive your files or results; the Privacy Policy lists what is collected. Keep the page open until processing and the download finish.";
const documentFidelity = "Check the page order, size, rotation, text and appearance before sharing. Keep the original if you need bookmarks, attachments, metadata, interactive forms, accessibility tags or valid digital signatures. These features may be lost.";

/** Exact inputs shown in the worked examples; guideExample.test.tsx runs each one through the real tool logic. */
export const JSON_GUIDE_MEMBER = ["\"id\":12345678901234567890", "\"n\":1.50E+2", String.raw`"s":"\u00e9"`, "\"s\":2"];
export const JSON_GUIDE_EXAMPLE = `{${JSON_GUIDE_MEMBER.join(",")}}`;
export const COUNTER_GUIDE_DECOMPOSED = "e\u0301";
export const COUNTER_GUIDE_FAMILY = "\u{1F469}\u200D\u{1F469}\u200D\u{1F467}";
export const QR_GUIDE_EXAMPLE = "https://iworkhere.space/tool/qr-code-generator";

const guideById: Record<RegisteredToolId, ToolGuide> = {
    "slugify": {
        instruction: ["Type or paste a title.", "Check the URL slug below. It updates as you type.", "Edit the input if the result needs different wording."],
        section: [
            { heading: "Turn a title into a slug", text: "A slug is the readable part of a web address that identifies a page. Uppercase English letters become lowercase. Runs of spaces, punctuation and other characters outside a–z and 0–9 become one hyphen; leading and trailing hyphens are removed. Hello World! becomes hello-world, and Ready... Set / Go! becomes ready-set-go." },
            { heading: "ASCII handling and empty results", text: "This tool does not transliterate accented or non-Latin characters into Latin equivalents. For example, Café 東京 becomes caf. Empty input or unsupported-only input such as 東京 or !!! produces an empty slug. If you need those characters, type an English spelling instead." },
            { heading: "Check the destination", text: "The result is a text suggestion, not a uniqueness check. Different titles can produce the same slug; check existing names and the destination's URL rules before using it." },
        ],
        relatedToolId: ["html-text-extractor", "word-character-counter"],
    },
    "length-converter": {
        instruction: ["Enter a number in Value.", "Choose the original unit under From and the new unit under To.", "The result updates as you change the value or either unit."],
        section: [
            { heading: "Convert a length", text: "Use this tool to express the same length in another unit. From describes the value you entered; To describes the result. For example, Value 1 with From Meters (m) and To Feet (ft) displays 3.28084 ft. Switching To to Centimeters (cm) displays 100 cm." },
            { heading: "Supported length units", text: "Choose meters (m), kilometers (km), centimeters (cm), millimeters (mm), inches (inch), feet (ft), yards (yd) or miles (mile). Conversion goes through meters; an inch is 0.0254 meters and a mile is 1609.344 meters. Other length units are not available; use the Area Converter for areas and the Volume Converter for volumes." },
            { heading: "Rounding and numeric input", text: "Results show up to six decimal places. Very small values can round to zero. If you see “Invalid input: enter a number.”, check the Value field. “Result is out of range for this conversion.” means the converted number is too large to display." },
        ],
        relatedToolId: ["weight-converter", "calculator"],
    },
    "weight-converter": {
        instruction: ["Enter a number in Value.", "Choose the original unit under From and the new unit under To.", "The result updates as you change the value or either unit."],
        section: [
            { heading: "Convert a mass", text: "Although named Weight Converter, this tool converts mass units rather than physical force. From is the unit of the value you enter; To is the unit of the result. Value 1 with From Kilograms (kg) and To Pounds (lb) displays 2.204623 lb. Switching To to Grams (g) displays 1000 g." },
            { heading: "Supported mass units", text: "Choose grams (g), kilograms (kg), pounds (lb) or ounces (oz). Conversion goes through grams, using 453.59237 grams per pound and 28.349523125 grams per ounce. These are ordinary avoirdupois pounds and ounces, not troy units or fluid ounces. No other units or force conversions are offered." },
            { heading: "Rounding and numeric input", text: "Results show up to six decimal places. Very small values can round to zero. If you see “Invalid input: enter a number.”, check the Value field. “Result is out of range for this conversion.” means the converted number is too large to display." },
        ],
        relatedToolId: ["length-converter", "calculator"],
    },
    "temperature-converter": {
        instruction: [
            "Enter a temperature in Value as a plain decimal number, such as 25, -40 or 98.6.",
            "Choose the unit of that temperature in From and the unit you want in To.",
            "Select Convert or press Enter; nothing is converted while you type.",
            "Read the result and, where shown, the rounding notice.",
            "Select Copy result to copy the number and unit, Swap units to reverse From and To, or Reset to start again.",
        ],
        section: [
            { heading: "Convert a temperature", text: "From describes the temperature you entered and To describes the result. For example, 0 with From Celsius (°C) and To Fahrenheit (°F) gives 32 °F, and 100 with To Kelvin (K) gives 373.15 K. Swap units reverses the two units and keeps your number; select Convert again to see the new result." },
            { heading: "Absolute zero", text: "No temperature can be lower than absolute zero: 0 K, -273.15 °C or -459.67 °F. A lower value is rejected rather than adjusted, even when From and To are the same unit." },
            { heading: "Temperatures are not temperature differences", text: "This tool converts a temperature reading. A change or difference in temperature scales differently: a rise of 1 °C is a rise of 1.8 °F, but a reading of 1 °C is 33.8 °F. Temperature differences and the Rankine scale are not supported." },
            { heading: "Defining relationships and source", text: "K = °C + 273.15 and K = (°F + 459.67) × 5/9, so °C = K - 273.15 and °F = K × 9/5 - 459.67. These exact relationships follow the National Institute of Standards and Technology guide NIST SP 811." },
            { heading: "Exact arithmetic and rounding", text: "The entered decimal is converted with exact arithmetic. A result whose decimal expansion ends is shown in full; any other result is rounded to 18 significant digits, halves away from zero, and labelled Rounded to 18 significant digits. For example, 1 °F is about -17.2222222222222222 °C. Exact arithmetic does not make the original measurement more accurate." },
            { heading: "Input format and privacy", text: "Enter up to 30 digits before the decimal point and 24 after it, with an optional + or - sign. Commas, spaces inside the number and exponents such as 1e3 are rejected with a message under the field. The conversion happens on this page: your value, units and result are not saved, placed in the page address or sent to site analytics or diagnostics, and reloading the page clears them." },
        ],
        relatedToolId: ["length-converter", "weight-converter"],
    },
    "volume-converter": {
        instruction: [
            "Enter a volume in Value as a plain decimal number, such as 2, 0.5 or 1250.",
            "Choose the unit of that volume in From and the unit you want in To.",
            "Select Convert or press Enter; nothing is converted while you type.",
            "Read the result and, where shown, the rounding notice.",
            "Select Copy result to copy the number and unit, Swap units to reverse From and To, or Reset to start again.",
        ],
        section: [
            { heading: "Convert a volume", text: "From describes the volume you entered and To describes the result. For example, 1 with From US liquid gallons (US liquid gal) and To Litres (L) gives 3.785411784 L, and 2 with From Litres (L) and To Millilitres (mL) gives 2000 mL. Swap units reverses the two units and keeps your number; select Convert again to see the new result." },
            { heading: "US liquid and Imperial units are different", text: "A US liquid gallon and an Imperial gallon are different sizes: 1 US liquid gallon is 3.785411784 L and 1 Imperial gallon is 4.54609 L, so 1 US liquid gallon is about 0.832674184628988867 Imperial gallons. Their fluid ounces differ too: 1 US fluid ounce is 29.5735295625 mL and 1 Imperial fluid ounce is 28.4130625 mL. Every customary unit is labelled US or Imperial, and the copied result keeps that label." },
            { heading: "Defining factors and sources", text: "1 L is 0.001 m³ and 1 mL is 1 cm³. The US liquid gallon is 231 cubic inches with the inch exactly 0.0254 m, which makes it 0.003785411784 m³; it holds 128 US fluid ounces, 8 US liquid pints or 4 US liquid quarts. The Imperial gallon is exactly 4.54609 L and holds 160 Imperial fluid ounces, 8 Imperial pints or 4 Imperial quarts. These definitions follow the National Institute of Standards and Technology (NIST), the US Code of Federal Regulations and the UK Weights and Measures Act 1985." },
            { heading: "Supported volumes and limits", text: "Volumes cannot be negative; zero is accepted. US dry measures, cups, tablespoons, teaspoons and barrels are not supported, and the tool converts a volume, not a mass, so it cannot turn litres of a liquid into kilograms." },
            { heading: "Exact arithmetic and rounding", text: "The entered decimal is converted with exact arithmetic. A result whose decimal expansion ends is shown in full; any other result is rounded to 18 significant digits, halves away from zero, and labelled Rounded to 18 significant digits. For example, 1 L is about 0.264172052358148415 US liquid gal. Exact arithmetic does not make the original measurement more accurate." },
            { heading: "Input format and privacy", text: "Enter up to 30 digits before the decimal point and 24 after it, with an optional + sign. Commas, spaces inside the number and exponents such as 1e3 are rejected with a message under the field. The conversion happens on this page: your value, units and result are not saved, placed in the page address or sent to site analytics or diagnostics, and reloading the page clears them." },
        ],
        relatedToolId: ["area-converter", "length-converter"],
    },
    "area-converter": {
        instruction: [
            "Enter an area in Value as a plain decimal number, such as 2, 0.5 or 1250.",
            "Choose the unit of that area in From and the unit you want in To.",
            "Select Convert or press Enter; nothing is converted while you type.",
            "Read the result and, where shown, the rounding notice.",
            "Select Copy result to copy the number and unit, Swap units to reverse From and To, or Reset to start again.",
        ],
        section: [
            { heading: "Convert an area", text: "From describes the area you entered and To describes the result. For example, 1 with From International acres (ac) and To Square feet (ft²) gives 43560 ft², and 2 with From Square metres (m²) and To Square millimetres (mm²) gives 2000000 mm². Swap units reverses the two units and keeps your number; select Convert again to see the new result." },
            { heading: "Square units are squared lengths", text: "A square unit is a square whose sides are one length unit, so its size is the length factor multiplied by itself. A foot is 0.3048 m, so a square foot is 0.09290304 m², not 0.3048 m², and 1 m² is about 10.7639104167097223 ft². Likewise 1 m² is 1000000 mm² because a metre is 1000 mm." },
            { heading: "Defining factors and sources", text: "The square units square the exact international lengths: 1 mm is 0.001 m, 1 cm is 0.01 m, 1 km is 1000 m, 1 inch is 0.0254 m, 1 foot is 0.3048 m, 1 yard is 0.9144 m and 1 mile is 1609.344 m. 1 hectare (ha) is 10000 m². 1 international acre is 43560 ft², which is 4046.8564224 m², and 1 square mile is 2589988.110336 m², or 640 acres. These definitions follow the National Institute of Standards and Technology (NIST) SP 811 and Handbook 44." },
            { heading: "Supported areas and limits", text: "Areas cannot be negative; zero is accepted. Acres are international acres; US survey acres and other US survey units are not supported, and the tool converts an area, not a length, so it cannot turn square feet into feet." },
            { heading: "Exact arithmetic and rounding", text: "The entered decimal is converted with exact arithmetic. A result whose decimal expansion ends is shown in full; any other result is rounded to 18 significant digits, halves away from zero, and labelled Rounded to 18 significant digits. For example, 1 ha is about 2.47105381467165342 ac. Exact arithmetic does not make the original measurement more accurate." },
            { heading: "Input format and privacy", text: "Enter up to 30 digits before the decimal point and 24 after it, with an optional + sign. Commas, spaces inside the number and exponents such as 1e3 are rejected with a message under the field. The conversion happens on this page: your value, units and result are not saved, placed in the page address or sent to site analytics or diagnostics, and reloading the page clears them." },
        ],
        relatedToolId: ["length-converter", "volume-converter"],
    },
    "speed-converter": {
        instruction: [
            "Enter a speed in Value as a plain decimal number, such as 2, 0.5 or 1250.",
            "Choose the unit of that speed in From and the unit you want in To.",
            "Select Convert or press Enter; nothing is converted while you type.",
            "Read the result and, where shown, the rounding notice.",
            "Select Copy result to copy the number and unit, Swap units to reverse From and To, or Reset to start again.",
        ],
        section: [
            { heading: "Convert a speed", text: "From describes the speed you entered and To describes the result. For example, 60 with From Miles per hour (mph) and To Kilometres per hour (km/h) gives 96.56064 km/h, and 1 with From Metres per second (m/s) and To Kilometres per hour (km/h) gives 3.6 km/h. Swap units reverses the two units and keeps your number; select Convert again to see the new result." },
            { heading: "Defining factors and sources", text: "Each unit is a length per unit of time, built from exact definitions: 1 hour is 3600 seconds, 1 kilometre is 1000 m, 1 international mile is 1609.344 m, 1 international foot is 0.3048 m and 1 international nautical mile is 1852 m. So 1 km/h is 1000/3600 m/s, 1 mph is exactly 0.44704 m/s or 1.609344 km/h, 1 ft/s is 0.3048 m/s or 1.09728 km/h, and 1 knot, one nautical mile per hour, is exactly 1.852 km/h or 463/900 m/s. These definitions follow the National Institute of Standards and Technology (NIST) SP 811 and Handbook 44." },
            { heading: "Supported speeds and limits", text: "Speed here is a magnitude without direction, so it cannot be negative; zero is accepted. The tool does not convert velocities with a direction, Mach numbers, which depend on the speed of sound in the surrounding air, acceleration, or running or walking pace such as minutes per mile. It does not convert fuel economy either: for miles per gallon, kilometres per litre or litres per 100 kilometres, use the Fuel Economy Converter." },
            { heading: "Exact arithmetic and rounding", text: "The entered decimal is converted with exact arithmetic. A result whose decimal expansion ends is shown in full; any other result is rounded once to 18 significant digits, halves away from zero, and labelled Rounded to 18 significant digits. For example, 100 km/h is about 62.137119223733397 mph and 1 knot is about 0.514444444444444444 m/s. Exact arithmetic does not make the original measurement more accurate." },
            { heading: "Input format and privacy", text: "Enter up to 30 digits before the decimal point and 24 after it, with an optional + sign. Commas, spaces inside the number and exponents such as 1e3 are rejected with a message under the field. The conversion happens on this page: your value, units and result are not saved, placed in the page address or sent to site analytics or diagnostics, and reloading the page clears them." },
        ],
        relatedToolId: ["length-converter", "time-arithmetic", "fuel-economy-converter"],
    },
    "data-storage-converter": {
        instruction: [
            "Enter a data storage amount in Value as a plain decimal number, such as 2, 0.5 or 1250.",
            "Choose the unit of that amount in From and the unit you want in To.",
            "Select Convert or press Enter; nothing is converted while you type.",
            "Read the exact result, written out in full.",
            "Select Copy result to copy the number and unit, Swap units to reverse From and To, or Reset to start again.",
        ],
        section: [
            { heading: "Convert a data storage amount", text: "From describes the amount you entered and To describes the result. For example, 1 with From Gigabyte (GB) and To Gibibyte (GiB) gives 0.931322574615478515625 GiB, and 1 with From Kibibyte (KiB) and To Byte (B) gives 1024 B. Swap units reverses the two units and keeps your number; select Convert again to see the new result." },
            { heading: "Bits, bytes and the two kinds of prefix", text: "Lowercase bit is the bit and uppercase B is the byte, and 1 B is 8 bit. The decimal prefixes kilo, mega, giga, tera and peta use powers of 1000: 1 kB is 1000 B, 1 MB is 1000000 B and 1 GB is 1000000000 B. The binary prefixes kibi, mebi, gibi, tebi and pebi use powers of 1024: 1 KiB is 1024 B, 1 MiB is 1048576 B and 1 GiB is 1073741824 B. They are different units, not two spellings of the same one, so kB and KiB differ, as do GB and GiB: 1 KiB is 1.024 kB and 1 GiB is 1.073741824 GB. Symbols are case-sensitive, and KB, Kb and Mb are not accepted as other names for kB or MB. These definitions follow the SI prefixes in the National Institute of Standards and Technology (NIST) SP 330 and the binary prefixes of the International Electrotechnical Commission (IEC) as summarized by NIST." },
            { heading: "Fractions and what the tool does not cover", text: "Fractions are mathematical equivalents: 0.5 B is 4 bit and 1 bit is 0.125 B. A fractional bit is not something a device can address or store on its own. The usable space a device reports can be smaller than its labelled size for reasons this tool does not model, such as formatting, file-system allocation and reserved space. The tool converts stored amounts only: it has no transfer rates such as bits per second, download times, compression or exabyte units." },
            { heading: "Exact arithmetic and large values", text: "Every unit is a whole number of bits, and every factor is built from powers of 2 and 5, so each result ends and is shown exactly, in full, without rounding or exponent notation. Very large values keep every digit: 1 PiB is 9007199254740992 bit, and 9007199254740993 bit is 1125899906842624.125 B. Exact arithmetic does not make the original amount more accurate." },
            { heading: "Input format and privacy", text: "Enter up to 30 digits before the decimal point and 24 after it, with an optional + sign; a negative amount is rejected and zero is accepted. Commas, spaces inside the number, unit names in the Value field and exponents such as 1e3 are rejected with a message under the field. A result can be longer than the input allows, so a very long result cannot always be entered again. The conversion happens on this page: your value, units and result are not saved, placed in the page address or sent to site analytics or diagnostics, and reloading the page clears them." },
        ],
        relatedToolId: ["base64-encoder-decoder", "percentage-calculator"],
    },
    "pressure-converter": {
        instruction: [
            "Enter an absolute pressure in Value as a plain decimal number, such as 2, 0.5 or 1250.",
            "Choose the unit of that pressure in From and the unit you want in To.",
            "Select Convert or press Enter; nothing is converted while you type.",
            "Read the result and, where shown, the rounding notice.",
            "Select Copy result to copy the number and unit, Swap units to reverse From and To, or Reset to start again.",
        ],
        section: [
            { heading: "Convert a pressure", text: "From describes the pressure you entered and To describes the result. For example, 1 with From Bar (bar) and To Kilopascals (kPa) gives 100 kPa, and 760 with From Torr (Torr) and To Standard atmospheres (atm) gives 1 atm. Swap units reverses the two units and keeps your number; select Convert again to see the new result." },
            { heading: "Absolute pressure, not gauge pressure", text: "This tool converts an absolute pressure, measured from a perfect vacuum, so it cannot be negative; zero is accepted. A gauge reading, such as a tyre pressure, is measured relative to the surrounding air and is a different quantity: the tool does not add or subtract atmospheric pressure to switch between gauge and absolute readings, offers no gauge units such as psig, and applies no altitude, temperature or weather correction." },
            { heading: "Defining factors and sources", text: "1 kPa is 1000 Pa, 1 MPa is 1000000 Pa, 1 bar is exactly 100000 Pa, so 1 bar is 100 kPa, and 1 mbar is 100 Pa. The standard atmosphere is exactly 101325 Pa, and 1 Torr is exactly 1/760 of it, so 760 Torr is 1 atm. Torr is not treated as the conventional millimetre of mercury (mmHg), which is defined differently and is not offered. 1 psi is the force of one international pound, 0.45359237 kg, under standard gravity, 9.80665 m/s², on one square inch, with the inch exactly 0.0254 m; that is about 6894.75729316836134 Pa. These definitions follow the National Institute of Standards and Technology (NIST) SP 811 and Handbook 44 and the BIPM SI Brochure." },
            { heading: "Exact arithmetic and rounding", text: "The entered decimal is converted with exact arithmetic. A result whose decimal expansion ends is shown in full; any other result is rounded once to 18 significant digits, halves away from zero, and labelled Rounded to 18 significant digits. For example, 1 psi is about 6.89475729316836134 kPa and 1 atm is about 14.6959487755134487 psi. Exact arithmetic does not make the original measurement more accurate." },
            { heading: "Input format and privacy", text: "Enter up to 30 digits before the decimal point and 24 after it, with an optional + sign. Commas, spaces inside the number, unit names in the Value field and exponents such as 1e3 are rejected with a message under the field. The conversion happens on this page: your value, units and result are not saved, placed in the page address or sent to site analytics or diagnostics, and reloading the page clears them." },
        ],
        relatedToolId: ["weight-converter", "area-converter"],
    },
    "energy-converter": {
        instruction: [
            "Enter an energy amount in Value as a plain decimal number, such as -2, 0.5 or 1250; a minus sign is allowed.",
            "Choose the unit of that amount in From and the unit you want in To.",
            "Select Convert or press Enter; nothing is converted while you type.",
            "Read the result and, where shown, the rounding notice.",
            "Select Copy result to copy the number and unit, Swap units to reverse From and To, or Reset to start again.",
        ],
        section: [
            { heading: "Convert an energy amount", text: "From describes the amount you entered and To describes the result. For example, 1 with From Kilowatt-hours (kWh) and To Megajoules (MJ) gives 3.6 MJ, and 1 with From Thermochemical kilocalories (kcal (th)) and To Joules (J) gives 4184 J. Swap units reverses the two units and keeps your number; select Convert again to see the new result." },
            { heading: "Positive, negative and zero amounts", text: "Positive and negative amounts and zero are all accepted. A signed amount can describe a change in energy or an energy transfer under whatever sign convention you use, such as energy taken out of a battery written as a negative number; the sign is kept and never rejected, so -2 kWh gives -7.2 MJ. The tool does not decide whether an amount of stored energy must be positive or negative. A value of -0 is shown as 0." },
            { heading: "Energy, not power", text: "Energy is an amount, measured in joules; power is the rate at which energy is transferred, measured in watts. A watt-hour is the energy of one watt sustained for one hour, so 1 Wh is exactly 3600 J and 1 kWh is exactly 3600000 J. This tool converts amounts of energy only: it does not convert watts or horsepower, work out how long something takes, estimate an electricity bill, calculate food or nutrition values, or relate energy to mass or temperature." },
            { heading: "Calorie and BTU variants, defining factors and sources", text: "The calorie and the British thermal unit each exist in several variants of slightly different size, so the tool names the variant it uses and offers no unqualified calorie or BTU. The thermochemical calorie, cal (th), is exactly 4.184 J, and the thermochemical kilocalorie, kcal (th), is 1000 of them, exactly 4184 J. The International Table British thermal unit, BTU (IT), is exactly 1055.05585262 J; that value is 4.1868 J, the International Table calorie, times 453.59237, the grams in an international pound, times 5/9, the size of a Fahrenheit degree in Celsius degrees. The International Table calorie appears only in that definition and is not offered as a unit. 1 kJ is 1000 J and 1 MJ is 1000000 J. These definitions follow the National Institute of Standards and Technology (NIST) SP 811 and Handbook 44 and the BIPM SI Brochure." },
            { heading: "Exact arithmetic and rounding", text: "The entered decimal is converted with exact arithmetic. A result whose decimal expansion ends is shown in full; any other result is rounded once to 18 significant digits, halves away from zero, and labelled Rounded to 18 significant digits. For example, 1 J is about 0.000277777777777777778 Wh and 1 kWh is about 3412.14163312794192 BTU (IT). Exact arithmetic does not make the original measurement more accurate." },
            { heading: "Input format and privacy", text: "Enter up to 30 digits before the decimal point and 24 after it, with an optional + or - sign. Commas, spaces inside the number, unit names in the Value field and exponents such as 1e3 are rejected with a message under the field. A result can be longer than the input allows, so a very long result cannot always be entered again. The conversion happens on this page: your value, units and result are not saved, placed in the page address or sent to site analytics or diagnostics, and reloading the page clears them." },
        ],
        relatedToolId: ["percentage-calculator", "power-converter"],
    },
    "power-converter": {
        instruction: [
            "Enter a power in Value as a plain decimal number, such as -2, 0.5 or 1250; a minus sign is allowed.",
            "Choose the unit of that power in From and the unit you want in To.",
            "Select Convert or press Enter; nothing is converted while you type.",
            "Read the result and, where shown, the rounding notice.",
            "Select Copy result to copy the number and unit, Swap units to reverse From and To, or Reset to start again.",
        ],
        section: [
            { heading: "Convert a power", text: "From describes the power you entered and To describes the result. For example, 1 with From Megawatts (MW) and To Kilowatts (kW) gives 1000 kW, and 1 with From Mechanical horsepower and To Kilowatts (kW) gives 0.74569987158227022 kW. Swap units reverses the two units and keeps your number; select Convert again to see the new result." },
            { heading: "Positive, negative and zero values", text: "Positive and negative values and zero are all accepted. A signed power can describe the direction of an energy transfer under whatever sign convention you use, such as power exported to the grid written as a negative number; the sign is kept and never rejected, so -5 kW gives -5000 W. A value of -0 is shown as 0." },
            { heading: "Mechanical and metric horsepower", text: "Horsepower is not one unit, so the tool offers two and always names the one it uses. Mechanical horsepower is 550 foot pound-force per second; with the international foot, 0.3048 m, the international pound, 0.45359237 kg, and standard gravity, 9.80665 m/s², 1 mechanical horsepower is exactly 745.69987158227022 W. Metric horsepower is 75 kilogram-force metre per second, and one kilogram-force is exactly 9.80665 N, so 1 metric horsepower is exactly 735.49875 W. The two differ by about 1.4%: 1 mechanical horsepower is exactly 1.013869665424 metric horsepower. Values such as 745.7 W or 746 W are rounded figures or a different, electrical horsepower; electrical and boiler horsepower are not offered. These definitions follow OIML D 2, the National Institute of Standards and Technology (NIST) SP 811 and Handbook 44, and the BIPM SI Brochure. The watt is the SI unit of power; listing horsepower here is not a recommendation to use it for legal measurement." },
            { heading: "Power, not energy", text: "Power is the rate at which energy is transferred, measured in watts; energy is an amount, measured in joules or watt-hours. Turning a power into an energy needs a duration, and this tool never assumes one: it does not convert watts to watt-hours, estimate how much energy something uses or what it costs, or calculate torque or motor efficiency. Use the Energy Converter for amounts of energy." },
            { heading: "Exact arithmetic and rounding", text: "The entered decimal is converted with exact arithmetic. A result whose decimal expansion ends is shown in full; any other result is rounded once to 18 significant digits, halves away from zero, and labelled Rounded to 18 significant digits. For example, 1 W is about 0.00134102208959502793 mechanical horsepower and about 0.00135962161730390432 metric horsepower. Exact arithmetic does not make the original measurement more accurate." },
            { heading: "Input format and privacy", text: "Enter up to 30 digits before the decimal point and 24 after it, with an optional + or - sign. Commas, spaces inside the number, unit names in the Value field and exponents such as 1e3 are rejected with a message under the field. A result can be longer than the input allows, so a very long result cannot always be entered again. The conversion happens on this page: your value, units and result are not saved, placed in the page address or sent to site analytics or diagnostics, and reloading the page clears them." },
        ],
        relatedToolId: ["energy-converter", "percentage-calculator"],
    },
    "fuel-economy-converter": {
        instruction: [
            "Enter a fuel economy figure in Value as a plain decimal number greater than zero, such as 2, 0.5 or 1250.",
            "Choose the unit of that figure in From, picking US or Imperial miles per gallon to match the gallon it was measured in, and the unit you want in To.",
            "Select Convert or press Enter; nothing is converted while you type.",
            "Read the result and, where shown, the rounding notice.",
            "Select Copy result to copy the number and unit, Swap units to reverse From and To, or Reset to start again.",
        ],
        section: [
            { heading: "Convert a fuel economy figure", text: "From describes the figure you entered and To describes the result. For example, 10 with From Kilometres per litre (km/L) and To Litres per 100 kilometres (L/100 km) gives 10 L/100 km, and 30 with From Miles per US liquid gallon (mpg US) and To Litres per 100 kilometres (L/100 km) gives about 7.840486 L/100 km, shown as 7.84048611111111111. Swap units reverses the two units and keeps your number; select Convert again to see the new result." },
            { heading: "Efficiency and consumption", text: "Miles per gallon and kilometres per litre measure fuel efficiency, the distance travelled on one unit of fuel, so a higher number means less fuel is used. Litres per 100 kilometres measures fuel consumption, the fuel used over a fixed distance, so a lower number means less fuel is used. The two are reciprocal rather than a fixed multiple of each other: L/100 km is 100 divided by km/L, so 10 km/L is 10 L/100 km, 20 km/L is 5 L/100 km and 5 L/100 km is 20 km/L. Doubling miles per gallon halves litres per 100 kilometres." },
            { heading: "US and Imperial gallons, defining factors and sources", text: "A US liquid gallon and an Imperial gallon are different sizes, so the tool offers both and always names the one it uses. The US liquid gallon is 231 cubic inches, with the inch exactly 0.0254 m, which is exactly 3.785411784 L. The Imperial gallon is exactly 4.54609 L. The international mile is exactly 1.609344 km. Because the Imperial gallon is larger, the same car shows a higher figure in Imperial mpg: 1 US mpg is about 1.20094992550485493 Imperial mpg. These definitions follow the National Institute of Standards and Technology (NIST) SP 811 and Handbook 44 and the UK Weights and Measures Act 1985." },
            { heading: "Values greater than zero", text: "Every value must be greater than zero, even when From and To are the same unit. Zero, -0 and negative values are rejected with a message under the field. This is a rule of this tool, not a claim that fuel use cannot be zero: the conversion between efficiency and consumption divides by the value, and requiring a positive value keeps every result finite. The tool converts units only; it does not work out fuel needed for a trip, fuel cost or emissions." },
            { heading: "Exact arithmetic and rounding", text: "The entered decimal is converted with exact arithmetic, and the reciprocal is never rounded along the way. A result whose decimal expansion ends is shown in full; any other result is rounded once to 18 significant digits, halves away from zero, and labelled Rounded to 18 significant digits. For example, 1 US mpg is about 235.214583333333333 L/100 km. An exact result that would need more than 100 decimal places is reported as outside the supported range rather than shortened. Exact arithmetic does not make the original measurement more accurate." },
            { heading: "Input format and privacy", text: "Enter up to 30 digits before the decimal point and 24 after it, with an optional + sign. Commas, spaces inside the number, unit names in the Value field and exponents such as 1e3 are rejected with a message under the field. A result can be longer than the input allows, so a very long result cannot always be entered again. The conversion happens on this page: your value, units and result are not saved, placed in the page address or sent to site analytics or diagnostics, and reloading the page clears them." },
        ],
        relatedToolId: ["speed-converter", "volume-converter"],
    },
    "angle-converter": {
        instruction: [
            "Enter an angle in Value as a plain decimal number, such as -90, 0.5 or 360; a minus sign is allowed.",
            "Choose the unit of that angle in From and the unit you want in To.",
            "Select Convert or press Enter; nothing is converted while you type.",
            "Read the result and, where shown, the rounding or approximation notice.",
            "Select Copy result to copy the number and unit, Swap units to reverse From and To, or Reset to start again.",
        ],
        section: [
            { heading: "Enter and convert an angle", text: "From describes the angle you entered and To describes the result. For example, 360 with From Degrees (°) and To Turns (turn) gives 1 turn, and 1 with From Degrees (°) and To Arcseconds (arcsec) gives 3600 arcsec. Swap units reverses the two units and keeps your number; select Convert again to see the new result." },
            { heading: "Supported units and defining relationships", text: "One turn is one full revolution: 360 degrees, 400 gradians (gon) and 2π radians. A degree is 60 arcminutes and an arcminute is 60 arcseconds, so 1 degree is 3600 arcseconds; a gradian is exactly 0.9 degree, so 1 gon is 0.0025 turn. The radian is the SI unit of plane angle, and 1 degree is π/180 radian. These relationships follow the BIPM SI Brochure and the National Institute of Standards and Technology (NIST) SP 811." },
            { heading: "Signed and multi-turn angles", text: "Positive and negative angles and zero are all accepted, and the sign is kept. An angle is never wrapped to one revolution: -720 degrees gives -2 turns, 720 degrees gives 2 turns and 450 degrees stays 450 degrees rather than becoming 90. The tool does not read degrees-minutes-seconds notation such as 10°30′, accept pi as input, compute sines or cosines, or decide a direction or reference line for you. A value of -0 is shown as 0." },
            { heading: "Exact rational conversion and rounding", text: "Degrees, gradians, turns, arcminutes and arcseconds are exact fractions of one another, so a conversion between them uses exact arithmetic. A result whose decimal expansion ends is shown in full, such as 360 degrees = 400 gon. Any other result is rounded once to 18 significant digits, halves away from zero, and labelled Rounded to 18 significant digits: 1 degree is about 0.00277777777777777778 turn. Zero is exact for every pair of units, and converting a unit to itself, including radians to radians, returns your number unchanged." },
            { heading: "Radian approximation and the certified pi interval", text: "A radian is 1/(2π) of a turn, and π is irrational, so a nonzero conversion between radians and any other unit has no exact decimal answer. The tool stores two fractions with 80 decimal places that are proven to lie just below and just above π; the stored value is not π itself. It converts with both, rounds each result to 18 significant digits, and shows the result only when the two agree, labelled Approximate result, rounded to 18 significant digits. For example, 180 degrees is approximately 3.14159265358979324 rad and 1 rad is approximately 57.2957795130823209 degrees. If the two ever disagreed, the tool would report that the result could not be determined at the supported precision instead of guessing." },
            { heading: "Input limits and privacy", text: "Enter up to 30 digits before the decimal point and 24 after it, with an optional + or - sign. Commas, spaces inside the number, degree signs, unit names, pi and exponents such as 1e3 are rejected with a message under the field. A result can be longer than the input allows, so a very long result cannot always be entered again. Numerical precision does not make the original measurement more accurate. The conversion happens on this page: your value, units and result are not saved, placed in the page address or sent to site analytics or diagnostics, and reloading the page clears them." },
        ],
        relatedToolId: ["area-converter", "calculator"],
    },
    "html-text-extractor": {
        instruction: [
            "Choose HTML to Text or Text to HTML.",
            "Paste source text or import a supported local UTF-8 file.",
            "Select the desired conversion options and start conversion.",
            "Review the result, then copy or download it if needed.",
            "Select Reset to clear the interface.",
        ],
        section: [
            { heading: "HTML extraction", text: "Extract readable body text from HTML structure, with options for line breaks, whitespace, page metadata, hyperlink destinations and image alternative text. This is structural extraction, not an exact reconstruction of browser-rendered visibility." },
            { heading: "Plain text to HTML", text: "Generate escaped HTML source using paragraphs or line breaks, with optional HTTP and HTTPS hyperlinks and a complete HTML document wrapper. Extracted plain text cannot reconstruct the original HTML formatting." },
            { heading: "Local files and privacy", text: "Open a UTF-8 file directly in your browser, then copy or download the result. Your file stays on your device. Generated HTML is displayed as source text, not executed as a live preview." },
        ],
        relatedToolId: ["markdown-to-html", "word-character-counter"],
    },
    "compress-pdf": {
        instruction: ["Choose one PDF.", "Select Compress PDF.", "Wait while the PDF is compressed and checked in your browser.", "If the verified result is smaller, download it.", "If no smaller output is produced, keep the original."],
        section: [
            { heading: "What this compression does", text: "QPDF uses lossless compression to reorganize the file without turning pages into images or lowering image quality." },
            { heading: "No reduction is normal", text: "If the new file is the same size or larger, you will see “NO REDUCTION ACHIEVED”. Keep your original. Only smaller files are available to download." },
            { heading: "Supported PDFs and limits", text: "Choose one valid PDF no larger than 10 MiB and with at most 100 pages. Encrypted or password-protected PDFs are unsupported. Malformed PDFs cannot be safely processed; this tool does not offer repair." },
            { heading: "What to check before sharing", text: `${documentFidelity} The tool checks page sizes, rotation, extractable text and samples of visible content before offering a download.` },
            { heading: "Local processing", text: `${documentPrivacy}` },
        ],
        relatedToolId: ["merge-pdf", "split-pdf", "images-to-pdf", "pdf-to-image"],
    },
    "pdf-to-image": {
        instruction: ["Choose one PDF.", "Enter page numbers or ranges such as 1-3 or 3,1.", "Choose PNG or JPG.", "Choose 72, 150 or 300 DPI.", "Adjust quality when JPG is selected.", "Select Convert pages.", "Download each converted page individually after verification."],
        section: [
            { heading: "Page selection", text: "Use a single page (1), an ascending range (1-3), a comma list (1,3,5), or a combination (1-3,6,9-10). Pages are exported in the order you list them: 3,1 exports page 3 before page 1. A repeated page is exported once, at its first position. At most 20 output images are supported, and there is no ZIP file or download-all button." },
            { heading: "PNG vs JPG", text: "PNG is the default and uses lossless browser encoding. JPG uses lossy encoding and may be smaller; quality ranges from 0.50 to 1.00, with a default of 0.85. JPG rendering uses an opaque white page background. PNG keeps the accepted PDF.js rendered page appearance without an additional JPG flattening step. WebP output is unsupported." },
            { heading: "Resolution and limits", text: "Choose 72, 150 or 300 DPI; the default is 150 DPI. PDF page rotation is honored. Every selected page is checked before rendering: no output may exceed a 4096-pixel side or a 16 MP canvas. If a page is too large, select a lower DPI. Pages are rendered sequentially to bound memory use." },
            { heading: "PDF source limits", text: "Choose a valid PDF no larger than 10 MiB and with at most 100 pages. Encrypted or password-protected PDFs are unsupported; malformed PDFs cannot be safely processed." },
            { heading: "Local PDF and image processing", text: `${documentPrivacy} Generated page images remain local until you download them. Each image has an individual download link; no previews of all full-size outputs are retained.` },
        ],
        relatedToolId: ["merge-pdf", "split-pdf", "images-to-pdf"],
    },
    "images-to-pdf": {
        instruction: ["Choose 1–20 JPEG/PNG images. You can add more images after the first selection.", "Arrange them with Move up and Move down.", "Select Create PDF.", "Download the resulting PDF after verification."],
        section: [
            { heading: "One image per page", text: "Each image becomes one PDF page in the displayed order. An image's pixel width and height become the page size in PDF points: a 1200 × 800 image creates a 1200 × 800 point page. Aspect ratio is preserved. There are no paper-size, margin, cropping or layout controls; DPI metadata does not change page size." },
            { heading: "Supported images and limits", text: "JPEG and PNG only; WebP and HEIC are unsupported by this tool. Choose up to 20 images, at most 25 MiB together. Each non-empty image also obeys the 25 MiB source limit and 30 megapixels decoded-area limit. Encoded content and successful browser decoding are checked; a rejected selection batch leaves accepted images unchanged." },
            { heading: "Transparency and output caveats", text: "PNG alpha is embedded without an intentional white flattening step. Viewer and page-background presentation may affect how transparency appears. This does not promise a portable transparent PDF page. Metadata preservation is not promised." },
            { heading: "Local image and PDF processing", text: "Your images are read and the PDF is created in this browser; the images are not uploaded. Site analytics and diagnostics never receive your files or results; the Privacy Policy lists what is collected. Keep the page open until processing and the download finish." },
        ],
        relatedToolId: ["merge-pdf", "split-pdf", "pdf-to-image"],
    },
    "merge-pdf": {
        instruction: ["Choose 2–10 PDFs. You can add more PDFs after the first selection.", "Arrange the documents with Move up and Move down. Each document's pages keep their original order.", "Select Merge PDF.", "Review the verified page count and size, then download the merged file."],
        section: [
            { heading: "Document and page order", text: "Documents are joined in the displayed order, with all pages from the first PDF followed by all pages from the next PDF. Selecting the same local file twice intentionally includes it twice. This tool does not compress the documents." },
            { heading: "PDF limits and unsupported sources", text: "Choose 2–10 PDFs, each no larger than 10 MiB. Together they must be at most 25 MiB and 100 pages. A rejected selection batch leaves your accepted list unchanged. Encrypted or password-protected PDFs are unsupported; malformed PDFs cannot be safely processed." },
            { heading: "Static-page fidelity", text: documentFidelity },
            { heading: "Local PDF processing", text: documentPrivacy },
        ],
        relatedToolId: ["split-pdf"],
    },
    "split-pdf": {
        instruction: ["Choose one PDF.", "Define page groups such as 1-3 or 4,6.", "Add or remove output groups as needed.", "Select Split PDF.", "Download the generated PDFs individually after verification."],
        section: [
            { heading: "Page groups and syntax", text: "Use a single page (1), an ascending range (1-3), a comma list (1,3,5), or a combination (1-3,6,9-10). Pages stay in the order you list them, so 3,1 puts page 3 before page 1. Within one group the first occurrence of a page is retained; separate groups may overlap. Up to 20 output groups are supported." },
            { heading: "PDF limits and individual downloads", text: "The source must be no larger than 10 MiB and have at most 100 pages. Encrypted or password-protected PDFs are unsupported; malformed PDFs cannot be safely processed. Each group produces a separate PDF in group order. There is no ZIP file or download-all button." },
            { heading: "Static-page fidelity", text: documentFidelity },
            { heading: "Local PDF processing", text: documentPrivacy },
        ],
        relatedToolId: ["merge-pdf"],
    },
    "image-resizer": {
        instruction: ["Choose a JPEG, PNG or WebP image.", "Enter the desired width or height. Keep Preserve aspect ratio selected to avoid stretching.", "Select Resize image, review the dimensions, then download the result."],
        section: [
            { operationId: ["frame"], heading: "Basic resize", text: "Resize one image in its original format. For example, an 800 × 600 image becomes 400 × 300 when you halve its width with aspect ratio preserved. Upscaling cannot recreate detail missing from the source." },
            { operationId: ["variants"], heading: "Advanced resize and variants", text: "Open Advanced resize to fit the image inside a box, crop it to fill a frame, or pad it to the requested dimensions. Configure size variants from the same source and preview the framing. A run supports up to 20 variants and 25 MiB of retained results. Download completed variants individually or select them for a ZIP." },
            { heading: "Supported images and limits", text: "JPEG, PNG and WebP inputs produce the same output format. Source files must be non-empty and no larger than 25 MiB, with at most 30 megapixels. The requested output must also stay within the tool's pixel limits." },
            { heading: "Local processing and caveats", text: `${privacy} Browser re-encoding may change file size. Metadata preservation is not guaranteed.` },
        ],
        relatedToolId: ["image-compressor", "image-converter", "heic-converter"],
    },
    "image-compressor": {
        instruction: ["Choose a JPEG, PNG or WebP image.", "Adjust Quality for JPEG or WebP. PNG compression is lossless.", "Select Compress image and compare the file sizes. You can download the new image if it is smaller."],
        section: [
            { operationId: ["quality"], heading: "Basic quality mode", text: "Quality mode processes one still JPEG, PNG or WebP at its original dimensions and in its source format. Lower JPEG or WebP quality can remove detail. PNG has lossless processing and no quality slider. A smaller result is not always possible." },
            { operationId: ["target", "compare"], heading: "Target size and format comparison", text: `Use Target size to try a byte budget with a minimum quality for lossy output. Allow smaller dimensions only if the upload permits it, or try lossless optimization for PNG. A candidate can miss the target. When that happens, the tool reports the measured size without offering it as a successful target result. Compare formats tests JPEG and WebP and can include AVIF when its encoder is available and the image is within ${avifEncodeLimit}. Changing the format can affect transparency and detail.` },
            { operationId: ["batch"], heading: "Batch compression", text: `Use Batch to apply quality or target-size settings sequentially to up to 20 sources. The selection and retained results have separate 25 MiB limits. Download completed results individually or in a ZIP. Non-empty sources are limited to ${rasterSourceLimit} each.` },
            { heading: "Local processing and caveats", text: `${privacy} Metadata preservation is not guaranteed. File size and quality depend on the source and the browser encoder.` },
        ],
        relatedToolId: ["image-resizer", "image-converter", "heic-converter"],
    },
    "image-converter": {
        instruction: ["Choose a source image. The available outputs depend on its format.", "Choose an output format and adjust the controls offered for that conversion.", "Select Convert image, check the output dimensions, format and byte count, then download."],
        section: [
            { operationId: ["common"], heading: "Basic raster conversion", text: "Convert between JPEG, PNG and WebP at the source dimensions. PNG encodes losslessly and PNG and WebP can keep transparency. JPEG fills transparent pixels with white. A different format does not guarantee a smaller file." },
            { operationId: ["trace", "svg", "ico"], heading: "Advanced SVG and icon conversion", text: `Open Extended formats for these options. Trace a still JPEG or PNG to SVG. A trace approximates the source and accepts up to ${SVG_TRACE_MAX_PIXELS} source pixels. Rasterize a static SVG that passes safety and resource checks at the requested size, or create an ICO from eligible common raster or SVG sources. For a PNG-backed ICO, select a supported frame and export it as JPEG, PNG or WebP.` },
            { operationId: ["bmp", "avif"], heading: "BMP, AVIF and source limits", text: `Convert supported RGB24 or RGBA32 BMP, or supported still AVIF, to JPEG, PNG or WebP. Eligible common raster sources can produce BMP or AVIF. AVIF decoding requires an available decoder. AVIF output requires an available encoder and is limited to ${avifEncodeLimit}. Images must be non-empty and within the limits for the selected operation. The general raster source limits are ${rasterSourceLimit}.` },
            { operationId: ["gif-frames"], heading: "Animated GIF frame extraction", text: "Open Animation and choose an animated GIF. Select a full displayed frame to preview and export as PNG. To export several frames, choose an inclusive range of up to 20 frames and download the PNG ZIP. The preview shows the source frame delay and the GIF’s loop information." },
            { operationId: ["gif-animated"], heading: "Create or edit an animated GIF", text: "In Animation, select Create or edit animation and choose Animated GIF. Choose 2–20 still JPEG, PNG or WebP files, or open an animated GIF to edit. Resize, crop or pad mixed image sizes to a common canvas, or use Fit when every frame resolves to the same size. Use the timeline to reorder or remove frames. Set frame delays in 10 ms steps and choose one play, a finite total or an infinite loop. Preview displays frames for at least 100 ms. GIF output stores delays in centiseconds." },
            { operationId: ["animation-interchange"], heading: "Interchange between GIF, APNG and animated WebP", text: "In Animation, open Create or edit animation and choose the output format. Use a supported animation or 2–20 still JPEG, PNG or WebP files. APNG stores lossless color and 8-bit alpha. Animated WebP keeps alpha and can change color when encoded. GIF uses a palette and binary transparency. Untouched source delays keep their original precision. Confirm any timing change shown before exporting and choose a loop count the output format can store." },
            { operationId: ["video-clip-gif"], heading: "Convert a local MP4 clip to GIF", text: "Open Animation and choose MP4 clip to GIF. Use a supported nonfragmented, unencrypted MP4 with progressive, square-pixel, 8-bit SDR H.264 video and a browser with worker WebCodecs decoding. Set the clip start, end and sampling rate, then prepare the clip. The start is included and the end is excluded. A picture can fill multiple output frames. Preview the sampled sequence, set geometry, maximum colors and looping, then export and download the verified GIF. Sampling changes motion detail, video colors are normalized to sRGB, and the GIF palette can reduce colors. GIF contains no audio." },
            { operationId: ["animation-frames"], heading: "Inspect and extract APNG and animated WebP frames", text: "Open Inspect / extract animation for APNG with 8-bit RGB or RGBA, or VP8 or VP8L animated WebP with a transparent black background. A separate APNG poster stays outside the timeline. Select a displayed frame for PNG, or select up to 20 consecutive frames for a PNG ZIP. The browser needs native animation decoding for both formats." },
            { operationId: ["tiff-pages"], heading: "Preview and extract TIFF pages", text: "Open Multipage images and choose a supported classic TIFF. Preview pages and choose which to extract. Move selected pages up or down to set ZIP order. Files retain their original page numbers. PNG preserves displayed samples and alpha. JPEG fills transparency with your chosen background, and WebP preserves alpha with possible color changes. Individual files and ZIPs are processed locally." },
            { operationId: ["tiff-single", "tiff-multipage"], heading: "Create single-page or multipage TIFF", text: "Open Multipage images. Add one still JPEG, PNG or WebP for a single-page TIFF, or add 2 to 20 images for a multipage TIFF. Preview, reorder or remove pages before creating the file. Each page keeps its own dimensions. Choose Uncompressed or Deflate (lossless), then check the verified page list and download. Losslessness applies to normalized browser samples. Source metadata is omitted." },
            { operationId: ["gif-static"], heading: "Create a one-frame GIF", text: "In Animation, select Create static GIF and choose one still JPEG, PNG or WebP. Use Geometry to resize, fit, crop or pad the image. Maximum colors limits the GIF palette to 16, 32, 64, 128 or 256 entries per frame. Additional colors are quantized. After geometry, alpha below 128 becomes transparent and alpha of 128 or above becomes opaque." },
            { heading: "Local processing and caveats", text: `${privacy} Metadata preservation is not guaranteed, and lossy outputs may change visual detail.` },
        ],
        relatedToolId: ["image-resizer", "image-compressor", "heic-converter"],
    },
    "heic-converter": {
        instruction: ["For the single-image view, choose a supported HEIC or HEIF source and wait for its decoded preview.", "Choose JPEG or PNG. Adjust Quality for JPEG.", "Select Convert image, review the output dimensions and size, then download."],
        section: [
            { operationId: ["single"], heading: "Single-image conversion", text: `Choose JPEG for adjustable quality or PNG for lossless output. JPEG puts transparent pixels on white. The conversion keeps the decoded pixel dimensions. Supported sources must be non-empty and within ${rasterSourceLimit}. Some HEIF content cannot be decoded.` },
            { operationId: ["batch"], heading: "Batch conversion", text: "Open Batch conversion for JPEG, PNG or WebP output from up to 20 sources totaling 25 MiB. Batch conversion also accepts a single source when you need WebP. For supported containers with multiple images, inspect the file and select up to 20 supported top-level images. Thumbnails, auxiliary images and sequences are excluded. Review each result and download completed outputs individually or in a ZIP. Retained output is capped at 25 MiB." },
            { heading: "Local processing and caveats", text: `${privacy} The converted image may lose metadata, color profiles, extra images or transparency. Select Reset or choose a different file to cancel.` },
        ],
        relatedToolId: ["image-converter", "image-resizer", "image-compressor"],
    },
    "json-formatter": {
        instruction: ["Paste JSON into the input.", "Select Format JSON for 2-space indentation or Minify JSON to remove whitespace.", "Review the output, or read the validation error and its line and column.", "Select Copy result to copy a valid result."],
        section: [
            { heading: "Strict JSON", text: "Input must be strict JSON as defined by RFC 8259. Any value is accepted as the root: an object, array, string, number, true, false or null. Comments, trailing commas, single-quoted strings, unquoted property names, NaN, Infinity, leading-zero numbers and extra content after the value are rejected with an error that names the problem and its position." },
            { heading: "Your values are not changed", text: "Formatting and minifying change only insignificant whitespace. Numbers, string escape spelling, true/false/null, member order and duplicate member names are copied exactly as written. Nothing is converted to a JavaScript value first, so very large integers, exponent notation, -0 and escaped Unicode are not coerced, normalized, collapsed or reordered." },
            { heading: "Check it with this input", text: `Take one object with four members and no whitespace between them: ${JSON_GUIDE_MEMBER.join(", ")}. The name "s" appears twice. Minify JSON returns the object unchanged, because there is no whitespace to remove. Format JSON puts each member on its own line with 2-space indentation and changes nothing else, so the 20-digit integer 12345678901234567890, the exponent 1.50E+2, the \\u00e9 escape and the repeated "s" member name all survive. For {"a":1,} the tool reports "Trailing commas are not allowed." at line 1, column 8; remove the comma and format again.` },
            { heading: "Size limit", text: "Input is limited to 1 MiB of UTF-8. Larger input is rejected before it is checked. Pretty-printing extremely deeply nested JSON can produce very large output; if that would happen the tool stops with an explanation, and Minify still works." },
            { heading: "Local processing", text: "JSON is processed in this browser and is not uploaded. Site analytics and diagnostics never receive your JSON; the Privacy Policy lists what is collected." },
        ],
        relatedToolId: ["html-text-extractor", "slugify"],
    },
    "word-character-counter": {
        instruction: ["Enter or paste text into the Text box.", "Review the four live counts: Words, Characters, Characters excluding whitespace and Lines.", "Edit the text as needed; the counts update as you type.", "Select Reset to clear the text and return every count to zero."],
        section: [
            { heading: "Word counting", text: "A word is a run of Unicode letters and numbers. Combining marks stay with the run they follow, and a single straight (') or curly (’) apostrophe between two runs joins them, so don't and don’t are one word. Punctuation around a word is not counted. Hyphens, underscores and slashes separate words, so well-known counts as two words. The rule does not depend on the language or locale, and a continuous run of Chinese, Japanese or Korean characters counts as one word." },
            { heading: "Character counting", text: "Characters are Unicode grapheme clusters, the units a reader sees as one character. An accented letter written with a combining accent, an emoji with a skin tone, an emoji sequence joined by zero-width joiners and a flag each count once. This needs the browser's built-in Intl.Segmenter support; without it the tool says so instead of showing an approximate count." },
            { heading: "Whitespace and lines", text: "Characters excluding whitespace removes characters with the Unicode White_Space property, including spaces, tabs, line breaks, non-breaking spaces and ideographic spaces. A zero-width space (U+200B) is not White_Space and is counted. Lines are separated by CRLF, CR or LF only: empty text has zero lines, any other text has one more line than it has separators, so a trailing line break starts another line. Unicode NEL, line separator and paragraph separator characters do not start a new line." },
            { heading: "Counting examples", text: `Don’t is 1 word and 5 characters, because the apostrophe is a character. ${COUNTER_GUIDE_DECOMPOSED} (e followed by a combining acute accent) is 1 character, and ${COUNTER_GUIDE_FAMILY} (an emoji family joined by zero-width joiners) is 1 character but 0 words, because emoji are not letters or numbers. The text Hello world followed by one line break is 2 words, 12 characters, 10 characters excluding whitespace and 2 lines, because the trailing line break starts a second, empty line.` },
            { heading: "Limits and local processing", text: "Text is limited to 1 MiB of UTF-8; larger text is not counted and is not truncated. Counting happens in this browser. Your text is not uploaded, saved or placed in the page address, and site analytics and diagnostics never receive it." },
        ],
        relatedToolId: ["slugify", "html-text-extractor"],
    },
    "qr-code-generator": {
        instruction: ["Enter text or a URL in the Text or URL box.", "Select Generate QR code.", "Scan or review the preview.", "Select Download PNG to save the image if needed.", "Select Reset to clear the text and the QR code."],
        section: [
            { heading: "Text and URLs", text: "The text is encoded exactly as you enter it. It is not trimmed, normalized or rewritten, so spaces, capitalization, Unicode and emoji are kept as typed, and a URL is not changed or given a missing https://. The tool does not fetch, open or check URLs." },
            { heading: "Fixed QR settings", text: "Every QR code uses error correction level M, black modules on a white background, a fixed 512 × 512 pixel PNG and the standard four-module quiet zone around the symbol. There are no color, size or error-correction options." },
            { heading: "Payload limit", text: "Text is limited to 2048 UTF-8 bytes, which can be fewer than 2048 characters when the text includes accented letters, non-Latin scripts or emoji. Larger payloads create denser QR symbols, and shorter payloads are generally easier to scan. Not every camera or scanner can read a QR code at the maximum size." },
            { heading: "Example and what to do if it will not scan", text: `Entering ${QR_GUIDE_EXAMPLE} and selecting Generate QR code produces a 512 × 512 pixel PNG that an independent QR reader decodes to exactly that text. If a code will not scan, shorten the text, because a short URL makes a simpler code; display or print the image larger on a plain light background; and check the text for a stray space or a typing error, because it is encoded exactly as entered. If the tool shows "QR code text must be 2,048 UTF-8 bytes or less.", shorten the text and generate again.` },
            { heading: "Local processing", text: "The QR code is generated in this browser. Your text is not uploaded, saved or placed in the page address, and site analytics and diagnostics never receive it." },
        ],
        relatedToolId: ["json-formatter", "slugify"],
    },
    "calculator": {
        instruction: ["Type a calculation in the Expression field or use the on-screen keypad.", "Press Enter or = to calculate.", "The Result area shows the answer or explains what to fix.", "Select C to clear the expression, or ⌫ to remove its last character."],
        section: [
            { heading: "Basic arithmetic", text: "The calculator handles whole and decimal numbers with addition (+), subtraction (-), multiplication (*) and division (/). The keypad buttons × and ÷ insert * and /. Spaces are ignored. 2 + 3 * 4 gives 14, 7 / 2 gives 3.5 and 0.5 + 0.25 gives 0.75." },
            { heading: "Operator precedence and parentheses", text: "Multiplication and division are done before addition and subtraction, and operators of equal rank are applied from left to right. So 2 + 3 * 4 is 2 + 12 = 14. Parentheses group part of an expression so it is calculated first: (2 + 3) * 4 gives 20. Parentheses can be nested. Write multiplication explicitly; 2(3) is not read as 2 * 3 and produces an error." },
            { heading: "Negative numbers", text: "Put a minus sign before a number or a group. For example, -5 + 2 gives -3 and -(2 + 3) gives -5. Parentheses can make negative numbers easier to read. For example, 2 * -3 gives -6, just like 2 * (-3). Similarly, 2 / -2 gives -1. Two negatives cancel, so 1--2 gives 3 and --2 gives 2." },
            { heading: "Invalid expressions and numeric limits", text: "Characters other than digits, a decimal point, spaces, + - * / and parentheses are rejected, for example Invalid character: \"&\". Pressing = on an empty expression gives “Enter an expression to calculate.” An incomplete expression such as 2 + gives “Invalid expression.”, unbalanced parentheses such as (2 + 3 give “Mismatched parentheses.”, and dividing by zero or any result too large to represent gives “Result is not finite.” There are no functions, exponents, percentages, units, symbolic algebra or arbitrary-precision arithmetic. Numbers use ordinary finite-precision floating-point arithmetic, and a fractional result is shown rounded to at most 12 decimal places: 1 / 3 shows 0.333333333333, and 0.1 + 0.2 shows 0.3. Treat results as practical approximations, not exact mathematics for very large, very small or highly precise values." },
            { heading: "Sharing expressions and privacy", text: "The address bar updates as you type. Anyone with the link can see your calculation, and your browser may keep it in history. Avoid entering sensitive information. Select C to clear the expression from the address." },
        ],
        relatedToolId: ["time-arithmetic", "length-converter", "weight-converter"],
    },
    "time-arithmetic": {
        instruction: ["Enter the first duration in Time A, such as 01:50.", "Select Add or Subtract in Operation.", "Enter the second duration in Time B, such as 00:20.", "Read Result, which updates automatically as you type.", "If a field shows a format message or a negative-result alert appears, correct the input."],
        section: [
            { heading: "Adding durations", text: "Time Arithmetic adds lengths of time written as hours and minutes. Both values are converted to total minutes, added, and shown again as hours and minutes, so every 60 minutes carries into one hour. 01:50 + 00:20 gives 02:10, and 50:00 + 50:00 gives 100:00." },
            { heading: "Subtracting durations", text: "Subtraction takes Time B away from Time A. When the minutes of Time B are larger, an hour is borrowed from Time A, so 02:00 - 00:45 gives 01:15. Subtracting equal durations gives 00:00: 01:30 - 01:30 is 00:00. The result cannot be negative; 00:45 - 02:00 shows an alert that subtraction cannot produce a negative time value." },
            { heading: "Input format and validation", text: "Enter hours, a colon and exactly two minute digits (H:MM or HH:MM). A single-digit hour such as 9:05 is accepted, and hours may exceed 23, so 120:05 is a valid duration. Minutes must be 00 to 59: 01:5 and 01:60 are invalid. Negative values such as -1:00 are invalid. An invalid Time A or Time B shows a message under that field, and Result stays --:--. Results always show at least two hour digits. Hours are exact up to a very large limit (a duration of 150119987579016:31 is the largest accepted); anything larger is treated as an invalid entry, and an addition whose result would pass that limit shows an alert that the result is too large to calculate exactly instead of rounding." },
            { heading: "Durations versus clock times", text: "This tool works with durations, amounts of time, not times of day. 25:00 means 25 hours, not 1:00 AM the next day. It does not handle calendar dates, time zones, daylight-saving changes, seconds, AM or PM, or scheduling, and it cannot show a negative duration." },
            { heading: "Local input and limitations", text: "Your entries stay on this page. They are not saved or placed in the page address, so reloading clears them, and site analytics and diagnostics never receive them." },
        ],
        relatedToolId: ["calculator", "length-converter"],
    },
    "timestamp-date-converter": {
        instruction: [
            "Choose Timestamp to date or Date to timestamp in Conversion mode.",
            "For a timestamp, enter the Unix timestamp and choose Seconds or Milliseconds in Timestamp unit.",
            "For a date, enter Date as YYYY-MM-DD, Time as HH:mm (seconds and milliseconds are optional) and UTC offset as Z or a signed offset such as +08:00.",
            "Select Convert or press Enter, or select Use now to convert the current moment from this device's clock.",
            "Read the UTC, browser-local, Unix seconds and Unix milliseconds results, and use Copy next to the value you need.",
        ],
        section: [
            { heading: "Convert a Unix timestamp to a date", text: "A Unix timestamp counts time from 1970-01-01T00:00:00Z. Enter 1704067200 with Timestamp unit Seconds and the UTC result is 2024-01-01T00:00:00.000Z. The same moment in milliseconds is 1704067200000. The unit is always the one you choose; the tool never guesses it from the number of digits, so the same digits read as milliseconds describe a different moment." },
            { heading: "Convert a date and offset to a timestamp", text: "A date and time only identify one moment once you state the UTC offset that applies to them. Date 2024-01-01, Time 08:00 and UTC offset +08:00 describe 2024-01-01T00:00:00.000Z, which is 1704067200 seconds. Use Z for UTC itself. Named time zones such as Europe/Paris cannot be entered, because the offset to use would depend on rules the tool does not ask you to confirm." },
            { heading: "Negative values and millisecond precision", text: "Negative timestamps are moments before 1970. Seconds may have up to three decimal places, and the conversion is exact to the millisecond: -0.001 seconds is one millisecond before the epoch, 1969-12-31T23:59:59.999Z, and -1 seconds is 1969-12-31T23:59:59.000Z. Results never use exponent notation, and Unix seconds drop unnecessary trailing zeros." },
            { heading: "UTC and browser-local results", text: "The UTC result uses ISO 8601 with milliseconds and a final Z. The browser-local result shows the same moment in this browser's time zone, with the offset that applied at that moment (including any seconds in a historical offset) and the zone name when the browser reports one. It depends on the browser's time zone data, so a different device or zone setting can show a different local time for the same UTC moment. If the browser cannot represent the local date, the tool says so and keeps the UTC and Unix results." },
            { heading: "Use now, Copy and the supported range", text: "Use now reads the device clock once and converts that moment; it does not keep updating. Copy places exactly the displayed value on the clipboard, including the zone name for browser-local time, and nothing is copied until you ask. Supported moments run from 0001-01-01T00:00:00.000Z to 9999-12-31T23:59:59.999Z; a value or offset that moves outside that range is rejected with an explanation instead of being adjusted. Leap seconds such as 23:59:60 are not supported." },
            { heading: "Input format and privacy", text: "Fields accept only the stated formats: no commas, exponents, 24:00, lowercase z or -00:00 (choose Z for UTC). An invalid field shows a message under that field and the previous result is removed. Your entries and results stay on this page: they are not saved, placed in the page address or sent to site analytics or diagnostics, and reloading the page clears them." },
        ],
        relatedToolId: ["time-arithmetic", "age-calculator"],
    },
    "age-calculator": {
        instruction: [
            "Enter Date of birth as YYYY-MM-DD, such as 1990-06-15.",
            "Check Age on, which starts as today's date on this device. Enter another YYYY-MM-DD date, or select Use today to set it to today again.",
            "Select Calculate age or press Enter.",
            "Read the years, months and days, then the completed months, completed weeks, elapsed days and next birthday.",
            "Select Copy summary to copy the results as plain text, or Reset to clear the date of birth and start again.",
        ],
        section: [
            { heading: "Date of birth and the Age on date", text: "The age is measured from Date of birth to the Age on date. Age on is the reference date: it starts as this device's date for today, but it can be any date on or after the date of birth, in the past or the future, so you can find the age on an earlier or an upcoming day. The date stays as entered until you change it or select Use today; it does not follow the clock while the page is open." },
            { heading: "Years, months and days", text: "The age counts completed calendar months from the date of birth, then the days since the last completed month. From 1990-06-15 to 2026-12-03 the age is 36 years, 5 months and 18 days: the 437th month is completed on 2026-11-15, and 18 days follow it. Months are counted on the calendar, never as an average number of days." },
            { heading: "Month ends and February 29", text: "When a date of birth falls on a day that a later month does not have, that month is completed on its last day. From 2025-01-31, one month is completed on 2025-02-28 and two months on 2025-03-31, because every month is counted from the original date of birth and a short month never shifts later ones. A February 29 birthday falls on February 28 in years without February 29 and on February 29 in leap years: from 2020-02-29 the age on 2021-02-28 is 1 year, 0 months and 0 days." },
            { heading: "Completed weeks and elapsed days", text: "Elapsed days are the exact number of calendar days between the two dates, and completed weeks are the whole weeks within them. From 2024-01-01 to 2024-01-08 there are 7 elapsed days and 1 completed week, while 6 elapsed days make 0 completed weeks. From 2024-02-28 to 2024-03-01 there are 2 elapsed days, because 2024 has a February 29. Completed calendar months, completed weeks and elapsed days measure different things and are not conversions of one another. Only dates are compared, so time zones and daylight-saving changes do not affect them." },
            { heading: "Next birthday and countdown", text: "The next birthday is the first birthday on or after the Age on date, and Days until birthday counts the days to it. For a date of birth of 1990-06-15 and an Age on date of 2026-12-03, the next birthday is 2027-06-15, 194 days later. When the Age on date is itself a birthday the tool shows Birthday today and a countdown of 0; this refers to the chosen Age on date, which may not be today's actual date." },
            { heading: "Supported dates and validation", text: "Both dates use the Gregorian calendar written as YYYY-MM-DD with leading zeros, from 0001-01-01 to 9999-12-31, and historical and future dates are accepted. Other formats, times of day, time zones, impossible dates such as 2023-02-29 and an Age on date before the date of birth are rejected with a message under the field, and any previous result is removed. If the next birthday would fall after 9999-12-31, the age is still shown and the next birthday is reported as outside the supported date range." },
            { heading: "Copy summary, privacy and limits", text: "Copy summary copies the age on the Age on date, the completed months, completed weeks, elapsed days and the next birthday as plain text, and leaves out the date of birth. Your dates are calculated on this page: they are not saved, placed in the page address or sent to site analytics or diagnostics, and reloading the page clears them. This is a calendar calculation, not a legal age or eligibility decision, and it does not consider the time of day of a birth." },
        ],
        relatedToolId: ["timestamp-date-converter", "time-arithmetic"],
    },
    "percentage-calculator": {
        instruction: [
            "Choose the calculation in Calculation type; the two value labels change to match it.",
            "Enter both values as plain decimal numbers, such as 15, -2.5 or .75. For Increase or decrease by a percentage, also choose Increase or Decrease in Adjustment direction.",
            "Select Calculate or press Enter.",
            "Read the result, the formula used and, where shown, the Increase, Decrease or No change label and the rounding notice.",
            "Select Copy result to copy the displayed value, or Reset to clear the values and return to Percentage of a number.",
        ],
        section: [
            { heading: "Five calculation types", text: "Percentage of a number multiplies the number by the percentage and divides by 100: 15% of 240 is 36. One number as a percentage of another divides the part by the whole and multiplies by 100: 45 is 25% of 180. Percentage change compares a new value with an original value: from 80 to 100 is a 25% increase, and from 100 to 80 is a 20% decrease, shown as -20%. Increase or decrease by a percentage applies a percentage to an original value: 250 decreased by 20% is 200, and 250 increased by 20% is 300. Percentage difference compares two values relative to their average: 80 and 100 have a percentage difference of approximately 22.222222222222%." },
            { heading: "Difference versus change", text: "Percentage change has a direction: it measures from the original value, so 80 to 100 is a 25% increase but 100 to 80 is a 20% decrease. Percentage difference has no direction and gives the same answer in either order, 200 × |A - B| ÷ (A + B), so it always lies between 0% and 200%. Choose change when one value is the starting point and difference when neither value is the reference." },
            { heading: "Negative values, zero and decreases beyond 100%", text: "Percentage of a number and One number as a percentage of another accept negative values and keep their sign: -10 as a percentage of 20 is -50%, and a negative whole is used as entered. The whole cannot be zero, because the part is divided by it. Percentage change needs an original value greater than zero; the new value may be negative, so 100 to -50 is a 150% decrease. For an increase or decrease, both values must be zero or more, and a decrease of more than 100% is allowed: 250 decreased by 120% is -50. Percentage difference needs two values of zero or more that are not both zero." },
            { heading: "Exact arithmetic and rounding", text: "Values are calculated as exact decimals rather than ordinary floating-point numbers, so 0.1% of 0.3 is exactly 0.0003. Only the final result is rounded, to at most 12 decimal places, with halves rounded away from zero: 1 as a percentage of 3 shows 33.333333333333%. When the exact answer has more decimal places, the tool shows Rounded to 12 decimal places, even if the displayed value is 0. Increase or Decrease for a percentage change comes from the exact answer, so a tiny decrease that displays as 0% is still labelled Decrease." },
            { heading: "Input format and limits", text: "Each value is a decimal number with an optional + or - sign and an optional decimal point, such as 15, -15, 0.125, .5 or 1. It may have up to 15 digits before the decimal point and 12 after it, counting leading and trailing zeros, and at most 64 characters including surrounding spaces. Commas, spaces inside the number, exponents such as 1e3, a % sign and other number formats are rejected with a message under the field rather than being changed into a different value. Results can have up to 30 digits before the decimal point and are never shown in exponent notation." },
            { heading: "Copy, Reset and privacy", text: "Copy result copies only the displayed value, with the % sign when it is shown, for example 36 or 25%; the formula, labels and notices are not copied. Changing a value, the calculation type or the direction clears the previous result, and Reset returns to Percentage of a number with empty values. The calculation happens on this page: your values and results are not saved, placed in the page address or sent to site analytics or diagnostics, and reloading the page clears them. This is general arithmetic, not financial, tax or legal advice." },
        ],
        relatedToolId: ["calculator"],
    },
    "password-generator": {
        instruction: [
            "Choose a password length from 8 to 128 and at least one character class.",
            "Select Generate password; the result is initially masked.",
            "Use Show to inspect it or Copy password to copy the current result.",
            "Select Reset to discard the result from this tool's interface.",
        ],
        section: [
            {
                heading: "Secure generation",
                text: "Passwords use the browser's cryptographically secure random source, with uniform sampling over values that include each selected character class. If secure randomness is unavailable, no password is generated.",
            },
            {
                heading: "Privacy and limits",
                text: "Password length is 8 to 128 characters. This tool does not save the result, add it to the page address or send it in analytics. Copying uses your browser's clipboard, whose contents may persist outside this page.",
            },
        ],
        relatedToolId: ["uuid-generator", "hash-generator"],
    },
    "uuid-generator": {
        instruction: [
            "Choose how many UUID identifiers to make, from 1 to 100.",
            "Select Generate UUIDs.",
            "Read the version 4 identifiers and select Copy all when needed.",
        ],
        section: [
            {
                heading: "Version and format",
                text: "This tool uses the browser's secure random UUID function to produce version 4 UUID identifiers in canonical hyphenated form. It does not generate ordered or namespace-based UUID variants.",
            },
            {
                heading: "Local operation",
                text: "Generation happens on demand in your browser. The tool does not store the identifiers, and it cannot generate results when secure UUID support is unavailable.",
            },
        ],
        relatedToolId: ["password-generator", "hash-generator"],
    },
    "base64-encoder-decoder": {
        instruction: [
            "Paste UTF-8 text to encode or Base64 text to decode.",
            "Choose Standard or URL-safe Base64.",
            "Select Encode or Decode and review the result or validation error.",
            "Select Copy result to copy a successful output.",
        ],
        section: [
            {
                heading: "Two strict formats",
                text: "Standard Base64 uses plus and slash characters with canonical padding. URL-safe Base64 uses hyphen and underscore without padding. Invalid alphabets, padding or encoded bytes are rejected rather than silently repaired.",
            },
            {
                heading: "Encoding is not secrecy",
                text: "Base64 converts text into another representation and does not encrypt or protect it. Only valid UTF-8 text is supported; this tool does not open binary files or store pasted content.",
            },
        ],
        relatedToolId: ["url-encoder-decoder", "jwt-decoder"],
    },
    "url-encoder-decoder": {
        instruction: [
            "Paste text in the input area.",
            "Choose Component for a URL part or Whole URI to preserve URI separators.",
            "Select Encode or Decode.",
            "Read or copy the text result without navigating to any destination.",
        ],
        section: [
            {
                heading: "Percent encoding",
                text: "Component mode uses the browser's component-encoding functions; Whole URI mode uses the URI functions. A plus sign is treated literally and is not a substitute for a space in form data.",
            },
            {
                heading: "Invalid input",
                text: "Malformed percent escapes and invalid Unicode produce explicit errors. The tool does not validate, fetch, follow, normalize or decode a URL multiple times.",
            },
        ],
        relatedToolId: ["base64-encoder-decoder", "slugify"],
    },
    "jwt-decoder": {
        instruction: [
            "Paste a compact three-segment JWT without a Bearer prefix.",
            "Select Decode token.",
            "Read the decoded JSON header and payload and the unverified status.",
            "Select Reset to clear the input and decoded fields.",
        ],
        section: [
            {
                heading: "Decoding is not verification",
                text: "Decoded only. Signature, issuer, expiration and claims have NOT been verified. Even a readable token may be invalid, expired, forged or unsafe to trust.",
            },
            {
                heading: "Supported format and privacy",
                text: "This tool reads compact three-segment JWTs with valid Base64URL JSON objects; encrypted five-segment tokens are unsupported. Token content is not stored, added to the URL or sent in analytics.",
            },
        ],
        relatedToolId: ["base64-encoder-decoder", "json-formatter"],
    },
    "regex-tester": {
        instruction: [
            "Enter a JavaScript regular-expression pattern and choose supported flags.",
            "Paste the text to test and select Run test.",
            "Check where each match starts and which groups it captures.",
            "Changing the pattern or text cancels the current test. Select Run test again to see the new matches.",
        ],
        section: [
            {
                heading: "JavaScript semantics",
                text: "Supported flags are g, i, m, s and u. The tool reports matches and captures; it does not run replacement scripts, use a different regular-expression engine or execute arbitrary JavaScript.",
            },
            {
                heading: "Safety limits",
                text: "The tool limits the pattern, sample text, captures and results. If matching takes longer than two seconds, try a shorter sample or simplify nested repetitions.",
            },
        ],
        relatedToolId: ["text-diff", "json-formatter"],
    },
    "hash-generator": {
        instruction: [
            "Paste text into the input field.",
            "Select SHA-256, SHA-384 or SHA-512.",
            "Select Generate hash and wait for the result.",
            "Read or copy the lowercase hexadecimal digest.",
        ],
        section: [
            {
                heading: "Cryptographic digests",
                text: "A hash is a fixed-length digest of the UTF-8 input. SHA-256 produces 64 hex characters, SHA-384 produces 96 and SHA-512 produces 128; identical inputs produce identical digests.",
            },
            {
                heading: "Not encryption or password storage",
                text: "A text hash is not encryption, and a plain SHA digest is not appropriate for storing user passwords. This tool supports browser-local text input, not large-file streaming or password verification.",
            },
        ],
        relatedToolId: ["password-generator", "uuid-generator"],
    },
    "text-diff": {
        instruction: [
            "Paste the original passage and the revised passage into the two inputs.",
            "Select Compare lines.",
            "Review unchanged, removed and added lines with line numbers.",
            "Select Reset to clear both passages and the comparison.",
        ],
        section: [
            {
                heading: "Line comparison",
                text: "This tool compares complete lines, treats CRLF and CR line endings like LF, and otherwise preserves case, spaces and Unicode. It does not compare individual words or edit either input.",
            },
            {
                heading: "Text limits and change labels",
                text: "Each version can contain up to 600 lines and 128 KiB of UTF-8 text. Use the labels beside each line to distinguish additions from deletions.",
            },
        ],
        relatedToolId: ["word-character-counter", "regex-tester"],
    },
    "markdown-to-html": {
        instruction: [
            "Choose Markdown to HTML or HTML to Markdown.",
            "Paste the source text into the input.",
            "Select the conversion action and review the generated source.",
            "Copy the result when needed or select Reset.",
        ],
        section: [
            {
                heading: "Markdown and HTML conversion",
                text: "Markdown to HTML supports CommonMark without GitHub Flavored Markdown extensions. HTML to Markdown converts supported document structure into CommonMark; unsupported formatting, CSS and complex layouts may be lost.",
            },
            {
                heading: "Local processing and limits",
                text: "Conversion stops after three seconds. If it times out, try a shorter passage. Review the source before using it on a website. This tool does not render a live preview.",
            },
        ],
        relatedToolId: ["html-text-extractor", "text-diff"],
    },
    "exif-viewer-remover": {
        instruction: ["Choose a JPEG to inspect its supported metadata fields.", "Choose Remove metadata and review what the copy retains.", "Download the verified JPEG copy."],
        section: [
            { heading: "What stays in the copy", text: "The tool keeps the encoded image, a minimal non-default orientation tag when needed, the validated ICC color profile and necessary color-transform markers. An ICC profile can contain text." },
            { heading: "Supported JPEG files", text: "The remover handles qualified baseline JPEG files. It refuses unsupported JPEG structure or metadata it cannot safely remove." },
            { heading: "Privacy", text: privacy },
            { heading: "Third-party software", text: "The metadata viewer uses exifr 7.1.3 under the MIT License.", link: { label: "Read the exifr license", href: "/licenses/exifr-7.1.3-LICENSE.txt" } },
        ],
        relatedToolId: ["image-compressor", "image-converter"],
    },
    "image-to-text": {
        instruction: ["Choose a JPEG, PNG or WebP with printed English text.", "Start recognition and review the detected text.", "Copy the text or download a text file when recognition finds content."],
        section: [
            { heading: "Recognition limits", text: "Large images are reduced to a maximum long side of 2,500 pixels for recognition. Small, curved or blurred text can be missed. Handwriting, PDF input and translation are outside the supported scope." },
            { heading: "Privacy", text: privacy },
            { heading: "Third-party software", text: "Text recognition uses Tesseract and English language data. This software is based in part on the work of the Independent JPEG Group.", link: { label: "Read Tesseract and bundled software notices", href: "/licenses/tesseract-6.0.1/NOTICE.md" } },
        ],
        relatedToolId: ["word-character-counter", "image-resizer"],
    },
    "background-remover": {
        instruction: ["Choose a JPEG, PNG or WebP containing a foreground subject.", "Run background removal and review the transparent preview.", "Download the PNG when the result is ready."],
        section: [
            { operationId: ["cutout"], heading: "Basic background removal", text: "The basic PNG keeps the source dimensions and combines the foreground mask with the source alpha. Thin strands, low contrast and complex edges can reduce separation quality. The browser needs access to the site's model and processing assets." },
            { operationId: ["mask", "batch"], heading: "Advanced editor and batch framing", text: "After a successful cutout, refine the mask with the erase and restore brushes. Choose framing to change the output bounds and review the transparent preview. Batch framing applies shared settings to up to 20 images, with separate 25 MiB limits for total input and retained output. Individual sources must be still JPEG, PNG or WebP up to 25 MiB, 12 megapixels and 8,192 pixels per side." },
            { heading: "Privacy", text: privacy },
        ],
        relatedToolId: ["image-converter", "image-resizer"],
    },
    "mp4-to-mp3": {
        instruction: ["Choose a supported MP4 containing AAC audio in its first audio track.", "Start conversion and keep this page open while it runs.", "Download the verified MP3."],
        section: [
            { heading: "Audio output", text: "The converter uses the first audio track and writes 44.1 kHz, 192 kb/s MP3. The result contains audio only. MP4 files with an unsupported first audio track are refused." },
            { heading: "Privacy", text: "The file is processed in this browser. The video, audio and filename stay on this device." },
        ],
        relatedToolId: [],
    },
    "currency-converter": {
        instruction: ["Wait for the reference rates to load.", "Enter an amount and select the source and target currencies.", "Convert and review the reference date before using the estimate."],
        section: [
            { heading: "Source and use", text: "Conversions are calculated from European Central Bank (ECB) euro foreign exchange reference rates. Rates are for information only and should not be used for transactions.", link: { label: "ECB euro foreign exchange reference rates", href: "https://www.ecb.europa.eu/stats/policy_and_exchange_rates/euro_reference_exchange_rates/html/index.en.html" } },
            { heading: "Rate availability", text: "Connect to the internet to load rates. Check the reference date and the time the rates were retrieved. Older rates carry a warning. If a rate is missing, you cannot convert that currency." },
            { heading: "Privacy", text: "Only a shared reference-rate snapshot is requested. The amount and currencies you choose stay in your browser." },
        ],
        relatedToolId: ["percentage-calculator"],
    },
};

export function getToolGuide(toolId: ToolId): ToolGuide | undefined {
    return Object.hasOwn(guideById, toolId) ? guideById[toolId as RegisteredToolId] : undefined;
}
