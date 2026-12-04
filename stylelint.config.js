/**
 * Tokens only: outside src/styles/tokens.css, styles use the design tokens for every colour,
 * length, duration and easing. Raw values belong in tokens.css, where the contrast test reads
 * them. What stays allowed: unitless numbers, percentages, fr, viewport and container units, and
 * px in media and container queries, which cannot use custom properties.
 *
 * @type {import('stylelint').Config}
 */
export default {
  extends: ['stylelint-config-standard', 'stylelint-config-html/astro'],
  rules: {
    'color-no-hex': true,
    'color-named': 'never',
    'function-disallowed-list': [
      'rgb',
      'rgba',
      'hsl',
      'hsla',
      'hwb',
      'lab',
      'lch',
      'oklab',
      'oklch',
      'color',
      'light-dark',
      'cubic-bezier',
      'steps',
    ],
    // px is listed for media and container queries; declarations are held by the next rule.
    'unit-allowed-list': ['%', 'fr', 'vw', 'vh', 'dvh', 'svh', 'lvh', 'cqi', 'px'],
    'declaration-property-unit-allowed-list': {
      '/.*/': ['%', 'fr', 'vw', 'vh', 'dvh', 'svh', 'lvh', 'cqi'],
    },
    'time-min-milliseconds': null,
    // Astro's scoped styles reach into slotted and child markup with :global().
    'selector-pseudo-class-no-unknown': [true, { ignorePseudoClasses: ['global'] }],
  },
  overrides: [
    {
      files: ['src/styles/tokens.css'],
      rules: {
        'color-no-hex': null,
        'function-disallowed-list': null,
        'unit-allowed-list': null,
        'declaration-property-unit-allowed-list': null,
      },
    },
  ],
};
