import stylelint from 'stylelint';

/*
 * The two rules of the styles of KIP's interface (docs/app-styling.md). Which files they cover: stylelint.config.mjs.
 */

/** Refuses a value that has a token, written by hand: in a declaration, or given to a Material component (`mat.button-overrides((…))`). */
const TOKENS = 'kip/material-tokens';
/** Refuses `:active` alone, which shows a press under a finger that scrolls. */
const PRESS = 'kip/press-state';

const tokenMessages = stylelint.utils.ruleMessages(TOKENS, {
  colour: value => `"${value}" is a colour written by hand: take a role of Material (--mat-sys-…), else a colour of KIP's theme (--kip-…).`,
  size: value => `"${value}" is a text size written by hand: @include text.type(…), or text.text-icon(…) for an icon.`,
  weight: value => `"${value}" is a font weight written by hand: @include text.type(…), or a weight of the type scale (--mat-sys-…-weight).`,
  spacing: value => `"${value}" is a letter spacing written by hand: @include text.type(…).`,
  corner: value => `"${value}" is a corner written by hand: take one of Material's (--mat-sys-corner-…).`,
  font: () => 'A font alone has no letter spacing: @include text.type(…).'
});
const pressMessages = stylelint.utils.ruleMessages(PRESS, {
  active: () => 'A finger that scrolls also makes ":active": @include states.item, or states.pressed (_states.scss).'
});

const COLOUR = /#[0-9a-f]{3,8}\b|\b(?:rgba?|hsla?|hwb|lab|lch|oklab|oklch)\((?!\s*from\b)[^)]*\)/i;
const NAMED_COLOUR = new RegExp(`(?<![\\w$.-])(?:${[
  'aliceblue|antiquewhite|aquamarine|aqua|azure|beige|bisque|black|blanchedalmond|blueviolet|blue|brown|burlywood|cadetblue',
  'chartreuse|chocolate|coral|cornflowerblue|cornsilk|crimson|cyan|dark(?:blue|cyan|goldenrod|gr[ae]y|green|khaki|magenta)',
  'dark(?:olivegreen|orange|orchid|red|salmon|seagreen|slateblue|slategr[ae]y|turquoise|violet)|deeppink|deepskyblue|dimgr[ae]y',
  'dodgerblue|firebrick|floralwhite|forestgreen|fuchsia|gainsboro|ghostwhite|goldenrod|gold|gr[ae]y|greenyellow|green|honeydew',
  'hotpink|indianred|indigo|ivory|khaki|lavenderblush|lavender|lawngreen|lemonchiffon|light(?:blue|coral|cyan|goldenrodyellow)',
  'light(?:gr[ae]y|green|pink|salmon|seagreen|skyblue|slategr[ae]y|steelblue|yellow)|limegreen|lime|linen|magenta|maroon',
  'medium(?:aquamarine|blue|orchid|purple|seagreen|slateblue|springgreen|turquoise|violetred)|midnightblue|mintcream|mistyrose',
  'moccasin|navajowhite|navy|oldlace|olivedrab|olive|orangered|orange|orchid|pale(?:goldenrod|green|turquoise|violetred)',
  'papayawhip|peachpuff|peru|pink|plum|powderblue|purple|rebeccapurple|red|rosybrown|royalblue|saddlebrown|salmon|sandybrown',
  'seagreen|seashell|sienna|silver|skyblue|slateblue|slategr[ae]y|snow|springgreen|steelblue|tan|teal|thistle|tomato|turquoise',
  'violet|wheat|whitesmoke|white|yellowgreen|yellow'
].join('|')})(?![\\w(-])`, 'i');
/** A length that is not zero. */
const LENGTH = /(?<![\w.])-?(?:\d*\.)?\d*[1-9]\d*(?:\.\d+)?(?:px|r?em|ch|ex|pt|v[wh]|vmin|vmax|cq[whib]|cqmin|cqmax|%)/i;
const SIZE_WORD = /(?<![\w-])(?:(?:xx?|xxx)-(?:small|large)|small(?:er)?|medium|larger?)(?![\w-])/i;
const WEIGHT = /(?<![\w.-])(?:[1-9]\d{0,3}(?![\w.%])|bold(?:er)?\b|lighter\b)/i;

/** Which value has a token, from the name of a property or of a Material token (`filled-label-text-size`, `subhead-weight`). */
const isColourless = property => /^(?:-webkit-)?mask/.test(property); // drawn in black: how much shows, not a colour
const isTextSize = property => /^font-size$|(?:text|label|headline|subhead|title|body|display)(?:-[a-z]+)*-size$/.test(property);
const isWeight = property => /^font-weight$|-weight$/.test(property);
const isSpacing = property => /^letter-spacing$|-tracking$/.test(property);
const isCorner = property => /radius$|-shape$|^corner-/.test(property);

