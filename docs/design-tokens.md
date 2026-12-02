# Design tokens

Colours come from the previous AI Nexus site (Tailwind 2 palette used in its pages) and the logo (`images/favicon.png`, navy to indigo gradient with white mark).

| Token | Light | Dark | Source and change |
|---|---|---|---|
| `--bg` | #f7fafc | #0e1627 | Light: Tailwind gray-100 as before. Dark: darker tone of the logo navy (#132340) |
| `--surface` | #ffffff | #162036 | White cards as before. Dark derived from logo navy |
| `--ink` | #1a202c | #edf2f7 | Tailwind gray-900 and gray-200 |
| `--muted` | #4a5568 | #a0aec0 | Tailwind gray-700 and gray-500 |
| `--accent` | #2b6cb0 | #63b3ed | Previous blue was #4299e1 (blue-500, 3.05:1 on white, fails AA for text). Darkened to blue-700. Dark mode uses blue-400 |
| `--green` | #276749 | #68d391 | Previous category-page green was green-700 #2f855a (4.54:1). Darkened one step for safer text contrast. Dark mode green-300 |
| `--brand-navy` | #132340 | | From the logo. Used for the theme colour and social image |

Measured contrast (WCAG formula): text on page background 15.6:1, muted text 7.2:1, accent 5.2:1, green 6.4:1 in light; muted 8.0:1, accent 7.9:1, green 9.7:1 in dark. Dark mode is a separate palette, not an inversion.

No other colours were introduced. No gradients or glow effects.
