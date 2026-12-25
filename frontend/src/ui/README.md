# Shared interface components

Use `frontend/theme.json` for colours and `frontend/src/ui/tokens.css` for typography, spacing, corners, shadows, motion and minimum control height. The spacing unit drives gaps and panel insets. Legacy pages still use some individual Tailwind utilities. Migrate them as each screen is redesigned.

Import from the `ui` directory. Styles load through `src/index.css`.

```jsx
<Card as="section" className="cc-stack">
  <Heading>Booking details</Heading>
  <Field label="Guests" type="number" min={1} required name="guests"
    hint="Include everyone dining." error={guestError} />
  <Button type="submit" busy={saving}>Save</Button>
</Card>
```

- Button defaults to a non-submitting primary action. Other variants are secondary, quiet and danger. Use a visible loading label while busy.
- Field supports native input attributes and `as="select"` or `as="textarea"`. Supply a visible label. Error and hint IDs are linked to the control.
- Heading defaults to h2. Use `as="h1"` for the page title. Notice supports info, success and danger.
- Modal uses a native dialog with a title, controlled open flag, onClose callback and optional footer. Mount it continuously and use a form ID on external submit buttons. Escape and the close control dismiss it. See the expense editor for an example.

Run `node e2e/check.mjs` from the repository root to check login labels, mobile dialog width, keyboard traversal, validation, focus restoration and the existing user journeys.