/** A value without its strings and addresses, which only look like colours. */
const withoutText = value => value.replace(/"[^"]*"|'[^']*'|url\([^)]*\)/gi, '');

/**
 * What is written by hand in a value: not its variables, nor what is worked out from them. The value of a variable of the
 * same file takes its place, so a size does not pass by being named first.
 */
function writtenByHand(value, variables, depth = 0) {
  const known = depth < 3 ? value.replace(/var\(\s*(--[\w-]+)\s*\)|(?<![\w.-])(\$[\w-]+)/g, (all, property, variable) => variables.get(property ?? variable) ?? all) : value;
  if (known !== value) return writtenByHand(known, variables, depth + 1);
  return value
    .replace(/#\{[^}]*\}/g, '')
    .replace(/\b(?:calc|min|max|clamp)\((?:[^()]|\((?:[^()]|\([^()]*\))*\))*\)/g, sum => /var\(|\$/.test(sum) ? '' : sum)
    .replace(/var\(\s*--[\w-]+\s*,?/g, '(') // its fallback stays
    .replace(/(?:[\w-]+\.)?\$[\w-]+/g, '');
}

/** What is wrong with the value of a property, or of a Material token: a message, or null. */
function problemOf(property, value, variables) {
  const drawn = withoutText(value);
  const colour = !isColourless(property) && (COLOUR.exec(drawn) ?? NAMED_COLOUR.exec(drawn));
  if (colour) return tokenMessages.colour(colour[0]);
  if (property === 'font' && /var\(--mat-sys-/.test(value)) return tokenMessages.font();
  const written = writtenByHand(drawn, variables);
  if ((isTextSize(property) || property === 'font') && (LENGTH.test(written) || SIZE_WORD.test(written))) return tokenMessages.size(value);
  if (isWeight(property) && WEIGHT.test(written)) return tokenMessages.weight(value);
  if (isSpacing(property) && LENGTH.test(written)) return tokenMessages.spacing(value);
  // 50 % is a circle, whatever its size.
  return isCorner(property) && LENGTH.test(written.replace(/(?<![\w.])50%/g, '')) ? tokenMessages.corner(value) : null;
}

/** The `name: value` pairs of the map given to a Material mixin. */
function* overridesOf(params) {
  if (!/^mat\.[\w-]+-overrides\s*\(/.test(params)) return;
  const map = params.replace(/\/\/[^\n]*/g, comment => ' '.repeat(comment.length));
  for (const [, token, value] of map.matchAll(/([\w-]+)\s*:\s*((?:[^,()]|\((?:[^()]|\((?:[^()]|\([^()]*\))*\))*\))+)/g)) {
    yield { token, value: value.trim() };
  }
}

/** Whether a rule is where `:active` is made safe. */
function isWhileDown(node) {
  for (let parent = node.parent; parent; parent = parent.parent) {
    if (parent.type === 'atrule' && parent.name === 'include' && /^(?:states\.)?while-down\b/.test(parent.params)) return true;
  }
  return false;
}

/** A rule that is on or off, from what it looks for in a file: `look(root, report)`. */
function rule(ruleName, messages, look) {
  const check = enabled => (root, result) => {
    if (!stylelint.utils.validateOptions(result, ruleName, { actual: enabled, possible: [true] })) return;
    look(root, (node, message, word) => stylelint.utils.report({ ruleName, result, node, message, word }));
  };
  return stylelint.createPlugin(ruleName, Object.assign(check, {
    ruleName, messages, meta: { url: 'https://github.com/mxtommy/Kip/blob/master/docs/app-styling.md' }
  }));
}

export default [
  rule(TOKENS, tokenMessages, (root, report) => {
    const variables = new Map();
    root.walkDecls(/^(?:--|\$)/, ({ prop, value }) => { variables.set(prop, value.replace(/\s*!default$/, '')); });
    root.walkDecls(declaration => {
      const problem = problemOf(declaration.prop, declaration.value, variables);
      if (problem) report(declaration, problem, declaration.value);
    });
    root.walkAtRules('include', include => {
      for (const { token, value } of overridesOf(include.params)) {
        const problem = problemOf(token, value, variables);
        if (problem) report(include, problem, `${token}: ${value}`);
      }
    });
  }),
  rule(PRESS, pressMessages, (root, report) => {
    root.walkRules(node => {
      if (/:active\b/.test(node.selector) && !isWhileDown(node)) report(node, pressMessages.active(), ':active');
    });
  })
];
