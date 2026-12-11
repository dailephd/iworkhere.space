# Component: ConverterForm

`src/component/tool/ConverterForm.tsx` (v0.7.0 B2) is the controlled,
presentation-only form shared by the v0.7.0 converter tools (Temperature,
Volume and Area from B2; Speed from B3 and Data Storage from B4, without change
to the form). It was extracted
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

`TemperatureConverterTool`, `VolumeConverterTool` and `AreaConverterTool`.
Length and Weight are unchanged and do not use it.

## Tests

`ConverterForm.test.tsx` (13 tests) covers labels and ids, controlled value and
option rendering, callback wiring, submit without navigation, absent copy
without a result, exact result text and copy states, rounding disclosure,
wrapping, error association, the note and general error, focus by id, server
rendering, and a source check that no module or behavior code is imported. Each
tool's own component tests run through the real form.
