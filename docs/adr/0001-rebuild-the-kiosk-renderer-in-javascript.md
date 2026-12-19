# Rebuild Kiosk Satellite's vector renderer in JavaScript

The card is a JSON template that only Kiosk Satellite can draw, and Kiosk Satellite silently draws nothing for what it
does not understand. `tools/card.mjs` therefore rebuilds the part of its renderer the card uses: the expression language
and the vector drawing with its channels. The tests and the preview both go through it, so the card's behavior can be
checked without a kiosk, and mistakes are errors.

## Considered Options

- **Run Kiosk Satellite's own Flutter code.** Exact, but it needs its whole app, a Flutter SDK and a pinned version for a
  plugin that has no code of its own.
- **Judge the card by eye on a kiosk.** No copy to keep up to date, but reel speed, pack size and button rules could not
  be tested.
- **Evaluate expressions as JavaScript.** Less work, but the languages differ (`"5" == 5`, null in paths, degrees in
  `sin`), so tests would pass where the kiosk fails.

## Consequences

The copy can drift from Kiosk Satellite. It follows `template_expr.dart` and `vector_view.dart` as of 2026.12.27. Only a
kiosk shows touch, font and size for real.
