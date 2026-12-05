// @ts-check
import { createAstroRenderer, createRenderer, defineEcConfig } from 'astro-expressive-code';

/**
 * Expressive Code, themed from the design tokens. Frames, borders, fonts and backgrounds are the
 * tokens themselves (CSS variables, so rooms and the theme switch apply). Syntax colours have to be
 * literal for Expressive Code's contrast check; tests/unit/contrast.test.ts checks every one of
 * them against the code background of every room, in both schemes. None of them is crimson:
 * crimson marks notes and rule violations, and the Tallyo room switches it off.
 *
 * The themes are named `light` and `dark`, so Expressive Code's default `[data-theme='…']`
 * selectors match the attribute the boot script sets; `auto` falls through to the media query.
 */

/**
 * @param {'light' | 'dark'} type
 * @param {Record<'background' | 'foreground' | 'comment' | 'keyword' | 'string' | 'number' | 'type' | 'punctuation', string>} colors
 */
function theme(type, colors) {
  return {
    name: type,
    type,
    colors: {
      'editor.background': colors.background,
      'editor.foreground': colors.foreground,
    },
    tokenColors: [
      {
        scope: ['comment', 'punctuation.definition.comment'],
        settings: { foreground: colors.comment },
      },
      {
        scope: [
          'keyword',
          'storage.type',
          'storage.modifier',
          'variable.language',
          'entity.name.tag',
        ],
        settings: { foreground: colors.keyword },
      },
      {
        scope: ['string', 'punctuation.definition.string', 'constant.character.escape'],
        settings: { foreground: colors.string },
      },
      {
        scope: [
          'constant.numeric',
          'constant.language',
          'constant.other',
          'variable.other.constant',
          'support.constant',
          'meta.annotation',
          'storage.type.annotation',
          'punctuation.definition.annotation',
          'entity.name.function.decorator',
        ],
        settings: { foreground: colors.number },
      },
      {
        scope: [
          'entity.name.type',
          'entity.name.class',
          'support.type',
          'support.class',
          'entity.other.inherited-class',
          'entity.other.attribute-name',
        ],
        settings: { foreground: colors.type },
      },
      {
        scope: ['punctuation', 'keyword.operator', 'meta.brace'],
        settings: { foreground: colors.punctuation },
      },
    ],
  };
}

/**
 * Expressive Code always ships a script that makes sideways-scrolling blocks focusable, marking
 * them role="region" without a name (axe flags two of them on a page as landmark-unique). Lines
 * wrap here, so no block scrolls sideways and the script has nothing to do. This leaves it out on
 * both of Expressive Code's paths, Markdown and the <Code> component: the module is filtered out
 * and, when no other script is left, a last plugin removes the <script> tag that would load the
 * empty bundle. Once another plugin brings a script (Copy), the tag stays.
 *
 * @param {Parameters<typeof createRenderer>[0]} options
 */
async function withoutScrollHelper(options) {
  const state = { scriptsLeft: true };
  /** @type {import('astro-expressive-code').ExpressiveCodePlugin} */
  const dropEmptyScript = {
    name: 'site: drop the empty script bundle',
    hooks: {
      postprocessRenderedBlockGroup: ({ renderData }) => {
        if (state.scriptsLeft) return;
        renderData.groupAst.children = renderData.groupAst.children.filter(
          (node) => !(node.type === 'element' && node.tagName === 'script'),
        );
      },
    },
  };
  const renderer = await createRenderer({
    ...options,
    plugins: [...(options?.plugins ?? []), dropEmptyScript],
  });
  renderer.jsModules = renderer.jsModules.filter((code) => !code.includes('tabindex-js-module'));
  state.scriptsLeft = renderer.jsModules.length > 0;
  return renderer;
}

export const lightTheme = theme('light', {
  background: '#ece9e2',
  foreground: '#191816',
  comment: '#67625a',
  keyword: '#1f4e8c',
  string: '#23633f',
  number: '#8a4500',
  type: '#6a2e91',
  punctuation: '#45423c',
});

export const darkTheme = theme('dark', {
  background: '#1d1c19',
  foreground: '#edeae3',
  comment: '#948f85',
  keyword: '#8db4f0',
  string: '#8ccb9c',
  number: '#e6a867',
  type: '#c9a3ee',
  punctuation: '#bdb8ad',
});

export default defineEcConfig({
  themes: [lightTheme, darkTheme],
  useDarkModeMediaQuery: true,
  minSyntaxHighlightingColorContrast: 4.5,
  cascadeLayer: 'vendor',
  styleOverrides: {
    borderRadius: '0',
    borderWidth: 'var(--rule-width)',
    borderColor: 'var(--rule)',
    codeBackground: 'var(--paper-2)',
    codeForeground: 'var(--ink)',
    codeFontFamily: 'var(--font-mono)',
    codeFontSize: 'var(--step-minus-1)',
    codeLineHeight: 'var(--leading-body)',
    codePaddingBlock: 'var(--space-16)',
    codePaddingInline: 'var(--space-16)',
    uiFontFamily: 'var(--font-text)',
    uiFontSize: 'var(--step-minus-1)',
    focusBorder: 'var(--focus)',
    frames: {
      frameBoxShadowCssValue: 'none',
      editorBackground: 'var(--paper-2)',
      editorTabBarBackground: 'var(--paper)',
      editorTabBarBorderColor: 'var(--rule)',
      editorTabBarBorderBottomColor: 'var(--rule)',
      editorActiveTabBackground: 'var(--paper-2)',
      editorActiveTabForeground: 'var(--ink)',
      editorActiveTabBorderColor: 'var(--rule)',
      editorActiveTabIndicatorHeight: 'var(--rule-width-strong)',
      editorActiveTabIndicatorTopColor: 'var(--ink)',
      editorActiveTabIndicatorBottomColor: 'transparent',
      terminalBackground: 'var(--paper-2)',
      terminalTitlebarBackground: 'var(--paper)',
      terminalTitlebarForeground: 'var(--ink-2)',
      terminalTitlebarBorderBottomColor: 'var(--rule)',
      terminalTitlebarDotsForeground: 'var(--rule-strong)',
      terminalTitlebarDotsOpacity: '1',
    },
  },
  // Long lines wrap, keeping their indent: no code block scrolls sideways, which reads better on
  // a phone (WCAG reflow) and needs no script.
  defaultProps: { wrap: true, preserveIndent: true },
  frames: {
    // Expressive Code's own Copy button and its small script. Without JavaScript the button would
    // do nothing, so utilities.css hides it then.
    showCopyToClipboardButton: true,
  },
  customCreateRenderer: withoutScrollHelper,
  // The Markdown path would still write the then-empty bundle to dist/; skip it.
  customCreateAstroRenderer: async (args) => {
    const renderer = await createAstroRenderer(args);
    const scripts = renderer.hashedScripts.filter(([, code]) => code.trim() !== '');
    renderer.hashedScripts.splice(0, renderer.hashedScripts.length, ...scripts);
    return renderer;
  },
});
