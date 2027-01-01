# UI benchmarks

Every screen change is checked against these 17 rules. Measured rules are checked with a Playwright audit at 320, 390, 768, 1280 and 2560 px; the rest by eye on screenshots.

## Mafia and Imposter (party games)

Checked on the setup, pass-the-phone, secret card, night, talk, vote, last-guess and result screens, in both themes.

| # | Rule | Status | Notes |
|---|---|---|---|
| 1 | Fewer alignment lines | Met | Everything sits in the game shell's one panel; all rows start from the panel's left edge. |
| 2 | Meta tags + preview image | Met (site-wide) | Game pages reuse the site's title, description and preview image; no per-game preview image yet. |
| 3 | 24 fps or more | Met | The card turn and switches animate only `transform` and `opacity`. |
| 4 | All shades the same hue | Met | Only existing neutral tokens; the new Party colour is one green hue with a lighter text shade. |
| 5 | Buttons on one line | Fixed | Setting rows were measured as wrapping buttons; the words are now a label and only the switch is a button. |
| 6 | Eased gradients | Not applicable | No gradients on these screens. |
| 7 | Slashed zeros in code | Not applicable | No codes or IDs shown. |
| 8 | Fade overlaps as a group | Not applicable | Nothing overlaps while fading. |
| 9 | Highlights stick out | Met | The chosen player is a solid card with a tick; the clue starter is marked "Starts". |
| 10 | Use my design system | Met | Tokens only; new `--party` and `--party-ink` tokens were added to `app/globals.css`. |
| 11 | Keep the focus ring | Met | Keyboard-only run through setup to the first secret card; the focus ring was visible at every step. |
| 12 | Nothing scrolls sideways | Fixed | At 320 px the name fields pushed the page wider than the screen and covered the "Deal the roles" button. The list now shrinks to fit. |
| 13 | No thin small text | Met | No text under 13 px below weight 500. |
| 14 | Urgency in words | Met | The timer says "2:00 left to talk it over", "Only 10 seconds left", "Time's up" or "Timer paused", not colour alone. |
| 15 | Full screens in svh | Met | No `vh` units. |
| 16 | Tint shadows on colour | Met (site-wide) | Uses the shell's existing shadows. |
| 17 | Hang the quote marks | Not applicable | No large quotes. |

Also checked: axe finds no issues in the dark or light theme, all tap targets are at least 44 × 44 px, every name field has a label, and reduced motion turns off the card turn.
