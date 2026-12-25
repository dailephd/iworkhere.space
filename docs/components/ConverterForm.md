# Component: ConverterForm

`src/component/tool/ConverterForm.tsx` (v0.7.0 B2) is the controlled,
presentation-only form shared by the ten converter-family tools: Temperature,
Volume and Area from v0.7.0 B2, Speed from B3 and Data Storage from B4, and
Pressure, Energy, Power, Fuel Economy and Angle from v0.8.0 (only Angle needed an
addition, the optional disclaimer below). It was extracted
after the Temperature (B1) and Volume (B2) tools were compared: their markup
differed only in identifiers, labels, default units, error messages, the domain
note and the empty-result text, so exactly that markup moved here and those
differences became props.

## Boundary

- Imports only React and `ToolSurface`; nothing from `src/module`.
- Holds no state and no effects. It knows no units, factors, parsing,
  conversion, telemetry, clipboard API, storage, query state, routing or tool
  identity.
- The owning tool keeps value, units, outcome, errors, focus, the clipboard
  hook and telemetry, and focuses controls through the stable ids below.

## Props

`ConverterFormProp`: `idPrefix`, `workLabel`, `resultLabel`, `value`,
`unitOption` (display-ready `{ value, label }` list), `from`, `to`,
`valueError`, `fromError`, `toError`, `generalError`, `note`,
`emptyResultText`, `result` (`{ text, rounded }` or `null`), `roundedNotice`,
`copyState` (`idle`, `copied` or `failed`) and the callbacks `onValueChange`,
`onFromChange`, `onToChange`, `onSubmit`, `onSwap`, `onReset`, `onCopy`.

Optional `resultDisclaimer` (v0.8.0, added for Angle; status: implemented and
verified): the text of the closing
disclaimer of the result surface. When it is omitted the form renders the
default, unchanged since v0.7.0: "Exact mathematical conversion of the entered
value does not establish measurement accuracy." It changes only that text: the
paragraph keeps its place, element, styling and accessibility semantics. The
form does not inspect units or results to choose it; the owning tool passes a
fixed string. Consumers that omit it render exactly what they rendered before.

## Stable ids

For `idPrefix` `p`: `p-value`, `p-from`, `p-to`, their `-error` paragraphs,
`p-limit` (the note), `p-general-error`, `p-convert`, `p-swap`, `p-reset`,
`p-result-value`, `p-rounded-notice` and `p-copy`.

## Semantics

- Visible Value, From and To labels; Value is a text input; the form is
  `noValidate`; Convert is the only submit button, so Enter submits.
- Field errors are `role="alert"`, linked with `aria-describedby` and
  `aria-invalid`; the Value field always references the note.
- The result is a polite status region. A rounded result shows a visual `≈`,
  the spoken word "approximately" and the rounded notice. Long results wrap.
- Copy result appears only with a result. Copy status and failure messages use
  their own status and alert regions.

## Consumers

`TemperatureConverterTool`, `VolumeConverterTool`, `AreaConverterTool`,
`SpeedConverterTool`, `DataStorageConverterTool`, `PressureConverterTool`,
`EnergyConverterTool`, `PowerConverterTool` and `FuelEconomyConverterTool`
render the default disclaimer. `AngleConverterTool` passes
`resultDisclaimer` and chooses its own rounding notice for each result.
Length and Weight are unchanged and do not use it.

## Tests

`ConverterForm.test.tsx` covers labels and ids, controlled value and
option rendering, callback wiring, submit without navigation, absent copy
without a result, exact result text and copy states, rounding disclosure,
wrapping, error association, the note and general error, focus by id, server
rendering, the default disclaimer when `resultDisclaimer` is omitted and the
supplied text when it is given (same element and position), and a source check
that no module or behavior code is imported and no state or effect exists.
Each tool's own component tests run through the real form.
